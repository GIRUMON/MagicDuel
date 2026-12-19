import type { GameEvent, GameSnapshot, PlayerId } from '../engine/types.js';
import { recipeFor } from './recipes.js';

export interface Point { x: number; y: number }
interface Floater extends Point { life: number; text: string; color: string }
export interface Clip extends Point {
  asset: string; life: number; maxLife: number; size: number; angle: number; tint: string; alpha: number;
  stretch: number; mirror: boolean; target?: Point | undefined; loop: boolean; follow?: PlayerId | undefined;
  source?: 'charge' | 'status' | 'impact'; statusKey?: string | undefined; offset?: Point | undefined;
}
interface Charge { player: PlayerId; spellId: string; origin: Point; startedAt: number; duration: number }
interface Aura { player: PlayerId; kind: string; spellId: string; id: string; value: number; ratio: number }

const fallback = (player: PlayerId): Point => player === 'red' ? { x: 0.22, y: 0.55 } : { x: 0.78, y: 0.55 };

/** Renderer-independent cinematic state. Only local CC0 footage is scheduled; no generated particles/rings/beams. */
export class PresentationScene {
  width = 1; height = 1; time = 0; frozen = false; lowFx = false; storm = 0;
  floaters: Floater[] = []; clips: Clip[] = [];
  charges = new Map<PlayerId, Charge>(); auras = new Map<string, Aura>();
  private wand = new Map<PlayerId, { point: Point; expiresAt: number }>();
  private bodies = new Map<PlayerId, { point: Point; target: Point; expiresAt: number }>();
  private ids = new Set<string>();

