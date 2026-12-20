/** TokenDance API client for the MagicDuel browser integration. */

export const TOKENDANCE_ORIGIN = 'https://tokendance.space';
export const TOKENDANCE_APP_URL = 'https://tokendance.space/apps/01MA4RT7R9JM5MT6CNVAZ7SC2Q';
export const TOKENDANCE_DEFAULT_KEY_NAME = '魔法对决';

export type RecoveryAction = 'top_up_balance' | 'reauthorize_api_key' | 'api_key_quota';

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
}

export interface TokenDanceKey {
  key: string;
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

function parseRecoveryAction(headers: Headers): RecoveryAction | undefined {
  const value = headers.get('TokenDance-Recovery-Action');
  return value === 'top_up_balance' || value === 'reauthorize_api_key' || value === 'api_key_quota' ? value : undefined;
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

  async getBalance(): Promise<{ balance: { credits: number; credits_used: number; balance: number } }> {
    const response = await this.request('/portal/api/v1/user/balance', { method: 'GET' });
    const data = await response.json() as { balance?: { credits?: unknown; credits_used?: unknown; balance?: unknown } };
    const balance = data?.balance;
    if (!balance || typeof balance.credits !== 'number' || typeof balance.credits_used !== 'number' || typeof balance.balance !== 'number') {
      throw new Error('TokenDance balance response did not contain numeric balance fields');
    }
    return data as { balance: { credits: number; credits_used: number; balance: number } };
  }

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

  async createChatCompletion(model: string, messages: ChatMessage[]): Promise<string> {
    if (!model.trim()) throw new TypeError('A TokenDance model ID is required');
    if (messages.length === 0) throw new TypeError('At least one chat message is required');
    const response = await this.request('/gateway/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify({ model, messages, stream: false }),
    });
    const data = await response.json() as { choices?: { message?: { content?: unknown } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.trim().length === 0) throw new Error('TokenDance returned an empty chat completion');
    return content.trim();
  }

  recoveryAction(response: Response): RecoveryAction | undefined {
    return parseRecoveryAction(response.headers);
  }

  private async request(path: string, init: RequestInit, requiresKey = true): Promise<Response> {
    if (requiresKey && !this.apiKey) throw new Error('A TokenDance API key is required for this operation');
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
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
}

/** True when TokenDance explicitly says the account balance needs a top-up. */
export function isRechargeFailure(error: unknown): error is TokenDanceApiError {
  return error instanceof TokenDanceApiError && error.recoveryAction === 'top_up_balance';
}
