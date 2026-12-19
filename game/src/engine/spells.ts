import type { EngineConfig, PassiveDef, SpellDef } from './types.js';

/** Engineering defaults from TECHNICAL_SPEC.md; not balanced or hardware-validated. */
export const DEFAULT_CONFIG: EngineConfig = {
  configVersion: 'magicduel-engine-0.1',
  tickMs: 20,
  maxHp: 100,
  maxMp: 100,
  maxActiveSpells: 20,
  maxPassives: 3,
  recovery: { casting: 2, waiting: 5, idle: 8 },
  storm: {
    recoveryStartMs: 180_000,
    defenseStartMs: 210_000,
    lethalStartMs: 240_000,
    recoveryScales: [1, 0.5, 0.25, 0],
    healScales: [1, 1, 0.5, 0.25],
    shieldScales: [1, 1, 0.5, 0.25],
    baseDps: 5,
    dpsRampPerSecond: 0.25,
  },
  minConfidence: 0.55,
  lowHpThreshold: 0.2,
  lowMpThreshold: 0.2,
  wave: { enabled: false, pressWindowMs: 100, durationMs: 3000 },
};

export const STARTER_SPELLS: SpellDef[] = [
  {
    id: 'quick_fire', name: '极速火球', incantation: '烈焰疾行', kind: 'active', base: true,
    tags: ['attack', 'fire'], manaCost: 10, castMs: 1000, cooldownMs: 3000, stability: 60,
    effects: [{ type: 'damage', amount: 20, interruptPower: 25 }], unlock: 'base',
    description: '短施法火球，造成 20 伤害并累积 25 点普通干扰。',
    presentation: { category: 'attack', color: '#ff7a3d', glyph: '✦' },
  },
  {
    id: 'fire_storm', name: '烈焰风暴', incantation: '赤炎降世', kind: 'active',
    tags: ['attack', 'fire'], manaCost: 45, castMs: 6000, cooldownMs: 12000, stability: 55,
    effects: [{ type: 'damage', amount: 65, interruptPower: 45 }], unlock: 'level_2',
    description: '长施法高伤害攻击；被打断风险较高。',
    presentation: { category: 'attack', color: '#ff3d6e', glyph: '☄' },
  },
  {
    id: 'flash_shield', name: '微光护盾', incantation: '微光守护', kind: 'active', base: true,
    tags: ['defense', 'shield'], manaCost: 10, castMs: 800, cooldownMs: 3000, stability: 70,
    effects: [{ type: 'shield', amount: 25, durationMs: 4000, nextHit: true, priority: 10, stackKey: 'flash_shield', stacking: 'REPLACE' }],
    unlock: 'base', description: '获得 25 耐久护盾，吸收下一次命中或 4 秒后消失。',
    presentation: { category: 'defense', color: '#61d9ff', glyph: '◇' },
  },
  {
    id: 'eternal_wall', name: '永恒壁垒', incantation: '不朽之壁', kind: 'active',
    tags: ['defense', 'shield'], manaCost: 35, castMs: 4000, cooldownMs: 14000, stability: 80,
    effects: [{ type: 'shield', amount: 70, priority: 20, stackKey: 'eternal_wall', stacking: 'INDEPENDENT', maxStacks: 2 }],
    unlock: 'level_3', description: '获得 70 耐久持久盾，最多独立存在两层。',
    presentation: { category: 'defense', color: '#4f8cff', glyph: '▣' },
  },
  {
    id: 'holy_guard', name: '神圣庇护', incantation: '圣光庇护', kind: 'active',
    tags: ['defense', 'reduction'], manaCost: 20, castMs: 2000, cooldownMs: 9000, stability: 75,
    effects: [{ type: 'reduction', amount: 0.2, durationMs: 8000, stackKey: 'holy_guard', stacking: 'REFRESH' }],
    unlock: 'level_4', description: '8 秒内受到的伤害降低 20%，重复施法刷新。',
    presentation: { category: 'defense', color: '#ffe66d', glyph: '♢' },
  },
  {
    id: 'mirror', name: '镜面反射', incantation: '镜界反照', kind: 'active',
    tags: ['defense', 'reflect'], manaCost: 25, castMs: 2000, cooldownMs: 10000, stability: 65,
    effects: [{ type: 'reflect', ratio: 0.4, maxReflected: 30, durationMs: 8000, charges: 1, stackKey: 'mirror', stacking: 'REPLACE' }],
    unlock: 'level_5', description: '下一次可反射伤害反射 40%，最多 30，持续 8 秒；反射伤害不再反射。',
    presentation: { category: 'defense', color: '#c792ff', glyph: '◈' },
  },
  {
    id: 'mind_shock', name: '精神震荡', incantation: '心灵震荡', kind: 'active',
    tags: ['control', 'interrupt'], manaCost: 18, castMs: 2000, cooldownMs: 7000, stability: 60,
    effects: [
      { type: 'damage', amount: 5 },
      { type: 'interrupt', amount: 55, bypassShield: true },
    ],
    unlock: 'level_6', description: '造成 5 伤害，并施加可穿盾的 55 点独立干扰。',
    presentation: { category: 'control', color: '#f45dff', glyph: 'ϟ' },
  },
  {
    id: 'heal', name: '生命复苏', incantation: '生命归来', kind: 'active', base: true,
    tags: ['recovery', 'heal'], manaCost: 25, castMs: 2500, cooldownMs: 8000, stability: 65,
    effects: [{ type: 'heal', amount: 30 }], unlock: 'base',
    description: '立即恢复 30 HP；风暴会削弱治疗。',
    presentation: { category: 'recovery', color: '#62f5a7', glyph: '+' },
  },
  {
    id: 'mana_restore', name: '魔力归源', incantation: '魔力归源', kind: 'active', base: true,
    tags: ['recovery', 'mana'], manaCost: 0, castMs: 1500, cooldownMs: 10000, stability: 65,
    effects: [{ type: 'restoreMana', amount: 25 }], unlock: 'base',
    description: '立即恢复 25 MP。',
    presentation: { category: 'recovery', color: '#54a8ff', glyph: '≋' },
  },
  {
    id: 'corrosion', name: '腐蚀之咒', incantation: '腐蚀侵袭', kind: 'active',
    tags: ['control', 'damage_over_time'], manaCost: 18, castMs: 2000, cooldownMs: 6000, stability: 60,
    effects: [{ type: 'applyStatus', target: 'OPPONENT', status: { kind: 'periodicDamage', label: '腐蚀', amount: 4, intervalMs: 1000, durationMs: 6000, tags: ['negative', 'corrosion'], stackKey: 'corrosion', stacking: 'INDEPENDENT', maxStacks: 2 } }],
    unlock: 'level_7', description: '每 1 秒造成 4 伤害，持续 6 秒，最多独立叠加两层。',
    presentation: { category: 'control', color: '#9ee15d', glyph: '☣' },
  },
  {
    id: 'cleanse', name: '净化之光', incantation: '净化之光', kind: 'active',
    tags: ['recovery', 'dispel'], manaCost: 15, castMs: 1500, cooldownMs: 8000, stability: 75,
    effects: [{ type: 'dispel', target: 'SELF', tags: ['negative'] }], unlock: 'level_8',
    description: '移除目标所有可净化的负面状态。',
    presentation: { category: 'recovery', color: '#fff4b8', glyph: '✧' },
  },
  {
    id: 'shield_break', name: '魔力瓦解', incantation: '壁垒瓦解', kind: 'active',
    tags: ['control', 'shield_break'], manaCost: 20, castMs: 2000, cooldownMs: 8000, stability: 65,
    effects: [{ type: 'shieldBreak', ratio: 0.5 }], unlock: 'level_9',
    description: '直接移除敌方现有耐久盾总量的 50%，按盾优先级消耗。',
    presentation: { category: 'control', color: '#ff9ddb', glyph: '⌁' },
  },
  {
    id: 'focus', name: '专注之心', incantation: '凝神之心', kind: 'active',
    tags: ['utility', 'stability'], manaCost: 15, castMs: 1000, cooldownMs: 9000, stability: 70,
    effects: [{ type: 'applyStatus', status: { kind: 'stability', label: '专注', amount: 30, durationMs: 8000, tags: ['positive', 'focus'], stackKey: 'focus', stacking: 'REFRESH' } }],
    unlock: 'level_10', description: '施法稳定性 +30，持续 8 秒，重复施法刷新。',
    presentation: { category: 'utility', color: '#7cf5e2', glyph: '◎' },
  },
];

