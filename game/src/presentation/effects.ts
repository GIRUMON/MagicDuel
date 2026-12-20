import type { GameEvent, GameSnapshot } from '../engine/types.js';
import { PresentationScene, type Clip } from './scene.js';

const CLIP_FILES = [
  ['burst-red', 'energy-burst-09.png'], ['burst-orange', 'energy-burst-11.png'], ['burst-purple', 'energy-burst-10.png'],
  ['burst-green', 'energy-burst-07.png'], ['burst-green-2', 'energy-burst-14.png'], ['burst-white', 'energy-burst-12.png'], ['burst-blue', 'energy-burst-13.png'],
  ['shockwave', 'energy-shockwave-02-top.png'], ['shield-block', 'magical-shield-block-01-top.png'], ['portal', 'teleportation-01-front.png'],
  ['shield-front', 'magical-shield-block-01-front.png'], ['shield-side', 'magical-shield-block-01-side.png'],
  ['portal-green', 'magic-portal-02-front.png'], ['portal-blue', 'magic-portal-05-front.png'],
  ['beam-green', 'magic-beam-01-front.png'], ['beam-gold', 'magic-beam-02-front.png'],
  ['aura-blue', 'looping-magic-aura-01-front.png'], ['aura-green', 'looping-magic-aura-02-front.png'], ['aura-orange', 'looping-magic-aura-03-front.png'], ['aura-purple', 'looping-magic-aura-04-front.png'],
  ['fire-purple', 'magic-fire-loop-01-purple-front-view.png'], ['fire-orange', 'magic-fire-loop-02-front-view.png'], ['fire-orange-2', 'magic-fire-loop-05-front.png'], ['fire-cyan', 'magic-fire-loop-06-front.png'],
  ['ground-fire-red', 'stylized-ground-fire-07-red.png'], ['ground-fire-red-2', 'stylized-ground-fire-08-red.png'], ['ground-fire-purple', 'stylized-ground-fire-09-plasma-purple.png'],
] as const;

export class AssetRegistry {
  readonly images = new Map<string, HTMLImageElement>();
  readonly imageFailures: string[] = [];
  readonly ready: Promise<void>;
  constructor() {
    const base = import.meta.env.BASE_URL;
    this.ready = Promise.all(CLIP_FILES.map(async ([id, file]) => {
      const image = new Image(); image.src = `${base}assets/vfx/cinematic/${file}`;
      try { await image.decode(); this.images.set(id, image); } catch { this.imageFailures.push(file); }
    })).then(() => undefined);
  }
}

/** Canvas 2D production backend. All magic imagery is pre-rendered CC0 footage in transparent atlases. */
export class EffectsRenderer {
  readonly assets = new AssetRegistry();
  private readonly context: CanvasRenderingContext2D;
  private readonly scene: PresentationScene;
  private ratio = 1;
  constructor(private readonly canvas: HTMLCanvasElement, snapshot: () => GameSnapshot | null) {
    const context = canvas.getContext('2d', { alpha: true }); if (!context) throw new Error('Canvas 2D is unavailable');
    this.context = context; this.scene = new PresentationScene(snapshot); this.resize();
  }
  dispose(): void { this.scene.reset(); this.assets.images.clear(); }
  get diagnostics() { return { backend: 'canvas', clips: this.scene.clips.length, assetFailures: [], videoFailures: [...this.assets.imageFailures], clipsLoaded: this.assets.images.size, proceduralVfx: false, textureFormat: 'transparent-png-atlas-12fps' }; }
  resize(): void { const rect = this.canvas.getBoundingClientRect(); this.ratio = Math.min(window.devicePixelRatio || 1, this.scene.lowFx ? 1 : 1.5); this.canvas.width = Math.max(1, Math.floor(rect.width * this.ratio)); this.canvas.height = Math.max(1, Math.floor(rect.height * this.ratio)); this.scene.resize(rect.width, rect.height); }
  setLowFx(value: boolean): void { this.scene.lowFx = value; this.resize(); }
  setWand(player: 'red' | 'blue', x: number | null, y: number | null): void { this.scene.setWand(player, x, y); }
  setBody(player: 'red' | 'blue', x: number | null, y: number | null): void { this.scene.setBody(player, x, y); }
  handle(event: GameEvent): void { this.scene.handle(event); }
  sync(snapshot: GameSnapshot | null): void { this.scene.sync(snapshot); }
  reset(): void { this.scene.reset(); }
  draw(deltaMs: number): void {
    this.scene.draw(deltaMs); const ctx = this.context;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0); ctx.clearRect(0, 0, this.scene.width, this.scene.height);
    this.drawClips(ctx, this.scene.clips);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const f of this.scene.floaters) { ctx.globalAlpha = Math.min(1, f.life / 300); ctx.font = '700 22px "Microsoft YaHei", sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = '#080b18'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y); }
    ctx.globalAlpha = 1;
  }
  private drawClips(ctx: CanvasRenderingContext2D, clips: Clip[]): void {
    for (const clip of clips) {
      const atlas = this.assets.images.get(clip.asset); if (!atlas) continue;
      const cols = 8; const rows = Math.max(1, atlas.naturalHeight / 256); const count = cols * rows;
      const elapsed = clip.maxLife - clip.life; const frame = (Math.floor(elapsed / 1000 * 12) + (clip.source === 'impact' ? 8 : 0)) % count;
      const sx = (frame % cols) * 256; const sy = Math.floor(frame / cols) * 256;
      const progress = 1 - clip.life / clip.maxLife; const scale = 0.88 + Math.sin(progress * Math.PI) * 0.18; const w = clip.size * scale * clip.stretch; const h = clip.size * scale;
      ctx.save(); ctx.globalCompositeOperation = clip.tint === '#2a163f' ? 'source-over' : 'lighter';
      ctx.globalAlpha = clip.alpha * Math.min(1, progress * 8) * Math.min(1, clip.life / 180);
      ctx.translate(clip.x, clip.y); ctx.rotate(clip.angle); ctx.scale(clip.mirror ? -1 : 1, 1);
      ctx.drawImage(atlas, sx, sy, 256, 256, -w / 2, -h / 2, w, h); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
