import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { GlowFilter } from 'pixi-filters';
import type { GameEvent, GameSnapshot, PlayerId } from '../engine/types.js';
import { PresentationScene, type Particle } from './scene.js';
import { recipeFor } from './recipes.js';
import { AssetRegistry } from './effects.js';

/** Isolated experimental PixiJS v8 backend. Only enabled by ?renderer=pixi; never runs alongside Canvas. */
export class PixiEffectsRenderer {
  private constructor(private readonly app: Application, private readonly scene: PresentationScene, readonly assets: AssetRegistry, private readonly particlesLayer: Container, private readonly graphicsLayer: Graphics, private readonly labelsLayer: Container, private readonly sprites = new Map<Particle, Sprite>(), private readonly labels = new Map<Text, { life: number }>()) { app.ticker.stop(); }
  static async create(canvas: HTMLCanvasElement, snapshot: () => GameSnapshot | null): Promise<PixiEffectsRenderer> {
    const probe = document.createElement('canvas');
    if (!probe.getContext('webgl2') && !probe.getContext('webgl')) throw new Error('WebGL unavailable');
    const rect = canvas.getBoundingClientRect(); const app = new Application();
    await app.init({ canvas, width: Math.max(1, rect.width), height: Math.max(1, rect.height), backgroundAlpha: 0, antialias: false, resolution: Math.min(window.devicePixelRatio || 1, 1.5), autoDensity: true, preference: 'webgl', powerPreference: 'high-performance' });
    const particlesLayer = new Container(); const graphicsLayer = new Graphics(); const labelsLayer = new Container();
    const glow = new GlowFilter({ distance: 12, outerStrength: 1.5, quality: 0.2 }); particlesLayer.filters = [glow];
    app.stage.addChild(particlesLayer, graphicsLayer, labelsLayer);
    const assets = new AssetRegistry(); const scene = new PresentationScene(snapshot); scene.resize(rect.width, rect.height);
    const renderer = new PixiEffectsRenderer(app, scene, assets, particlesLayer, graphicsLayer, labelsLayer); void assets.ready.then(() => renderer.refreshTextures()); return renderer;
  }
  dispose(): void { this.app.destroy({ removeView: false }, { children: true, texture: false }); }
  get diagnostics() { return { backend: 'pixi', particles: this.scene.particles.length, sprites: this.sprites.size, assetFailures: [...this.assets.failures], videoFailures: [...this.assets.videoFailures], clipsLoaded: this.assets.videos.size, renderer: this.app.renderer.name }; }
  resize(): void { const rect = this.app.canvas.getBoundingClientRect(); this.app.renderer.resize(Math.max(1, rect.width), Math.max(1, rect.height)); this.scene.resize(rect.width, rect.height); }
  setLowFx(value: boolean): void { this.scene.lowFx = value; this.particlesLayer.filters = value ? [] : [new GlowFilter({ distance: 12, outerStrength: 1.5, quality: 0.2 })]; this.resize(); }
  setWand(player: PlayerId, x: number | null, y: number | null): void { this.scene.setWand(player, x, y); }
  setBody(player: PlayerId, x: number | null, y: number | null): void { this.scene.setBody(player, x, y); }
  handle(event: GameEvent): void { this.scene.handle(event); }
  sync(snapshot: GameSnapshot | null): void { this.scene.sync(snapshot); }
  reset(): void { this.scene.reset(); }
  private refreshTextures(): void { for (const [p, sprite] of this.sprites) { const texture = this.assets.images.get(p.texture); if (texture) sprite.texture = Texture.from(texture); } }
  draw(deltaMs: number): void {
    this.scene.draw(deltaMs); const alive = new Set<Particle>();
    for (const p of this.scene.particles) {
      alive.add(p); let sprite = this.sprites.get(p); const image = this.assets.images.get(p.texture);
      if (!sprite) { sprite = new Sprite(image ? Texture.from(image) : Texture.WHITE); sprite.anchor.set(0.5); this.particlesLayer.addChild(sprite); this.sprites.set(p, sprite); }
      if (image && !sprite.texture.source) sprite.texture = Texture.from(image);
      sprite.position.set(p.x, p.y); sprite.alpha = Math.max(0, p.life / p.maxLife) * 0.85; sprite.tint = Number.parseInt(p.color.slice(1), 16); const size = p.size * (1.5 - sprite.alpha * 0.5); sprite.width = size; sprite.height = size; sprite.rotation = Math.atan2(p.vy, p.vx);
    }
    for (const [p, sprite] of this.sprites) if (!alive.has(p)) { sprite.destroy(); this.sprites.delete(p); }
    const g = this.graphicsLayer; g.clear();
    for (const aura of this.scene.auras.values()) this.drawAura(g, aura.player, aura.kind, recipeFor(aura.spellId));
    for (const ring of this.scene.rings) { const progress = 1 - ring.life / ring.maxLife; g.circle(ring.x, ring.y, 8 + ring.radius * progress).stroke({ color: Number.parseInt(ring.color.slice(1), 16), width: ring.width, alpha: Math.max(0, 1 - progress) * 0.9 }); }
    for (const beam of this.scene.beams) { const progress = 1 - beam.life / beam.maxLife; const alpha = Math.max(0, Math.sin(Math.min(1, progress * 4) * Math.PI / 2) * (1 - Math.max(0, (progress - 0.55) / 0.45))); g.moveTo(beam.from.x, beam.from.y).lineTo(beam.to.x, beam.to.y).stroke({ color: Number.parseInt(beam.color.slice(1), 16), width: beam.shape === 'beam' ? 22 * (1 - progress * 0.5) : beam.shape === 'flame' ? 16 : 8, alpha }); g.moveTo(beam.from.x, beam.from.y).lineTo(beam.to.x, beam.to.y).stroke({ color: 0xfffce8, width: beam.shape === 'beam' ? 7 : 3, alpha }); }
    for (const charge of this.scene.charges.values()) { const p = this.scene.origin(charge.player); const recipe = recipeFor(charge.spellId); const progress = Math.min(1, (this.scene.time - charge.startedAt) / charge.duration); const radius = 12 + progress * (recipe.shape === 'beam' ? 46 : 26); g.circle(p.x, p.y, radius + 8).stroke({ color: Number.parseInt(recipe.core.slice(1), 16), width: 2 }); g.circle(p.x, p.y, radius).fill({ color: Number.parseInt(recipe.color.slice(1), 16), alpha: 0.35 }); }
    this.syncLabels(); this.app.renderer.render(this.app.stage);
  }
  private drawAura(g: Graphics, player: PlayerId, kind: string, recipe: ReturnType<typeof recipeFor>): void { const p = this.scene.body(player); const color = Number.parseInt(recipe.color.slice(1), 16); if (kind === 'shield' || kind === 'reduction') g.ellipse(p.x, p.y, 68, 95).fill({ color, alpha: kind === 'shield' ? 0.22 : 0.10 }).stroke({ color: Number.parseInt(recipe.core.slice(1), 16), width: 2, alpha: 0.8 }); if (kind === 'reflect') g.ellipse(p.x, p.y, 82, 108).stroke({ color: 0xffe6a3, width: 5, alpha: 0.75 }); if (kind === 'periodicDamage' || kind === 'stability') g.ellipse(p.x, p.y, 60, 86).stroke({ color, width: 6, alpha: 0.35 }); }
  private syncLabels(): void {
    const wanted = new Set(this.scene.floaters); for (const f of this.scene.floaters) if (![...this.labels.keys()].some((text) => text.label === f.text && Math.abs(text.x - f.x) < 1)) { const text = new Text({ text: f.text, style: { fontFamily: 'Microsoft YaHei', fontSize: 22, fontWeight: '700', fill: f.color, stroke: { color: '#080b18', width: 4 } } }); text.position.set(f.x, f.y); text.anchor.set(0.5); this.labelsLayer.addChild(text); this.labels.set(text, { life: f.life }); }
    for (const [text, meta] of this.labels) { if (!wanted.has(this.scene.floaters.find((f) => f.text === text.label && Math.abs(f.x - text.x) < 1 && Math.abs(f.y - text.y) < 2)!)) { text.destroy(); this.labels.delete(text); } else { const f = this.scene.floaters.find((item) => item.text === text.label && Math.abs(item.x - text.x) < 1 && Math.abs(item.y - text.y) < 2); if (f) { text.y = f.y; text.alpha = Math.min(1, f.life / 300); } } void meta; }
  }
}
