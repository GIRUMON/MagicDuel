export type SpellId = 'stupify' | 'protego' | 'expelliarmus' | 'episkey' | 'incendio' | 'crucio' | 'dark_mist' | 'avada';
export interface SpellRecipe {
  color: string; core: string; texture: 'magic_01' | 'magic_02' | 'magic_03' | 'flame_01' | 'light_01' | 'smoke_01' | 'trace_01';
  clip: 'burst-red' | 'burst-orange' | 'burst-purple' | 'burst-green' | 'burst-green-2' | 'shockwave' | 'shield-block' | 'portal';
  shape: 'bolt' | 'shield' | 'spiral' | 'heal' | 'flame' | 'coil' | 'mist' | 'beam';
  release: string; impact: string; charge?: string; interrupt?: string;
}
/** Presentation-only recipes: no damage, cooldown or timing values live here. */
export const RECIPES: Record<SpellId, SpellRecipe> = {
  stupify: { color: '#ff5544', core: '#fff3c4', texture: 'magic_02', clip: 'burst-red', shape: 'bolt', release: 'laser1', impact: 'impactPunch_heavy_000', charge: 'powerUp3' },
  protego: { color: '#62cfff', core: '#fff0bd', texture: 'light_01', clip: 'shield-block', shape: 'shield', release: 'impactBell_heavy_000', impact: 'impactGlass_heavy_000', charge: 'powerUp3' },
  expelliarmus: { color: '#ffd166', core: '#ffffff', texture: 'magic_03', clip: 'shockwave', shape: 'spiral', release: 'laser5', impact: 'impactMetal_medium_000', charge: 'powerUp3' },
  episkey: { color: '#ffd98a', core: '#fffbe8', texture: 'light_01', clip: 'burst-orange', shape: 'heal', release: 'highUp', impact: 'impactBell_heavy_000', charge: 'tone1' },
  incendio: { color: '#ff572d', core: '#fff0a8', texture: 'flame_01', clip: 'burst-orange', shape: 'flame', release: 'laser1', impact: 'impactPunch_heavy_000', charge: 'lowRandom' },
  crucio: { color: '#c632ff', core: '#ff9de8', texture: 'magic_03', clip: 'burst-purple', shape: 'coil', release: 'zap1', impact: 'impactSoft_medium_000', charge: 'lowRandom', interrupt: 'lowRandom' },
  dark_mist: { color: '#8753c9', core: '#d7b1ff', texture: 'smoke_01', clip: 'burst-purple', shape: 'mist', release: 'lowRandom', impact: 'lowRandom', charge: 'powerUp3' },
  avada: { color: '#39ff73', core: '#e0ffe9', texture: 'magic_01', clip: 'burst-green', shape: 'beam', release: 'zap1', impact: 'impactPunch_heavy_000', charge: 'powerUp3', interrupt: 'lowRandom' },
};
export function recipeFor(id: unknown): SpellRecipe { return RECIPES[id as SpellId] ?? RECIPES.stupify; }