export const STARTER_PASSIVES: PassiveDef[] = [
  { id: 'blood_pact', name: '血之契约', description: '魔力不足时按 2 HP 兑换 1 MP；不允许透支致死。', modifiers: { hpPerMana: 2 } },
  { id: 'mana_affinity', name: '魔力亲和', description: '自然魔力恢复 +20%。', modifiers: { manaRegenMultiplier: 1.2 } },
  { id: 'iron_will', name: '钢铁意志', description: '施法稳定性 +20。', modifiers: { stabilityAdd: 20 } },
  { id: 'shield_master', name: '屏障大师', description: '生成的护盾耐久 +20%。', modifiers: { shieldMultiplier: 1.2 } },
];

/** V1.1 fixed hackathon loadouts. Tunable engineering defaults; not yet playtest-balanced. */
export const MVP_CONFIG: EngineConfig = {
  ...structuredClone(DEFAULT_CONFIG),
  configVersion: 'magicduel-v1.1-mvp',
  maxActiveSpells: 4,
  maxPassives: 1,
  storm: {
    recoveryStartMs: 90_000, defenseStartMs: 90_000, lethalStartMs: 120_000,
    recoveryScales: [1, 0.5, 0.5, 0.5], healScales: [1, 0.5, 0.5, 0.5],
    shieldScales: [1, 1, 1, 1], baseDps: 5, dpsRampPerSecond: 0.2,
  },
  distance: { staleMs: 500, autoPause: true, retreatRatioThreshold: 0.05, retreatDamage: 15, retreatDelayMs: 1500 },
  wave: { enabled: true, pressWindowMs: 100, durationMs: 3000 },
};

