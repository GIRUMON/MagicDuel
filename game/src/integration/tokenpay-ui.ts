import QRCode from 'qrcode';
import { ReplayAccessController } from '../replay/access.js';
import { TokenDanceReplayGateway } from './tokendance.js';
import { buildReviewMessages, tokenDanceAssistant as assistant, tokenDanceClient, type AiReviewResult } from './ai-review.js';
import './tokenpay-ui.css';

interface MatchSnapshot {
  matchId: string;
  mode: string;
  timeMs: number;
  phase: string;
  winner: string | null;
  stormStage: number;
  players: Record<string, { hp: number; maxHp: number; mp: number; stats: Record<string, number> }>;
}
const eventLog: string[] = [];
let activeMatchId = '';
let rechargePollTimer = 0;
let connected = false;

interface MatchReplayApi {
  getMatchReplay?: () => unknown;
  playMatchReplay?: () => boolean | Promise<boolean>;
  authorizeMatchReplay?: (matchId: string) => boolean;
}
function replayApi(): MatchReplayApi {
  return (window as Window & { __MAGICDUEL__?: MatchReplayApi }).__MAGICDUEL__ ?? {};
}

const replayAccess = new ReplayAccessController(new TokenDanceReplayGateway(tokenDanceClient, {
  amount: 1,
  onPaymentSession: (session, replayId) => {
    if (replayId !== activeMatchId) return;
    const panel = document.querySelector<HTMLElement>('.td-panel');
    const qr = panel?.querySelector<HTMLImageElement>('.td-replay-qr');
    const payment = panel?.querySelector<HTMLElement>('.td-replay-payment');
    const link = panel?.querySelector<HTMLAnchorElement>('.td-replay-alipay');
    const status = panel?.querySelector<HTMLElement>('.td-replay-status');
    if (qr && payment && status) {
      void QRCode.toDataURL(session.payment_url, { width: 180, margin: 2, errorCorrectionLevel: 'M' }).then((data) => { qr.src = data; });
      payment.hidden = false;
      if (link && session.alipay_url) { link.href = session.alipay_url; link.hidden = false; }
      status.textContent = `回放费用 ¥1 · 请扫码支付，支付成功后自动解锁`;
    }
  },
}));

function popupForAuthorization(): Window | null {
  return window.open('about:blank', 'magicduel-tokendance-auth', 'popup,width=560,height=760');
}

function currentSnapshot(): MatchSnapshot | null {
  const api = (window as Window & { __MAGICDUEL__?: { snapshot: () => unknown } }).__MAGICDUEL__;
  return (api?.snapshot() as MatchSnapshot | null | undefined) ?? null;
}

function ensureMatchBoundary(): MatchSnapshot | null {
  const snapshot = currentSnapshot();
  if (snapshot && snapshot.matchId !== activeMatchId) {
    activeMatchId = snapshot.matchId;
    eventLog.length = 0;
  }
  return snapshot;
}

function captureAddedEventRows(records: MutationRecord[]): void {
  for (const record of records) {
    if (!(record.target instanceof Element) || !record.target.closest('#event-feed')) continue;
    for (const node of [...record.addedNodes]) {
      if (!(node instanceof HTMLElement)) continue;
      const text = node.textContent?.trim();
      if (text && eventLog.at(-1) !== text) eventLog.push(text);
    }
  }
  if (eventLog.length > 500) eventLog.splice(0, eventLog.length - 500);
}

function statusNode(card: HTMLElement): HTMLElement {
  let status = card.querySelector<HTMLElement>('.td-status');
  if (!status) {
    status = document.createElement('p');
    status.className = 'td-status';
    status.setAttribute('aria-live', 'polite');
    card.append(status);
  }
  return status;
}