  constructor(private readonly snapshot: () => GameSnapshot | null) {}
  resize(width: number, height: number): void { this.width = Math.max(1, width); this.height = Math.max(1, height); }
  setWand(player: PlayerId, x: number | null, y: number | null): void {
    if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) this.wand.delete(player);
    else this.wand.set(player, { point: { x: Math.max(0, Math.min(1, 1 - x)), y: Math.max(0, Math.min(1, y)) }, expiresAt: this.time + 500 });
  }
  origin(player: PlayerId): Point {
    const entry = this.wand.get(player); const p = entry && entry.expiresAt > this.time ? entry.point : fallback(player);
    return { x: p.x * this.width, y: p.y * this.height };
  }
  body(player: PlayerId): Point {
    const entry = this.bodies.get(player);
    if (!entry) { const p = fallback(player); return { x: p.x * this.width, y: p.y * this.height }; }
    if (entry.expiresAt <= this.time) { entry.point = { ...entry.target }; entry.expiresAt = Infinity; }
    return { x: entry.point.x * this.width, y: entry.point.y * this.height };
  }
  setBody(player: PlayerId, x: number | null, y: number | null): void {
    if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) { const entry = this.bodies.get(player); if (entry) entry.expiresAt = this.time; return; }
    const point = { x: Math.max(0, Math.min(1, 1 - x)), y: Math.max(0, Math.min(1, y)) };
    const entry = this.bodies.get(player);
    if (entry) { entry.target = point; entry.expiresAt = this.time + 500; } else this.bodies.set(player, { point, target: point, expiresAt: this.time + 500 });
  }
  reset(): void { this.floaters = []; this.clips = []; this.charges.clear(); this.auras.clear(); this.wand.clear(); this.bodies.clear(); this.ids.clear(); this.storm = 0; this.frozen = false; }
  private seen(event: GameEvent): boolean { if (!event.eventId || this.ids.has(event.eventId)) return true; this.ids.add(event.eventId); if (this.ids.size > 4096) this.ids.delete(this.ids.values().next().value!); return false; }
  private text(player: PlayerId, text: string, color: string): void { const p = this.body(player); this.floaters.push({ x: p.x, y: p.y - 55, text, color, life: 900 }); if (this.floaters.length > 12) this.floaters.shift(); }
  private clip(asset: string, at: Point, color: string, size: number, life: number, angle = 0, alpha = 1, stretch = 1, mirror = false, target?: Point, loop = false, follow?: PlayerId, source: Clip['source'] = 'impact', statusKey?: string, offset?: Point): Clip {
    if (this.clips.length >= (this.lowFx ? 8 : 24)) this.clips.shift();
    const entry: Clip = { ...at, asset, size, life, maxLife: life, angle, tint: color, alpha, stretch, mirror, target, loop, follow, source, statusKey, offset };
    this.clips.push(entry); return entry;
  }
  private stopCharge(player: PlayerId): void { this.charges.delete(player); this.clips = this.clips.filter((clip) => !(clip.source === 'charge' && clip.follow === player)); }
  private chargeClip(player: PlayerId, spellId: string, at: Point, size = 130): void {
    const recipe = recipeFor(spellId);
    this.clip(recipe.chargeAsset, at, recipe.color, size, 60000, 0, 0.9, 1, false, undefined, true, player, 'charge');
  }
  private impact(spellId: string, player: PlayerId, at: Point, hp = 20): void {
    const recipe = recipeFor(spellId); const size = recipe.shape === 'beam' ? 330 : 170 + Math.min(120, hp * 3);
    this.clip(recipe.clip, at, recipe.color, size, recipe.shape === 'beam' ? 1100 : 850);
    if (recipe.shape !== 'beam') this.clip('burst-white', at, recipe.core, size * 0.7, 500, 0, 0.5);
  }

  handle(event: GameEvent): void {
    if (this.seen(event)) return;
    if (event.type === 'MATCH_STARTED') this.reset();
    if (event.type === 'MATCH_PAUSED') this.frozen = true;
    if (event.type === 'MATCH_RESUMED') this.frozen = false;
    if (event.type === 'MATCH_ENDED' || event.type === 'MATCH_ABORTED') { this.charges.clear(); this.clips = []; }
    if (event.type === 'STORM_STAGE_CHANGED') this.storm = Number(event.payload.stage);
    if (event.type === 'WAVE_STARTED') {
      for (const player of ['red', 'blue'] as const) { this.clip('shockwave', this.origin(player), player === 'red' ? '#ff596d' : '#8b7cff', 220, 3000); this.text(player, '对波 · 稳住', '#b37b0b'); }
      return;
    }
    if (event.type === 'WAVE_RESOLVED') {
      const winner = event.payload.winner;
      if (winner === 'red' || winner === 'blue') { this.clip('burst-white', this.origin(winner), '#ffe6a3', 300, 1000); this.text(winner, '稳住了！', '#13865b'); this.text(winner === 'red' ? 'blue' : 'red', '咒语失效', '#bd354d'); }
      return;
    }
    if (event.type === 'WAVE_UNRESOLVED') { for (const player of ['red', 'blue'] as const) this.text(player, event.payload.reason === 'tie' ? '稳度相同' : '动作数据不足', '#8b650e'); return; }
    if (!event.playerId) return;
    const player = event.playerId; const recipe = recipeFor(event.payload.spellId); const origin = this.origin(player); const target = this.body(player === 'red' ? 'blue' : 'red');
    switch (event.type) {
      case 'CAST_STARTED': {
        const duration = Math.max(1, Number(event.payload.completesAtMs) - Number(event.payload.startedAtMs));
        this.stopCharge(player); this.charges.set(player, { player, spellId: String(event.payload.spellId), origin, startedAt: this.time, duration });
        this.chargeClip(player, String(event.payload.spellId), origin, recipe.shape === 'beam' ? 180 : recipe.shape === 'flame' ? 140 : 120); break;
      }
      case 'SPELL_INTERRUPTED': this.stopCharge(player); this.clip('burst-purple', origin, '#a67cff', 100, 420, 0, 0.7); this.text(player, '施法中断', '#ff9be8'); break;
      case 'INVALID_DIST': this.clip('burst-orange', origin, '#ffd166', 90, 350, 0, 0.7); this.text(player, '哑火 · 距离不符', '#ffd166'); break;
      case 'SPELL_RESOLVED': {
        this.stopCharge(player); const shape = recipe.shape;
        if (shape === 'shield') this.clip('shield-front', this.body(player), recipe.color, 240, 1200, 0, 0.9, 1, false, undefined, true, player);
        else if (shape === 'heal') this.clip('aura-orange', this.body(player), recipe.color, 260, 1400, 0, 0.85, 1, false, undefined, true, player);
        else if (shape === 'mist') this.clip('fire-purple', this.body(player), '#2a163f', 260, 1600, 0, 0.75, 1.2, false, undefined, true, player);
        else if (shape === 'flame') this.clip('ground-fire-red', target, recipe.color, 300, 1200);
        else { this.clip(recipe.clip, origin, recipe.color, shape === 'beam' ? 380 : 260, shape === 'beam' ? 1000 : 700, Math.atan2(target.y - origin.y, target.x - origin.x), 1, shape === 'beam' ? 3.2 : 2, false, target); }
        if (['bolt', 'spiral', 'beam'].includes(shape)) this.clip('burst-white', origin, recipe.core, 150, 450, 0, 0.65);
        break;
      }
      case 'DAMAGE_APPLIED': {
        const hp = Number(event.payload.hpDamage); const absorbed = Number(event.payload.absorbed); const reflected = Number(event.payload.reflected);
        if (absorbed > 0) this.clip('shield-front', this.body(player), '#62cfff', 250, 600, 0, 1, 1, false, undefined, false, player);
        if (hp > 0) { this.impact(String(event.payload.sourceSpellId ?? event.payload.spellId), player, this.body(player), hp); this.text(player, `−${Math.round(hp * 10) / 10}`, '#ff8090'); }
        if (reflected > 0) { const source = event.payload.sourcePlayer as PlayerId | undefined; if (source) this.clip('beam-gold', this.body(player), '#c792ff', 280, 650, Math.atan2(this.body(source).y - this.body(player).y, this.body(source).x - this.body(player).x), 1, 2, false, this.body(source)); this.text(player, `反射 ${Math.round(reflected * 10) / 10}`, '#d6a5ff'); }
        break;
      }
      case 'SHIELD_BROKEN': this.clip('shield-side', this.body(player), '#9feeff', 300, 850, 0, 1, 1.3, true, undefined, false, player); this.clip('shockwave', this.body(player), '#9feeff', 280, 700); this.text(player, event.payload.reason === 'expired' ? '护盾消散' : '护盾破裂', '#9feeff'); break;
      case 'REFLECT_TRIGGERED': this.clip('shield-front', this.body(player), '#d9b3ff', 270, 650, 0, 1, 1, false, undefined, false, player); break;
      case 'HEAL_APPLIED': this.text(player, `+${Math.round(Number(event.payload.amount) * 10) / 10}`, '#ffe49a'); this.clip('aura-orange', this.body(player), '#ffd98a', 220, 900, 0, 0.8, 1, false, undefined, true, player); break;
      case 'STATUS_APPLIED': if (event.payload.kind === 'periodicDamage') this.text(player, '痛苦缠绕', '#e58cff'); break;
      case 'STATUS_EXPIRED': if (event.payload.reason === 'dispel') { this.clip('aura-orange', this.body(player), '#ffe7a3', 240, 800, 0, 0.85, 1, false, undefined, true, player); this.text(player, '净化', '#ffe7a3'); } break;
      case 'RETREAT_WARNING': this.clip('shockwave', this.body(player), '#ff5975', 220, 750); break;
      case 'RETREAT_CHECK_SUCCEEDED': this.text(player, '脱离成功', '#7dffb0'); break;
      case 'MATCH_ENDED': { const winner = event.payload.winner; if (winner === 'red' || winner === 'blue') { const p = this.body(winner); this.clip('burst-white', p, '#ffe6a3', 340, 1800); this.clip('shockwave', p, '#ffe6a3', 360, 1600); } break; }
      default: break;
    }
  }

  sync(snapshot: GameSnapshot | null): void {
    if (!snapshot) return;
    this.storm = snapshot.stormStage; this.frozen = snapshot.phase === 'PAUSED';
    if (snapshot.phase === 'SETUP' || snapshot.phase === 'FINISHED' || snapshot.phase === 'ABORTED') { this.charges.clear(); this.clips = this.clips.filter((clip) => clip.source === 'impact'); }
    for (const id of ['red', 'blue'] as const) {
      const cast = snapshot.players[id].currentCast;
      if (!cast) { if (this.charges.has(id)) this.stopCharge(id); continue; }
      const charge = this.charges.get(id); const duration = cast.completesAtMs - cast.startedAtMs;
      if (!charge || charge.spellId !== cast.spellId) {
        this.stopCharge(id); this.charges.set(id, { player: id, spellId: cast.spellId, origin: this.origin(id), startedAt: this.time - (snapshot.timeMs - cast.startedAtMs), duration });
        this.chargeClip(id, cast.spellId, this.origin(id), cast.spellId === 'avada' ? 180 : 120);
      } else { charge.duration = duration; charge.origin = this.origin(id); }
    }
    const active = new Set<string>();
    for (const id of ['red', 'blue'] as const) for (const status of snapshot.players[id].statuses) {
      if (!['shield', 'reflect', 'reduction', 'periodicDamage', 'stability'].includes(status.kind)) continue;
      const key = `${id}:${status.id}`; active.add(key);
      this.auras.set(key, { player: id, kind: status.kind, spellId: status.sourceSpellId, id: status.id, value: status.value, ratio: status.ratio ?? 0 });
      if (!this.clips.some((clip) => clip.statusKey === key)) {
        const recipe = recipeFor(status.sourceSpellId);
        const asset = status.kind === 'shield' ? 'shield-front' : status.kind === 'reflect' ? 'shield-front' : status.kind === 'reduction' ? 'fire-purple' : status.kind === 'periodicDamage' ? 'ground-fire-purple' : 'aura-purple';
        this.clip(asset, this.body(id), status.kind === 'reflect' ? '#d9b3ff' : recipe.color, status.kind === 'shield' ? 250 : 220, 60000, 0, status.kind === 'shield' ? 0.9 : 0.7, 1, false, undefined, true, id, 'status', key, { x: 0, y: -30 });
      }
    }
    for (const key of this.auras.keys()) if (!active.has(key)) this.auras.delete(key);
    this.clips = this.clips.filter((clip) => !clip.statusKey || active.has(clip.statusKey));
  }

  draw(deltaMs: number): number {
    if (this.frozen) deltaMs = 0;
    const dt = Math.min(50, deltaMs) / 1000; this.time += deltaMs;
    // A cast captures the wand tip at release; while charging, stay on the live port.
    for (const charge of this.charges.values()) charge.origin = this.origin(charge.player);
    for (const entry of this.bodies.values()) { const dx = (entry.target.x - entry.point.x) * this.width; const dy = (entry.target.y - entry.point.y) * this.height; const distance = Math.hypot(dx, dy); if (distance > 0.5) { const step = Math.min(distance, dt * 650); entry.point.x += dx / distance * step / this.width; entry.point.y += dy / distance * step / this.height; } }
    for (const clip of this.clips) {
      clip.life -= deltaMs; if (clip.loop) clip.angle += dt * (clip.asset.includes('portal') ? 0.8 : 0.25);
      if (clip.source === 'charge' && clip.follow) { const p = this.origin(clip.follow); clip.x += (p.x - clip.x) * Math.min(1, dt * 18); clip.y += (p.y - clip.y) * Math.min(1, dt * 18); }
      else if (clip.target) { clip.target = this.body(clip.target.x < this.width / 2 ? 'red' : 'blue'); clip.x += (clip.target.x - clip.x) * Math.min(1, dt * 12); clip.y += (clip.target.y - clip.y) * Math.min(1, dt * 12); }
      else if (clip.follow) { const p = this.body(clip.follow); const ox = clip.offset?.x ?? 0; const oy = clip.offset?.y ?? 0; clip.x += (p.x + ox - clip.x) * Math.min(1, dt * 8); clip.y += (p.y + oy - clip.y) * Math.min(1, dt * 8); }
    }
    this.clips = this.clips.filter((clip) => clip.life > 0);
    for (const f of this.floaters) { f.life -= deltaMs; f.y -= 30 * dt; } this.floaters = this.floaters.filter((f) => f.life > 0);
    return dt;
  }
}
