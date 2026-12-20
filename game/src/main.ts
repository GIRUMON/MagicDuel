import { MatchEngine } from './engine/engine.js';
import { MVP_CONFIG, MVP_LOADOUT } from './engine/spells.js';
import { MVP_REGISTRY } from './engine/mvp.js';
import type { GameEvent, GameSnapshot, MatchMode, PlayerId, PlayerSnapshot } from './engine/types.js';
import { RuleBot } from './modes/bot.js';
import { AudioBus } from './presentation/audio.js';
import { EffectsRenderer } from './presentation/effects.js';
import { createDemoScenario, DemoPlayer, type DemoFrame, type DemoScenario } from './presentation/demo.js';
import { PerceptionBridge } from './input/bridge.js';
import { MatchReplayRecorder } from './replay/recording.js';
import './style.css';
import './perfect.css';
import './arena.css';

const app = document.querySelector<HTMLDivElement>('#app')!;
const audio = new AudioBus();
const params = new URLSearchParams(location.search);
let mode: MatchMode = params.get('mode') === 'hardware' ? 'hardware' : params.get('mode') === 'bot' ? 'bot' : 'duel';
const WS_URL = params.get('ws') ?? 'ws://127.0.0.1:8765';
const DEMO_SPEED = Math.min(30, Math.max(0.25, Number(params.get('speed') ?? 1)));
const RED_KEYS = ['KeyQ', 'KeyW', 'KeyE', 'KeyR'];
const BLUE_KEYS = ['KeyU', 'KeyI', 'KeyO', 'KeyP'];
const KEY_LABELS = ['Q', 'W', 'E', 'R'];
const NAMES = { red: '哈利派 · P1', blue: '伏地魔派 · P2' };
const SPELLS = { red: MVP_LOADOUT.red.activeLoadout, blue: MVP_LOADOUT.blue.activeLoadout };
const HARDWARE_SPELLS: Record<PlayerId, string[]> = {
  red: [...SPELLS.red],
  blue: ['incendio', 'dark_mist', 'crucio', 'avada'],
};
const HARDWARE_KEYS: Record<PlayerId, string[]> = { red: ['↑', '→', '↓', '←'], blue: ['X', 'A', 'B', 'Y'] };
const SPELL_ENGLISH: Record<string, string> = {
  stupify: 'Stupefy', protego: 'Protego', expelliarmus: 'Expelliarmus', episkey: 'Episkey',
  incendio: 'Incendio', crucio: 'Crucio', dark_mist: 'Dark Mist', avada: 'Avada Kedavra',
};
const STATE_LABELS: Record<PlayerSnapshot['state'], string> = { IDLE: '空闲', CASTING: '施法中', WAIT_COOLDOWN: '等冷却', WAIT_MANA: '等魔力', WAIT_WAVE: '对波中', DEAD: '倒下' };
const ZONE_RATIO = { CLOSE: 0.25, FAR: 0.7 };
const ACTION_CUES: Record<string, { label: string; motion: string; glyph: string }> = {
  stupify: { label: '短促向前点杖', motion: 'jab', glyph: '➤' },
  protego: { label: '举杖格挡，然后稳住', motion: 'raise', glyph: '⬆' },
  expelliarmus: { label: '横向挥杖，干净停住', motion: 'sweep', glyph: '↔' },
  episkey: { label: '平滑转腕一圈', motion: 'circle', glyph: '⟳' },
  incendio: { label: '连续向一侧横扫', motion: 'sweep', glyph: '↔' },
  crucio: { label: '转腕后定住', motion: 'twist', glyph: '⤿' },
  dark_mist: { label: '沿杖轴轻轻翻腕', motion: 'twist', glyph: '⤿' },
  avada: { label: '举杖凝神并保持稳定', motion: 'hold', glyph: '✦' },
};
let engine: MatchEngine | null = null;
let bridge: PerceptionBridge | null = null;
let bot: RuleBot | null = null;
let renderer: EffectsRenderer | null = null;
let rendererReady: Promise<void> = Promise.resolve();
let demo: DemoPlayer | null = null;
let demoScenario: DemoScenario | null = null;
let demoLoop = false;
let demoName = '';
let matchReplayPlaying = false;
let replayAuthorizedMatchId: string | null = null;
const matchReplayRecorder = new MatchReplayRecorder(100);
let lastMatchReplay: DemoScenario | null = null;
let snapshot: GameSnapshot | null = null;
let socket: WebSocket | null = null;
let screen: 'setup' | 'arena' = 'setup';
let sourceSeq: Record<PlayerId, number> = { red: 0, blue: 0 };
let commandSeq = 0;
let matchSeq = 0;
let eventCursor = 0;
let lastFrame = performance.now();
let targetTime = 0;
let resultShown = false;
let toastTimer = 0;
let debugDrawerOpen = false;
let actionCueTimer = 0;
let actionCueHideTimer = 0;
let waveEndAtMs: number | null = null;
let waveBannerTimer = 0;
let hardwareMatchStartedFor = '';
const hpDamageTimers: Partial<Record<PlayerId, number>> = {};

