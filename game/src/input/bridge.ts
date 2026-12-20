import { createServer, type IncomingMessage } from 'node:http';
import { createHash } from 'node:crypto';
import type { Duplex } from 'node:stream';
import { MatchEngine } from '../engine/engine.js';
import { MVP_LOADOUT, MVP_CONFIG } from '../engine/spells.js';
import { MVP_REGISTRY } from '../engine/mvp.js';
import type { CastAck, GameEvent, MatchMode, PlayerId } from '../engine/types.js';

export const PROTOCOL_STATUS = 'candidate-v1.1: inbound uppercase minimal/enhanced; outbound proposal awaiting teammate confirmation';

export interface BridgeOptions {
  engineFactory?: () => MatchEngine;
  mode?: MatchMode;
  host?: string;
  port?: number;
}

/** Candidate local/LAN adapter. Video stays on a separate media channel. */
export class PerceptionBridge {
  readonly ptt = new Set<PlayerId>();
  readonly wand: Partial<Record<PlayerId, { x: number; y: number; receivedAtMs: number } | undefined>> = {};
  private engine: MatchEngine;
  private eventCursor = 0;
  private sequences: Record<PlayerId, number> = { red: 0, blue: 0 };
  private server: ReturnType<typeof createServer> | null = null;
  private sockets = new Set<Duplex>();
  private clients = new Set<{ send: (message: unknown) => void }>();
  private lastStateSignature = '';
  private lastSnapshotAtMs = -1000;
  private manualPaused = false;
  private readonly mode: MatchMode;

  constructor(private readonly options: BridgeOptions = {}) {
    this.mode = options.mode ?? 'hardware';
    this.engine = this.options.engineFactory?.() ?? this.createEngine();
    this.engine.start({ red: MVP_LOADOUT.red, blue: MVP_LOADOUT.blue });
    this.engine.pause(); // hardware requires a valid distance sample before play
  }

  createEngine(): MatchEngine {
    return new MatchEngine({ matchId: `duel-${Date.now()}`, mode: this.mode, seed: 20261218, config: MVP_CONFIG, registry: MVP_REGISTRY });
  }

  getEngine(): MatchEngine { return this.engine; }

  reset(): void {
    this.resetSession();
    const old = this.engine.matchId;
    this.manualPaused = false;
    this.engine = this.createEngine();
    this.engine.start({ red: MVP_LOADOUT.red, blue: MVP_LOADOUT.blue });
    this.engine.pause();
    this.broadcast({ type: 'MATCH_RESET', old_match_id: old, match_id: this.engine.matchId });
    this.flush();
  }

  private resetSession(): void {
    this.ptt.clear();
    this.wand.red = undefined; this.wand.blue = undefined;
    this.sequences = { red: 0, blue: 0 };
    this.eventCursor = 0;
    this.lastStateSignature = '';
    this.lastSnapshotAtMs = -1000;
    this.manualPaused = false;
  }

  setDistance(sample: Parameters<MatchEngine['setDistance']>[0]): void { this.engine.setDistance(sample); this.flush(); }

  advanceTo(timeMs: number): void { this.engine.advanceTo(timeMs); this.flush(); }

  pause(): void { this.manualPaused = true; this.engine.pause(); this.flush(); }
  resume(): void { this.manualPaused = false; this.engine.resume(); this.flush(); }
  abort(): void { this.engine.abort('administrator'); this.flush(); }