const mvpActive = (spell: Omit<SpellDef, 'kind' | 'unlock'> & { kind: 'active' }): SpellDef => ({ ...spell, kind: 'active', unlock: 'v1.1' });
export const MVP_SPELLS: SpellDef[] = [
  mvpActive({ id: 'stupify', name: '昏昏倒地', incantation: '昏昏倒地', kind: 'active', faction: 'harry', validDistances: ['FAR'], tags: ['attack', 'interrupt'], manaCost: 15, castMs: 800, cooldownMs: 2000, stability: 60, effects: [{ type: 'damage', amount: 18, interruptPower: 30 }], description: '远距造成18伤害并累积中等干扰', presentation: { category: 'attack', color: '#ff596d', glyph: '✦' } }),
  mvpActive({ id: 'protego', name: '铁甲护身', incantation: '铁甲护身', kind: 'active', faction: 'harry', validDistances: ['CLOSE', 'FAR'], tags: ['defense', 'shield'], manaCost: 15, castMs: 400, cooldownMs: 3500, stability: 65, effects: [{ type: 'shield', amount: 30, durationMs: 3000, stackKey: 'protego', stacking: 'REPLACE' }, { type: 'reflect', ratio: 0.5, maxReflected: 1000, durationMs: 1200, charges: 1000, stackKey: 'protego', stacking: 'REPLACE' }], description: '30耐久盾3秒；前1.2秒反射50%', presentation: { category: 'defense', color: '#61d9ff', glyph: '◇' } }),
  mvpActive({ id: 'expelliarmus', name: '除你武器', incantation: '除你武器', kind: 'active', faction: 'harry', validDistances: ['CLOSE'], tags: ['attack', 'interrupt'], manaCost: 25, castMs: 600, cooldownMs: 4000, stability: 60, effects: [{ type: 'damage', amount: 10, interruptPower: 100, retreatOnHit: true }], description: '近距造成10伤害与超高打断；命中后警告目标拉远', presentation: { category: 'control', color: '#ffb347', glyph: 'ϟ' } }),
  mvpActive({ id: 'episkey', name: '愈合如初', incantation: '愈合如初', kind: 'active', faction: 'harry', validDistances: ['FAR'], tags: ['recovery', 'heal'], manaCost: 30, castMs: 2200, cooldownMs: 8000, stability: 65, effects: [{ type: 'heal', amount: 25, cleanse: true }], description: '净化负面状态并恢复 25 HP（仅远距）', presentation: { category: 'recovery', color: '#62f5a7', glyph: '+' } }),
  mvpActive({ id: 'incendio', name: '火焰熊熊', incantation: '火焰熊熊', kind: 'active', faction: 'voldemort', validDistances: ['CLOSE'], tags: ['attack', 'fire'], manaCost: 15, castMs: 700, cooldownMs: 2000, stability: 60, effects: [{ type: 'damage', amount: 22, interruptPower: 25, shieldDamageMultiplier: 2 }], description: '近距造成22伤害；对耐久盾双倍消耗', presentation: { category: 'attack', color: '#ff7a3d', glyph: '✹' } }),
  mvpActive({ id: 'crucio', name: '钻心剜骨', incantation: '钻心剜骨', kind: 'active', faction: 'voldemort', validDistances: ['CLOSE'], tags: ['attack', 'damage_over_time'], manaCost: 25, castMs: 1000, cooldownMs: 5000, stability: 60, effects: [{ type: 'damage', amount: 12, interruptPower: 25 }, { type: 'applyStatus', target: 'OPPONENT', status: { kind: 'periodicDamage', label: '钻心剜骨', amount: 5, intervalMs: 1000, durationMs: 4000, tags: ['negative', 'periodic'], stackKey: 'crucio', stacking: 'REFRESH', initialDelayMs: 1000 } }, { type: 'applyStatus', target: 'OPPONENT', status: { kind: 'stability', label: '施法不稳', amount: -30, durationMs: 4000, tags: ['negative', 'stability'], stackKey: 'crucio_stability', stacking: 'REFRESH' } }], description: '12 即时伤；4 秒内每秒 5 伤并降低稳定性', presentation: { category: 'control', color: '#b26bff', glyph: '☇' } }),
  mvpActive({ id: 'dark_mist', name: '黑雾笼罩', incantation: '黑雾笼罩', kind: 'active', faction: 'voldemort', validDistances: ['CLOSE', 'FAR'], tags: ['defense', 'reduction'], manaCost: 20, castMs: 500, cooldownMs: 5000, stability: 70, effects: [{ type: 'reduction', amount: 0.4, durationMs: 3000, stackKey: 'dark_mist_reduction', stacking: 'REFRESH' }, { type: 'applyStatus', status: { kind: 'stability', label: '黑雾笼罩', amount: 0, durationMs: 3000, tags: ['positive'], stackKey: 'dark_mist_stability', stacking: 'REFRESH', multiplier: 2 } }], description: '近距或远距均可；3秒减伤40%，施法稳定性×2', presentation: { category: 'defense', color: '#8b5cf6', glyph: '◈' } }),
  mvpActive({ id: 'avada', name: '阿瓦达索命', incantation: '阿瓦达索命', kind: 'active', faction: 'voldemort', validDistances: ['FAR'], tags: ['attack'], manaCost: 50, castMs: 3500, cooldownMs: 10_000, stability: 70, effects: [{ type: 'damage', amount: 55, interruptPower: 45, bypassShield: true }], description: '远距3.5秒绿色蓄力；55伤害无视护盾但可反射', presentation: { category: 'attack', color: '#57ff8b', glyph: '☠' } }),
];

