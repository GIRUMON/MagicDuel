import type { SpellRegistry } from '../engine/registry.js';
import type { CastCommand, PlayerId, RejectReason } from '../engine/types.js';

export interface DetectionPayload {
  spellId?: string;
  transcript?: string;
  confidence?: number;
  captureStartedMs?: number;
  captureEndedMs?: number;
}

export interface DetectionEnvelope {
  protocolVersion?: string;
  type?: string;
  messageId?: string;
  matchId?: string;
  sourceId?: string;
  sourceSeq?: number;
  playerId?: string;
  payload?: DetectionPayload;
}

export type DetectionResult =
  | { ok: true; command: CastCommand }
  | { ok: false; reason: RejectReason };

/**
 * Candidate adapter for INTERFACE_SPEC.md v0.1. It intentionally does not write shared/.
 * The engine still validates match, eligibility, confidence, sequence, and idempotency.
 */
export function commandFromDetection(envelope: DetectionEnvelope, registry: SpellRegistry): DetectionResult {
  if (envelope.protocolVersion !== '0.1') return { ok: false, reason: 'INVALID_MESSAGE' };
  if (envelope.type !== 'cast_detected') return { ok: false, reason: 'MODE_MISMATCH' };
  if (!envelope.messageId || !envelope.matchId || !envelope.sourceId || envelope.sourceSeq === undefined) return { ok: false, reason: 'INVALID_MESSAGE' };
  if (envelope.playerId !== 'red' && envelope.playerId !== 'blue') return { ok: false, reason: 'UNKNOWN_PLAYER' };
  const payload = envelope.payload;
  if (!payload || (!payload.spellId && !payload.transcript)) return { ok: false, reason: 'INVALID_MESSAGE' };
  const transcriptId = payload.transcript ? registry.resolveTranscript(payload.transcript) : null;
  if (payload.transcript && !transcriptId) return { ok: false, reason: 'UNKNOWN_SPELL' };
  if (payload.spellId && transcriptId && payload.spellId !== transcriptId) return { ok: false, reason: 'INVALID_MESSAGE' };
  const spellId = payload.spellId ?? transcriptId!;
  if (!registry.spells.has(spellId)) return { ok: false, reason: 'UNKNOWN_SPELL' };
  return {
    ok: true,
    command: {
      commandId: envelope.messageId,
      matchId: envelope.matchId,
      playerId: envelope.playerId as PlayerId,
      spellId,
      sourceId: envelope.sourceId,
      sourceSeq: envelope.sourceSeq,
      confidence: payload.confidence ?? 1,
      ...(payload.transcript !== undefined ? { transcript: payload.transcript } : {}),
    },
  };
}
