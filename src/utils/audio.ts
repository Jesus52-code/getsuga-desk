import { useGetsugaStore } from '../store/useGetsugaStore';

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

let sharedContext: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;

function resolveMuted(muted?: boolean): boolean {
  if (typeof muted === 'boolean') {
    return muted;
  }
  try {
    return Boolean(useGetsugaStore.getState().island.isMuted);
  } catch {
    return false;
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }

  if (!sharedContext) {
    const AudioCtx =
      window.AudioContext || (window as unknown as WebkitWindow).webkitAudioContext;
    if (!AudioCtx) {
      return null;
    }
    sharedContext = new AudioCtx();
  }

  if (sharedContext.state === 'suspended') {
    void sharedContext.resume().catch(() => undefined);
  }

  return sharedContext;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }

  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.2));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < length; i += 1) {
    // Slightly shaped white noise for crisp katana air transient
    data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  }

  cachedNoiseBuffer = buffer;
  return buffer;
}

export interface GetsugaAudioEngine {
  playSlash(muted?: boolean): void;
  playBankaiStart(muted?: boolean): void;
  playBankaiComplete(muted?: boolean): void;
  playReminderAlert(muted?: boolean): void;
  playAlert(muted?: boolean): void;
  playClick(muted?: boolean): void;
}

/**
 * Procedural Web Audio API synthesizer for Getsuga Desk.
 * Zero external .mp3/.wav assets, lazy AudioContext initialization,
 * and completely resilient to WebView2/browser autoplay restrictions.
 */
