import { ReplayAccessController } from '../replay/access.js';
import { buildReviewMessages, tokenDanceAssistant as assistant, type AiReviewResult } from './ai-review.js';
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

interface MatchReplayApi {
  getMatchReplay?: () => unknown;
  playMatchReplay?: () => boolean | Promise<boolean>;
  authorizeMatchReplay?: (matchId: string) => boolean;
}

const TOKENDANCE_BALANCE_URL = 'https://tokendance.space/balance';
const SIMULATE_INSUFFICIENT_BALANCE = new URLSearchParams(window.location.search).get('tokenpay-demo') === 'insufficient';
const eventLog: string[] = [];
const replayAccess = new ReplayAccessController();
let activeMatchId = '';
let connected = false;

function replayApi(): MatchReplayApi {
  return (window as Window & { __MAGICDUEL__?: MatchReplayApi }).__MAGICDUEL__ ?? {};
}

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
    replayAccess.clear();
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

function updateSetupConnection(status: HTMLElement, button: HTMLButtonElement): void {
  status.textContent = connected ? 'TokenDance 已连接' : '尚未连接';
  button.textContent = connected ? '重新授权 TokenDance' : '连接 TokenDance';
}

function ensureSetupConnectionPanel(): void {
  const startBar = document.querySelector<HTMLElement>('.start-bar');
  if (!startBar || document.querySelector('.td-setup')) return;

  const panel = document.createElement('section');
  panel.className = 'td-setup';
  panel.setAttribute('aria-label', 'TokenDance 连接');
  panel.innerHTML = `<div><b>TokenDance 账户</b><p>开局前连接一次，赛后复盘会从账户余额扣除模型费用。</p></div>
    <div class="td-setup-actions"><span class="td-setup-status" aria-live="polite">正在检查连接</span><button type="button" class="td-setup-connect">连接 TokenDance</button></div>`;
  startBar.insertAdjacentElement('beforebegin', panel);

  const status = panel.querySelector<HTMLElement>('.td-setup-status')!;
  const button = panel.querySelector<HTMLButtonElement>('.td-setup-connect')!;
  if (SIMULATE_INSUFFICIENT_BALANCE) {
    status.textContent = '余额不足流程演示，不会连接或扣款';
    button.hidden = true;
    return;
  }
  button.addEventListener('click', () => {
    const forceAuthorization = connected;
    const popup = popupForAuthorization();
    button.disabled = true;
    status.textContent = forceAuthorization ? '正在重新授权 TokenDance…' : '正在连接 TokenDance…';
    void assistant.connect(popup, forceAuthorization).then(() => {
      connected = true;
      status.textContent = 'TokenDance 已连接，可开始决斗';
      button.textContent = '重新授权 TokenDance';
    }).catch((error: unknown) => {
      status.textContent = error instanceof Error ? error.message : 'TokenDance 连接失败。';
    }).finally(() => { button.disabled = false; });
  });

  void assistant.checkConnection().then((isConnected) => {
    connected = isConnected;
    updateSetupConnection(status, button);
  }).catch((error: unknown) => {
    status.textContent = error instanceof Error ? error.message : '无法检查 TokenDance 连接。';
  });
}

