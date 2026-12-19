/* Local Joy-Con readout. The game still owns all rules, timers and results. */
const layout = JSON.parse(document.querySelector('#pad-layout').textContent);
const players = { P1: 'red', P2: 'blue' };
const zones = { CLOSE: '近距离', MID: '中距离', FAR: '远距离' };
const names = Object.fromEntries(Object.values(layout).flat().map(([, name, id]) => [id, name]));
const ranges = Object.fromEntries(Object.values(layout).flat().map(([, , id, allowed]) => [id, allowed]));
function movement(id, zone) {
  const order = Object.keys(zones);
  const allowed = ranges[id];
  if (!allowed || !zones[zone] || allowed.includes(zone)) return '距离不符';
  return order.indexOf(zone) < order.indexOf(allowed[0]) ? '拉远' : '靠近';
}
const display = document.createElement('div');
display.id = 'handsets';
document.body.append(display);
const panels = {};
for (const [player, color] of Object.entries(players)) {
  const panel = document.createElement('section');
  panel.className = color;
  panel.innerHTML = `
    <header><b>${player} · ${player === 'P1' ? '左柄' : '右柄'}</b><span class="damage"></span></header>
    <div class="meters">
      <div>生命 <strong class="life"></strong><i></i></div>
      <div>魔力 <strong class="mana"></strong><i></i></div>
    </div>
    <div class="casting"><div class="state"></div><div class="spell"></div><i></i></div>
    <div class="next"></div>
    <div class="pressed"></div>
    <div class="keys">${layout[player].map(([key, name, id]) =>
      `<div data-spell="${id}"><kbd>${key}</kbd><b>${name}</b><span></span></div>`).join('')}
    </div><footer></footer>`;
  display.append(panel);
  panels[player] = panel;
}
const range = document.createElement('div');
range.className = 'pad-range';
display.append(range);

let enabled = true;
let match;
let cues = {};
const cue = player => cues[player] ??= {};
const now = () => performance.now();
function receipt(e) {
  if (e.type === 'HELLO_ACK') {
    match = e.match_id;
    cues = {};
    return;
  }
  if (e.match_id !== match || !Object.hasOwn(players, e.player)) return;
  const c = cue(e.player);
  if (e.type === 'CAST_ACK') {
    c.button = e.spell_id;
    c.accepted = e.accepted;
    c.inputUntil = now() + 2000;
    c.input = (e.accepted ? '已按 ' + layout[e.player].find(([, , id]) => id === e.spell_id)?.[0]
      : e.reason === 'MATCH_NOT_RUNNING' ? '未开战' : '未接收')
      + ' · ' + names[e.spell_id];
  }
  if (e.event === 'DAMAGE_APPLIED' && e.hpDamage > 0) {
    c.damage = '−' + Math.round(e.hpDamage) + ' HP';
    c.hitUntil = now() + 950;
  }
  const result = {
    SPELL_RESOLVED: '已释放', SPELL_INTERRUPTED: '被打断',
    INVALID_DIST: '需' + movement(e.spellId, e.actual), CAST_SKIPPED_MANA: '魔力不足'
  }[e.event];
  if (result && names[e.spellId]) {
    c.result = names[e.spellId] + ' · ' + result;
    c.last = e.spellId;
    c.action = result;
    c.failed = e.event !== 'SPELL_RESOLVED';
    c.resultUntil = now() + 2200;
  }
}

const ws = new URL(new URLSearchParams(location.search).get('ws'));
ws.pathname = '/pads';
const receipts = new WebSocket(ws);
receipts.onmessage = e => receipt(JSON.parse(e.data));
window.addEventListener('keydown', e => {
  if (!e.repeat && e.code === 'KeyH') enabled = !enabled;
});

function paint(player, snapshot) {
  const panel = panels[player];
  const c = cue(player);
  const p = snapshot.players[players[player]];
  const set = (sel, text) => {
    const node = panel.querySelector(sel);
    if (node.textContent !== text) node.textContent = text;
    return node;
  };
  set('.damage', now() < c.hitUntil ? c.damage : '');
  for (const [field, value, max] of [['life', p.hp, p.maxHp], ['mana', p.mp, p.maxMp]]) {
    set('.' + field, String(Math.floor(value))).nextElementSibling.style.width = value / max * 100 + '%';
  }
  const cast = p.currentCast;
  const waiting = p.state === 'WAIT_MANA' || p.state === 'WAIT_COOLDOWN';
  const head = cast?.spellId ?? (waiting ? p.queue[0]?.spellId : null);
  const next = p.queue[head ? 1 : 0];
  const remaining = cast ? Math.max(0, cast.completesAtMs - snapshot.timeMs) : 0;
  const result = now() < c.resultUntil;
  const state = cast ? '施法中 · ' + (remaining / 1000).toFixed(1) + ' 秒'
    : p.state === 'WAIT_COOLDOWN' ? '等待冷却' : waiting ? '等待魔力'
    : result ? (c.failed ? '失败 · ' : '') + c.action : '当前施法';
  set('.state', state).classList.toggle('bad', !!(!head && result && c.failed));
  set('.spell', head ? names[head] : result ? names[c.last] : '待施法').classList.toggle('idle', !head && !result);
  panel.querySelector('.casting i').style.width = cast
    ? 100 * (1 - remaining / (cast.completesAtMs - cast.startedAtMs)) + '%' : '0';
  const queued = p.queue.length - (head ? 1 : 0);
  set('.next', next ? '下一招 · ' + names[next.spellId] + (queued > 1 ? ' +' + (queued - 1) : '') : '下一招 · 空');
  const input = now() < c.inputUntil;
  set('.pressed', input ? c.input : '按亮起的键施法').classList.toggle('bad', input && !c.accepted);
  for (const row of panel.querySelectorAll('[data-spell]')) {
    const id = row.dataset.spell;
    // Read the engine UI's verdict, including cooldown and mana. Never gate input here.
    const verdict = document.querySelector('[data-cast="' + id + '"] .cooldown')?.textContent;
    const ready = verdict === '可吟唱' && snapshot.phase === 'RUNNING';
    row.classList.toggle('ready', ready);
    row.classList.toggle('selected', input && c.button === id);
    row.querySelector('span').textContent = snapshot.phase !== 'RUNNING' ? '暂停'
      : ready ? '可用' : verdict === '距离不符' ? movement(id, snapshot.distance?.zone)
      : verdict === 'MP 不足' ? '缺蓝' : verdict || '—';
  }
  set('footer', result && head ? c.result : p.statuses.map(s => s.label).join(' · ')).classList.toggle('bad', !!(head && result && c.failed));
}

function update() {
  const snapshot = window.__MAGICDUEL__?.snapshot();
  const active = enabled && snapshot?.mode === 'hardware' && ['RUNNING', 'PAUSED'].includes(snapshot.phase);
  if (document.body.classList.contains('pad-mode') !== !!active) {
    document.body.classList.toggle('pad-mode', !!active);
    window.dispatchEvent(new Event('resize'));
  }
  if (!active) return;
  const connected = receipts.readyState === WebSocket.OPEN;
  range.textContent = !connected ? '提示断开 · 刷新网页' : snapshot.phase === 'PAUSED'
    ? '暂停 · 双人站回场内' : zones[snapshot.distance?.zone] || '等待距离';
  if (match !== snapshot.matchId) {
    match = snapshot.matchId;
    cues = {};
  }
  for (const player of Object.keys(players)) paint(player, snapshot);
}
setInterval(update, 65);
