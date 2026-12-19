import type { GameEvent, GameSnapshot } from '../engine/types.js';
import { PresentationScene, type Point, type Clip } from './scene.js';
import { recipeFor } from './recipes.js';

const CLIP_FILES = [
  ['burst-red', 'energy-burst-09'], ['burst-orange', 'energy-burst-11'], ['burst-purple', 'energy-burst-10'],
  ['burst-green', 'energy-burst-07'], ['burst-green-2', 'energy-burst-14'], ['shockwave', 'energy-shockwave-02-top'],
  ['shield-block', 'magical-shield-block-01-top'], ['portal', 'teleportation-01-front'],
] as const;

export class AssetRegistry {
  readonly images = new Map<string, HTMLImageElement>();
  readonly videos = new Map<string, HTMLVideoElement>();
  readonly videoFailures: string[] = [];
  readonly ready: Promise<void>;
  failures: string[] = [];
  constructor() {
    const base = import.meta.env.BASE_URL;
    const names = ['magic_01', 'magic_02', 'magic_03', 'flame_01', 'light_01', 'smoke_01', 'trace_01'];
    this.ready = Promise.all([
      ...names.map(async (name) => {
        const image = new Image(); image.src = `${base}assets/vfx/${name}.png`;
        try { await image.decode(); this.images.set(name, image); } catch { this.failures.push(`${name}.png`); }
      }),
      ...CLIP_FILES.map(async ([id, file]) => {
        const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.preload = 'auto'; video.loop = true; video.src = `${base}assets/vfx/cinematic/${file}.webm`;
        try { await new Promise<void>((resolve, reject) => { video.onloadeddata = () => resolve(); video.onerror = () => reject(new Error(file)); setTimeout(() => reject(new Error(`timeout:${file}`)), 15000); }); this.videos.set(id, video); } catch { this.videoFailures.push(file); }
      }),
    ]).then(() => undefined);
  }
}

/** Canvas 2D production backend: cached tinted sprites, bounded particles, one RAF owned by main. */
export class EffectsRenderer {
  readonly assets = new AssetRegistry();
  private readonly context: CanvasRenderingContext2D;
  private readonly scene: PresentationScene;
  private readonly tinted = new Map<string, HTMLCanvasElement>();
  private readonly activeVideos = new Map<Clip, HTMLVideoElement>();
  private readonly tintCanvas = document.createElement('canvas');
  private readonly keyContext = this.tintCanvas.getContext('2d', { willReadFrequently: true })!;

