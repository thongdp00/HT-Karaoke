import type { CheerEvent } from '../types/karaoke';

let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.16,
  endFreq?: number
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playApplauseBurst(ctx: AudioContext) {
  const duration = 1.6;
  const sampleRate = ctx.sampleRate;
  const bufferSize = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < bufferSize; i++) {
    const t = i / sampleRate;
    const clapPulse = Math.pow(Math.abs(Math.sin(t * 28)), 2.5);
    const fade = Math.min(1, t * 5) * Math.max(0, 1 - t / duration);
    data[i] = (Math.random() * 2 - 1) * clapPulse * fade;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1350;
  filter.Q.value = 0.7;

  const gain = ctx.createGain();
  gain.gain.value = 0.35;

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start();
}

export function unlockCheerAudio() {
  const ctx = getAudioCtx();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

function dispatchCheerSound(ctx: AudioContext, kind: CheerEvent['kind']) {
  switch (kind) {
    case 'applause':
      playApplauseBurst(ctx);
      break;
    case 'dj_horn': {
      // Classic triple DJ airhorn blast
      [0, 0.22, 0.44].forEach((offset, idx) => {
        const len = idx === 2 ? 0.55 : 0.16;
        playTone(ctx, 466, offset, len, 'sawtooth', 0.14, 440);
        playTone(ctx, 587, offset, len, 'sawtooth', 0.12, 554);
        playTone(ctx, 698, offset, len, 'square', 0.08, 660);
      });
      break;
    }
    case 'cheer': {
      // Fanfare major chord burst
      playApplauseBurst(ctx);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        playTone(ctx, f, idx * 0.07, 0.42, 'triangle', 0.14);
      });
      break;
    }
    case 'laugh': {
      // Playful bouncy ha-ha-ha notes
      [520, 460, 410, 360].forEach((f, idx) => {
        playTone(ctx, f, idx * 0.13, 0.11, 'triangle', 0.16, f * 0.85);
      });
      break;
    }
    case 'awesome': {
      // Sparkling ascending arpeggio
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
        playTone(ctx, f, idx * 0.06, 0.3, 'sine', 0.15);
      });
      break;
    }
    case 'fire': {
      // Energetic synth bass drop + riser
      playTone(ctx, 220, 0, 0.22, 'sawtooth', 0.15, 660);
      playTone(ctx, 180, 0.2, 0.45, 'sine', 0.24, 55);
      break;
    }
    case 'heart': {
      playTone(ctx, 659.25, 0, 0.25, 'sine', 0.15);
      playTone(ctx, 880, 0.1, 0.35, 'sine', 0.15);
      break;
    }
    case 'encore': {
      [440, 554.37, 659.25, 880].forEach((f, idx) => {
        playTone(ctx, f, idx * 0.08, 0.35, 'triangle', 0.15);
      });
      break;
    }
  }
}

export function playCheerSound(kind: CheerEvent['kind']) {
  const ctx = getAudioCtx();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(() => dispatchCheerSound(ctx, kind))
      .catch(() => {});
    return;
  }

  dispatchCheerSound(ctx, kind);
}
