// Procedural Web Audio API synthesizer for BreachLedger (zero external audio files).

import { SimAudioCue } from './core/simulation';

export class BreachAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 1;
  private lastPlayed = new Map<string, number>();

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  /** Master volume from 0 (silent) to 1. */
  public setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    } catch {
      this.ctx = null;
    }
  }

  public playCue(cue: SimAudioCue): void {
    if (this.muted || this.volume <= 0 || !this.ctx || this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    const prev = this.lastPlayed.get(cue.kind) ?? 0;
    const minGap = cue.kind === 'hit' || cue.kind === 'parry' ? 65 : 110;
    if (nowMs - prev < minGap) return;
    this.lastPlayed.set(cue.kind, nowMs);

    const t = this.ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;
    const gainScale = Math.min(1, Math.max(0.2, cue.intensity ?? 0.7)) * this.volume;

    switch (cue.kind) {
      case 'parry':
        this.tone('triangle', 1080 * pitchJitter, 480, 0.11, 0.14 * gainScale, t);
        this.tone('sine', 1620 * pitchJitter, 980, 0.08, 0.08 * gainScale, t);
        break;
      case 'hit':
        this.noiseBurst(0.06, 750, 0.11 * gainScale, t);
        this.tone('sawtooth', 160 * pitchJitter, 62, 0.09, 0.12 * gainScale, t);
        break;
      case 'detach':
        this.noiseBurst(0.14, 520, 0.18 * gainScale, t);
        this.tone('sawtooth', 210 * pitchJitter, 45, 0.2, 0.18 * gainScale, t);
        break;
      case 'swing':
        this.noiseBurst(0.11, 1200 * pitchJitter, 0.08 * gainScale, t);
        break;
      case 'siege':
        this.noiseBurst(0.26, 360, 0.22 * gainScale, t);
        this.tone('sine', 96 * pitchJitter, 34, 0.35, 0.28 * gainScale, t);
        break;
      case 'rally':
        this.tone('triangle', 146.83, 146.83, 0.55, 0.11 * gainScale, t);
        this.tone('triangle', 220.0, 220.0, 0.55, 0.09 * gainScale, t + 0.04);
        this.tone('triangle', 293.66, 293.66, 0.65, 0.08 * gainScale, t + 0.08);
        break;
      case 'loot':
        this.tone('sine', 587.33, 587.33, 0.28, 0.1 * gainScale, t);
        this.tone('sine', 880.0, 880.0, 0.38, 0.09 * gainScale, t + 0.09);
        break;
      case 'bossTelegraph':
        this.tone('sawtooth', 78, 112, 0.65, 0.14 * gainScale, t);
        break;
      case 'victory':
        this.tone('triangle', 293.66, 293.66, 0.4, 0.14, t);
        this.tone('triangle', 369.99, 369.99, 0.45, 0.13, t + 0.15);
        this.tone('triangle', 440.0, 440.0, 0.75, 0.15, t + 0.3);
        break;
      case 'defeat':
        this.tone('sawtooth', 165, 82, 0.85, 0.14, t);
        break;
      case 'destroy':
        this.noiseBurst(0.18, 420 * pitchJitter, 0.22 * gainScale, t);
        this.tone('square', 135 * pitchJitter, 42, 0.16, 0.11 * gainScale, t);
        break;
      case 'upgrade':
        this.tone('triangle', 392, 392, 0.18, 0.12 * gainScale, t);
        this.tone('triangle', 523.25, 523.25, 0.22, 0.11 * gainScale, t + 0.06);
        this.tone('sine', 783.99, 783.99, 0.34, 0.1 * gainScale, t + 0.12);
        break;
    }
  }

  private tone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    dur: number,
    vol: number,
    startTime: number,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + dur);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private noiseBurst(dur: number, filterFreq: number, vol: number, startTime: number): void {
    if (!this.ctx) return;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, startTime);
    filter.Q.setValueAtTime(1.2, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(startTime);
  }
}
