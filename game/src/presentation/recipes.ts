export type SpellId = 'stupify' | 'protego' | 'expelliarmus' | 'episkey' | 'incendio' | 'crucio' | 'dark_mist' | 'avada';
export interface SpellRecipe {
  color: string; core: string;
  clip: 'burst-red' | 'burst-orange' | 'burst-purple' | 'burst-green' | 'burst-green-2' | 'burst-white' | 'burst-blue' | 'shockwave' | 'shield-block' | 'shield-front' | 'shield-side' | 'portal' | 'portal-green' | 'portal-blue' | 'beam-green' | 'beam-gold' | 'aura-blue' | 'aura-green' | 'aura-orange' | 'aura-purple' | 'fire-purple' | 'fire-orange' | 'fire-orange-2' | 'fire-cyan' | 'ground-fire-red' | 'ground-fire-red-2' | 'ground-fire-purple';
  chargeAsset: 'burst-white' | 'aura-blue' | 'aura-green' | 'aura-orange' | 'aura-purple' | 'beam-green' | 'beam-gold' | 'fire-purple' | 'fire-orange' | 'fire-orange-2' | 'fire-cyan' | 'ground-fire-red' | 'ground-fire-red-2' | 'ground-fire-purple' | 'portal-green';
  shape: 'bolt' | 'shield' | 'spiral' | 'heal' | 'flame' | 'coil' | 'mist' | 'beam';
  release: string; impact: string; chargeSfx?: string; interrupt?: string;
}
/** Presentation-only recipes: no damage, cooldown or timing values live here. */
export const RECIPES: Record<SpellId, SpellRecipe> = {
  stupify: { color: '#ff5544', core: '#fff3c4', clip: 'burst-red', chargeAsset: 'beam-gold', shape: 'bolt', release: 'laser1', impact: 'impactPunch_heavy_000', chargeSfx: 'powerUp3' },
  protego: { color: '#62cfff', core: '#fff0bd', clip: 'shield-front', chargeAsset: 'aura-blue', shape: 'shield', release: 'impactBell_heavy_000', impact: 'impactGlass_heavy_000', chargeSfx: 'powerUp3' },
  expelliarmus: { color: '#ffd166', core: '#ffffff', clip: 'shockwave', chargeAsset: 'beam-gold', shape: 'spiral', release: 'laser5', impact: 'impactMetal_medium_000', chargeSfx: 'powerUp3' },
  episkey: { color: '#ffd98a', core: '#fffbe8', clip: 'aura-orange', chargeAsset: 'aura-orange', shape: 'heal', release: 'highUp', impact: 'impactBell_heavy_000', chargeSfx: 'tone1' },
  incendio: { color: '#ff572d', core: '#fff0a8', clip: 'ground-fire-red', chargeAsset: 'fire-orange', shape: 'flame', release: 'laser1', impact: 'impactPunch_heavy_000', chargeSfx: 'lowRandom' },
  crucio: { color: '#c632ff', core: '#ff9de8', clip: 'ground-fire-purple', chargeAsset: 'ground-fire-purple', shape: 'coil', release: 'zap1', impact: 'impactSoft_medium_000', chargeSfx: 'lowRandom', interrupt: 'lowRandom' },
  dark_mist: { color: '#8753c9', core: '#d7b1ff', clip: 'fire-purple', chargeAsset: 'fire-purple', shape: 'mist', release: 'lowRandom', impact: 'lowRandom', chargeSfx: 'powerUp3' },
  avada: { color: '#39ff73', core: '#e0ffe9', clip: 'burst-green-2', chargeAsset: 'portal-green', shape: 'beam', release: 'zap1', impact: 'impactPunch_heavy_000', chargeSfx: 'powerUp3', interrupt: 'lowRandom' },
};
export function recipeFor(id: unknown): SpellRecipe { return RECIPES[id as SpellId] ?? RECIPES.stupify; }