function createEngine(): MatchEngine {
  return new MatchEngine({ matchId: `duel-${Date.now()}-${++matchSeq}`, mode: mode === 'hardware' ? 'duel' : mode, seed: 20261218, config: MVP_CONFIG, registry: MVP_REGISTRY });
}
function startLocal(): void {
  hardwareMatchStartedFor = '';
  matchReplayPlaying = false;
  replayAuthorizedMatchId = null;
  engine = createEngine(); engine.start({ red: MVP_LOADOUT.red, blue: MVP_LOADOUT.blue }); engine.setDistance({ zone: 'CLOSE', ratio: ZONE_RATIO.CLOSE, source: 'simulation' }); engine.advanceTo(0);
  bridge = null; snapshot = engine.snapshot(); sourceSeq = { red: 0, blue: 0 }; targetTime = 0; eventCursor = 0;
  matchReplayRecorder.reset(); lastMatchReplay = null; matchReplayRecorder.start(snapshot);
  bot = mode === 'bot' ? new RuleBot({ playerId: 'blue', reactionMs: 450, seed: 77 }) : null;
  showArena();
  processEvents();
}
function startBridge(): void {
  // Hardware mode is a thin client of the external authority bridge; never run a second clock.
  matchReplayRecorder.reset(); lastMatchReplay = null;
  hardwareMatchStartedFor = '';
  replayAuthorizedMatchId = null;
  bridge = null; engine = null; bot = null; snapshot = null;
  showArena();
}
function renderSetup(): void {
  screen = 'setup'; snapshot = null; demo = null; renderer?.dispose(); renderer = null; stopSocket(); audio.clearSession();
  app.innerHTML = `<div class="setup-page">
    <header class="setup-hero"><div class="eyebrow">MAGICDUEL · V1.3 影视化试演</div><h1>Magic<span>Duel</span></h1><p>走位控距 · 实时吟唱 · 听声反制 · 公开队列</p></header>
    <main class="setup-main">
      <section class="setup-section"><div class="section-title"><span>01</span><h2>选择演示模式</h2></div>
        <div class="mode-grid">${([['duel', '键盘双人', 'QWER / UIOP · 共享 1/2 近远距离'], ['bot', '人机练习', '玩家 vs 规则 Bot · 共用全部规则'], ['hardware', '真实感知', `${WS_URL} · 候选协议，待双方联调`]] as const).map(([id, title, text]) => `<button class="mode-card ${mode === id ? 'selected' : ''}" data-mode="${id}"><strong>${title}</strong><span>${text}</span></button>`).join('')}</div>
      </section>
      <section class="setup-section"><div class="section-title"><span>02</span><h2>30 秒上手</h2></div><div class="tutorial-grid">
        <article><b>按住说，松开入队</b><p>真实模式由感知端提交稳定识别；队列只追加、不可撤销。松开不等于立即命中。</p></article>
        <article><b>走位决定咒语</b><p>1/2 模拟近/远。起手距离不符会哑火跳过，不扣 MP、不进 CD。</p></article>
        <article><b>四招各有所长</b><p>护盾反制、黑雾减伤、持续伤害与长读条大招。距离高亮不代表冷却和魔力就绪。</p></article>
        <article><b>风暴迫使终局</b><p>90 秒回蓝与治疗减半；120 秒起双方无视防御持续掉血。HP 归零或同刻双杀结算。</p></article>
      </div></section>
      <section class="setup-section factions"><div class="faction harry"><small>P1</small><h3>哈利派</h3><p>昏昏倒地 · 铁甲护身 · 除你武器 · 愈合如初</p><b>被动：决斗直觉</b></div><div class="faction voldemort"><small>P2</small><h3>伏地魔派</h3><p>火焰熊熊 · 钻心剜骨 · 黑雾笼罩 · 阿瓦达索命</p><b>被动：血之契约</b></div></section>
      <div class="start-bar"><span>100 HP / 100 MP · 固定 4 主动 + 1 被动 · 默认 SKIP · 数值待试玩</span><button class="primary" id="start">开始决斗 <kbd>Enter</kbd></button></div>
      ${params.get('demo') === '1' ? `<section class="setup-section demo-lab"><div class="section-title"><span>V1.3</span><h2>演出预演 · 开发回放</h2></div><p>真实引擎轨迹，仅开发入口；不会改变正式对局。当前渲染：Canvas 2D · 纯本地影视素材（V1.3 已移除粒子/光波后端）。</p><div class="demo-buttons">${[['protego', '铁甲护身 · 反射/破盾'], ['incendio', '火焰熊熊'], ['avada-success', '阿瓦达 · 成功穿盾'], ['avada-interrupt', '阿瓦达 · 中途打断'], ['all', '八招综合'], ['storm', '90/120 秒风暴']].map(([id, label]) => `<button data-demo="${id}">${label}</button>`).join('')}</div></section>` : ''}
    </main><footer><a href="/showcase.html" target="_blank" rel="noopener" style="color:#8ff0ba">✦ V1.3 VFX Showcase</a> · <a href="/rules.html" target="_blank" rel="noopener" style="color:#aeb8e8">📖 打开规则说明书</a> · 模拟与真实硬件严格分离 · 无摄像头时保留完整演示路径 · 本地 CC0 影视素材与音效 · 原创 BGM · Canvas 影视素材预演</footer></div>`;
  document.querySelector('#start')!.addEventListener('click', startSelected);
  app.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((button) => button.addEventListener('click', () => { mode = button.dataset.mode as MatchMode; renderSetup(); }));
  app.querySelectorAll<HTMLButtonElement>('[data-demo]').forEach((button) => button.addEventListener('click', () => { void startDemo(button.dataset.demo!); }));
}
function startSelected(): void { demo = null; demoLoop = false; void audio.unlock(); if (mode === 'hardware') { startBridge(); connectSocket(); } else startLocal(); }
function spellDockMarkup(id: PlayerId): string {
  const isHarry = id === 'red';
  const spells = mode === 'hardware' ? HARDWARE_SPELLS[id] : SPELLS[id];
  const hotkeys = mode === 'hardware' ? HARDWARE_KEYS[id] : isHarry ? KEY_LABELS : ['U', 'I', 'O', 'P'];
  const hand = isHarry ? '左手柄' : '右手柄';
  const controllerHint = isHarry ? '方向键' : 'ABXY';
  const clearKey = isHarry ? 'L 肩键' : 'R 肩键';
  return `<section class="spell-dock ${id}${mode === 'hardware' ? ' hardware' : ''}" aria-label="${NAMES[id]}魔咒栏">
    <header class="dock-title"><b>${mode === 'hardware' ? `${isHarry ? 'P1' : 'P2'} · ${hand}` : isHarry ? '魔咒库 · P1' : '魔咒库 · P2'}</b><small>${mode === 'hardware' ? controllerHint : mode === 'bot' && !isHarry ? 'Bot' : hotkeys.join(' · ')}</small></header>
    ${mode === 'hardware' ? `<div class="pad-queue"><b>施法顺序 · 按下后依次执行</b><div id="pad-queue-${id}"><span class="pad-queue-empty">等待按键</span></div></div>` : ''}
    <div class="spell-buttons">${spells.map((spellId, index) => { const spell = MVP_REGISTRY.spells.get(spellId)!; return `<button class="spell-button" style="--spell-color:${spell.presentation!.color}" data-cast="${spellId}" data-player="${id}" aria-label="${spell.name} ${SPELL_ENGLISH[spellId] ?? spellId} ${hotkeys[index]}"><img class="spell-icon" src="/assets/icons/${spellId}.png" alt=""><span class="spell-copy"><b>${spell.name}</b><small>${SPELL_ENGLISH[spellId] ?? spellId}</small><em>${spell.manaCost} MP · ${(spell.cooldownMs! / 1000).toFixed(1)}s</em></span><kbd>${hotkeys[index]}</kbd><span class="spell-state"></span><em class="cooldown"></em></button>`; }).join('')}</div>
    <small class="queue-hint">${mode === 'hardware' ? `[${clearKey}] 清空施法队列` : '[B键] 清空队列'}</small>
  </section>`;
}
async function startDemo(name: string): Promise<void> {
  matchReplayPlaying = false;
  await audio.unlock(); demo = null; demoLoop = params.get('loop') === '1'; demoName = name; engine = null; bridge = null; bot = null; demoScenario = createDemoScenario(name); eventCursor = 0; showArena(); await rendererReady;
  if (!demoScenario || screen !== 'arena') return;
  demo = new DemoPlayer(demoScenario, (frame: DemoFrame) => { for (const event of frame.events) { renderer?.handle(event); audio.handle(event); if (event.playerId) animateCharacter(event.playerId, event); addFeed(eventLabel(event)); } snapshot = frame.snapshot; renderer?.sync(snapshot); }, DEMO_SPEED);
  demo.play(); toast(`演出回放：${name} · 仅开发模式`);
}
function showArena(): void {
  screen = 'arena'; resultShown = false; debugDrawerOpen = false; audio.clearSession(); renderer?.dispose(); renderer = null;
  window.clearTimeout(actionCueTimer); window.clearTimeout(actionCueHideTimer); window.clearTimeout(waveBannerTimer); waveEndAtMs = null;
  for (const id of ['red', 'blue'] as const) window.clearTimeout(hpDamageTimers[id]);
  app.innerHTML = `<div class="arena-page${mode === 'hardware' ? ' hardware-arena' : ''}">
    <section class="battle-stage" id="arena-video-layer" aria-label="决斗现场画面">
      <img class="venue-fallback" src="/assets/ui/bg_courtyard.jpg" alt="">
      <img id="camera-frame-stream" class="camera-frame hidden" alt="">
      <div class="video-streams"><div class="video-slot red"><video id="red-video" autoplay playsinline muted></video></div><div class="video-slot blue"><video id="blue-video" autoplay playsinline muted></video></div></div>
    </section>
    <div class="arena-vfx-layer" aria-hidden="true"><canvas id="vfx-canvas"></canvas>${(['red', 'blue'] as const).map((id) => { const hero = id === 'red' ? 'harry' : 'voldemort'; return `<div class="duel-character ${id}" id="character-${id}" data-pose="idle"><span class="character-charge" id="charge-${id}"><b></b><i><em></em></i></span><span class="character-shadow"></span><span class="character-shield"></span><img class="character-art" src="/assets/sprites/${hero}_idle.png" alt=""><span class="character-projectile"></span></div>`; }).join('')}<div class="md-perfect" data-side="left" data-team="P1"></div><div class="md-perfect" data-side="right" data-team="P2"></div></div>
    <main class="arena-hud">
      <header class="top-hud">
        ${(['red', 'blue'] as const).map((id) => { const isHarry = id === 'red'; return `<section class="hud-player ${id}" id="panel-${id}"><header class="player-heading"><img class="faction-emblem" src="/assets/ui/${isHarry ? 'emblem_harry' : 'emblem_voldemort'}.png" alt=""><div class="faction-name"><small>${isHarry ? 'P1' : 'P2'}</small><h2>${isHarry ? '哈利派' : '伏地魔派'}</h2></div><strong class="perfect-badge" id="perfect-${id}">PERFECT</strong><span class="player-state" id="state-${id}">空闲</span></header><div class="hud-resource"><label>生命</label><div class="bar hp"><i class="hp-buffer" id="hpbuffer-${id}"></i><i class="hp-fill" id="hpbar-${id}"></i></div><b id="hp-${id}">100 / 100</b></div><div class="hud-resource"><label>魔力</label><div class="bar mp"><i id="mpbar-${id}"></i></div><b id="mp-${id}">100 / 100</b></div><div class="cast-summary"><div class="cast-line"><span>当前施法 <b id="cast-${id}">待施法</b></span><div class="cast-progress"><i id="castbar-${id}"></i></div><span>下一招 <b id="next-${id}">空</b></span></div><small id="castdetail-${id}">队列为空</small><div id="statuses-${id}" class="status-chips"></div><div class="queue-box"><span>公开队列 <b id="qcount-${id}">0</b></span><div id="queue-${id}" class="queue-list">空</div></div></div></section>`; }).join('')}
        <div class="hud-center"><div class="timer-frame" id="timer-frame"><div class="timer-face"><span id="clock">00:00</span><small id="storm" class="storm-badge">平静</small></div></div><div class="distance-ruler" aria-label="当前距离"><span data-current-zone="CLOSE">近</span><i>⇄</i><span data-current-zone="FAR">远</span></div><small class="match-id" id="match-id">战斗时间</small></div>
      </header>
      ${(['red', 'blue'] as const).map(spellDockMarkup).join('')}
      <div class="debug-key-hint" aria-hidden="true">H · 调试</div>
      <div id="warning" class="warning hidden">后退！<b></b></div><div id="green-warning" class="green-warning hidden">阿瓦达索命 · 绿色蓄力</div>
      <div id="action-cue" class="action-cue hidden" aria-live="polite"><small id="action-cue-player"></small><b id="action-cue-spell"></b><span id="action-cue-glyph"></span><strong id="action-cue-motion"></strong></div>
      <div id="wave-banner" class="wave-banner hidden" aria-live="polite"><b id="wave-title">对波！保持手稳</b><span id="wave-timer">3.0</span><i><em></em></i></div>
      <div id="pause-overlay" class="pause-overlay hidden"><div class="pause-banner"><small>决斗暂停</small><strong>暂停 · 双人站回场内</strong><span>按空格继续 · 战斗时钟与计时器冻结</span></div></div>
      <div id="toast" class="toast"></div><div id="result" class="result-modal hidden"><div class="result-card"><div class="eyebrow">MATCH COMPLETE</div><h2 id="result-title"></h2><p id="result-subtitle"></p><div id="result-stats"></div><div class="result-actions"><button id="result-setup">返回配置</button></div></div></div>
    </main>
    <aside id="debug-drawer" class="debug-drawer" aria-hidden="true"><header><div><small>MAGICDUEL</small><h2>调试与设备</h2></div><button id="debug-drawer-close" type="button" aria-label="关闭调试抽屉">关闭</button></header><div class="debug-readouts"><span>模式</span><b id="debug-mode">键盘双人</b><span>桥接</span><b id="debug-connection">未连接</b><span>距离</span><b id="distance-note">等待距离</b></div><section class="distance-bar"><b>模拟距离</b>${(['CLOSE', 'FAR'] as const).map((zone, index) => `<button data-zone="${zone}" class="zone-button">${index + 1} · ${{ CLOSE: '近', FAR: '远' }[zone]}</button>`).join('')}</section><small class="debug-shortcuts">距离模拟：1 / 2</small><div class="top-actions"><button id="pause" type="button">暂停</button><button id="restart" type="button">重开 F2</button><button id="mute" type="button">静音</button><button id="setup" type="button">返回</button></div><section class="debug-hp-feedback"><b>HP 反馈预览</b>${(['red', 'blue'] as const).map((id) => `<div id="leds-${id}" class="leds">${id === 'red' ? 'P1' : 'P2'} <i></i><i></i><i></i><i></i></div>`).join('')}</section><section class="debug-event-log"><b>最近事件</b><div id="event-feed" class="event-feed"></div></section><small class="drawer-key-hint">按 H 收起</small></aside>
    </div>`;
  rendererReady = createRenderer();
  app.querySelectorAll<HTMLVideoElement>('.video-slot video').forEach((video) => { for (const eventName of ['loadeddata', 'playing', 'emptied', 'error']) video.addEventListener(eventName, updateVideoSurface); });
  updateVideoSurface();
  document.querySelector('#start')?.remove();
  document.querySelector('#pause')!.addEventListener('click', togglePause);
  document.querySelector('#restart')!.addEventListener('click', startSelected);
  document.querySelector('#setup')!.addEventListener('click', renderSetup);
  document.querySelector('#result-setup')!.addEventListener('click', renderSetup);
  document.querySelector('#debug-drawer-close')!.addEventListener('click', () => toggleDebugDrawer(false));
  document.querySelector<HTMLButtonElement>('#mute')!.addEventListener('click', () => { const button = document.querySelector<HTMLButtonElement>('#mute')!; audio.setMuted(!(button.dataset.muted === 'true')); button.dataset.muted = button.dataset.muted === 'true' ? 'false' : 'true'; button.textContent = audio.isMuted() ? '取消静音' : '静音'; });
  app.querySelectorAll<HTMLButtonElement>('[data-zone]').forEach((button) => button.addEventListener('click', () => { const zone = button.dataset.zone; if (zone) setZone(zone as keyof typeof ZONE_RATIO); }));
  app.querySelectorAll<HTMLButtonElement>('[data-cast]').forEach((button) => {
    button.addEventListener('click', () => { const player = button.dataset.player as PlayerId; const spell = button.dataset.cast; if (player && spell) submit(player, spell); });
    if (button.dataset.cast === 'protego') {
      const player = button.dataset.player as PlayerId; const character = document.querySelector<HTMLElement>(`#character-${player}`);
      button.addEventListener('pointerdown', () => character?.classList.add('manual-block'));
      for (const type of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(type, () => character?.classList.remove('manual-block'));
    }
  });
  if (bridge) { bridge.setDistance?.({ zone: 'CLOSE', ratio: ZONE_RATIO.CLOSE, source: 'simulation' }); snapshot = bridge.getEngine().snapshot(); }
  update();
}
async function createRenderer(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#vfx-canvas'); if (!canvas || screen !== 'arena') return;
  const low = params.get('fx') === 'low';
  if (screen !== 'arena' || !canvas.isConnected) return;
  const effects = new EffectsRenderer(canvas, () => snapshot); if (low) effects.setLowFx(true); renderer = effects;
  window.dispatchEvent(new CustomEvent('magicduel:renderer', { detail: effects.diagnostics }));
}
function setZone(zone: keyof typeof ZONE_RATIO): void { if (mode === 'hardware') { toast('真实模式由感知端提供距离；请切回键盘模式模拟'); return; } engine?.setDistance({ zone, ratio: ZONE_RATIO[zone], source: 'simulation' }); update(); }
function submit(player: PlayerId, spellId: string): void {
  if (!engine || snapshot?.phase !== 'RUNNING') return;
  if (mode === 'bot' && player === 'blue') return;
  const ack = engine.submit({ commandId: `cmd-${++commandSeq}`, matchId: engine.matchId, playerId: player, spellId, sourceId: `keyboard-${player}`, sourceSeq: ++sourceSeq[player], confidence: 1, mode: engine.mode, inputAtMs: targetTime + Math.max(0, performance.now() - lastFrame) });
  if (!ack.accepted) toast(`拒绝：${ack.reason}`); else showActionCue(player, spellId); processEvents(); update();
}
function showActionCue(player: PlayerId, spellId: string): void {
  const cue = ACTION_CUES[spellId]; const spell = MVP_REGISTRY.spells.get(spellId); const panel = document.querySelector<HTMLElement>('#action-cue');
  if (!cue || !spell || !panel) return;
  panel.className = `action-cue ${player} cue-${cue.motion}`;
  document.querySelector('#action-cue-player')!.textContent = `${player === 'red' ? 'P1' : 'P2'} · 做动作`;
  document.querySelector('#action-cue-spell')!.textContent = spell.name;
  document.querySelector('#action-cue-glyph')!.textContent = cue.glyph;
  document.querySelector('#action-cue-motion')!.textContent = cue.label;
  window.clearTimeout(actionCueTimer); window.clearTimeout(actionCueHideTimer);
  actionCueTimer = window.setTimeout(() => {
    panel.classList.add('exiting');
    actionCueHideTimer = window.setTimeout(() => panel.classList.add('hidden'), 260);
  }, (spellId === 'avada' ? 4200 : 1800) - 260);
}
function togglePause(): void { if (demo) { if (demo.paused) { demo.resume(); renderer?.handle({ eventId: `demo-resume-${performance.now()}`, seq: 0, timeMs: snapshot?.timeMs ?? 0, type: 'MATCH_RESUMED', payload: {} }); audio.setPaused(false); toast('继续演出回放'); } else { demo.pause(); renderer?.handle({ eventId: `demo-pause-${performance.now()}`, seq: 0, timeMs: snapshot?.timeMs ?? 0, type: 'MATCH_PAUSED', payload: {} }); audio.setPaused(true); toast('演出回放已暂停'); } return; } if (bridge) { if (snapshot?.phase === 'PAUSED') bridge.resume(); else bridge.pause(); } else if (engine) { if (engine.snapshot().phase === 'PAUSED') { engine.resume(); targetTime = engine.snapshot().timeMs; } else engine.pause(); processEvents(); } snapshot = (bridge?.getEngine() ?? engine!)?.snapshot() ?? snapshot; update(); }
function triggerPerfect(player: PlayerId, eventId: string): void {
  const side = player === 'red' ? 'left' : 'right';
  const layer = document.querySelector<HTMLElement>(`.md-perfect[data-side="${side}"]`);
  const badge = document.querySelector<HTMLElement>(`#perfect-${player}`);
  if (!layer || !badge) return;
  const paired = [...document.querySelectorAll<HTMLElement>('.md-perfect.is-on')].some((item) => item !== layer);
  document.querySelectorAll<HTMLElement>('.md-perfect').forEach((item) => item.classList.toggle('is-paired', paired));
  layer.classList.remove('is-on'); void layer.offsetWidth; layer.classList.add('is-on');
  badge.classList.remove('is-on'); void badge.offsetWidth; badge.classList.add('is-on');
  window.setTimeout(() => { layer.classList.remove('is-on', 'is-paired'); badge.classList.remove('is-on'); }, 480);
}
function animateCharacter(player: PlayerId, event: GameEvent): void {
  const character = document.querySelector<HTMLElement>(`#character-${player}`);
  if (!character) return;
  if (event.type === 'CAST_STARTED' || event.type === 'SPELL_RESOLVED') {
    character.dataset.castUntil = String(performance.now() + 350);
    character.classList.remove('is-lunging'); void character.offsetWidth; character.classList.add('is-lunging');
  } else if (event.type === 'DAMAGE_APPLIED' && Number(event.payload.hpDamage) > 0) {
    character.dataset.hitUntil = String(performance.now() + 250);
    character.classList.remove('is-hitting'); void character.offsetWidth; character.classList.add('is-hitting');
  }
}
function updateCharacter(player: PlayerId, state: PlayerSnapshot): void {
  const character = document.querySelector<HTMLElement>(`#character-${player}`);
  const image = character?.querySelector<HTMLImageElement>('.character-art');
  if (!character || !image) return;
  const hero = player === 'red' ? 'harry' : 'voldemort';
  const now = performance.now();
  const blocked = state.statuses.some((status) => status.kind === 'shield') || character.classList.contains('manual-block');
  const knockedOut = state.hp <= 0;
  const hit = Number(character.dataset.hitUntil ?? 0) > now;
  const casting = Number(character.dataset.castUntil ?? 0) > now;
  const pose = knockedOut ? 'hit' : hit ? 'hit' : blocked ? 'block' : casting ? 'cast' : 'idle';
  character.dataset.pose = pose;
  const src = `/assets/sprites/${hero}_${pose}.png`;
  if (!image.src.endsWith(src)) image.src = src;
  character.classList.toggle('is-ko', knockedOut);
  character.classList.toggle('is-blocking', blocked && !knockedOut);
  character.classList.toggle('is-casting', casting && !knockedOut && !blocked);
  character.classList.toggle('is-hitting', hit && !knockedOut);
  const charge = character.querySelector<HTMLElement>('.character-charge');
  const chargeLabel = charge?.querySelector('b');
  const chargeFill = charge?.querySelector<HTMLElement>('em');
  const activeCast = state.currentCast;
  if (charge && chargeLabel && chargeFill && activeCast) {
    const duration = Math.max(1, activeCast.completesAtMs - activeCast.startedAtMs);
    const progress = Math.max(0, Math.min(1, (snapshot!.timeMs - activeCast.startedAtMs) / duration));
    const remaining = Math.max(0, (activeCast.completesAtMs - snapshot!.timeMs) / 1000);
    chargeLabel.textContent = `${MVP_REGISTRY.spells.get(activeCast.spellId)?.name ?? activeCast.spellId} · ${remaining.toFixed(1)}s`;
    chargeFill.style.width = `${progress * 100}%`;
    charge.classList.add('active');
  } else if (charge && chargeLabel && chargeFill) {
    charge.classList.remove('active');
    chargeLabel.textContent = '';
    chargeFill.style.width = '0%';
  }
}

function processEvents(): void {
  if (!engine) return;
  const events = engine.events.slice(eventCursor);
  for (const event of events) { renderer?.handle(event); audio.handle(event); if (event.playerId) animateCharacter(event.playerId, event); if (event.type === 'PERFECT_RELEASE' && event.playerId) triggerPerfect(event.playerId, event.eventId); if (event.type.startsWith('WAVE_')) showWaveEvent(event.type, event.payload); addFeed(eventLabel(event)); }
  eventCursor = engine.events.length;
  if (matchReplayRecorder.isActive) matchReplayRecorder.record(engine.snapshot(), events);
}
function addFeed(text: string): void { const feed = document.querySelector('#event-feed'); if (!feed) return; const row = document.createElement('div'); row.textContent = text; feed.prepend(row); while (feed.children.length > 6) feed.lastElementChild!.remove(); }
function showWaveEvent(type: string, payload: Record<string, unknown>): void {
  const banner = document.querySelector<HTMLElement>('#wave-banner'); const title = document.querySelector<HTMLElement>('#wave-title');
  if (!banner || !title) return;
  window.clearTimeout(waveBannerTimer);
  if (type === 'WAVE_STARTED') {
    window.clearTimeout(actionCueTimer); window.clearTimeout(actionCueHideTimer);
    document.querySelector('#action-cue')?.classList.add('hidden');
    waveEndAtMs = Number(payload.endsAtMs); title.textContent = '对波！保持手稳'; banner.classList.remove('hidden');
  } else if (type === 'WAVE_RESOLVED') {
    waveEndAtMs = null; title.textContent = `${payload.winner === 'red' ? 'P1' : 'P2'} 更稳，赢得对波`; waveBannerTimer = window.setTimeout(() => banner.classList.add('hidden'), 1500);
  } else if (type === 'WAVE_UNRESOLVED') {
    waveEndAtMs = null; title.textContent = payload.reason === 'tie' ? '稳度相同 · 双咒继续' : '动作数据不足 · 双咒继续'; waveBannerTimer = window.setTimeout(() => banner.classList.add('hidden'), 1800);
  }
}
function eventLabel(event: GameEvent): string { const name = (id: unknown) => MVP_REGISTRY.spells.get(String(id))?.name ?? String(id); const who = event.playerId === 'red' ? 'P1' : 'P2'; switch (event.type) { case 'CAST_STARTED': return `${who} 开始 ${name(event.payload.spellId)}`; case 'SPELL_RESOLVED': return `${who} ${name(event.payload.spellId)} 完成`; case 'SPELL_INTERRUPTED': return `${who} ${name(event.payload.spellId)} 被打断`; case 'SPELL_WAVE_LOSS': return `${who} ${name(event.payload.spellId)} 对波落败 · 咒语失效`; case 'WAVE_STARTED': return '双方出手接近 · 开始对波'; case 'WAVE_RESOLVED': return `${event.payload.winner === 'red' ? 'P1' : 'P2'} 赢得对波`; case 'WAVE_UNRESOLVED': return event.payload.reason === 'tie' ? '对波稳度相同' : '对波动作数据不足'; case 'INVALID_DIST': return `${who} ${name(event.payload.spellId)} 距离不符 · 哑火`; case 'DAMAGE_APPLIED': return `${who} 受到 ${Math.round(Number(event.payload.hpDamage))} 伤害`; case 'SHIELD_BROKEN': return `${who} 护盾破裂`; case 'REFLECT_TRIGGERED': return `${who} 反射 ${Number(event.payload.reflected).toFixed(1)}`; case 'RETREAT_WARNING': return `${who} 除你武器命中 · 后退！`; case 'STORM_STAGE_CHANGED': return `魔力风暴阶段 ${event.payload.stage}`; case 'MATCH_ENDED': return '决斗结束'; default: return event.type; } }
function formatTime(ms: number): string { const total = Math.floor(ms / 1000); return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`; }
function escapeHtml(text: string): string { return text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!); }
function update(): void {
  if (screen !== 'arena' || !snapshot) return;
  const current = snapshot;
  document.querySelector('#clock')!.textContent = formatTime(current.timeMs);
  if (waveEndAtMs !== null) {
    const remaining = Math.max(0, waveEndAtMs - current.timeMs);
    const timer = document.querySelector<HTMLElement>('#wave-timer');
    const bar = document.querySelector<HTMLElement>('#wave-banner i em');
    if (timer) timer.textContent = (remaining / 1000).toFixed(1);
    if (bar) bar.style.width = `${Math.max(0, Math.min(1, remaining / (MVP_CONFIG.wave?.durationMs ?? 3000))) * 100}%`;
  }
  document.querySelector('#match-id')!.textContent = snapshot.matchId;
  const storm = document.querySelector<HTMLElement>('#storm')!;
  storm.textContent = snapshot.timeMs < 90_000 ? `平静 · 风暴 ${Math.ceil((90_000 - snapshot.timeMs) / 1000)}s` : snapshot.timeMs < 120_000 ? `回蓝/治疗 ×0.5 · ${Math.ceil((120_000 - snapshot.timeMs) / 1000)}s` : `终局风暴 · ${(5 + Math.floor((snapshot.timeMs - 120_000) / 1000) * 0.2).toFixed(1)} HP/s`;
  storm.className = `storm-badge stage-${snapshot.stormStage}`;
  document.querySelector('#timer-frame')!.classList.toggle('storm-pulse', snapshot.stormStage >= 3);
  const distance = engine?.distanceStatus();
  document.querySelector('#distance-note')!.textContent = mode === 'hardware' ? (socket?.readyState === WebSocket.OPEN ? `感知距离 ${current.distance?.zone ?? 'UNKNOWN'}` : 'WebSocket 未连接 · 不可提交') : `模拟距离 ${current.distance?.zone ?? 'UNKNOWN'}`;
  document.querySelector('#debug-mode')!.textContent = mode === 'hardware' ? '真实感知' : mode === 'bot' ? '人机练习' : '键盘双人';
  document.querySelector('#debug-connection')!.textContent = mode !== 'hardware' ? '本地模拟' : socket?.readyState === WebSocket.OPEN ? 'WebSocket 已连接' : socket?.readyState === WebSocket.CONNECTING ? 'WebSocket 连接中' : 'WebSocket 未连接';
  document.querySelectorAll<HTMLElement>('[data-zone]').forEach((button) => button.classList.toggle('active', current.distance?.zone === button.dataset.zone));
  document.querySelectorAll<HTMLElement>('[data-current-zone]').forEach((marker) => marker.classList.toggle('active', current.distance?.zone === marker.dataset.currentZone));
  for (const id of ['red', 'blue'] as const) updatePlayer(id, snapshot.players[id]);
  app.querySelectorAll<HTMLButtonElement>('[data-cast]').forEach((button) => {
    const id = button.dataset.player as PlayerId; const spell = MVP_REGISTRY.spells.get(button.dataset.cast!)!; const player = current.players[id];
    const valid = !spell.validDistances || Boolean(current.distance && spell.validDistances.includes(current.distance.zone));
    const cooling = player.cooldowns.some((entry) => entry.spellId === spell.id);
    const lowMana = player.mp < spell.manaCost!;
    button.classList.toggle('invalid-distance', !valid); button.classList.toggle('on-cooldown', cooling); button.classList.toggle('insufficient-mana', lowMana);
    button.disabled = current.phase !== 'RUNNING' || (mode === 'bot' && id === 'blue');
    button.querySelector('.cooldown')!.textContent = cooling ? `${(player.cooldowns.find((entry) => entry.spellId === spell.id)!.remainingMs / 1000).toFixed(1)}s` : '';
    button.querySelector('.spell-state')!.textContent = cooling ? '冷却中' : !valid ? '距离不符' : lowMana ? '魔力不足' : '可用';
  });
  const retreat = snapshot.retreatWarning;
  document.querySelector('#warning')!.classList.toggle('hidden', !retreat);
  if (retreat) document.querySelector('#warning b')!.textContent = `${Math.max(0, (retreat.dueAtMs - snapshot.timeMs) / 1000).toFixed(1)}s`;
  const green = Object.values(snapshot.players).some((player) => player.currentCast?.spellId === 'avada');
  document.querySelector('#green-warning')!.classList.toggle('hidden', !green);
  document.querySelector('#pause-overlay')!.classList.toggle('hidden', snapshot.phase !== 'PAUSED');
  document.querySelector('#pause')!.textContent = snapshot.phase === 'PAUSED' ? '继续' : '暂停';
  if (snapshot.phase === 'FINISHED' && !resultShown) showResult();
}
function updatePlayer(id: PlayerId, player: PlayerSnapshot): void {
  updateCharacter(id, player);
  const now = snapshot!.timeMs;
  const panel = document.querySelector<HTMLElement>(`#panel-${id}`)!;
  const hpPercent = Math.max(0, Math.min(100, player.hp / player.maxHp * 100));
  const previousHpPercent = Number(panel.dataset.hpPercent ?? hpPercent);
  const hpBuffer = document.querySelector<HTMLElement>(`#hpbuffer-${id}`)!;
  if (panel.dataset.hpPercent === undefined) hpBuffer.style.width = `${hpPercent}%`;
  else if (hpPercent < previousHpPercent) {
    const trailingPercent = Math.max(previousHpPercent, Number.parseFloat(hpBuffer.style.width) || 0);
    hpBuffer.style.width = `${trailingPercent}%`;
    window.clearTimeout(hpDamageTimers[id]);
    hpDamageTimers[id] = window.setTimeout(() => { hpBuffer.style.width = `${Number(panel.dataset.hpPercent ?? 0)}%`; }, 420);
  } else if (hpPercent > previousHpPercent) {
    window.clearTimeout(hpDamageTimers[id]);
    hpBuffer.style.width = `${hpPercent}%`;
  }
  panel.dataset.hpPercent = `${hpPercent}`;
  document.querySelector(`#hp-${id}`)!.textContent = `${player.hp} / ${player.maxHp}`;
  document.querySelector(`#mp-${id}`)!.textContent = `${player.mp} / ${player.maxMp}`;
  document.querySelector<HTMLElement>(`#hpbar-${id}`)!.style.width = `${hpPercent}%`;
  document.querySelector<HTMLElement>(`#mpbar-${id}`)!.style.width = `${Math.max(0, Math.min(100, player.mp / player.maxMp * 100))}%`;
  document.querySelector(`#state-${id}`)!.textContent = STATE_LABELS[player.state];
  panel.classList.toggle('low-hp', player.hp <= 20);
  const cast = player.currentCast;
  document.querySelector(`#cast-${id}`)!.textContent = cast ? MVP_REGISTRY.spells.get(cast.spellId)!.name : '待施法';
  document.querySelector<HTMLElement>(`#castbar-${id}`)!.style.width = cast ? `${(now - cast.startedAtMs) / (cast.completesAtMs - cast.startedAtMs) * 100}%` : '0%';
  document.querySelector(`#castdetail-${id}`)!.textContent = cast ? `干扰 ${Math.round(cast.disturbance)} / ${Math.round(cast.stability)} · ${((cast.completesAtMs - now) / 1000).toFixed(1)}s` : player.state === 'WAIT_COOLDOWN' ? '冷却中，后续队列保持' : player.state === 'WAIT_MANA' ? '等待魔力恢复' : '队列为空';
  const nextCast = player.queue.find((entry) => entry.state !== 'CASTING');
  document.querySelector(`#next-${id}`)!.textContent = nextCast ? MVP_REGISTRY.spells.get(nextCast.spellId)!.name : '空';
  document.querySelector(`#statuses-${id}`)!.innerHTML = player.statuses.length ? player.statuses.map((status) => `<span>${escapeHtml(status.label)}${status.kind === 'shield' ? ` ${Math.ceil(status.value)}` : status.expiresAtMs ? ` ${Math.max(0, Math.ceil((status.expiresAtMs - now) / 1000))}s` : ''}</span>`).join('') : '<small>无状态</small>';
  document.querySelector(`#queue-${id}`)!.innerHTML = player.queue.length ? player.queue.map((entry, index) => `<div><span>${index + 1}</span><b>${MVP_REGISTRY.spells.get(entry.spellId)!.name}</b><small>${{ QUEUED: '等待', CASTING: '施法中', WAIT_COOLDOWN: '等CD', WAIT_MANA: '等MP', WAIT_WAVE: '对波中' }[entry.state]}</small></div>`).join('') : '空';
  const padQueue = document.querySelector<HTMLElement>(`#pad-queue-${id}`);
  if (padQueue) {
    padQueue.innerHTML = player.queue.length
      ? `${player.queue.slice(0, 5).map((entry, index) => `<span><i>${index + 1}</i><b>${escapeHtml(MVP_REGISTRY.spells.get(entry.spellId)!.name)}</b>${entry.state === 'CASTING' ? '<small>施法中</small>' : entry.state === 'WAIT_COOLDOWN' ? '<small>等冷却</small>' : entry.state === 'WAIT_WAVE' ? '<small>对波</small>' : ''}</span>`).join('')}${player.queue.length > 5 ? `<em>+${player.queue.length - 5}</em>` : ''}`
      : '<span class="pad-queue-empty">等待按键</span>';
  }
  document.querySelector(`#qcount-${id}`)!.textContent = String(player.queue.length);
  document.querySelectorAll<HTMLElement>(`#leds-${id} i`).forEach((led, index) => led.classList.toggle('on', index < (player.hp === 0 ? 0 : Math.ceil(4 * player.hp / player.maxHp))));
}
function showResult(): void {
  resultShown = true; const winner = snapshot!.winner;
  if (matchReplayRecorder.isActive) lastMatchReplay = matchReplayRecorder.finish(snapshot!);
  document.querySelector('#result-title')!.textContent = winner === 'draw' ? '同刻双杀 · 平局' : `${winner === 'red' ? 'P1 哈利派' : 'P2 伏地魔派'}胜利`;
  document.querySelector('#result-subtitle')!.textContent = `战斗时间 ${formatTime(snapshot!.timeMs)} · 风暴阶段 ${snapshot!.stormStage} · 按 F2 快速重开`;
  document.querySelector('#result-stats')!.innerHTML = (['red', 'blue'] as const).map((id) => `<div><b>${NAMES[id]}</b><span>HP ${snapshot!.players[id].hp} · 造成 ${Math.round(snapshot!.players[id].stats.damageDealt)}</span><span>完成 ${snapshot!.players[id].stats.castsCompleted} · 打断 ${snapshot!.players[id].stats.castsInterrupted} · 跳过 ${snapshot!.players[id].stats.castsSkipped}</span></div>`).join('');
  document.querySelector('#result')!.classList.remove('hidden');
}
function toast(message: string): void { const el = document.querySelector('#toast')!; el.textContent = message; el.classList.add('visible'); window.clearTimeout(toastTimer); toastTimer = window.setTimeout(() => el.classList.remove('visible'), 2200); }
function toggleDebugDrawer(open = !debugDrawerOpen): void {
  const drawer = document.querySelector<HTMLElement>('#debug-drawer');
  if (!drawer) return;
  debugDrawerOpen = open;
  drawer.classList.toggle('open', open);
  drawer.setAttribute('aria-hidden', String(!open));
}
function updateVideoSurface(): void {
  const videos = [...document.querySelectorAll<HTMLVideoElement>('.video-slot video')];
  const liveVideo = videos.find((video) => video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && Boolean(video.srcObject || video.currentSrc || video.src));
  for (const video of videos) {
    const active = video === liveVideo;
    video.classList.toggle('active', active);
    video.closest('.video-slot')?.classList.toggle('active', active);
  }
  document.querySelector('#arena-video-layer')?.classList.toggle('video-live', Boolean(liveVideo));
  document.querySelector<HTMLImageElement>('#camera-frame-stream')?.classList.toggle('hidden', Boolean(liveVideo));
}
function stopSocket(): void { socket?.close(); socket = null; }
function connectSocket(): void {
  stopSocket();
  try { socket = new WebSocket(WS_URL); } catch { toast('WebSocket 地址无效，请返回键盘模式'); return; }
  socket.onopen = () => toast('WebSocket 已连接 · 候选协议');
  socket.onmessage = (event) => {
    const data = JSON.parse(String(event.data));
    if (data.type === 'CAMERA_FRAME' && typeof data.data === 'string') {
      const frame = document.querySelector<HTMLImageElement>('#camera-frame-stream');
      if (frame) { frame.src = `data:${data.mime ?? 'image/jpeg'};base64,${data.data}`; frame.classList.toggle('hidden', document.querySelector('.video-slot.active') !== null); }
    }
    if (data.type === 'SNAPSHOT') {
      const receivedSnapshot = data.snapshot as GameSnapshot; snapshot = receivedSnapshot;
      if (receivedSnapshot.phase === 'RUNNING' && !matchReplayRecorder.isActive && !lastMatchReplay) matchReplayRecorder.start(receivedSnapshot);
      if (receivedSnapshot.phase === 'RUNNING' && hardwareMatchStartedFor !== receivedSnapshot.matchId) {
        hardwareMatchStartedFor = receivedSnapshot.matchId;
        const started: GameEvent = { eventId: `${receivedSnapshot.matchId}-screen-start`, seq: 0, timeMs: receivedSnapshot.timeMs, type: 'MATCH_STARTED', payload: { matchId: receivedSnapshot.matchId } };
        audio.handle(started);
        if (matchReplayRecorder.isActive) matchReplayRecorder.record(receivedSnapshot, [started]);
      }
      if (matchReplayRecorder.isActive) matchReplayRecorder.record(receivedSnapshot);
    }
    if (data.type === 'PTT_STATE') audio.setPtt(data.player === 'P1' ? 'red' : 'blue', data.active);
    if (data.type === 'WAND_POS') renderer?.setWand(data.player === 'P1' ? 'red' : 'blue', data.x, data.y);
    // Optional additive fields only; existing WAND_POS payloads remain valid. No perception changes.
    const tracked = data.player === 'P1' ? 'red' : 'blue';
    if (data.body_x !== undefined || data.body_y !== undefined) renderer?.setBody(tracked, data.body_x ?? null, data.body_y ?? null);
    if (data.type === 'BODY_POS') renderer?.setBody(tracked, data.x, data.y);
    if (data.type === 'FEEDBACK') {
      const matchEnded = data.event === 'MATCH_WON' || data.event === 'MATCH_DRAW';
      const feedbackEvent = { eventId: data.event_id, seq: 0, timeMs: data.game_time_ms, type: matchEnded ? 'MATCH_ENDED' : data.event === 'RETREAT_WARNING' ? 'RETREAT_WARNING' : data.event, ...(data.player === 'P1' ? { playerId: 'red' as const } : data.player === 'P2' ? { playerId: 'blue' as const } : {}), payload: data } as GameEvent;
      renderer?.handle(feedbackEvent); audio.handle(feedbackEvent);
      if (feedbackEvent.playerId) animateCharacter(feedbackEvent.playerId, feedbackEvent);
      if (matchReplayRecorder.isActive && snapshot) {
        matchReplayRecorder.record(snapshot, [feedbackEvent]);
        if (matchEnded) lastMatchReplay = matchReplayRecorder.finish(snapshot);
      }
      if (String(data.event).startsWith('WAVE_')) showWaveEvent(String(data.event), data);
      const feedbackPlayer = data.player === 'P1' ? 'red' : data.player === 'P2' ? 'blue' : undefined;
      if (feedbackEvent.type === 'PERFECT_RELEASE' && feedbackPlayer) triggerPerfect(feedbackPlayer, feedbackEvent.eventId);
      addFeed(`${data.player ?? ''} ${data.event}`);
    }
    if (data.type === 'CAST_ACK' && !data.accepted) toast(`感知提交拒绝：${data.reason ?? data.event ?? ''}`);
    if (data.type === 'CAST_ACK' && data.accepted && (data.player === 'P1' || data.player === 'P2') && typeof data.spell_id === 'string') { const player = data.player === 'P1' ? 'red' : 'blue'; const queued: GameEvent = { eventId: String(data.event_id ?? `ack-${performance.now()}`), seq: 0, timeMs: Number(data.game_time_ms ?? snapshot?.timeMs ?? 0), type: 'SPELL_QUEUED', playerId: player, payload: { spellId: data.spell_id } }; audio.handle(queued); if (matchReplayRecorder.isActive && snapshot) matchReplayRecorder.record(snapshot, [queued]); animateCharacter(player, queued); showActionCue(player, data.spell_id); }
    update();
  };
  socket.onclose = () => { audio.clearSession(); if (screen === 'arena') toast('WebSocket 已断开 · PTT 已清理，请重连或重开'); update(); };
}
app.addEventListener('click', (event) => { const target = (event.target as Element).closest<HTMLButtonElement>('[data-zone]'); if (target) setZone(target.dataset.zone as keyof typeof ZONE_RATIO); });
window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (screen === 'setup' && event.code === 'Enter') { event.preventDefault(); startSelected(); return; }
  if (screen !== 'arena') return;
  if (event.code === 'KeyH') { event.preventDefault(); toggleDebugDrawer(); return; }
  if (event.code === 'KeyW' || event.code === 'KeyI') document.querySelector(`#character-${event.code === 'KeyW' ? 'red' : 'blue'}`)?.classList.add('manual-block');
  if (event.code === 'Space') { event.preventDefault(); togglePause(); return; }
  if (event.code === 'F2') { event.preventDefault(); startSelected(); return; }
  if (event.code === 'Escape') { renderSetup(); return; }
  if (event.code === 'Digit1' || event.code === 'Digit2') { setZone(event.code === 'Digit1' ? 'CLOSE' : 'FAR'); return; }
  const redIndex = RED_KEYS.indexOf(event.code); const blueIndex = BLUE_KEYS.indexOf(event.code);
  if (redIndex >= 0) submit('red', SPELLS.red[redIndex]!); else if (blueIndex >= 0) submit('blue', SPELLS.blue[blueIndex]!);
});
window.addEventListener('keyup', (event) => {
  if (event.code === 'KeyW') document.querySelector('#character-red')?.classList.remove('manual-block');
  if (event.code === 'KeyI') document.querySelector('#character-blue')?.classList.remove('manual-block');
});
window.addEventListener('resize', () => renderer?.resize());
document.addEventListener('visibilitychange', () => { if (document.hidden && snapshot?.phase === 'RUNNING') togglePause(); lastFrame = performance.now(); });
function frame(now: number): void {
  const delta = Math.max(0, now - lastFrame); lastFrame = now;
  if (screen === 'arena') {
    if (demo) { demo.update(now); if (demo.finished && matchReplayPlaying) { matchReplayPlaying = false; document.querySelector('#result')?.classList.remove('hidden'); } if (demo.finished && demoLoop && demoScenario) { demo = new DemoPlayer(demoScenario, (frame: DemoFrame) => { for (const event of frame.events) { renderer?.handle(event); audio.handle(event); if (event.playerId) animateCharacter(event.playerId, event); addFeed(eventLabel(event)); } snapshot = frame.snapshot; renderer?.sync(snapshot); }, DEMO_SPEED); demo.play(); } }
    if (bridge) { bridge.advanceTo(bridge.getEngine().snapshot().timeMs + delta); snapshot = bridge.getEngine().snapshot(); for (const event of bridge.getEngine().events.slice(eventCursor)) { renderer?.handle(event); audio.handle(event); if (event.playerId) animateCharacter(event.playerId, event); addFeed(eventLabel(event)); } eventCursor = bridge.getEngine().events.length; }
    else if (engine && engine.snapshot().phase === 'RUNNING') { bot?.update(engine); targetTime += delta; engine.advanceTo(targetTime); processEvents(); snapshot = engine.snapshot(); }
    update(); renderer?.sync(snapshot); renderer?.draw(delta);
  }
  requestAnimationFrame(frame);
}
renderSetup(); requestAnimationFrame(frame);

