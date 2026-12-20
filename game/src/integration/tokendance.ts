/**
 * TokenDance integration for MagicDuel.
 *
 * This module deliberately contains no UI and does not persist API keys. A host
 * application should keep the key in a server-side secret store or OS keychain
 * and inject it when constructing TokenDanceClient.
 */

export const TOKENDANCE_ORIGIN = 'https://tokendance.space';
export const TOKENDANCE_APP_URL = 'https://tokendance.space/apps/01MA4RT7R9JM5MT6CNVAZ7SC2Q';
export const TOKENDANCE_DEFAULT_KEY_NAME = '魔法对决';

export type RecoveryAction = 'top_up_balance' | 'reauthorize_api_key' | 'api_key_quota';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'closed' | 'refunded';

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
}

export interface TokenDanceKey {
  key: string;
}

export interface PaymentSession {
  id: string;
  amount: number;
  status: PaymentStatus;
  payment_url: string;
  alipay_url?: string;
  status_url?: string;
  expired_at: number;
  created_at: number;
}

export interface PaymentSessionResponse {
  session: PaymentSession;
}

export interface PaymentWaitOptions {
  /** Poll interval. TokenDance recommends three seconds. */
  intervalMs?: number;
  signal?: AbortSignal;
  now?: () => number;
  sleep?: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
}

export interface TokenDanceClientOptions {
  apiKey?: string;
  origin?: string;
  appUrl?: string;
  keyName?: string;
  fetchImpl?: typeof fetch;
}

export interface OAuthAuthorizationOptions {
  callbackUrl?: string;
  codeChallenge: string;
  keyName?: string;
  appUrl?: string;
  expiration?: string;
  limit?: number;
  quotaPeriod?: 'total' | 'day' | 'week' | 'month';
}

export interface OAuthExchangeOptions {
  code: string;
  codeVerifier: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ReplayCheckout {
  replayId: string;
  amount: number;
  session: PaymentSession;
  alreadyUnlocked: boolean;
}

export interface ReplayUnlockResult {
  replayId: string;
  status: PaymentStatus;
  unlocked: boolean;
  session: PaymentSession;
}

export interface TokenDanceReplayGatewayOptions extends PaymentWaitOptions {
  amount?: number;
  /** Called as soon as a payment URL exists so the host can render it. */
  onPaymentSession?: (session: PaymentSession, replayId: string) => void;
  /** URL prepared by the host after creating a PKCE pair. */
  authorizationUrl?: string | (() => string | Promise<string>);
}

export class TokenDanceApiError extends Error {
  readonly status: number;
  readonly recoveryAction: RecoveryAction | undefined;
  readonly details: unknown;

  constructor(status: number, message: string, details: unknown, recoveryAction?: RecoveryAction) {
    super(message);
    this.name = 'TokenDanceApiError';
    this.status = status;
    this.details = details;
    this.recoveryAction = recoveryAction;
  }
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  // btoa is available in browsers and modern Node. Buffer is intentionally not
  // used so this module remains usable in the Vite browser bundle.
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const cryptoObject = globalThis.crypto;
  if (!cryptoObject?.getRandomValues) throw new Error('Web Crypto is required for PKCE authorization');
  cryptoObject.getRandomValues(bytes);
  return bytes;
}

/** Create a fresh S256 PKCE verifier and challenge for one authorization attempt. */
export async function createPkcePair(): Promise<PkcePair> {
  const codeVerifier = base64Url(randomBytes(32));
  const cryptoObject = globalThis.crypto;
  if (!cryptoObject?.subtle) throw new Error('Web Crypto SubtleCrypto is required for PKCE authorization');
  const digest = await cryptoObject.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  return { codeVerifier, codeChallenge: base64Url(new Uint8Array(digest)) };
}

function encodePathPart(value: string): string {
  return encodeURIComponent(value);
}

function parseRecoveryAction(headers: Headers): RecoveryAction | undefined {
  const value = headers.get('TokenDance-Recovery-Action');
  return value === 'top_up_balance' || value === 'reauthorize_api_key' || value === 'api_key_quota' ? value : undefined;
}

function isTerminalPaymentStatus(status: PaymentStatus): boolean {
  return status === 'paid' || status === 'failed' || status === 'closed' || status === 'refunded';
}

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('The operation was aborted', 'AbortError');
}