function ensurePanel(): void {
  const result = document.querySelector<HTMLElement>('#result');
  const card = result?.querySelector<HTMLElement>('.result-card');
  if (!result || !card || card.querySelector('.td-panel')) return;

  const panel = document.createElement('section');
  panel.className = 'td-panel';
  panel.innerHTML = `<header><div><small>TOKENDANCE AI</small><h3>AI 对局复盘</h3></div><span class="td-connection">检查连接中</span></header>
    <div class="td-actions"><button type="button" class="td-connect">连接 TokenDance</button><button type="button" class="td-generate primary">生成 AI 复盘</button></div>
    <div class="td-content" hidden></div>
    <div class="td-recharge" hidden><p class="td-recharge-message">余额不足。充值到账后可以继续原请求。</p>
      <label>充值金额 <select class="td-amount"><option value="1">1 元</option><option value="5">5 元</option><option value="10" selected>10 元</option><option value="20">20 元</option></select></label>
      <button type="button" class="td-create-recharge primary">创建充值会话</button>
      <div class="td-payment" hidden><img class="td-qr" alt="TokenDance 充值二维码"><a class="td-alipay" target="_blank" rel="noopener" hidden>打开支付宝支付</a><small class="td-payment-state">等待扫码支付</small><button type="button" class="td-continue">已充值，继续</button></div>
    </div>
    <section class="td-replay"><div class="td-replay-heading"><b>本场比赛回放</b><small>¥1 / 场</small></div><p>支付后解锁本场完整回放，回放期间同步播放魔咒音效与解说。</p><button type="button" class="td-replay-unlock primary">支付并解锁回放</button><button type="button" class="td-replay-play" disabled>播放本场回放</button><div class="td-replay-payment" hidden><img class="td-replay-qr" alt="TokenDance 回放支付二维码"><a class="td-replay-alipay" target="_blank" rel="noopener" hidden>打开支付宝支付</a></div><p class="td-replay-status" aria-live="polite"></p></section>`;
  const actions = card.querySelector('.result-actions');
  if (actions) card.insertBefore(panel, actions);
  else card.append(panel);

  const status = statusNode(card);
  const connectionLabel = panel.querySelector<HTMLElement>('.td-connection')!;
  const connectButton = panel.querySelector<HTMLButtonElement>('.td-connect')!;
  const generateButton = panel.querySelector<HTMLButtonElement>('.td-generate')!;
  const content = panel.querySelector<HTMLElement>('.td-content')!;
  const recharge = panel.querySelector<HTMLElement>('.td-recharge')!;
  const rechargeMessage = panel.querySelector<HTMLElement>('.td-recharge-message')!;
  const payment = panel.querySelector<HTMLElement>('.td-payment')!;
  const paymentState = panel.querySelector<HTMLElement>('.td-payment-state')!;
  const qr = panel.querySelector<HTMLImageElement>('.td-qr')!;
  const alipay = panel.querySelector<HTMLAnchorElement>('.td-alipay')!;
  const replayUnlock = panel.querySelector<HTMLButtonElement>('.td-replay-unlock')!;
  const replayPlay = panel.querySelector<HTMLButtonElement>('.td-replay-play')!;
  const replayStatus = panel.querySelector<HTMLElement>('.td-replay-status')!;

  const syncReplayState = () => {
    const snapshot = ensureMatchBoundary();
    if (!snapshot) return;
    const result = replayAccess.inspect(snapshot.matchId);
    replayPlay.disabled = result.state !== 'unlocked' || typeof replayApi().playMatchReplay !== 'function';
    if (result.state === 'unlocked') {
      replayApi().authorizeMatchReplay?.(snapshot.matchId);
      replayStatus.textContent = replayPlay.disabled ? '已解锁，当前回放播放接口尚未就绪。' : '回放已解锁，可以播放。';
    }
  };
  replayPlay.addEventListener('click', async () => {
    const play = replayApi().playMatchReplay;
    if (!play || !replayAccess.hasAccess(activeMatchId)) return;
    replayPlay.disabled = true;
    try {
      const started = await play();
      replayStatus.textContent = started ? '正在播放本场回放。按空格可暂停。' : '回放当前不可用，请重开结算页面后再试。';
    } catch (error) {
      replayStatus.textContent = error instanceof Error ? error.message : '无法开始回放。';
    } finally { syncReplayState(); }
  });
  replayUnlock.addEventListener('click', async () => {
    const snapshot = ensureMatchBoundary();
    if (!snapshot) { replayStatus.textContent = '读取不到本场比赛，请返回结算页面。'; return; }
    if (typeof replayApi().getMatchReplay !== 'function' || typeof replayApi().playMatchReplay !== 'function') {
      replayStatus.textContent = '本场回放尚未准备好。'; return;
    }
    const popup = popupForAuthorization();
    replayUnlock.disabled = true;
    try {
      if (!tokenDanceClient.hasApiKey) {
        replayStatus.textContent = '请在弹出的窗口授权 TokenDance。';
        await assistant.connect(popup);
      } else popup?.close();
      replayStatus.textContent = '正在创建支付订单并等待支付……';
      const result = await replayAccess.unlock(snapshot.matchId);
      if (result.state === 'unlocked') {
        replayApi().authorizeMatchReplay?.(snapshot.matchId);
        replayStatus.textContent = '支付成功，回放已解锁。';
        replayPlay.disabled = false;
      } else {
        replayStatus.textContent = result.message ?? result.recoveryAction ?? '支付未完成。';
      }
    } catch (error) {
      replayStatus.textContent = error instanceof Error ? error.message : 'TokenDance 支付失败。';
    } finally { replayUnlock.disabled = false; syncReplayState(); }
  });

  const refreshConnection = async () => {
    connectionLabel.textContent = '检查连接中';
    try {
      connected = await assistant.checkConnection();
      connectionLabel.textContent = connected ? 'TokenDance 已连接' : '尚未连接';
    } catch (error) {
      connectionLabel.textContent = '连接检查失败';
      status.textContent = error instanceof Error ? error.message : '无法检查 TokenDance 连接。';
    }
  };
  syncReplayState();

  const showResult = (result: AiReviewResult) => {
    if (result.status === 'success') {
      content.hidden = false;
      content.textContent = result.text;
      recharge.hidden = true;
      status.textContent = '复盘已生成。';
      window.clearInterval(rechargePollTimer);
      void refreshConnection();
      return;
    }
    status.textContent = result.message;
    if (result.status === 'recharge_required') {
      recharge.hidden = false;
      rechargeMessage.textContent = `${result.message} 请选择充值金额，到账后可继续刚才的复盘请求。`;
    }
    if (result.status === 'pending_payment') status.textContent = `${result.message} 页面会定时检查到账状态。`;
    if (result.status === 'authorization_required') connectionLabel.textContent = '需要重新授权';
  };

  connectButton.addEventListener('click', () => {
    const hadPendingRequest = assistant.hasPendingRequest();
    const popup = popupForAuthorization();
    status.textContent = '正在检查 TokenDance 连接…';
    void assistant.connect(popup).then(() => {
      connected = true;
      connectionLabel.textContent = 'TokenDance 已连接';
      if (hadPendingRequest && assistant.hasPendingRequest()) {
        status.textContent = '连接成功，正在继续刚才的复盘请求…';
        return assistant.retryPendingRequest().then(showResult);
      }
      status.textContent = '连接成功。';
    }).catch((error: unknown) => {
      connectionLabel.textContent = '尚未连接';
      status.textContent = error instanceof Error ? error.message : '连接失败。';
    });
  });

  generateButton.addEventListener('click', () => {
    const snapshot = ensureMatchBoundary();
    if (!snapshot) { status.textContent = '读取不到本场比赛结果，请重新打开结算页。'; return; }
    const popup = popupForAuthorization();
    const messages = buildReviewMessages(snapshot, eventLog);
    generateButton.disabled = true;
    status.textContent = '正在检查连接并生成 AI 复盘…';
    void assistant.generate(messages, popup).then(showResult).finally(() => { generateButton.disabled = false; });
  });

  panel.querySelector<HTMLButtonElement>('.td-create-recharge')!.addEventListener('click', async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      const amount = Number(panel.querySelector<HTMLSelectElement>('.td-amount')!.value);
      const session = await assistant.createRechargeSession(amount);
      qr.src = await QRCode.toDataURL(session.payment_url, { width: 220, margin: 2, errorCorrectionLevel: 'M' });
      qr.alt = `TokenDance ${amount} 元充值二维码`;
      payment.hidden = false;
      if (session.alipay_url) {
        alipay.href = session.alipay_url;
        alipay.hidden = false;
      }
      paymentState.textContent = `充值会话 ${session.id} · 请扫码支付 ${amount} 元`;
      status.textContent = '充值会话已创建。支付成功后点击“已充值，继续”。';
      window.clearInterval(rechargePollTimer);
      rechargePollTimer = window.setInterval(() => {
        void assistant.checkRechargeStatus().then((latest) => {
          paymentState.textContent = latest.status === 'paid' ? '充值已到账，可以继续原请求。' : `充值状态：${latest.status} · 支付完成后点击继续`;
        }).catch((error: unknown) => { paymentState.textContent = error instanceof Error ? error.message : '检查充值状态失败'; });
      }, 3_000);
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : '无法创建充值会话。';
    } finally { button.disabled = false; }
  });

  panel.querySelector<HTMLButtonElement>('.td-continue')!.addEventListener('click', async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    paymentState.textContent = '正在核实到账状态…';
    try {
      const result = await assistant.continueAfterRecharge();
      showResult(result);
      if (result.status === 'pending_payment') {
        const latest = assistant.currentRechargeSession;
        paymentState.textContent = latest ? `充值状态：${latest.status} · 到账后再试` : result.message;
      }
    } finally { button.disabled = false; }
  });

  void refreshConnection();
}

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  const observer = new MutationObserver((records) => { captureAddedEventRows(records); ensureMatchBoundary(); ensurePanel(); });
  observer.observe(root, { childList: true, subtree: true });
  ensurePanel();
}