  private ratio = 1;
  constructor(private readonly canvas: HTMLCanvasElement, snapshot: () => GameSnapshot | null) {
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) throw new Error('Canvas 2D is unavailable');
    this.context = context; this.scene = new PresentationScene(snapshot); this.resize();
  }
  dispose(): void { for (const video of this.activeVideos.values()) video.pause(); this.activeVideos.clear(); this.scene.reset(); this.assets.images.clear(); this.assets.videos.clear(); this.tinted.clear(); }
  get diagnostics() { return { backend: 'canvas', particles: this.scene.particles.length, clips: this.scene.clips.length, assetFailures: [...this.assets.failures], videoFailures: [...this.assets.videoFailures], clipsLoaded: this.assets.videos.size }; }
  resize(): void { const rect = this.canvas.getBoundingClientRect(); this.ratio = Math.min(window.devicePixelRatio || 1, this.scene.lowFx ? 1 : 1.5); this.canvas.width = Math.max(1, Math.floor(rect.width * this.ratio)); this.canvas.height = Math.max(1, Math.floor(rect.height * this.ratio)); this.scene.resize(rect.width, rect.height); }
  setLowFx(value: boolean): void { this.scene.lowFx = value; this.resize(); }
  setWand(player: 'red' | 'blue', x: number | null, y: number | null): void { this.scene.setWand(player, x, y); }
  setBody(player: 'red' | 'blue', x: number | null, y: number | null): void { this.scene.setBody(player, x, y); }
  handle(event: GameEvent): void { this.scene.handle(event); }
  sync(snapshot: GameSnapshot | null): void { this.scene.sync(snapshot); }
  reset(): void { this.scene.reset(); }
  private sprite(name: string, color: string): HTMLImageElement | HTMLCanvasElement | undefined {
    const source = this.assets.images.get(name); if (!source) return undefined;
    const key = `${name}:${color}`; const cached = this.tinted.get(key); if (cached) return cached;
    if (this.tinted.size > 40) this.tinted.clear();
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d')!; ctx.drawImage(source, 0, 0, 64, 64); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = color; ctx.fillRect(0, 0, 64, 64); ctx.globalCompositeOperation = 'source-over';
    this.tinted.set(key, canvas); return canvas;
  }
  draw(deltaMs: number): void {
    const ctx = this.context; const scene = this.scene; const dt = scene.draw(deltaMs);
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0); ctx.clearRect(0, 0, scene.width, scene.height); ctx.save(); ctx.globalCompositeOperation = 'screen';
    this.ambient(ctx, scene.time);
    this.drawClips(ctx, scene.clips);
    for (const aura of scene.auras.values()) this.aura(ctx, aura.player, aura.kind, aura.ratio, recipeFor(aura.spellId));
    for (const p of scene.particles) {
      const alpha = Math.max(0, p.life / p.maxLife); const image = this.sprite(p.texture, p.color); if (!image) continue;
      ctx.globalAlpha = alpha * 0.85; const size = p.size * (1.5 - alpha * 0.5); ctx.drawImage(image, p.x - size / 2, p.y - size / 2, size, size);
    }
    for (const r of scene.rings) { const progress = 1 - r.life / r.maxLife; ctx.globalAlpha = Math.max(0, 1 - progress) * 0.9; ctx.strokeStyle = r.color; ctx.lineWidth = r.width; ctx.beginPath(); ctx.arc(r.x, r.y, 8 + r.radius * progress, 0, Math.PI * 2); ctx.stroke(); }
    for (const charge of scene.charges.values()) this.charge(ctx, charge.player, charge.spellId, Math.min(1, (scene.time - charge.startedAt) / charge.duration));
    ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of scene.floaters) { ctx.globalAlpha = Math.min(1, f.life / 300); ctx.font = '700 22px "Microsoft YaHei", sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = '#080b18'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y); }
    ctx.globalAlpha = 1;
    if (scene.storm > 0) { ctx.globalAlpha = scene.storm >= 2 ? 0.12 : 0.06; ctx.strokeStyle = scene.storm >= 2 ? '#ff4f9b' : '#b178ff'; ctx.lineWidth = 2; for (let i = 0; i < (scene.lowFx ? 3 : 7); i++) { const x = (i * 193 + scene.time * 0.02) % scene.width; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + Math.sin(scene.time * 0.001 + i) * 24, scene.height); ctx.stroke(); } ctx.globalAlpha = 1; }
    void dt;
  }
  private drawClips(ctx: CanvasRenderingContext2D, clips: Clip[]): void {
    const alive = new Set(clips);
    for (const [clip, video] of this.activeVideos) if (!alive.has(clip)) { video.pause(); video.removeAttribute('src'); video.load(); this.activeVideos.delete(clip); }
    for (const clip of clips) {
      let video = this.activeVideos.get(clip);
      if (!video) { const source = this.assets.videos.get(clip.asset); if (!source) continue; const spawned = source.cloneNode() as HTMLVideoElement; video = spawned; spawned.muted = true; spawned.playsInline = true; spawned.loop = true; spawned.preload = 'auto'; spawned.src = source.src; if (clip.asset.startsWith('burst') || clip.asset === 'shockwave') spawned.addEventListener('loadeddata', () => { spawned.currentTime = Math.min(1.8, spawned.duration * 0.3); }, { once: true }); this.activeVideos.set(clip, spawned); void spawned.play().catch(() => undefined); }
      if (video.readyState < 2) continue;
      const source: CanvasImageSource = this.keyedFrame(video, clip.asset === 'shield-block' ? clip.tint : clip.tint === '#2a163f' ? '#2a163f' : undefined);
      const progress = 1 - clip.life / clip.maxLife; const scale = 0.82 + Math.sin(progress * Math.PI) * 0.25; const w = clip.size * scale * clip.stretch; const h = clip.size * scale;
      ctx.save(); ctx.globalCompositeOperation = clip.tint === '#2a163f' ? 'source-over' : 'lighter';
      ctx.globalAlpha = clip.alpha * Math.min(1, progress * 8) * Math.min(1, clip.life / 180);
      ctx.translate(clip.x, clip.y); ctx.rotate(clip.angle); ctx.scale(clip.mirror ? -1 : 1, 1); ctx.drawImage(source, -w / 2, -h / 2, w, h); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  private keyedFrame(video: HTMLVideoElement, tint?: string): HTMLCanvasElement {
    // Public previews are VP9 with a black matte in some decoders. Key black to alpha,
    // retaining the original glow RGB; this is an alpha-recovery step, not generated VFX.
    const canvas = this.tintCanvas; canvas.width = 256; canvas.height = 256; const ctx = this.keyContext;
    ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(video, 0, 0, 256, 256);
    const frame = ctx.getImageData(0, 0, 256, 256);
    for (let i = 0; i < frame.data.length; i += 4) { const a = Math.max(frame.data[i]!, frame.data[i + 1]!, frame.data[i + 2]!); frame.data[i + 3] = a; }
    if (tint) { const r = Number.parseInt(tint.slice(1, 3), 16) / 120; const g = Number.parseInt(tint.slice(3, 5), 16) / 255; const b = Number.parseInt(tint.slice(5, 7), 16) / 120; for (let i = 0; i < frame.data.length; i += 4) { frame.data[i] = Math.min(255, frame.data[i]! * r); frame.data[i + 1] = Math.min(255, frame.data[i + 1]! * g); frame.data[i + 2] = Math.min(255, frame.data[i + 2]! * b); } }
    ctx.putImageData(frame, 0, 0); return canvas;
  }
  private ambient(ctx: CanvasRenderingContext2D, time: number): void {
    ctx.globalAlpha = 0.16; ctx.strokeStyle = '#8b7cff'; ctx.lineWidth = 1;
    for (const [player, color] of [['red', '#ff596d'], ['blue', '#8b7cff']] as const) { const p = this.scene.body(player); ctx.strokeStyle = color; ctx.beginPath(); ctx.ellipse(p.x, p.y + 55, 72, 16, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 0.05 + Math.sin(time * 0.0015) * 0.02; ctx.fillStyle = color; ctx.fill(); }
  }
  private aura(ctx: CanvasRenderingContext2D, player: 'red' | 'blue', kind: string, ratio: number, recipe: ReturnType<typeof recipeFor>): void {
    const p = this.scene.body(player); const time = this.scene.time;
    if (kind === 'shield' || kind === 'reduction') { ctx.globalAlpha = kind === 'shield' ? 0.38 : 0.18; ctx.fillStyle = recipe.color; ctx.beginPath(); ctx.ellipse(p.x, p.y, 68, 95, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 0.8; ctx.strokeStyle = recipe.core; ctx.lineWidth = 2; ctx.stroke(); }
    if (kind === 'reflect') { ctx.globalAlpha = 0.55 + Math.sin(time * 0.012) * 0.25; ctx.strokeStyle = '#ffe6a3'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(p.x, p.y, 82, 108, 0, -Math.PI * 0.8, Math.PI * 0.25); ctx.stroke(); }
    if (kind === 'periodicDamage' || kind === 'stability') { ctx.globalAlpha = 0.28; ctx.strokeStyle = recipe.color; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(p.x, p.y, 58 + Math.sin(time * 0.006) * 8, 86, time * 0.0004, 0, Math.PI * 1.7); ctx.stroke(); }
    void ratio;
  }
  private charge(ctx: CanvasRenderingContext2D, player: 'red' | 'blue', spellId: string, progress: number): void {
    const recipe = recipeFor(spellId); const p = this.scene.origin(player); const radius = 10 + progress * (recipe.shape === 'beam' ? 30 : 18);
    const image = this.sprite(recipe.texture, recipe.color); ctx.globalAlpha = 0.7;
    if (image) { ctx.globalAlpha = 0.22; const glowSize = radius * 4; ctx.drawImage(image, p.x - glowSize / 2, p.y - glowSize / 2, glowSize, glowSize); ctx.globalAlpha = 0.85; ctx.drawImage(image, p.x - radius, p.y - radius, radius * 2, radius * 2); }
    const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, radius + 15); glow.addColorStop(0, recipe.core); glow.addColorStop(0.25, recipe.color); glow.addColorStop(1, 'transparent'); ctx.globalAlpha = 0.55; ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, radius + 15, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.95; ctx.strokeStyle = recipe.core; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, radius + 8, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.45; ctx.lineWidth = 1; for (let arc = 0; arc < 3; arc++) { ctx.beginPath(); ctx.arc(p.x, p.y, radius + 18 + arc * 5, this.scene.time * 0.002 * (arc + 1) + arc * 2, this.scene.time * 0.002 * (arc + 1) + arc * 2 + 1.2); ctx.stroke(); }
    for (let i = 0; i < (this.scene.lowFx ? 2 : 6); i++) { const angle = this.scene.time * 0.004 + i * Math.PI / 3; const r = radius + 12 + Math.sin(this.scene.time * 0.008 + i) * 8; ctx.fillStyle = recipe.core; ctx.beginPath(); ctx.arc(p.x + Math.cos(angle) * r, p.y + Math.sin(angle) * r, 1.5, 0, Math.PI * 2); ctx.fill(); }
  }
  private beam(ctx: CanvasRenderingContext2D, from: Point, to: Point, color: string, shape: string, progress: number): void {
    const alpha = Math.sin(Math.min(1, progress * 4) * Math.PI / 2) * (1 - Math.max(0, (progress - 0.55) / 0.45)); ctx.globalAlpha = Math.max(0, alpha);
    if (shape === 'beam') { const image = this.sprite('magic_01', color); if (image) { ctx.globalAlpha = alpha * 0.55; ctx.drawImage(image, Math.min(from.x, to.x) - 90, Math.min(from.y, to.y) - 90, Math.abs(to.x - from.x) + 180, Math.abs(to.y - from.y) + 180); } return; }
    ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineWidth = shape === 'flame' ? 8 : 4; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
    if (shape === 'flame') { const image = this.sprite('flame_01', '#ff7a32'); if (image) for (let i = 0; i < 4; i++) { const t = (progress + i * 0.15) % 1; const x = from.x + (to.x - from.x) * t; const y = from.y + (to.y - from.y) * t; const s = 28 + i * 5; ctx.drawImage(image, x - s / 2, y - s / 2, s, s); } }
    if (shape === 'spiral' || shape === 'coil') { ctx.strokeStyle = color; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { const t = (progress * 3 + i / 3) % 1; const x = from.x + (to.x - from.x) * t; const y = from.y + (to.y - from.y) * t; ctx.beginPath(); ctx.arc(x, y, 12 + i * 3, 0, Math.PI * 1.5); ctx.stroke(); } }
  }
}