export const audioEngine: GetsugaAudioEngine = {
  /**
   * ~140ms crisp high-pass noise burst + blade frequency sweep for Getsuga slash.
   */
  playSlash(muted?: boolean): void {
    if (resolveMuted(muted)) return;

    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const duration = 0.14;

      // 1. High-pass filtered noise burst (air cut)
      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = getNoiseBuffer(ctx);

      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(1800, now);
      highpass.frequency.exponentialRampToValueAtTime(4200, now + 0.045);
      highpass.frequency.exponentialRampToValueAtTime(950, now + duration);
      highpass.Q.setValueAtTime(1.8, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(0.15, now + 0.008);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      noiseSource.connect(highpass);
      highpass.connect(noiseGain);
      noiseGain.connect(ctx.destination);

      noiseSource.start(now);
      noiseSource.stop(now + duration);

      // 2. Metallic edge sweep
      const bladeOsc = ctx.createOscillator();
      bladeOsc.type = 'triangle';
      bladeOsc.frequency.setValueAtTime(1120, now);
      bladeOsc.frequency.exponentialRampToValueAtTime(210, now + duration);

      const bladeGain = ctx.createGain();
      bladeGain.gain.setValueAtTime(0.0001, now);
      bladeGain.gain.linearRampToValueAtTime(0.11, now + 0.006);
      bladeGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      bladeOsc.connect(bladeGain);
      bladeGain.connect(ctx.destination);

      bladeOsc.start(now);
      bladeOsc.stop(now + duration);
    } catch {
      // Never throw if AudioContext is blocked
    }
  },

  /**
   * ~380ms deep resonant fifth + subtle sub-drop for Bankai activation.
   */
  playBankaiStart(muted?: boolean): void {
    if (resolveMuted(muted)) return;

    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const duration = 0.38;

      // Subtle sub-drop (A2 -> A1)
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(110, now);
      subOsc.frequency.exponentialRampToValueAtTime(55, now + duration);

      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.linearRampToValueAtTime(0.18, now + 0.02);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      subOsc.connect(subGain);
      subGain.connect(ctx.destination);
      subOsc.start(now);
      subOsc.stop(now + duration);

      // Resonant spiritual fifth (D3 + A3) through lowpass swell
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      filter.frequency.exponentialRampToValueAtTime(1450, now + 0.11);
      filter.frequency.exponentialRampToValueAtTime(480, now + duration);
      filter.Q.setValueAtTime(2.4, now);

      const chordGain = ctx.createGain();
      chordGain.gain.setValueAtTime(0.0001, now);
      chordGain.gain.linearRampToValueAtTime(0.13, now + 0.025);
      chordGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      filter.connect(chordGain);
      chordGain.connect(ctx.destination);

      const rootOsc = ctx.createOscillator();
      rootOsc.type = 'sawtooth';
      rootOsc.frequency.setValueAtTime(142, now);
      rootOsc.frequency.exponentialRampToValueAtTime(146.83, now + 0.07);

      const fifthOsc = ctx.createOscillator();
      fifthOsc.type = 'triangle';
      fifthOsc.frequency.setValueAtTime(215, now);
      fifthOsc.frequency.exponentialRampToValueAtTime(220.0, now + 0.07);

      rootOsc.connect(filter);
      fifthOsc.connect(filter);

      rootOsc.start(now);
      fifthOsc.start(now);
      rootOsc.stop(now + duration);
      fifthOsc.stop(now + duration);
    } catch {
      // Never throw if AudioContext is blocked
    }
  },

  /**
   * ~420ms resolving spiritual chime when a Focus or Break session completes.
   */
  playBankaiComplete(muted?: boolean): void {
    if (resolveMuted(muted)) return;

    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const notes: Array<{ freq: number; startOffset: number; dur: number; peak: number }> = [
        { freq: 587.33, startOffset: 0.0, dur: 0.28, peak: 0.12 }, // D5
        { freq: 880.0, startOffset: 0.11, dur: 0.31, peak: 0.14 }, // A5 (total 0.42s)
        { freq: 1174.66, startOffset: 0.14, dur: 0.28, peak: 0.06 }, // D6 shimmer
      ];

      for (const note of notes) {
        const start = now + note.startOffset;
        const stop = start + note.dur;

        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(note.freq, start);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(note.peak, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, stop);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(stop);
      }
    } catch {
      // Never throw if AudioContext is blocked
    }
  },

  /**
   * ~460ms dual crystalline Shinigami bell pulse for due reminders.
   */
  playReminderAlert(muted?: boolean): void {
    if (resolveMuted(muted)) return;

    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const pulses: Array<{ baseFreq: number; overtoneFreq: number; offset: number; dur: number }> =
        [
          { baseFreq: 1046.5, overtoneFreq: 2098.0, offset: 0.0, dur: 0.22 }, // C6 pulse 1
          { baseFreq: 1318.51, overtoneFreq: 2642.0, offset: 0.18, dur: 0.28 }, // E6 pulse 2 (ends at 0.46s)
        ];

      for (const pulse of pulses) {
        const start = now + pulse.offset;
        const stop = start + pulse.dur;

        const mainOsc = ctx.createOscillator();
        mainOsc.type = 'sine';
        mainOsc.frequency.setValueAtTime(pulse.baseFreq, start);

        const overtoneOsc = ctx.createOscillator();
        overtoneOsc.type = 'sine';
        overtoneOsc.frequency.setValueAtTime(pulse.overtoneFreq, start);

        const mainGain = ctx.createGain();
        mainGain.gain.setValueAtTime(0.0001, start);
        mainGain.gain.linearRampToValueAtTime(0.14, start + 0.005);
        mainGain.gain.exponentialRampToValueAtTime(0.0001, stop);

        const overtoneGain = ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.0001, start);
        overtoneGain.gain.linearRampToValueAtTime(0.045, start + 0.004);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, start + pulse.dur * 0.7);

        mainOsc.connect(mainGain);
        overtoneOsc.connect(overtoneGain);
        mainGain.connect(ctx.destination);
        overtoneGain.connect(ctx.destination);

        mainOsc.start(start);
        overtoneOsc.start(start);
        mainOsc.stop(stop);
        overtoneOsc.stop(stop);
      }
    } catch {
      // Never throw if AudioContext is blocked
    }
  },

  /**
   * Alias for playReminderAlert matching spec.md shorthand.
   */
  playAlert(muted?: boolean): void {
    audioEngine.playReminderAlert(muted);
  },

  /**
   * ~40ms subtle tactile tick for micro-interactions.
   */
  playClick(muted?: boolean): void {
    if (resolveMuted(muted)) return;

    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const duration = 0.04;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + duration);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Never throw if AudioContext is blocked
    }
  },
};
