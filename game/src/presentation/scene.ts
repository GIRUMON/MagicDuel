import type { GameEvent, GameSnapshot, PlayerId } from '../engine/types.js';
import { recipeFor } from './recipes.js';

export interface Point { x: number; y: number }
export interface Particle extends Point { vx: number; vy: number; life: number; maxLife: number; size: number; texture: string; color: string; gravity: number; drag: number }
interface Ring extends Point { life: number; maxLife: number; radius: number; color: string; width: number }
interface Beam { from: Point; to: Point; life: number; maxLife: number; color: string; shape: string }
interface Floater extends Point { life: number; text: string; color: string }
export interface Clip extends Point { asset: string; life: number; maxLife: number; size: number; angle: number; tint: string; alpha: number; stretch: number; mirror: boolean; target?: Point | undefined; loop: boolean; follow?: PlayerId | undefined }
interface Charge { player: PlayerId; spellId: string; origin: Point; startedAt: number; duration: number }
interface Aura { player: PlayerId; kind: string; spellId: string; id: string; value: number; ratio: number }

function seeded(seed: number): () => number { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const fallback = (player: PlayerId): Point => player === 'red' ? { x: 0.22, y: 0.55 } : { x: 0.78, y: 0.55 };

/** Shared, renderer-independent presentation state. Never writes to engine/snapshot. */
export class PresentationScene {
  width = 1; height = 1; time = 0; frozen = false; lowFx = false; storm = 0;
  particles: Particle[] = []; rings: Ring[] = []; beams: Beam[] = []; floaters: Floater[] = []; clips: Clip[] = [];
  cinematic = true;
  charges = new Map<PlayerId, Charge>(); auras = new Map<string, Aura>();
  private wand = new Map<PlayerId, { point: Point; expiresAt: number }>();
  private bodies = new Map<PlayerId, { point: Point; target: Point; expiresAt: number }>();
  private random = seeded(0x5eed);
  private chargeEmit = 0;
  private ids = new Set<string>();

  constructor(private readonly snapshot: () => GameSnapshot | null) {}
  resize(width: number, height: number): void { this.width = Math.max(1, width); this.height = Math.max(1, height); }
  setWand(player: PlayerId, x: number | null, y: number | null): void {
    if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) this.wand.delete(player);
    else this.wand.set(player, { point: { x: Math.max(0, Math.min(1, 1 - x)), y: Math.max(0, Math.min(1, y)) }, expiresAt: this.time + 500 });
  }
  origin(player: PlayerId): Point {
    const entry = this.wand.get(player);
    const p = entry && entry.expiresAt > this.time ? entry.point : fallback(player);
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
    if (entry) { entry.target = point; entry.expiresAt = this.time + 500; }
    else this.bodies.set(player, { point, target: point, expiresAt: this.time + 500 });
  }
  reset(): void { this.particles = []; this.rings = []; this.beams = []; this.floaters = []; this.clips = []; this.charges.clear(); this.auras.clear(); this.wand.clear(); this.bodies.clear(); this.ids.clear(); this.storm = 0; this.frozen = false; this.random = seeded(0x5eed); this.chargeEmit = 0; }
  private seen(event: GameEvent): boolean { if (!event.eventId || this.ids.has(event.eventId)) return true; this.ids.add(event.eventId); if (this.ids.size > 4096) this.ids.delete(this.ids.values().next().value!); return false; }
  private burst(p: Point, texture: string, color: string, count: number, speed: number, life = 650): void {
    const n = this.lowFx ? Math.ceil(count * 0.2) : this.cinematic ? Math.ceil(count * 0.28) : count;
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= (this.lowFx ? 160 : 520)) this.particles.shift();
      const angle = this.random() * Math.PI * 2; const velocity = speed * (0.2 + this.random() * 0.8); const maxLife = life * (0.55 + this.random() * 0.8);
      this.particles.push({ ...p, texture, color, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity, life: maxLife, maxLife, size: 8 + this.random() * 24, gravity: 24, drag: 0.975 });
    }
  }
  private ring(p: Point, color: string, radius: number, width = 3, life = 480): void { this.rings.push({ ...p, color, radius, width, life, maxLife: life }); }
  private text(player: PlayerId, text: string, color: string): void { this.floaters.push({ ...this.body(player), x: this.body(player).x, y: this.body(player).y - 55, text, color, life: 900 }); if (this.floaters.length > 12) this.floaters.shift(); }
  private clip(asset: string, at: Point, color: string, size: number, life: number, angle = 0, alpha = 1, stretch = 1, mirror = false, target?: Point, loop = false, follow?: PlayerId): void {
    if (this.clips.length >= (this.lowFx ? 6 : 16)) this.clips.shift();
    this.clips.push({ ...at, asset, size, life, maxLife: life, angle, tint: color, alpha, stretch, mirror, target, loop, follow });
  }

  handle(event: GameEvent): void {
    if (this.seen(event)) return;
    if (event.type === 'MATCH_STARTED') this.reset();
    if (event.type === 'MATCH_PAUSED') this.frozen = true;
    if (event.type === 'MATCH_RESUMED') this.frozen = false;
    if (event.type === 'MATCH_ENDED' || event.type === 'MATCH_ABORTED') { this.charges.clear(); this.beams = []; this.clips = []; }
    if (event.type === 'STORM_STAGE_CHANGED') this.storm = Number(event.payload.stage);
    if (!event.playerId) return;
    const player = event.playerId; const recipe = recipeFor(event.payload.spellId); const origin = this.origin(player); const target = this.body(player === 'red' ? 'blue' : 'red');
    switch (event.type) {
      case 'CAST_STARTED': {
        const duration = Math.max(1, Number(event.payload.completesAtMs) - Number(event.payload.startedAtMs));
        this.charges.set(player, { player, spellId: String(event.payload.spellId), origin, startedAt: this.time, duration });
        if (String(event.payload.spellId) === 'avada') this.clip('portal', origin, recipe.color, 140, Math.max(60000, duration), 0, 0.85, 1, false, undefined, true, player);
        this.ring(origin, recipe.color, 28, 2, duration); break;
      }
      case 'SPELL_INTERRUPTED': {
        this.charges.delete(player); this.clips = this.clips.filter((clip) => !(clip.loop && clip.asset === 'portal' && clip.follow === player)); this.burst(origin, 'smoke_01', '#a67cff', 24, 150, 500); this.ring(origin, '#d48cff', 60, 2, 350); this.text(player, '施法中断', '#ff9be8'); break;
      }
      case 'INVALID_DIST': this.burst(origin, 'smoke_01', '#ffd166', 8, 65, 350); this.text(player, '哑火 · 距离不符', '#ffd166'); break;
      case 'SPELL_RESOLVED': {
        this.charges.delete(player); this.clips = this.clips.filter((clip) => !(clip.loop && clip.asset === 'portal' && clip.follow === player)); const shape = recipe.shape;
        if (shape === 'shield') { this.clip(recipe.clip, origin, recipe.color, 180, 900, 0, 0.9, 1, false, undefined, true, player); this.ring(origin, recipe.color, 115, 2, 700); }
        else if (shape === 'heal') { this.clip(recipe.clip, this.body(player), recipe.color, 230, 1200, 0, 0.8, 1, false, undefined, true, player); }
        else if (shape === 'mist') { this.clip(recipe.clip, this.body(player), '#2a163f', 240, 1500, 0, 0.7, 1.2, false, undefined, true, player); }
        else if (shape === 'flame') { this.clip(recipe.clip, origin, recipe.color, 170, 520, Math.atan2(target.y - origin.y, target.x - origin.x), 1, 2.5, false, target); }
        else { this.clip(recipe.clip, origin, recipe.color, shape === 'beam' ? 260 : 180, shape === 'beam' ? 850 : 620, Math.atan2(target.y - origin.y, target.x - origin.x), 1, shape === 'beam' ? 2.8 : 1.6, false, target); }
        if (!['shield', 'heal', 'mist'].includes(shape)) this.beams.push({ from: origin, to: target, life: shape === 'beam' ? 620 : 380, maxLife: shape === 'beam' ? 620 : 380, color: recipe.color, shape });
        this.burst(origin, recipe.texture, recipe.color, shape === 'beam' ? 24 : 10, shape === 'beam' ? 220 : 120);
        if (shape === 'beam') this.ring(origin, recipe.core, 90, 2, 400);
        break;
      }
      case 'DAMAGE_APPLIED': {
        const hp = Number(event.payload.hpDamage); const absorbed = Number(event.payload.absorbed); const reflected = Number(event.payload.reflected);
        if (absorbed > 0) { this.clip('shield-block', this.body(player), '#62cfff', 190, 520, 0, 1, 1, true, undefined, false, player); this.ring(this.body(player), '#7ddfff', 58, 2, 330); this.burst(this.body(player), 'magic_02', '#7ddfff', 6, 110, 420); }
        if (hp > 0) { this.clip(recipe.clip, this.body(player), recipe.color, 170 + Math.min(90, hp * 3), 800, 0, 1, 1, false, undefined, false, player); this.burst(this.body(player), recipe.texture, recipe.color, Math.min(24, 6 + hp), 150 + hp * 3); this.ring(this.body(player), recipe.core, 32 + hp, 2, 360); this.text(player, `−${Math.round(hp * 10) / 10}`, '#ff8090'); }
        if (reflected > 0) { const source = event.payload.sourcePlayer as PlayerId | undefined; if (source) this.beams.push({ from: this.body(player), to: this.body(source), life: 400, maxLife: 400, color: '#c792ff', shape: 'reflect' }); this.text(player, `反射 ${Math.round(reflected * 10) / 10}`, '#d6a5ff'); }
        break;
      }
      case 'SHIELD_BROKEN': this.clip('shield-block', this.body(player), '#9feeff', 280, 700, 0, 1, 1.3, true, undefined, false, player); this.clip('shockwave', this.body(player), '#9feeff', 240, 650); this.ring(this.body(player), '#9feeff', 125, 2, 550); this.burst(this.body(player), 'magic_02', '#9feeff', 18, 230, 700); this.text(player, event.payload.reason === 'expired' ? '护盾消散' : '护盾破裂', '#9feeff'); break;
      case 'REFLECT_TRIGGERED': this.clip('shield-block', this.body(player), '#d9b3ff', 210, 500, 0, 1, 1, true, undefined, false, player); this.ring(this.body(player), '#d9b3ff', 90, 2, 420); break;
      case 'HEAL_APPLIED': this.text(player, `+${Math.round(Number(event.payload.amount) * 10) / 10}`, '#ffe49a'); this.burst(this.body(player), 'light_01', '#ffd98a', 18, 70, 900); break;
      case 'STATUS_APPLIED': if (event.payload.kind === 'periodicDamage') this.text(player, '痛苦缠绕', '#e58cff'); break;
      case 'STATUS_EXPIRED': if (event.payload.reason === 'dispel') { this.ring(this.body(player), '#ffe7a3', 75, 3, 550); this.text(player, '净化', '#ffe7a3'); } break;
      case 'RETREAT_WARNING': this.ring(this.body(player), '#ff5975', 110, 4, 650); break;
      case 'RETREAT_CHECK_SUCCEEDED': this.text(player, '脱离成功', '#7dffb0'); break;
      case 'MATCH_ENDED': { const winner = event.payload.winner; if (winner === 'red' || winner === 'blue') { const p = this.body(winner); this.burst(p, 'light_01', '#ffe6a3', 70, 260, 1600); this.ring(p, '#ffe6a3', 170, 5, 1500); } break; }
      default: break;
    }
  }

  sync(snapshot: GameSnapshot | null): void {
    if (!snapshot) return;
    this.storm = snapshot.stormStage;
    this.frozen = snapshot.phase === 'PAUSED';
    if (snapshot.phase === 'SETUP' || snapshot.phase === 'FINISHED' || snapshot.phase === 'ABORTED') this.charges.clear();
    for (const id of ['red', 'blue'] as const) {
      const player = snapshot.players[id]; const cast = player.currentCast;
      if (!cast) { this.charges.delete(id); this.clips = this.clips.filter((clip) => !(clip.loop && clip.asset === 'portal' && clip.follow === id)); continue; }
      const charge = this.charges.get(id);
      const duration = cast.completesAtMs - cast.startedAtMs;
      if (!charge || charge.spellId !== cast.spellId) this.charges.set(id, { player: id, spellId: cast.spellId, origin: this.origin(id), startedAt: this.time - (snapshot.timeMs - cast.startedAtMs), duration });
      else { charge.duration = duration; charge.origin = this.origin(id); }
    }
    const active = new Set<string>();
    for (const id of ['red', 'blue'] as const) for (const status of snapshot.players[id].statuses) {
      if (!['shield', 'reflect', 'reduction', 'periodicDamage', 'stability'].includes(status.kind)) continue;
      const key = `${id}:${status.id}`; active.add(key);
      this.auras.set(key, { player: id, kind: status.kind, spellId: status.sourceSpellId, id: status.id, value: status.value, ratio: status.ratio ?? 0 });
    }
    for (const key of this.auras.keys()) if (!active.has(key)) this.auras.delete(key);
  }

  draw(deltaMs: number): number {
    if (this.frozen) deltaMs = 0;
    const dt = Math.min(50, deltaMs) / 1000; this.time += deltaMs;
    for (const p of this.particles) { p.life -= deltaMs; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.gravity * dt; p.vx *= p.drag; p.vy *= p.drag; }
    this.particles = this.particles.filter((p) => p.life > 0);
    this.chargeEmit += deltaMs;
    while (this.chargeEmit >= 45) {
      this.chargeEmit -= 45;
      for (const charge of this.charges.values()) {
        if (this.particles.length >= (this.lowFx ? 160 : 520)) break;
        const recipe = recipeFor(charge.spellId); const angle = this.random() * Math.PI * 2; const radius = 35 + this.random() * 45; const life = 450 + this.random() * 250;
        this.particles.push({ x: charge.origin.x + Math.cos(angle) * radius, y: charge.origin.y + Math.sin(angle) * radius, vx: -Math.cos(angle) * radius * 2.4, vy: -Math.sin(angle) * radius * 2.4, life, maxLife: life, size: 10 + this.random() * 18, texture: recipe.texture, color: recipe.core, gravity: 0, drag: 1 });
      }
    }
    for (const entry of this.bodies.values()) { const dx = (entry.target.x - entry.point.x) * this.width; const dy = (entry.target.y - entry.point.y) * this.height; const distance = Math.hypot(dx, dy); if (distance > 0.5) { const step = Math.min(distance, dt * 650); entry.point.x += dx / distance * step / this.width; entry.point.y += dy / distance * step / this.height; } }
    for (const charge of this.charges.values()) if (charge.spellId === 'avada') { const portal = [...this.clips].reverse().find((clip) => clip.loop && clip.asset === 'portal'); if (portal) { portal.x = charge.origin.x; portal.y = charge.origin.y; } }
    for (const clip of this.clips) { clip.life -= deltaMs; if (clip.loop && clip.asset === 'portal') clip.angle += dt * 2.4; if (clip.target) { clip.target = this.body(clip.target.x < this.width / 2 ? 'red' : 'blue'); clip.x += (clip.target.x - clip.x) * Math.min(1, dt * 12); clip.y += (clip.target.y - clip.y) * Math.min(1, dt * 12); } else if (clip.follow) { const p = this.body(clip.follow); clip.x += (p.x - clip.x) * Math.min(1, dt * 8); clip.y += (p.y - clip.y) * Math.min(1, dt * 8); } }
    this.clips = this.clips.filter((clip) => clip.life > 0);
    for (const r of this.rings) r.life -= deltaMs; this.rings = this.rings.filter((r) => r.life > 0);
    for (const b of this.beams) b.life -= deltaMs; this.beams = this.beams.filter((b) => b.life > 0);
    for (const f of this.floaters) { f.life -= deltaMs; f.y -= 30 * dt; } this.floaters = this.floaters.filter((f) => f.life > 0);
    return dt;
  }
}