async function playMatchReplay(): Promise<boolean> {
  if (!lastMatchReplay || screen !== 'arena' || replayAuthorizedMatchId !== lastMatchReplay.finalSnapshot.matchId) return false;
  matchReplayPlaying = true;
  await audio.unlock(); renderer?.reset(); snapshot = structuredClone(lastMatchReplay.frames[0]!.snapshot);
  audio.startReplay();
  demoScenario = lastMatchReplay; demoName = lastMatchReplay.name; demoLoop = false;
  demo = new DemoPlayer(lastMatchReplay, (frame: DemoFrame) => { for (const event of frame.events) { renderer?.handle(event); audio.handle(event); if (event.playerId) animateCharacter(event.playerId, event); addFeed(eventLabel(event)); } snapshot = frame.snapshot; renderer?.sync(snapshot); }, 1);
  document.querySelector('#result')?.classList.add('hidden'); demo.play(); update(); return true;
}
declare global { interface Window { __MAGICDUEL__?: { diagnostics: () => unknown; snapshot: () => GameSnapshot | null; playDemo?: (name: string) => Promise<void>; getMatchReplay?: () => DemoScenario | null; authorizeMatchReplay?: (matchId: string) => boolean; playMatchReplay?: () => Promise<boolean>; setPtt?: (player: 'red' | 'blue', active: boolean) => void; }; } }
window.__MAGICDUEL__ = { diagnostics: () => ({ renderer: renderer?.diagnostics, audio: audio.diagnostics, demo: demoName, demoFinished: demo?.finished ?? null }), snapshot: () => snapshot, playDemo: startDemo, getMatchReplay: () => lastMatchReplay, authorizeMatchReplay: (matchId: string) => { if (!lastMatchReplay || lastMatchReplay.finalSnapshot.matchId !== matchId) return false; replayAuthorizedMatchId = matchId; return true; }, playMatchReplay, ...(params.get('demo') === '1' ? { setPtt: (player: 'red' | 'blue', active: boolean) => audio.setPtt(player, active) } : {}) };