export const MVP_PASSIVES: PassiveDef[] = [
  { id: 'duel_intuition', name: '决斗直觉', description: '护盾/打断两招 CD ×0.85，基础稳定性 +20。', modifiers: { stabilityAdd: 20, cooldownMultiplier: 0.85, cooldownMultiplierSpells: ['protego', 'expelliarmus'] } },
  { id: 'blood_contract', name: '血之契约', description: '缺魔时 1 MP 消耗 1.5 HP，最低留 1 HP。', modifiers: { hpPerMana: 1.5 } },
];

export const MVP_LOADOUT = {
  red: { activeLoadout: MVP_SPELLS.filter((s) => s.faction === 'harry').map((s) => s.id), passiveLoadout: ['duel_intuition'], manaPolicy: 'SKIP' as const },
  blue: { activeLoadout: MVP_SPELLS.filter((s) => s.faction === 'voldemort').map((s) => s.id), passiveLoadout: ['blood_contract'], manaPolicy: 'SKIP' as const },
};


export const DEV_LOADOUT = {
  activeLoadout: STARTER_SPELLS.filter((spell) => spell.kind === 'active').map((spell) => spell.id),
  passiveLoadout: ['blood_pact', 'mana_affinity', 'iron_will'] as string[],
  manaPolicy: 'WAIT' as const,
};
