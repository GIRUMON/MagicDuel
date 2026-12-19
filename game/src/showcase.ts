import { AudioBus } from './presentation/audio.js';
import { EffectsRenderer } from './presentation/effects.js';

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const renderer = new EffectsRenderer(canvas, () => null);
const audio = new AudioBus();
const spells = [
  ['stupify', '昏昏倒地', '红金能量爆发'], ['protego', '铁甲护身', '银蓝屏障 / 反弹'], ['expelliarmus', '除你武器', '定向冲击 / 空气扭曲'],
  ['episkey', '愈合如初', '金色能量环绕'], ['incendio', '火焰熊熊', '橙红翻卷能量'], ['crucio', '钻心剜骨', '暗紫电弧 / 持续缠绕'],
  ['dark_mist', '黑雾笼罩', '分层翻滚黑雾'], ['avada', '阿瓦达索命', '幽绿蓄力 / 猛烈爆发'],
] as const;
const durations: Record<string, number> = { stupify: 500, protego: 400, expelliarmus: 700, episkey: 900, incendio: 700, crucio: 900, dark_mist: 800, avada: 3500 };
let seq = 0; let now = 0; let lost = false; let timers: number[] = [];
const bodies = { red: { x: 0.22, y: 0.52 }, blue: { x: 0.78, y: 0.52 } };
const wands = { red: { x: 0.31, y: 0.42 }, blue: { x: 0.69, y: 0.42 } };
function status(text: string): void { document.querySelector('#status')!.textContent = text; }
function event(type: string, player: 'red' | 'blue' | undefined, payload: Record<string, unknown>): void {
  const e = { eventId: `showcase-${++seq}`, seq, timeMs: now, type, playerId: player, payload } as Parameters<AudioBus['handle']>[0];
  renderer.handle(e); audio.handle(e);
}
function move(): void {
  for (const id of ['red', 'blue'] as const) { renderer.setBody(id, lost ? null : bodies[id].x, lost ? null : bodies[id].y); renderer.setWand(id, lost ? null : wands[id].x, lost ? null : wands[id].y); }
  document.querySelector('#tracking')!.textContent = lost ? 'LOST · HOLD LAST POSITION' : 'TRACKING';
  document.querySelectorAll<HTMLElement>('.person').forEach((el) => { el.style.opacity = lost ? '0.3' : '1'; });
}
function cast(id: string, player: 'red' | 'blue' = 'red', reset = true): void {
  void audio.unlock(); if (reset) clearTimers(); now += 20;
  event('CAST_STARTED', player, { spellId: id, startedAtMs: now, completesAtMs: now + durations[id] });
  status(`${id} 蓄力 ${durations[id] / 1000}s；方向键移动，L 测试坐标丢失`);
  const delay = id === 'avada' ? 2300 : durations[id] - 30;
  timers.push(window.setTimeout(() => {
    event('SPELL_RESOLVED', player, { spellId: id }); now += 20;
    if (id === 'protego') { event('STATUS_APPLIED', player, { spellId: id, kind: 'shield', value: 30 }); status('铁甲护身：屏障持续；可点击格挡 / 反弹 / 破碎'); return; }
    if (id === 'episkey') { event('HEAL_APPLIED', player, { amount: 20 }); status('愈合如初：金色净化与治疗演出'); return; }
    if (id === 'dark_mist') { event('STATUS_APPLIED', player, { spellId: id, kind: 'reduction', value: 0.25 }); status('黑雾笼罩：持续减伤状态演出'); return; }
    if (id === 'crucio') { event('STATUS_APPLIED', player === 'red' ? 'blue' : 'red', { spellId: id, kind: 'periodicDamage' }); status('钻心剜骨：持续伤害状态演出'); }
    event('DAMAGE_APPLIED', player === 'red' ? 'blue' : 'red', { sourceSpellId: id, hpDamage: id === 'avada' ? 55 : 20, absorbed: 0, reflected: 0 });
    status(`${id} 释放完成；真实对局伤害时刻仍只由引擎决定`);
  }, delay));
}
function clearTimers(): void { for (const timer of timers) window.clearTimeout(timer); timers = []; renderer.reset(); audio.clearSession(); }
document.querySelector('#spells')!.innerHTML = spells.map(([id, name, desc]) => `<button data-spell="${id}"><b>${name}</b><small>${id} · ${desc}</small></button>`).join('');
document.querySelectorAll<HTMLButtonElement>('[data-spell]').forEach((button) => button.addEventListener('click', () => cast(button.dataset.spell!)));
document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((button) => button.addEventListener('click', () => {
  void audio.unlock(); const action = button.dataset.action!;
  if (action === 'shield') event('DAMAGE_APPLIED', 'red', { sourceSpellId: 'incendio', hpDamage: 0, absorbed: 11, reflected: 0 });
  if (action === 'reflect') { event('REFLECT_TRIGGERED', 'red', { reflected: 11 }); event('DAMAGE_APPLIED', 'blue', { sourceSpellId: 'protego', hpDamage: 11, absorbed: 0, reflected: 11, sourcePlayer: 'red' }); }
  if (action === 'break') { event('SHIELD_BROKEN', 'red', { reason: 'depleted' }); event('DAMAGE_APPLIED', 'red', { sourceSpellId: 'crucio', hpDamage: 4, absorbed: 0, reflected: 0 }); }
  if (action === 'interrupt') { event('SPELL_INTERRUPTED', 'blue', { spellId: 'avada' }); status('阿瓦达中途打断：蓄力影视层与循环音立即移除'); }
  if (action === 'invalid') { event('INVALID_DIST', 'red', { spellId: 'expelliarmus' }); document.querySelector<HTMLElement>('#warning')!.style.display = 'block'; timers.push(window.setTimeout(() => document.querySelector<HTMLElement>('#warning')!.style.display = 'none', 1200)); }
  if (action === 'loss') { lost = !lost; move(); status(lost ? '坐标丢失：保持最后位置并平滑降级' : '坐标恢复：重新跟踪'); }
  if (action === 'all') { clearTimers(); spells.forEach(([id], index) => timers.push(window.setTimeout(() => cast(id, id === 'avada' || id === 'incendio' || id === 'crucio' || id === 'dark_mist' ? 'blue' : 'red', false), index * 120))); }
  if (action === 'ptt1') audio.setPtt('red', true);
  if (action === 'ptt2') audio.setPtt('blue', true);
  if (action === 'ptt-off') { audio.setPtt('red', false); audio.setPtt('blue', false); }
  if (action === 'mute') audio.setMuted(!audio.isMuted());
  status(`${action} · PTT=${audio.isDucking()} · 影视层 ${renderer.diagnostics.clipsLoaded}/27`);
}));
window.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 0.05 : 0.015;
  if (e.code === 'KeyX') { lost = !lost; move(); return; }
  if (lost) return;
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (e.code === 'ArrowLeft') bodies.blue.x = Math.max(0.52, bodies.blue.x - step);
  if (e.code === 'ArrowRight') bodies.blue.x = Math.min(0.95, bodies.blue.x + step);
  if (e.code === 'ArrowUp') bodies.blue.y = Math.max(0.15, bodies.blue.y - step);
  if (e.code === 'ArrowDown') bodies.blue.y = Math.min(0.85, bodies.blue.y + step);
  if (e.code === 'KeyA') bodies.red.x = Math.max(0.05, bodies.red.x - step);
  if (e.code === 'KeyD') bodies.red.x = Math.min(0.48, bodies.red.x + step);
  if (e.code === 'KeyW') bodies.red.y = Math.max(0.15, bodies.red.y - step);
  if (e.code === 'KeyS') bodies.red.y = Math.min(0.85, bodies.red.y + step);
  if (e.code === 'KeyJ') wands.red.x = Math.max(0, wands.red.x - step);
  if (e.code === 'KeyL') wands.red.x = Math.min(1, wands.red.x + step);
  if (e.code === 'KeyI') wands.red.y = Math.max(0, wands.red.y - step);
  if (e.code === 'KeyK') wands.red.y = Math.min(1, wands.red.y + step);
  if (e.code === 'KeyT') wands.blue.x = Math.max(0, wands.blue.x - step);
  if (e.code === 'KeyG') wands.blue.x = Math.min(1, wands.blue.x + step);
  if (e.code === 'KeyF') wands.blue.y = Math.max(0, wands.blue.y - step);
  if (e.code === 'KeyH') wands.blue.y = Math.min(1, wands.blue.y + step);
  move();
});
window.addEventListener('resize', () => renderer.resize());
move();
let last = performance.now(); let frames = 0; let start = last;
function frame(t: number): void { const delta = t - last; last = t; now = t; renderer.draw(delta); frames++; if (t - start > 500) { document.querySelector('#fps')!.textContent = String(Math.round(frames * 1000 / (t - start))); frames = 0; start = t; } document.querySelector('#clip-count')!.textContent = String(renderer.diagnostics.clips); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
void renderer.assets.ready.then(() => status(`就绪：${renderer.diagnostics.clipsLoaded}/27 影视素材；音效 ${audio.diagnostics.samples}（点击后解码）`));
(Object.assign(window, { __SHOWCASE__: { diagnostics: () => ({ renderer: renderer.diagnostics, audio: audio.diagnostics, lost }), cast, setPtt: (p: 'red' | 'blue', a: boolean) => audio.setPtt(p, a) } }));