async function defaultSleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  abortIfNeeded(signal);
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const abort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      reject(new DOMException('The operation was aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export class TokenDanceClient {
  readonly origin: string;
  readonly appUrl: string;
  readonly keyName: string;
  private apiKey: string | undefined;
  private readonly fetchImpl: typeof fetch;

  get hasApiKey(): boolean { return Boolean(this.apiKey); }

  constructor(options: TokenDanceClientOptions = {}) {
    this.origin = (options.origin ?? TOKENDANCE_ORIGIN).replace(/\/$/, '');
    this.appUrl = options.appUrl ?? TOKENDANCE_APP_URL;
    this.keyName = options.keyName ?? TOKENDANCE_DEFAULT_KEY_NAME;
    this.apiKey = options.apiKey;
    const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    if (!fetchImpl) throw new Error('A fetch implementation is required');
    this.fetchImpl = fetchImpl;
  }

  /** Keep the authorized key in the current runtime only. */
  setApiKey(apiKey: string | undefined): void {
    this.apiKey = apiKey?.trim() || undefined;
  }

  /** Build the TokenDance authorization URL. Keep the verifier in memory only. */
  authorizationUrl(options: OAuthAuthorizationOptions): string {
    const url = new URL('/auth', this.origin);
    if (options.callbackUrl) url.searchParams.set('callback_url', options.callbackUrl);
    url.searchParams.set('code_challenge', options.codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('app_url', options.appUrl ?? this.appUrl);
    url.searchParams.set('key_name', options.keyName ?? this.keyName);
    if (options.expiration) url.searchParams.set('expiration', options.expiration);
    if (options.limit !== undefined) url.searchParams.set('limit', String(options.limit));
    if (options.quotaPeriod) url.searchParams.set('quota_period', options.quotaPeriod);
    return url.toString();
  }

  async exchangeAuthorizationCode(options: OAuthExchangeOptions): Promise<TokenDanceKey> {
    const response = await this.request('/portal/api/v1/auth/keys', {
      method: 'POST',
      body: JSON.stringify({ code: options.code, code_verifier: options.codeVerifier, code_challenge_method: 'S256' }),
    }, false);
    const data = await response.json() as TokenDanceKey;
    if (!data || typeof data.key !== 'string' || data.key.length === 0) throw new Error('TokenDance authorization response did not contain a key');
    return data;
  }

  async createPaymentSession(amount: number): Promise<PaymentSession> {
    if (!Number.isInteger(amount) || amount < 1 || amount > 100_000) throw new RangeError('TokenDance payment amount must be an integer from 1 to 100000 yuan');
    const response = await this.request('/portal/api/v1/payment/sessions', {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
    const data = await response.json() as PaymentSessionResponse;
    if (!data?.session?.id || !data.session.payment_url) throw new Error('TokenDance payment response did not contain a session');
    return data.session;
  }

  async getPaymentSession(sessionId: string): Promise<PaymentSession> {
    if (!sessionId.trim()) throw new TypeError('Payment session ID is required');
    const path = sessionId.startsWith('https://') || sessionId.startsWith('http://')
      ? this.assertTrustedStatusUrl(sessionId)
      : `/portal/api/v1/payment/sessions/${encodePathPart(sessionId)}`;
    const response = await this.request(path, { method: 'GET' });
    const data = await response.json() as PaymentSessionResponse | PaymentSession;
    const session = 'session' in data ? data.session : data;
    if (!session?.id || !session.status) throw new Error('TokenDance payment status response did not contain a session');
    return session;
  }

  async waitForPayment(session: PaymentSession, options: PaymentWaitOptions = {}): Promise<PaymentSession> {
    const intervalMs = Math.max(250, options.intervalMs ?? 3_000);
    const now = options.now ?? (() => Date.now());
    const sleep = options.sleep ?? defaultSleep;
    let current = session;
    while (!isTerminalPaymentStatus(current.status)) {
      abortIfNeeded(options.signal);
      if (current.expired_at * 1000 <= now()) return { ...current, status: 'closed' };
      await sleep(intervalMs, options.signal);
      // The platform returns a complete status_url. Prefer it so a future
      // deployment can move status polling without changing the client.
      current = await this.getPaymentSession(current.status_url ?? current.id);
    }
    return current;
  }

  async getBalance(): Promise<{ balance: { credits: number; credits_used: number; balance: number } }> {
    const response = await this.request('/portal/api/v1/user/balance', { method: 'GET' });
    return await response.json() as { balance: { credits: number; credits_used: number; balance: number } };
  }

  /** Verify that the currently held key can access the TokenDance account. */
  async checkConnection(): Promise<boolean> {
    if (!this.apiKey) return false;
    try {
      await this.getBalance();
      return true;
    } catch (error) {
      if (error instanceof TokenDanceApiError && (error.status === 401 || error.status === 403)) return false;
      throw error;
    }
  }

  /** OpenAI-compatible Chat Completions request with fixed app attribution. */
  async createChatCompletion(model: string, messages: ChatMessage[]): Promise<string> {
    if (!model.trim()) throw new TypeError('A TokenDance model ID is required');
    if (messages.length === 0) throw new TypeError('At least one chat message is required');
    const response = await this.request('/gateway/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify({ model, messages, stream: false }),
    });
    const data = await response.json() as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim().length === 0) throw new Error('TokenDance returned an empty chat completion');
    return content.trim();
  }

  /** Return the platform's recovery hint from a failed response. */
  recoveryAction(response: Response): RecoveryAction | undefined {
    return parseRecoveryAction(response.headers);
  }

  private async request(path: string, init: RequestInit, requiresKey = true): Promise<Response> {
    if (requiresKey && !this.apiKey) throw new Error('A TokenDance API key is required for this operation');
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    // The TokenDance browser CORS policy exposes X-App-URL on the model
    // gateway. OAuth and portal endpoints use the OAuth app_url attribution
    // and allow only their documented authorization/content headers.
    if (path.startsWith('/gateway/v1/')) headers.set('X-App-URL', this.appUrl);
    if (init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (requiresKey) headers.set('Authorization', `Bearer ${this.apiKey}`);
    const response = await this.fetchImpl(new URL(path, this.origin), { ...init, headers });
    if (response.ok) return response;
    let details: unknown;
    try { details = await response.clone().json(); } catch { details = await response.clone().text().catch(() => undefined); }
    const message = typeof details === 'object' && details && 'error' in details && typeof details.error === 'object' && details.error && 'message' in details.error
      ? String(details.error.message)
      : `TokenDance request failed (HTTP ${response.status})`;
    throw new TokenDanceApiError(response.status, message, details, parseRecoveryAction(response.headers));
  }

  private assertTrustedStatusUrl(value: string): string {
    const url = new URL(value);
    const expected = new URL(this.origin);
    if (url.origin !== expected.origin || url.protocol !== expected.protocol) {
      throw new Error('TokenDance status URL must use the configured TokenDance origin');
    }
    return url.toString();
  }
}

/** True when TokenDance explicitly says the account balance needs a top-up. */
export function isRechargeFailure(error: unknown): error is TokenDanceApiError {
  return error instanceof TokenDanceApiError && error.recoveryAction === 'top_up_balance';
}

/**
 * In-memory replay entitlement gate. It intentionally does not write to
 * localStorage, because payment entitlements should be confirmed by a trusted
 * server for production deployments.
 */
export class ReplayPaymentGate {
  private readonly unlocked = new Set<string>();

  constructor(private readonly client: TokenDanceClient, readonly amount = 1) {
    if (!Number.isInteger(amount) || amount < 1 || amount > 100_000) throw new RangeError('Replay price must be an integer from 1 to 100000 yuan');
  }

  canView(replayId: string): boolean {
    return this.unlocked.has(replayId);
  }

  async beginCheckout(replayId: string): Promise<ReplayCheckout> {
    if (!replayId.trim()) throw new TypeError('Replay ID is required');
    if (this.canView(replayId)) {
      return { replayId, amount: this.amount, alreadyUnlocked: true, session: { id: '', amount: this.amount, status: 'paid', payment_url: '', expired_at: 0, created_at: 0 } };
    }
    return { replayId, amount: this.amount, alreadyUnlocked: false, session: await this.client.createPaymentSession(this.amount) };
  }

  async waitForUnlock(replayId: string, session: PaymentSession, options?: PaymentWaitOptions): Promise<ReplayUnlockResult> {
    if (this.canView(replayId)) return { replayId, status: 'paid', unlocked: true, session };
    const result = await this.client.waitForPayment(session, options);
    const unlocked = result.status === 'paid';
    if (unlocked) this.unlocked.add(replayId);
    return { replayId, status: result.status, unlocked, session: result };
  }
}

/** Adapter for the replay access controller's provider-neutral gateway. */
export class TokenDanceReplayGateway {
  private readonly amount: number;
  private readonly waitOptions: PaymentWaitOptions;
  private readonly onPaymentSession: ((session: PaymentSession, replayId: string) => void) | undefined;
  private readonly authorizationUrl: string | (() => string | Promise<string>) | undefined;

  constructor(private readonly client: TokenDanceClient, options: TokenDanceReplayGatewayOptions = {}) {
    this.amount = options.amount ?? 1;
    if (!Number.isInteger(this.amount) || this.amount < 1 || this.amount > 100_000) throw new RangeError('Replay price must be an integer from 1 to 100000 yuan');
    this.waitOptions = options;
    this.onPaymentSession = options.onPaymentSession;
    this.authorizationUrl = options.authorizationUrl;
  }

  private async resolveAuthorizationUrl(): Promise<string | undefined> {
    return typeof this.authorizationUrl === 'function' ? await this.authorizationUrl() : this.authorizationUrl;
  }

  async purchaseReplay(replayId: string): Promise<import('../replay/access.js').ReplayPaymentResult> {
    if (!replayId.trim()) return { status: 'error', message: 'Replay ID is required' };
    if (!this.client.hasApiKey) {
      const authorizationUrl = await this.resolveAuthorizationUrl();
      return { status: 'requires_authorization', ...(authorizationUrl ? { authorizationUrl } : {}), message: 'TokenDance authorization is required before payment' };
    }
    try {
      const session = await this.client.createPaymentSession(this.amount);
      this.onPaymentSession?.(session, replayId);
      const settled = await this.client.waitForPayment(session, this.waitOptions);
      if (settled.status === 'paid') {
        return { status: 'paid', entitlement: { replayId, transactionId: settled.id, purchasedAt: Date.now() } };
      }
      return { status: 'error', message: `Payment ${settled.status}` };
    } catch (error) {
      if (error instanceof TokenDanceApiError) {
        if (error.recoveryAction === 'reauthorize_api_key') {
          const authorizationUrl = await this.resolveAuthorizationUrl();
          return { status: 'requires_authorization', ...(authorizationUrl ? { authorizationUrl } : {}), message: error.message };
        }
        if (error.recoveryAction === 'top_up_balance' || error.recoveryAction === 'api_key_quota') return { status: 'insufficient_balance', recoveryAction: error.recoveryAction, message: error.message };
        return { status: 'error', ...(error.recoveryAction ? { recoveryAction: error.recoveryAction } : {}), message: error.message };
      }
      return { status: 'error', message: error instanceof Error ? error.message : 'Replay payment failed' };
    }
  }
}