  handleMessage(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const message = raw as Record<string, unknown>;
    if (message.match_id !== undefined && message.match_id !== this.engine.matchId) {
      this.sendCastAck(String(message.event_id ?? message.command_id ?? ''), { commandId: String(message.event_id ?? message.command_id ?? ''), accepted: false, reason: 'WRONG_MATCH', gameTimeMs: this.engine.snapshot().timeMs }, message.player);
      return;
    }
    switch (message.type) {
      case 'SPELL_CAST': {
        const player = message.player;
        const spellId = message.spell_id;
        if (player !== 'P1' && player !== 'P2' || typeof spellId !== 'string') {
          this.sendCastAck(String(message.event_id ?? ''), { commandId: String(message.event_id ?? ''), accepted: false, reason: 'INVALID_MESSAGE', gameTimeMs: this.engine.snapshot().timeMs }, player);
          return;
        }
        const id: PlayerId = player === 'P1' ? 'red' : 'blue';
        const seq = Number.isInteger(message.seq) ? Number(message.seq) : ++this.sequences[id];
        this.sequences[id] = Math.max(this.sequences[id], seq);
        const ack = this.engine.submit({
          commandId: String(message.event_id ?? message.command_id ?? `${id}-${seq}-${this.engine.snapshot().timeMs}`),
          matchId: this.engine.matchId, playerId: id, spellId,
          sourceId: `perception-${id}`, sourceSeq: seq, confidence: 1, mode: this.mode,
          inputAtMs: this.engine.snapshot().timeMs,
          ...(typeof message.transcript === 'string' ? { transcript: message.transcript } : {}),
          ...(message.motion !== undefined ? { motion: message.motion } : {}),
        });
        this.sendCastAck(String(message.event_id ?? message.command_id ?? ''), ack, player, spellId);
        break;
      }
      case 'DISTANCE_ZONE': {
        if (message.zone === null || message.ratio === null) this.engine.setDistance({ zone: null as unknown as 'CLOSE', ratio: NaN, source: 'hardware' });
        else {
          const ratio = Number(message.ratio);
          const zone = message.zone === 'CLOSE' ? 'CLOSE' : message.zone === 'FAR' ? 'FAR'
            : message.zone === 'MID' && Number.isFinite(ratio) ? (ratio < 0.475 ? 'CLOSE' : 'FAR') : null;
          if (zone) this.engine.setDistance({ zone, ratio, source: 'hardware' });
          else this.engine.setDistance({ zone: null as unknown as 'CLOSE', ratio: NaN, source: 'hardware' });
        }
        if (this.engine.snapshot().phase === 'PAUSED' && !this.manualPaused && this.engine.distanceStatus().valid) this.engine.resume();
        break;
      }
      case 'WAND_POS': {
        if ((message.player !== 'P1' && message.player !== 'P2') || typeof message.x !== 'number' || typeof message.y !== 'number' || !Number.isFinite(message.x) || !Number.isFinite(message.y)) return;
        const id: PlayerId = message.player === 'P1' ? 'red' : 'blue';
        this.wand[id] = { x: Math.max(0, Math.min(1, message.x)), y: Math.max(0, Math.min(1, message.y)), receivedAtMs: this.engine.snapshot().timeMs };
        this.broadcast({ type: 'WAND_POS', player: message.player, x: this.wand[id]!.x, y: this.wand[id]!.y, match_id: this.engine.matchId, game_time_ms: this.engine.snapshot().timeMs });
        break;
      }
      case 'MOTION_SAMPLE': {
        const player = message.player === 'P1' ? 'red' : message.player === 'P2' ? 'blue' : null;
        if (!player) return;
        this.engine.addMotionSample({ matchId: this.engine.matchId, playerId: player, seq: message.seq, startMs: message.start_ms, endMs: message.end_ms, steadiness: message.steadiness, poseValid: message.pose_valid });
        break;
      }
      case 'PTT_STATE': {
        if (message.player !== 'P1' && message.player !== 'P2' || typeof message.active !== 'boolean') return;
        const id: PlayerId = message.player === 'P1' ? 'red' : 'blue';
        if (message.active) this.ptt.add(id); else this.ptt.delete(id);
        this.broadcast({ type: 'PTT_STATE', player: message.player, active: message.active, match_id: this.engine.matchId, game_time_ms: this.engine.snapshot().timeMs });
        break;
      }
      default: return;
    }
    this.flush();
  }

  private sendCastAck(eventId: string, ack: CastAck, player: unknown, spellId = ''): void {
    this.broadcast({ type: 'CAST_ACK', player, spell_id: spellId, accepted: ack.accepted, reason: ack.reason, command_id: eventId, match_id: this.engine.matchId, event_id: `ack-${eventId}`, game_time_ms: ack.gameTimeMs });
  }

  flush(): void {
    const snapshot = this.engine.snapshot();
    if (snapshot.timeMs - this.lastSnapshotAtMs >= 200 || this.lastSnapshotAtMs < 0) {
      this.lastSnapshotAtMs = snapshot.timeMs;
      this.broadcast({ type: 'SNAPSHOT', match_id: this.engine.matchId, snapshot });
    }
    for (const event of this.engine.events.slice(this.eventCursor)) this.emitFeedback(event);
    this.eventCursor = this.engine.events.length;
    const signature = JSON.stringify(snapshot.players);
    if (signature !== this.lastStateSignature) {
      this.lastStateSignature = signature;
      for (const player of ['P1', 'P2'] as const) {
        const state = player === 'P1' ? snapshot.players.red : snapshot.players.blue;
        this.broadcast({ type: 'PLAYER_STATE', player, hp: state.hp, max_hp: 100, mp: state.mp, max_mp: 100, low_hp: state.hp <= 20, low_mp: state.mp <= 20, cast_state: state.state, match_id: this.engine.matchId, game_time_ms: snapshot.timeMs, hp_leds: state.hp === 0 ? 0 : Math.ceil(4 * state.hp / state.maxHp) });
      }
    }
  }