function ensurePanel(): void {
  const result = document.querySelector<HTMLElement>('#result');
  const card = result?.querySelector<HTMLElement>('.result-card');
  if (!result || !card || card.querySelector('.td-panel')) return;

  const panel = document.createElement('section');
  panel.className = 'td-panel';
  panel.innerHTML = `<header><div><small>TOKENDANCE AI</small><h3>AI 对局复盘</h3></div><span class="td-connection">检查连接中</span></header>
    <p class="td-pricing-note">本次使用 MoonshotAI Kimi K3.1 Pro，按 TokenDance 平台价格从账户余额扣费。复盘成功后开放本场比赛回放。</p>
    <p class="td-demo-note" hidden>余额不足演示模式。不会连接 TokenDance、发起模型请求或扣款。</p>
    <div class="td-actions"><button type="button" class="td-generate primary">生成 AI 复盘并解锁回放</button></div>
    <div class="td-content" hidden></div>
    <section class="td-recharge" hidden><p class="td-recharge-message">TokenDance 余额不足。请充值后继续。</p>
      <div class="td-recharge-actions"><a class="td-balance-link" href="${TOKENDANCE_BALANCE_URL}" target="_blank" rel="noopener">打开 TokenDance 余额页</a><button type="button" class="td-continue">已充值，继续</button></div>
    </section>
    <section class="td-replay"><div class="td-replay-heading"><b>本场比赛回放</b><small>生成复盘后开放</small></div>
      <p>播放本场已记录的比赛过程，并同步播放魔咒音效与解说。</p>
      <button type="button" class="td-replay-play" disabled>播放本场回放</button>
      <p class="td-replay-status" aria-live="polite">生成复盘成功后即可播放。</p>
    </section>
    <div class="td-auth-help" hidden><p>TokenDance Key 需要重新授权。请返回配置页连接或更换 Key。</p><button type="button" class="td-return-setup">返回配置页</button></div>`;
  const actions = card.querySelector('.result-actions');
  if (actions) card.insertBefore(panel, actions);
  else card.append(panel);

  const status = statusNode(card);
  const connectionLabel = panel.querySelector<HTMLElement>('.td-connection')!;
  const generateButton = panel.querySelector<HTMLButtonElement>('.td-generate')!;
  const demoNote = panel.querySelector<HTMLElement>('.td-demo-note')!;
  const balanceLink = panel.querySelector<HTMLAnchorElement>('.td-balance-link')!;
  const content = panel.querySelector<HTMLElement>('.td-content')!;
  const recharge = panel.querySelector<HTMLElement>('.td-recharge')!;
  const rechargeMessage = panel.querySelector<HTMLElement>('.td-recharge-message')!;
  const continueButton = panel.querySelector<HTMLButtonElement>('.td-continue')!;
  const replayPlay = panel.querySelector<HTMLButtonElement>('.td-replay-play')!;
  const replayStatus = panel.querySelector<HTMLElement>('.td-replay-status')!;
  const authHelp = panel.querySelector<HTMLElement>('.td-auth-help')!;

  if (SIMULATE_INSUFFICIENT_BALANCE) {
    panel.classList.add('td-demo-mode');
    demoNote.hidden = false;
    connectionLabel.textContent = '本地演示';
    generateButton.textContent = '模拟余额不足，查看充值提示';
    continueButton.textContent = '模拟充值到账，继续';
    balanceLink.hidden = true;
  }

  const syncReplayState = () => {
    const snapshot = ensureMatchBoundary();
    if (!snapshot) return;
    const hasReplay = typeof replayApi().getMatchReplay === 'function' && typeof replayApi().playMatchReplay === 'function';
    const unlocked = replayAccess.hasAccess(snapshot.matchId);
    replayPlay.disabled = !unlocked || !hasReplay;
    if (unlocked) {
      replayApi().authorizeMatchReplay?.(snapshot.matchId);
      replayStatus.textContent = hasReplay ? '回放已解锁，可以播放。' : '已解锁，当前回放播放接口尚未就绪。';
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
    } finally {
      replayPlay.disabled = !replayAccess.hasAccess(activeMatchId) || typeof replayApi().playMatchReplay !== 'function';
    }
  });

  const refreshConnection = async () => {
    if (SIMULATE_INSUFFICIENT_BALANCE) {
      connectionLabel.textContent = '本地演示';
      return;
    }
    connectionLabel.textContent = '检查连接中';
    try {
      connected = await assistant.checkConnection();
      connectionLabel.textContent = connected ? 'TokenDance 已连接' : '未连接';
    } catch (error) {
      connectionLabel.textContent = '连接检查失败';
      status.textContent = error instanceof Error ? error.message : '无法检查 TokenDance 连接。';
    }
  };

  const showResult = (reviewResult: AiReviewResult) => {
    if (reviewResult.status === 'success') {
      content.hidden = false;
      content.textContent = reviewResult.text;
      recharge.hidden = true;
      authHelp.hidden = true;
      generateButton.hidden = true;
      if (activeMatchId) replayAccess.grant(activeMatchId);
      syncReplayState();
      status.textContent = SIMULATE_INSUFFICIENT_BALANCE
        ? '模拟充值到账，已续跑复盘并解锁本场回放。'
        : '复盘成功，TokenDance 已按平台模型价格计费，本场回放已解锁。';
      return;
    }

    status.textContent = reviewResult.message;
    if (reviewResult.status === 'recharge_required') {
      recharge.hidden = false;
      generateButton.hidden = true;
      rechargeMessage.textContent = SIMULATE_INSUFFICIENT_BALANCE
        ? '模拟 TokenDance 返回余额不足。点击“模拟充值到账，继续”可查看续跑后的解锁状态。'
        : `${reviewResult.message} 充值到账后点击“已充值，继续”，系统会先核实余额再重试刚才的请求。`;
    }
    if (reviewResult.status === 'authorization_required') {
      connected = false;
      connectionLabel.textContent = '需要重新授权';
      authHelp.hidden = false;
    }
    if (reviewResult.status === 'quota_required') authHelp.hidden = false;
    syncReplayState();
  };

  panel.querySelector<HTMLButtonElement>('.td-return-setup')!.addEventListener('click', () => {
    document.querySelector<HTMLButtonElement>('#result-setup')?.click();
  });

  generateButton.addEventListener('click', () => {
    const snapshot = ensureMatchBoundary();
    if (!snapshot) { status.textContent = '读取不到本场比赛结果，请重新打开结算页。'; return; }
    if (SIMULATE_INSUFFICIENT_BALANCE) {
      showResult({ status: 'recharge_required', message: '模拟余额不足，请充值后继续。' });
      return;
    }
    generateButton.disabled = true;
    status.textContent = '正在使用 TokenDance 账户余额生成复盘…';
    void assistant.generate(buildReviewMessages(snapshot, eventLog)).then(showResult).finally(() => { generateButton.disabled = false; });
  });

  continueButton.addEventListener('click', async () => {
    if (SIMULATE_INSUFFICIENT_BALANCE) {
      showResult({ status: 'success', text: '【演示】模拟充值到账，原复盘请求已续跑。' });
      return;
    }
    continueButton.disabled = true;
    status.textContent = '正在查询 TokenDance 账户余额…';
    try {
      showResult(await assistant.continueAfterBalanceTopUp());
    } finally { continueButton.disabled = false; }
  });

  syncReplayState();
  void refreshConnection();
}

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  const observer = new MutationObserver((records) => {
    captureAddedEventRows(records);
    ensureMatchBoundary();
    ensureSetupConnectionPanel();
    ensurePanel();
  });
  observer.observe(root, { childList: true, subtree: true });
  ensureSetupConnectionPanel();
  ensurePanel();
}
