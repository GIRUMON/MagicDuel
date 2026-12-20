import type { GameEvent, PlayerId } from '../engine/types.js';

type SampleName = 'laser1' | 'laser5' | 'powerUp3' | 'tone1' | 'zap1' | 'lowRandom' | 'highUp' | 'impactPunch_heavy_000' | 'impactGlass_heavy_000' | 'impactBell_heavy_000' | 'impactMetal_medium_000' | 'impactSoft_medium_000';
const FILES: SampleName[] = ['laser1', 'laser5', 'powerUp3', 'tone1', 'zap1', 'lowRandom', 'highUp', 'impactPunch_heavy_000', 'impactGlass_heavy_000', 'impactBell_heavy_000', 'impactMetal_medium_000', 'impactSoft_medium_000'];
const SPELL_VOICES: Record<string, string> = {
  avada: 'avada_kedavra.wav', crucio: 'crucio.wav', episkey: 'episkey.wav', expelliarmus: 'expelliarmus.wav',
  incendio: 'incendio.wav', dark_mist: 'obscuro.wav', protego: 'protego.wav', stupify: 'stupefy.wav',
};
const COMMENTARY: Record<string, string> = {
  opening: 'opening.mp3', voldemort_win: 'voldemort_win.mp3', harry_win: 'harry_win.mp3', replay: 'replay.mp3',
  low_hp: 'low_hp.mp3', storm: 'storm.mp3', stalemate: 'stalemate.mp3',
};
const BGM: Record<number, string> = { 1: 'duel.m4a', 2: 'storm.m4a', 3: 'storm.m4a' };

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
  private bgmTrackGain: GainNode | null = null;
  private currentBgm = '';
  private buffers = new Map<string, AudioBuffer>();
  private chargeSources = new Map<PlayerId, AudioBufferSourceNode>();
  private encoded = new Map<string, ArrayBuffer>();
  private decoded = false;
  private voiceBus: GainNode | null = null;
  private commentarySource: AudioBufferSourceNode | null = null;
  private commentaryQueue: string[] = [];
  private pendingEvents: GameEvent[] = [];
  private replayMode = false;
  private decoding: Promise<void> | null = null;
  private readonly activePtt = new Set<PlayerId>();
  private muted = false; private ducking = false; private paused = false; private stage = 1;
  readonly ready: Promise<void>;
  failures: string[] = [];
  constructor() { this.ready = typeof window === 'undefined' || typeof fetch === 'undefined' ? Promise.resolve() : this.preload(); }
  private async preload(): Promise<void> {
    const base = import.meta.env.BASE_URL;
    const files: Array<[string, string]> = [
      ...FILES.map((name) => [`${name}.ogg`, `${base}assets/sfx/${name}.ogg`] as [string, string]),
      ['duel-original.wav', `${base}assets/bgm/duel-original.wav`],
      ...Object.values(SPELL_VOICES).map((file) => [`spell:${file}`, `${base}assets/audio/spells/${file}`] as [string, string]),
      ...['duel.m4a', 'storm.m4a', 'finale.m4a'].map((file) => [file, `${base}assets/audio/bgm/${file}`] as [string, string]),
      ...Object.values(COMMENTARY).map((file) => [`commentary:${file}`, `${base}assets/audio/commentary/${file}`] as [string, string]),
    ];
    await Promise.all(files.map(async ([key, url]) => {
      try { const response = await fetch(url); if (!response.ok) throw new Error(String(response.status)); this.encoded.set(key, await response.arrayBuffer()); } catch (error) { this.failures.push(url.split('/').pop()!); void error; }
    }));
  }
  private async decode(): Promise<void> {
    if (!this.context || this.decoded) return;
    if (!this.decoding) this.decoding = (async () => {
      await Promise.all([...this.encoded.entries()].map(async ([name, data]) => { try { this.buffers.set(name, await this.context!.decodeAudioData(data.slice(0))); } catch { this.failures.push(name); } }));
      this.decoded = true;
      const queued = this.pendingEvents.splice(0);
      for (const event of queued) this.handle(event);
      if (!this.bgmSource) this.switchBgm(this.stage >= 3 ? 'finale.m4a' : BGM[this.stage] ?? 'duel.m4a');
      this.playNextCommentary();
      this.decoding = null;
    })();
    await this.decoding;
  }
  unlock(): Promise<void> { return this.unlockInternal().catch((error) => { console.warn('Audio unavailable; silent fallback active', error); }); }
  private async unlockInternal(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext(); this.master = this.context.createGain(); this.master.gain.value = 0.32;
      this.compressor = this.context.createDynamicsCompressor(); this.compressor.threshold.value = -12; this.compressor.knee.value = 12; this.compressor.ratio.value = 5;
      this.bgmBus = this.context.createGain(); this.sfxBus = this.context.createGain(); this.alarmBus = this.context.createGain(); this.voiceBus = this.context.createGain();
      this.bgmFilter = this.context.createBiquadFilter(); this.bgmFilter.type = 'lowpass'; this.bgmFilter.frequency.value = 1500;
      this.bgmBus.connect(this.bgmFilter); this.bgmFilter.connect(this.master); this.sfxBus.connect(this.master); this.alarmBus.connect(this.master); this.voiceBus.connect(this.master); this.master.connect(this.compressor); this.compressor.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') await this.context.resume();
    this.applyGains(); await this.ready; await this.decode();
  }
  private switchBgm(key: string): void {
    if (!this.context || !this.bgmBus || key === this.currentBgm) return;
    const buffer = this.buffers.get(key) ?? (key === 'duel.m4a' ? this.buffers.get('duel-original.wav') : undefined);
    if (!buffer) return;
    const now = this.context.currentTime;
    if (this.bgmSource && this.bgmTrackGain) {
      this.bgmTrackGain.gain.cancelScheduledValues(now); this.bgmTrackGain.gain.setValueAtTime(this.bgmTrackGain.gain.value, now); this.bgmTrackGain.gain.linearRampToValueAtTime(0, now + 0.45);
      try { this.bgmSource.stop(now + 0.5); } catch { /* already stopped */ }
    }
    const source = this.context.createBufferSource(); const gain = this.context.createGain();
    source.buffer = buffer; source.loop = true; source.connect(gain); gain.connect(this.bgmBus);
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(1, now + 0.45); source.start(now);
    source.onended = () => { if (this.bgmSource === source) { this.bgmSource = null; this.bgmTrackGain = null; this.currentBgm = ''; } };
    this.bgmSource = source; this.bgmTrackGain = gain; this.currentBgm = key;
  }
  isMuted(): boolean { return this.muted; }
  isDucking(): boolean { return this.ducking; }
  setMuted(muted: boolean): void { this.muted = muted; this.applyGains(); if (!muted) this.playNextCommentary(); }
  setPtt(player: PlayerId, active: boolean): void { if (active) this.activePtt.add(player); else this.activePtt.delete(player); this.setDucking(this.activePtt.size > 0); }
  clearSession(): void { this.activePtt.clear(); this.setDucking(false); this.stopCharges(); this.stopCommentary(); this.commentaryQueue = []; this.pendingEvents = []; this.replayMode = false; this.paused = false; }
  /** Call when a paid replay begins so the replay intro replaces the original match intro. */
  startReplay(): void { this.replayMode = true; this.stopCommentary(); this.commentaryQueue = ['replay']; void this.unlock(); this.playNextCommentary(); }
  setDucking(ducking: boolean): void { this.ducking = ducking; this.applyGains(); }
  private applyGains(): void { if (!this.context) return; const now = this.context.currentTime; this.master?.gain.setTargetAtTime(this.muted ? 0 : 0.32, now, 0.025); const factor = this.ducking ? 0.3 : 1; this.bgmBus?.gain.setTargetAtTime(0.20 * factor, now, 0.06); this.sfxBus?.gain.setTargetAtTime(0.58 * factor, now, 0.06); this.voiceBus?.gain.setTargetAtTime(0.72, now, 0.06); this.alarmBus?.gain.setTargetAtTime(this.muted ? 0 : 0.30, now, 0.06); if (this.bgmFilter) this.bgmFilter.frequency.setTargetAtTime([1500, 2600, 4200][this.stage - 1] ?? 1500, now, 0.5); }
  setPaused(paused: boolean): void { this.paused = paused; if (paused) this.stopCharges(); else if (this.context?.state === 'suspended') void this.context.resume().catch(() => undefined); if (this.bgmBus && this.context) this.bgmBus.gain.setTargetAtTime(this.paused ? 0.05 : 0.20 * (this.ducking ? 0.3 : 1), this.context.currentTime, 0.08); if (!paused) this.playNextCommentary(); }
  private stopCharge(player: PlayerId): void { const source = this.chargeSources.get(player); if (source && this.context) { try { source.stop(this.context.currentTime + 0.08); } catch { /* already stopped */ } } this.chargeSources.delete(player); }
  private stopCharges(): void { for (const player of [...this.chargeSources.keys()]) this.stopCharge(player); }
  private playBuffer(key: string, bus: GainNode | null, volume: number): AudioBufferSourceNode | null {
    if (!this.context || this.muted || this.paused) return null;
    const buffer = this.buffers.get(key); if (!buffer) return null;
    const source = this.context.createBufferSource(); const gain = this.context.createGain(); source.buffer = buffer;
    gain.gain.setValueAtTime(volume, this.context.currentTime); source.connect(gain); gain.connect(bus ?? this.sfxBus!); source.start(); return source;
  }
  private queueCommentary(key: string, priority = false): void {
    if (!COMMENTARY[key]) return;
    if (priority) { this.stopCommentary(); this.commentaryQueue.unshift(key); }
    else if (this.commentaryQueue.length < 4) this.commentaryQueue.push(key);
    this.playNextCommentary();
  }
  private playNextCommentary(): void {
    if (!this.context || !this.decoded || this.muted || this.paused || this.commentarySource || !this.voiceBus) return;
    const key = this.commentaryQueue.shift(); if (!key) return;
    const source = this.playBuffer(`commentary:${COMMENTARY[key]}`, this.voiceBus, 0.86);
    if (!source) return;
    this.commentarySource = source;
    source.onended = () => { if (this.commentarySource === source) this.commentarySource = null; this.playNextCommentary(); };
  }
  private stopCommentary(): void {
    const source = this.commentarySource; this.commentarySource = null;
    if (source) { source.onended = null; try { source.stop(); } catch { /* already stopped */ } }
  }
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
    if (!this.context) return;
    if (!this.decoded) { this.pendingEvents.push(event); return; }
    const spell = String(event.payload.spellId ?? '');
    switch (event.type) {
      case 'MATCH_STARTED': this.stage = 1; this.paused = false; this.switchBgm('duel.m4a'); this.applyGains(); if (!this.replayMode) this.queueCommentary('opening'); break;
      case 'SPELL_QUEUED': {
        const spellVoice = SPELL_VOICES[spell]; if (spellVoice) this.playBuffer(`spell:${spellVoice}`, this.voiceBus, 0.88);
        break;
      }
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
      case 'STORM_STAGE_CHANGED': this.stage = Math.max(1, Math.min(3, Number(event.payload.stage))); this.switchBgm(BGM[this.stage] ?? 'storm.m4a'); this.applyGains(); this.tone(65, 0.7, 'sine', 0.6, this.alarmBus, 40); if (this.stage >= 2) this.queueCommentary('storm'); break;
      case 'LOW_HP_ENTER': this.tone(880, 0.12, 'sine', 0.25, this.alarmBus, 700); this.queueCommentary('low_hp'); break;
      case 'LOW_MANA_ENTER': this.tone(330, 0.18, 'sine', 0.2, this.alarmBus, 240); break;
      case 'MATCH_PAUSED': this.setPaused(true); break;
      case 'MATCH_RESUMED': this.setPaused(false); break;
      case 'WAVE_STARTED': this.queueCommentary('stalemate'); break;
      case 'MATCH_ENDED': {
        this.stopCharges(); this.stage = 3; this.switchBgm('finale.m4a'); this.play('impactBell_heavy_000', 0.7, 0.8, this.alarmBus); this.tone(220, 1.0, 'triangle', 0.35, this.alarmBus, 440);
        if (event.payload.winner === 'red') this.queueCommentary('harry_win', true);
        else if (event.payload.winner === 'blue') this.queueCommentary('voldemort_win', true);
        this.replayMode = false; break;
      }
      default: break;
    }
  }
  get diagnostics() { return { unlocked: Boolean(this.context), ducking: this.ducking, ptt: [...this.activePtt], stage: this.stage, samples: this.buffers.size, failures: [...this.failures], loops: this.chargeSources.size }; }
}
