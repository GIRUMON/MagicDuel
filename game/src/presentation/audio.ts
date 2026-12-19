import type { GameEvent, PlayerId } from '../engine/types.js';

type SampleName = 'laser1' | 'laser5' | 'powerUp3' | 'tone1' | 'zap1' | 'lowRandom' | 'highUp' | 'impactPunch_heavy_000' | 'impactGlass_heavy_000' | 'impactBell_heavy_000' | 'impactMetal_medium_000' | 'impactSoft_medium_000';
const FILES: SampleName[] = ['laser1', 'laser5', 'powerUp3', 'tone1', 'zap1', 'lowRandom', 'highUp', 'impactPunch_heavy_000', 'impactGlass_heavy_000', 'impactBell_heavy_000', 'impactMetal_medium_000', 'impactSoft_medium_000'];

/** Native Web Audio only. Three independent buses; PTT ducks two buses to exactly 30%, not master. */
export class AudioBus {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private bgmBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private alarmBus: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private chargeSources = new Map<PlayerId, AudioBufferSourceNode>();
  private encoded = new Map<string, ArrayBuffer>();
  private decoded = false;
  private readonly activePtt = new Set<PlayerId>();
  private muted = false; private ducking = false; private paused = false; private stage = 1;
  readonly ready: Promise<void>;
  failures: string[] = [];
  constructor() { this.ready = typeof window === 'undefined' || typeof fetch === 'undefined' ? Promise.resolve() : this.preload(); }
  private async preload(): Promise<void> {
    const base = import.meta.env.BASE_URL;
    await Promise.all([...FILES.map((name) => `${base}assets/sfx/${name}.ogg`), `${base}assets/bgm/duel-original.wav`].map(async (url) => {
      try { const response = await fetch(url); if (!response.ok) throw new Error(String(response.status)); this.encoded.set(url.split('/').pop()!, await response.arrayBuffer()); } catch (error) { this.failures.push(url.split('/').pop()!); void error; }
    }));
  }
  private async decode(): Promise<void> {
    if (!this.context || this.decoded) return; this.decoded = true;
    await Promise.all([...this.encoded.entries()].map(async ([name, data]) => { try { this.buffers.set(name, await this.context!.decodeAudioData(data.slice(0))); } catch { this.failures.push(name); } }));
  }
  unlock(): Promise<void> { return this.unlockInternal().catch((error) => { console.warn('Audio unavailable; silent fallback active', error); }); }
  private async unlockInternal(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext(); this.master = this.context.createGain(); this.master.gain.value = 0.32;
      this.compressor = this.context.createDynamicsCompressor(); this.compressor.threshold.value = -12; this.compressor.knee.value = 12; this.compressor.ratio.value = 5;
      this.bgmBus = this.context.createGain(); this.sfxBus = this.context.createGain(); this.alarmBus = this.context.createGain();
      this.bgmFilter = this.context.createBiquadFilter(); this.bgmFilter.type = 'lowpass'; this.bgmFilter.frequency.value = 1500;
      this.bgmBus.connect(this.bgmFilter); this.bgmFilter.connect(this.master); this.sfxBus.connect(this.master); this.alarmBus.connect(this.master); this.master.connect(this.compressor); this.compressor.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') await this.context.resume();
    this.applyGains(); await this.ready; await this.decode();
    if (!this.bgmSource && this.buffers.has('duel-original.wav')) this.startBgm();
  }
  private startBgm(): void { if (!this.context || !this.bgmBus || this.bgmSource) return; const buffer = this.buffers.get('duel-original.wav'); if (!buffer) return; const source = this.context.createBufferSource(); source.buffer = buffer; source.loop = true; source.connect(this.bgmBus); source.start(); this.bgmSource = source; }
  isMuted(): boolean { return this.muted; }
  isDucking(): boolean { return this.ducking; }
  setMuted(muted: boolean): void { this.muted = muted; this.applyGains(); }
  setPtt(player: PlayerId, active: boolean): void { if (active) this.activePtt.add(player); else this.activePtt.delete(player); this.setDucking(this.activePtt.size > 0); }
  clearSession(): void { this.activePtt.clear(); this.setDucking(false); this.stopCharges(); this.paused = false; }
  setDucking(ducking: boolean): void { this.ducking = ducking; this.applyGains(); }
  private applyGains(): void { if (!this.context) return; const now = this.context.currentTime; this.master?.gain.setTargetAtTime(this.muted ? 0 : 0.32, now, 0.025); const factor = this.ducking ? 0.3 : 1; this.bgmBus?.gain.setTargetAtTime(0.20 * factor, now, 0.06); this.sfxBus?.gain.setTargetAtTime(0.58 * factor, now, 0.06); this.alarmBus?.gain.setTargetAtTime(this.muted ? 0 : 0.30, now, 0.06); if (this.bgmFilter) this.bgmFilter.frequency.setTargetAtTime([1500, 2600, 4200][this.stage - 1] ?? 1500, now, 0.5); }
  setPaused(paused: boolean): void { this.paused = paused; if (paused) this.stopCharges(); else if (this.context?.state === 'suspended') void this.context.resume().catch(() => undefined); if (this.bgmBus && this.context) this.bgmBus.gain.setTargetAtTime(this.paused ? 0.05 : 0.20 * (this.ducking ? 0.3 : 1), this.context.currentTime, 0.08); }
  private stopCharge(player: PlayerId): void { const source = this.chargeSources.get(player); if (source && this.context) { try { source.stop(this.context.currentTime + 0.08); } catch { /* already stopped */ } } this.chargeSources.delete(player); }
  private stopCharges(): void { for (const player of [...this.chargeSources.keys()]) this.stopCharge(player); }
  private play(name: SampleName | undefined, volume = 0.7, rate = 1, bus: GainNode | null = this.sfxBus, loop = false): AudioBufferSourceNode | null {
    if (!this.context || this.muted || this.paused) return null;
    if (!this.buffers.has(`${name}.ogg`)) { this.tone(name?.startsWith('impact') ? 90 : name === 'highUp' ? 660 : 220, loop ? 1.2 : 0.25, name?.startsWith('impact') ? 'sawtooth' : 'triangle', volume, bus, name === 'highUp' ? 990 : 60); return null; }
    const source = this.context.createBufferSource(); source.buffer = this.buffers.get(`${name}.ogg`)!; source.playbackRate.value = rate;
    const gain = this.context.createGain(); gain.gain.setValueAtTime(volume, this.context.currentTime); if (!loop) gain.gain.setTargetAtTime(0.001, this.context.currentTime, 0.18);
    source.connect(gain); gain.connect(bus ?? this.sfxBus!); source.loop = loop; source.start(); if (!loop) source.stop(this.context.currentTime + Math.max(1.2, source.buffer.duration + 0.4)); return source;
  }
  private tone(frequency: number, duration: number, type: OscillatorType, volume: number, bus: GainNode | null = this.sfxBus, endFrequency = frequency * 0.7): void {
    if (!this.context || this.muted || this.paused) return; const now = this.context.currentTime; const oscillator = this.context.createOscillator(); const gain = this.context.createGain(); oscillator.type = type; oscillator.frequency.setValueAtTime(frequency, now); oscillator.frequency.exponentialRampToValueAtTime(Math.max(25, endFrequency), now + duration); gain.gain.setValueAtTime(volume, now); gain.gain.exponentialRampToValueAtTime(0.001, now + duration); oscillator.connect(gain); gain.connect(bus ?? this.sfxBus!); oscillator.start(now); oscillator.stop(now + duration + 0.02);
  }
  handle(event: GameEvent): void {
    if (!this.context || this.muted) return;
    const spell = String(event.payload.spellId ?? '');
    switch (event.type) {
      case 'MATCH_STARTED': this.stage = 1; this.paused = false; this.applyGains(); break;
      case 'CAST_STARTED': {
        const loopName = spell === 'avada' ? 'powerUp3' : spell === 'crucio' || spell === 'dark_mist' ? 'lowRandom' : undefined;
        if (event.playerId && loopName) { const loop = this.play(loopName, spell === 'avada' ? 0.24 : 0.12, spell === 'avada' ? 0.7 : 1.4, this.sfxBus, true); if (loop) this.chargeSources.set(event.playerId, loop); }
        else this.play(spell === 'episkey' ? 'tone1' : spell === 'incendio' ? 'lowRandom' : 'powerUp3', 0.28, spell === 'episkey' ? 1.5 : spell === 'incendio' ? 1.25 : 1.2);
        break;
      }
      case 'SPELL_RESOLVED': if (event.playerId) this.stopCharge(event.playerId); this.play(spell === 'incendio' ? 'laser1' : spell === 'avada' ? 'zap1' : spell === 'episkey' ? 'highUp' : 'laser5', spell === 'avada' ? 0.9 : 0.6, spell === 'avada' ? 0.7 : 1.05); break;
      case 'DAMAGE_APPLIED': if (Number(event.payload.hpDamage) > 0) this.play(Number(event.payload.hpDamage) >= 40 ? 'impactPunch_heavy_000' : 'impactSoft_medium_000', 0.8, spell === 'avada' ? 0.65 : 0.9); if (Number(event.payload.absorbed) > 0) this.play('impactMetal_medium_000', 0.42, 1.45); break;
      case 'SHIELD_BROKEN': this.play('impactGlass_heavy_000', event.payload.reason === 'expired' ? 0.25 : 0.65, 1.15); if (event.payload.reason !== 'expired') this.play('impactPunch_heavy_000', 0.35, 0.8); break;
      case 'REFLECT_TRIGGERED': this.play('impactBell_heavy_000', 0.55, 1.35); this.play('laser5', 0.3, 1.3); break;
      case 'HEAL_APPLIED': this.play('impactBell_heavy_000', 0.45, 1.65); break;
      case 'SPELL_INTERRUPTED': if (event.playerId) this.stopCharge(event.playerId); this.play('lowRandom', 0.55, 0.6); break;
      case 'INVALID_DIST': case 'CAST_SKIPPED': this.tone(110, 0.10, 'square', 0.20); break;
      case 'RETREAT_WARNING': this.tone(740, 0.25, 'sawtooth', 0.45, this.alarmBus, 620); break;
      case 'STORM_STAGE_CHANGED': this.stage = Math.max(1, Math.min(3, Number(event.payload.stage))); this.applyGains(); this.tone(65, 0.7, 'sine', 0.6, this.alarmBus, 40); break;
      case 'LOW_HP_ENTER': this.tone(880, 0.12, 'sine', 0.25, this.alarmBus, 700); break;
      case 'LOW_MANA_ENTER': this.tone(330, 0.18, 'sine', 0.2, this.alarmBus, 240); break;
      case 'MATCH_PAUSED': this.setPaused(true); break;
      case 'MATCH_RESUMED': this.setPaused(false); break;
      case 'MATCH_ENDED': this.stopCharges(); this.play('impactBell_heavy_000', 0.7, 0.8, this.alarmBus); this.tone(220, 1.0, 'triangle', 0.35, this.alarmBus, 440); break;
      default: break;
    }
  }
  get diagnostics() { return { unlocked: Boolean(this.context), ducking: this.ducking, ptt: [...this.activePtt], stage: this.stage, samples: this.buffers.size, failures: [...this.failures], loops: this.chargeSources.size }; }
}