  private emitFeedback(event: GameEvent): void {
    const mapping: Partial<Record<GameEvent['type'], string>> = {
      WAVE_STARTED: 'WAVE_STARTED', WAVE_RESOLVED: 'WAVE_RESOLVED', WAVE_UNRESOLVED: 'WAVE_UNRESOLVED', SPELL_WAVE_LOSS: 'SPELL_WAVE_LOSS',
      SPELL_RESOLVED: 'SPELL_RESOLVED', SPELL_INTERRUPTED: 'SPELL_INTERRUPTED', INVALID_DIST: 'INVALID_DIST',
      CAST_SKIPPED: 'CAST_SKIPPED_MANA', DAMAGE_APPLIED: 'DAMAGE_APPLIED', SHIELD_BROKEN: 'SHIELD_BROKEN',
      REFLECT_TRIGGERED: 'REFLECT_TRIGGERED', RETREAT_WARNING: 'RETREAT_WARNING', PERFECT_RELEASE: 'PERFECT_RELEASE', STORM_STAGE_CHANGED: 'STORM_STAGE_CHANGED',
    };
    let feedback = mapping[event.type];
    if (event.type === 'MATCH_ENDED') feedback = event.payload.winner === 'draw' ? 'MATCH_DRAW' : 'MATCH_WON';
    if (!feedback) return;
    this.broadcast({ type: 'FEEDBACK', player: event.playerId === 'red' ? 'P1' : event.playerId === 'blue' ? 'P2' : undefined, event: feedback, priority: ['MATCH_WON', 'MATCH_LOST', 'MATCH_DRAW', 'RETREAT_WARNING'].includes(feedback) ? 'high' : 'normal', match_id: this.engine.matchId, event_id: event.eventId, game_time_ms: event.timeMs, ...event.payload });
  }

  broadcast(message: unknown): void { for (const client of this.clients) client.send(message); }

  attachClient(send: (message: unknown) => void): () => void {
    const client = { send };
    this.clients.add(client);
    send({ type: 'HELLO_ACK', protocol_status: PROTOCOL_STATUS, match_id: this.engine.matchId, mode: this.mode, players: { P1: 'harry', P2: 'voldemort' } });
    send({ type: 'SNAPSHOT', snapshot: this.engine.snapshot() });
    this.flush();
    return () => { this.clients.delete(client); this.ptt.clear(); };
  }

  async listen(): Promise<number> {
    const host = this.options.host ?? '127.0.0.1';
    const port = this.options.port ?? 8765;
    this.server = createServer((_req, res) => { res.writeHead(200); res.end('MagicDuel candidate WebSocket bridge'); });
    this.server.on('upgrade', (req: IncomingMessage, socket: Duplex) => this.upgrade(req, socket));
    await new Promise<void>((resolve, reject) => { this.server!.once('error', reject); this.server!.listen(port, host, resolve); });
    const address = this.server.address();
    return typeof address === 'object' && address ? address.port : port;
  }

  private upgrade(req: IncomingMessage, socket: Duplex): void {
    const key = req.headers['sec-websocket-key'];
    if (typeof key !== 'string') { socket.destroy(); return; }
    const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.on('close', () => { this.sockets.delete(socket); this.ptt.clear(); });
    this.sockets.add(socket);
    let buffer = Buffer.alloc(0);
    const detach = this.attachClient((message) => this.sendFrame(socket, Buffer.from(JSON.stringify(message))));
    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 2) {
        const first = buffer[0]!, second = buffer[1]!;
        const opcode = first & 0x0f;
        let length = second & 0x7f;
        let offset = 2;
        if (length === 126) { if (buffer.length < 4) return; length = buffer.readUInt16BE(2); offset = 4; }
        else if (length === 127) { if (buffer.length < 10) return; const big = buffer.readBigUInt64BE(2); if (big > 65536n) { socket.destroy(); return; } length = Number(big); offset = 10; }
        if (buffer.length < offset + length) return;
        const mask = buffer.subarray(offset, offset + 4);
        const payload = Buffer.from(buffer.subarray(offset + 4, offset + 4 + length));
        for (let index = 0; index < payload.length; index++) payload[index] ^= mask[index % 4]!;
        buffer = buffer.subarray(offset + 4 + length);
        if (opcode === 8) { detach(); socket.end(); return; }
        if (opcode === 9) { this.sendFrame(socket, payload, 10); continue; }
        if (opcode !== 1) continue;
        try { this.handleMessage(JSON.parse(payload.toString('utf8'))); } catch { /* malformed JSON is ignored at the transport boundary */ }
      }
    });
  }

  private sendFrame(socket: Duplex, payload: Buffer, opcode = 1): void {
    if (socket.destroyed) return;
    const header = payload.length < 126 ? Buffer.from([0x80 | opcode, payload.length])
      : payload.length <= 65535 ? Buffer.alloc(4) : Buffer.alloc(10);
    if (header.length === 4) { header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(payload.length, 2); }
    if (header.length === 10) { header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2); }
    socket.write(Buffer.concat([header, payload]));
  }

  async close(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear(); this.clients.clear();
    if (this.server) await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    this.server = null;
  }
}
