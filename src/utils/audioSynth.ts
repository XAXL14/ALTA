import type { AmbientSoundMode } from '@/types/models';

class AudioSynthesizer {
  private ctx: AudioContext | null = null;
  private noiseNode: AudioNode | null = null;
  private gainNode: GainNode | null = null;
  private currentMode: AmbientSoundMode = 'silent';
  private volume = 0.75;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode) {
      this.gainNode.gain.value = this.baseGainForMode(this.currentMode) * this.volume;
    }
  }

  private baseGainForMode(mode: AmbientSoundMode): number {
    switch (mode) {
      case 'brown_noise':
        return 0.16;
      case 'soft_rain':
        return 0.12;
      case 'forest_wind':
        return 0.13;
      case 'deep_drone':
        return 0.08;
      default:
        return 0;
    }
  }

  public stopAmbient(): void {
    if (this.noiseNode) {
      try {
        this.noiseNode.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
      this.noiseNode = null;
    }
    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // Ignore
      }
      this.gainNode = null;
    }
    this.currentMode = 'silent';
  }

  public setAmbientMode(mode: AmbientSoundMode): void {
    if (mode === this.currentMode && mode !== 'silent') return;
    this.stopAmbient();
    if (mode === 'silent') return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const gain = ctx.createGain();
    gain.gain.value = this.baseGainForMode(mode) * this.volume;

    if (mode === 'deep_drone') {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = 'sine';
      oscB.type = 'triangle';
      oscA.frequency.value = 110;
      oscB.frequency.value = 164.81;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      oscA.start();
      oscB.start();

      this.noiseNode = filter;
      this.gainNode = gain;
      this.currentMode = mode;
      return;
    }

    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (mode === 'brown_noise') {
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 2.8;
      }
    } else if (mode === 'forest_wind') {
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const mod = 0.55 + 0.45 * Math.sin((2 * Math.PI * i) / bufferSize);
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.035 * white) / 1.035;
        data[i] = lastOut * 2.2 * mod;
      }
    } else {
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.06;
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = mode === 'forest_wind' ? 'bandpass' : 'lowpass';
    filter.frequency.value =
      mode === 'brown_noise' ? 320 : mode === 'forest_wind' ? 480 : 1200;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    this.noiseNode = source;
    this.gainNode = gain;
    this.currentMode = mode;
  }

  public playCompletionChime(enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const frequencies = [523.25, 659.25, 783.99, 1046.5];
      frequencies.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + idx * 0.11;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.09 * Math.max(0.25, this.volume), t + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.9);
      });
    } catch {
      // Ignore Web Audio restriction errors
    }
  }
}

export const audioSynth = new AudioSynthesizer();
