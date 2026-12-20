/**
 * Replay access gate. The UI owns the replay surface while this module owns
 * entitlement state and payment result handling. Payment providers implement
 * ReplayPaymentGateway so the game does not depend on a concrete SDK.
 */

export type ReplayAccessState = 'locked' | 'checking' | 'unlocked' | 'error';

export interface ReplayEntitlement {
  replayId: string;
  transactionId?: string;
  purchasedAt: number;
  expiresAt?: number;
}

export type ReplayPaymentResult =
  | { status: 'paid'; entitlement?: Partial<ReplayEntitlement> }
  | { status: 'requires_authorization'; authorizationUrl?: string; message?: string }
  | { status: 'insufficient_balance'; recoveryAction?: string; message?: string }
  | { status: 'error'; message?: string; recoveryAction?: string };

export interface ReplayPaymentGateway {
  /** Charge or authorize access to one replay. Never persist API keys here. */
  purchaseReplay(replayId: string): Promise<ReplayPaymentResult>;
}

export interface ReplayAccessResult {
  state: ReplayAccessState;
  replayId: string;
  entitlement?: ReplayEntitlement;
  authorizationUrl?: string;
  recoveryAction?: string;
  message?: string;
}

const STORAGE_KEY = 'magicduel.replay-entitlements.v1';

function isEntitlement(value: unknown): value is ReplayEntitlement {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<ReplayEntitlement>;
  return typeof item.replayId === 'string'
    && Number.isFinite(item.purchasedAt)
    && (item.transactionId === undefined || typeof item.transactionId === 'string')
    && (item.expiresAt === undefined || Number.isFinite(item.expiresAt));
}

function isEntitlementMap(value: unknown): value is Record<string, ReplayEntitlement> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value).every(isEntitlement);
}

/**
 * Client-side entitlement cache. The payment gateway remains authoritative.
 * The default is memory-only because browser storage can be edited by the
 * user and must never be treated as proof of payment. A host may inject a
 * storage implementation for a convenience cache, but a protected replay
 * endpoint still needs to verify the entitlement server-side.
 */
export class ReplayAccessController {
  private readonly entitlements = new Map<string, ReplayEntitlement>();
  private readonly storage: Storage | null;
  private readonly now: () => number;
  private readonly inFlight = new Map<string, Promise<ReplayAccessResult>>();
  private _state: ReplayAccessState = 'locked';
  private _error: string | undefined;

  constructor(
    private readonly gateway: ReplayPaymentGateway = { purchaseReplay: async () => ({ status: 'error', message: 'Replay payment is not configured' }) },
    storage: Storage | null = null,
    now: () => number = () => Date.now(),
  ) {
    this.storage = storage;
    this.now = now;
    this.load();
  }

  get state(): ReplayAccessState { return this._state; }
  get error(): string | undefined { return this._error; }

  hasAccess(replayId: string): boolean {
    const entitlement = this.entitlements.get(replayId);
    if (!entitlement) return false;
    return entitlement.expiresAt === undefined || entitlement.expiresAt > this.now();
  }

  entitlement(replayId: string): ReplayEntitlement | null {
    return this.hasAccess(replayId) ? structuredClone(this.entitlements.get(replayId)!) : null;
  }

  /** Grant current-session access after an authoritative payment confirmation. */
  grant(replayId: string): boolean {
    if (!replayId.trim()) return false;
    const entitlement: ReplayEntitlement = { replayId, purchasedAt: this.now() };
    this.entitlements.set(replayId, entitlement);
    this.save();
    this._state = 'unlocked';
    this._error = undefined;
    return true;
  }

  /** Return a replay result without initiating a payment when already entitled. */
  inspect(replayId: string): ReplayAccessResult {
    const entitlement = this.entitlement(replayId);
    if (entitlement) return { state: 'unlocked', replayId, entitlement };
    return { state: this._state === 'error' ? 'error' : 'locked', replayId, ...(this._error ? { message: this._error } : {}) };
  }

  unlock(replayId: string): Promise<ReplayAccessResult> {
    if (!replayId.trim()) return Promise.resolve({ state: 'error', replayId, message: 'Replay ID is required' });
    const existing = this.entitlement(replayId);
    if (existing) {
      this._state = 'unlocked'; this._error = undefined;
      return Promise.resolve({ state: 'unlocked', replayId, entitlement: existing });
    }
    const running = this.inFlight.get(replayId);
    if (running) return running;

    this._state = 'checking'; this._error = undefined;
    const request = this.requestPayment(replayId);
    let tracked: Promise<ReplayAccessResult>;
    tracked = request.finally(() => {
      if (this.inFlight.get(replayId) === tracked) this.inFlight.delete(replayId);
    });
    this.inFlight.set(replayId, tracked);
    return tracked;
  }

  revoke(replayId: string): void {
    this.entitlements.delete(replayId);
    this.save();
    if (this._state === 'unlocked') this._state = 'locked';
  }

  clear(): void {
    this.entitlements.clear();
    this.save();
    this._state = 'locked'; this._error = undefined;
  }

  private async requestPayment(replayId: string): Promise<ReplayAccessResult> {
    try {
      const result = await this.gateway.purchaseReplay(replayId);
      if (result.status === 'paid') {
        const entitlement: ReplayEntitlement = {
          replayId,
          purchasedAt: result.entitlement?.purchasedAt ?? this.now(),
          ...(result.entitlement?.transactionId ? { transactionId: result.entitlement.transactionId } : {}),
          ...(result.entitlement?.expiresAt !== undefined ? { expiresAt: result.entitlement.expiresAt } : {}),
        };
        this.entitlements.set(replayId, entitlement); this.save();
        this._state = 'unlocked'; this._error = undefined;
        return { state: 'unlocked', replayId, entitlement: structuredClone(entitlement) };
      }
      this._state = result.status === 'error' || result.status === 'insufficient_balance' ? 'error' : 'locked';
      this._error = result.message;
      return {
        state: this._state,
        replayId,
        ...('authorizationUrl' in result && result.authorizationUrl ? { authorizationUrl: result.authorizationUrl } : {}),
        ...('recoveryAction' in result && result.recoveryAction ? { recoveryAction: result.recoveryAction } : {}),
        ...(result.message ? { message: result.message } : {}),
      };
    } catch (error) {
      this._state = 'error';
      this._error = error instanceof Error ? error.message : 'Replay payment failed';
      return { state: 'error', replayId, message: this._error };
    }
  }

  private load(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (!isEntitlementMap(parsed)) return;
      for (const [replayId, entitlement] of Object.entries(parsed)) {
        if (replayId === entitlement.replayId && (entitlement.expiresAt === undefined || entitlement.expiresAt > this.now())) {
          this.entitlements.set(replayId, entitlement);
        }
      }
    } catch {
      // Corrupt local state is treated as no entitlement.
    }
  }

  private save(): void {
    if (!this.storage) return;
    const values: Record<string, ReplayEntitlement> = {};
    for (const [replayId, entitlement] of this.entitlements) values[replayId] = entitlement;
    try { this.storage.setItem(STORAGE_KEY, JSON.stringify(values)); } catch {
      // Storage can be unavailable in privacy mode. The in-memory entitlement remains usable.
    }
  }
}
