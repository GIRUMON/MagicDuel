import type { PlayerId } from './types.js';

export const PERFECT_THRESHOLD = 0.85;
export const MOTION_MIN_COVERAGE = 0.9;
export const MOTION_MAX_TAIL_GAP_MS = 120;

export interface ShortMotion {
  quality: number;
  coverage?: number;
  reliable?: boolean;
}

export interface MotionSample {
  matchId: string;
  playerId: PlayerId;
  seq: number;
  startMs: number;
  endMs: number;
  steadiness: number;
  poseValid: boolean;
  receivedAtMs?: number;
}

export interface MotionScore {
  quality: number;
  coverage: number;
  perfect: boolean;
  reliable: boolean;
}

export function rewardSpell(spellId: string, perfect: boolean, base: number): number {
  if (!perfect) return base;
  switch (spellId) {
    case 'stupify': return 21;
    case 'protego': return 36;
    case 'episkey': return 30;
    case 'incendio': return 26;
    case 'crucio': return 6;
    case 'dark_mist': return 0.45;
    case 'avada': return 60;
    case 'expelliarmus': return base * 1.15;
    default: return base;
  }
}

const finite01 = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

export function normalizeShortMotion(value: unknown): ShortMotion | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const quality = input.quality ?? input.q ?? input.steadiness;
  if (!finite01(quality)) return null;
  const coverage = input.coverage === undefined ? 1 : input.coverage;
  if (!finite01(coverage)) return null;
  if (input.reliable !== undefined && typeof input.reliable !== 'boolean') return null;
  return { quality, coverage, reliable: input.reliable ?? true };
}

export function scoreShortMotion(value: unknown, threshold = PERFECT_THRESHOLD): MotionScore {
  const motion = normalizeShortMotion(value);
  if (!motion || motion.reliable === false || (motion.coverage ?? 0) < MOTION_MIN_COVERAGE) {
    return { quality: 0, coverage: 0, perfect: false, reliable: false };
  }
  return { quality: motion.quality, coverage: motion.coverage ?? 1, perfect: motion.quality >= threshold, reliable: true };
}

export function isValidMotionSample(value: unknown, matchId: string, playerId: PlayerId): value is MotionSample {
  if (!value || typeof value !== 'object') return false;
  const sample = value as Record<string, unknown>;
  return sample.matchId === matchId && sample.playerId === playerId && Number.isInteger(sample.seq) && Number(sample.seq) >= 0
    && Number.isFinite(sample.startMs) && Number.isFinite(sample.endMs) && Number(sample.endMs) > Number(sample.startMs)
    && finite01(sample.steadiness) && typeof sample.poseValid === 'boolean';
}

export function scoreMotionWindow(samples: readonly MotionSample[], startMs: number, endMs: number, threshold = PERFECT_THRESHOLD): MotionScore {
  const duration = endMs - startMs;
  if (!Number.isFinite(duration) || duration <= 0) return { quality: 0, coverage: 0, perfect: false, reliable: false };
  const intervals = samples
    .filter((sample) => sample.receivedAtMs === undefined || sample.receivedAtMs <= endMs)
    .map((sample) => ({ start: Math.max(startMs, sample.startMs), end: Math.min(endMs, sample.endMs), sample }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start || a.sample.seq - b.sample.seq);
  let covered = 0;
  let weighted = 0;
  let cursor = startMs;
  for (const item of intervals) {
    const start = Math.max(item.start, cursor);
    if (item.end <= start) continue;
    const length = item.end - start;
    // Missing time contributes zero. Invalid pose is still covered but contributes zero.
    if (item.sample.poseValid) weighted += item.sample.steadiness * length;
    covered += length;
    cursor = Math.max(cursor, item.end);
  }
  const coverage = Math.min(1, covered / duration);
  const tailGap = endMs - cursor;
  const reliable = coverage >= MOTION_MIN_COVERAGE && tailGap <= MOTION_MAX_TAIL_GAP_MS;
  const quality = reliable ? weighted / duration : 0;
  return { quality, coverage, perfect: reliable && quality >= threshold, reliable };
}
