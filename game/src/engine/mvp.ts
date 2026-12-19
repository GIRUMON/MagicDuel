import { SpellRegistry } from './registry.js';
import { MVP_PASSIVES, MVP_SPELLS } from './spells.js';

/** Fixed V1.1 registry; legacy STARTER_* remain isolated resources. */
export const MVP_REGISTRY = new SpellRegistry(MVP_SPELLS, MVP_PASSIVES, 'magicduel-v1.1-mvp');
