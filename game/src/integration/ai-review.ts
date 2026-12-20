import {
  createPkcePair,
  isRechargeFailure,
  TokenDanceApiError,
  TokenDanceClient,
  type ChatMessage,
  type PaymentSession,
} from './tokendance.js';

export type AiReviewResult =
  | { status: 'success'; text: string }
  | { status: 'authorization_required'; message: string }
  | { status: 'recharge_required'; message: string }
  | { status: 'pending_payment'; message: string }
  | { status: 'error'; message: string };

const MODEL_ID = 'deepseek-flash-latest';
const CALLBACK_PAGE = '/token-callback.html';
const AUTH_TIMEOUT_MS = 5 * 60_000;

export function buildReviewMessages(snapshot: unknown, eventLog: string[]): ChatMessage[] {
  const serializedSnapshot = JSON.stringify(snapshot);
  const boundedEvents = eventLog.slice(-140);
  return [
    {
      role: 'system',
      content: '你是《魔法对决》的赛事解说员。只根据提供的权威比赛快照和事件记录生成中文赛后复盘。简明说明胜负原因、关键转折、双方表现和一条可执行建议。不要臆造未提供的动作、伤害或规则。控制在 250 字以内。',
    },
    {
      role: 'user',
      content: JSON.stringify({ snapshot: JSON.parse(serializedSnapshot), eventLog: boundedEvents }),
    },
  ];
}

export class TokenDanceAiReview {
  private pendingMessages: ChatMessage[] | undefined;
  private rechargeSession: PaymentSession | undefined;
  private authorizationPromise: Promise<void> | undefined;

  constructor(readonly client = new TokenDanceClient()) {}

  async checkConnection(): Promise<boolean> {
    return this.client.checkConnection();
  }

  async connect(popup: Window | null): Promise<boolean> {
    if (await this.client.checkConnection()) {
      popup?.close();
      return true;
    }
    if (!popup || popup.closed) throw new Error('浏览器没有打开 TokenDance 授权窗口，请允许弹窗后重试。');
    await this.authorize(popup);
    return true;
  }

  async generate(messages: ChatMessage[], popup: Window | null): Promise<AiReviewResult> {
    this.pendingMessages = structuredClone(messages);
    try {
      if (!await this.client.checkConnection()) {
        if (!popup || popup.closed) return { status: 'authorization_required', message: '请连接 TokenDance 后继续生成复盘。' };
        await this.authorize(popup);
      } else {
        popup?.close();
      }
      return await this.submitPendingRequest();
    } catch (error) {
      if (error instanceof TokenDanceApiError && error.recoveryAction === 'reauthorize_api_key') {
        this.client.setApiKey(undefined);
        return { status: 'authorization_required', message: error.message };
      }
      return { status: 'error', message: error instanceof Error ? error.message : 'TokenDance 请求失败。' };
    }
  }

  hasPendingRequest(): boolean { return this.pendingMessages !== undefined; }
  get currentRechargeSession(): PaymentSession | undefined { return this.rechargeSession; }

  async createRechargeSession(amount: number): Promise<PaymentSession> {
    if (!this.pendingMessages) throw new Error('当前没有等待重试的 AI 请求。');
    this.rechargeSession = await this.client.createPaymentSession(amount);
    return this.rechargeSession;
  }

  async checkRechargeStatus(): Promise<PaymentSession> {
    if (!this.rechargeSession) throw new Error('请先创建充值会话。');
    this.rechargeSession = await this.client.getPaymentSession(this.rechargeSession.status_url ?? this.rechargeSession.id);
    return this.rechargeSession;
  }

  async continueAfterRecharge(): Promise<AiReviewResult> {
    if (!this.pendingMessages) return { status: 'error', message: '没有可继续的原始请求。请重新生成赛后复盘。' };
    try {
      const session = await this.checkRechargeStatus();
      if (session.status !== 'paid') return { status: 'pending_payment', message: `充值状态：${session.status}。到账后再点击继续。` };
      this.rechargeSession = undefined;
      return await this.submitPendingRequest();
    } catch (error) {
      if (isRechargeFailure(error)) return { status: 'recharge_required', message: error.message };
      return { status: 'error', message: error instanceof Error ? error.message : '检查充值状态失败。' };
    }
  }

  async retryPendingRequest(): Promise<AiReviewResult> {
    return this.submitPendingRequest();
  }

  private async submitPendingRequest(): Promise<AiReviewResult> {
    if (!this.pendingMessages) return { status: 'error', message: '没有可提交的复盘请求。' };
    try {
      const text = await this.client.createChatCompletion(MODEL_ID, this.pendingMessages);
      this.pendingMessages = undefined;
      this.rechargeSession = undefined;
      return { status: 'success', text };
    } catch (error) {
      if (isRechargeFailure(error)) return { status: 'recharge_required', message: error.message };
      if (error instanceof TokenDanceApiError && error.recoveryAction === 'reauthorize_api_key') {
        this.client.setApiKey(undefined);
        return { status: 'authorization_required', message: error.message };
      }
      return { status: 'error', message: error instanceof Error ? error.message : 'AI 复盘请求失败。' };
    }
  }

  private async authorize(popup: Window): Promise<void> {
    if (this.authorizationPromise) return this.authorizationPromise;
    const operation = this.exchangeFromPopup(popup);
    this.authorizationPromise = operation;
    try { await operation; } finally { this.authorizationPromise = undefined; }
  }

  private async exchangeFromPopup(popup: Window): Promise<void> {
    const pair = await createPkcePair();
    const callbackUrl = new URL(CALLBACK_PAGE, window.location.origin).toString();
    const authorizationUrl = this.client.authorizationUrl({ codeChallenge: pair.codeChallenge, callbackUrl });
    const code = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        window.removeEventListener('message', onMessage);
        window.clearInterval(closeWatcher);
        window.clearTimeout(timeout);
      };
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        cleanup();
        callback();
      };
      const onMessage = (event: MessageEvent<unknown>) => {
        if (event.origin !== window.location.origin || event.source !== popup) return;
        if (!event.data || typeof event.data !== 'object' || !('source' in event.data) || event.data.source !== 'magicduel-tokendance-callback') return;
        const data = event.data as { code?: unknown; error?: unknown };
        if (typeof data.code === 'string' && data.code) finish(() => resolve(data.code as string));
        else finish(() => reject(new Error(data.error === 'access_denied' ? '你取消了 TokenDance 授权。' : 'TokenDance 没有返回授权码。')));
      };
      window.addEventListener('message', onMessage);
      const closeWatcher = window.setInterval(() => {
        if (popup.closed) finish(() => reject(new Error('TokenDance 授权窗口已关闭。')));
      }, 500);
      const timeout = window.setTimeout(() => finish(() => reject(new Error('TokenDance 授权超时，请重新连接。'))), AUTH_TIMEOUT_MS);
      popup.location.href = authorizationUrl;
    });
    const response = await this.client.exchangeAuthorizationCode({ code, codeVerifier: pair.codeVerifier });
    this.client.setApiKey(response.key);
    if (!await this.client.checkConnection()) {
      this.client.setApiKey(undefined);
      throw new Error('TokenDance Key 已换取，但连接检查失败。请重新授权。');
    }
  }
}

/** Shared runtime client for AI review and replay checkout. Keys remain in memory. */
export const tokenDanceClient = new TokenDanceClient();
export const tokenDanceAssistant = new TokenDanceAiReview(tokenDanceClient);
