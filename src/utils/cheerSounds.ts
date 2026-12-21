import type { BannerTheme, CheerEvent } from '../types/karaoke';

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

function playWhistleSound(ctx: AudioContext) {
  // Classic two-part playful wolf whistle / stadium cheer whistle with vibrato
  const now = ctx.currentTime;
  const makeGlide = (startOffset: number, dur: number, fStart: number, fPeak: number, fEnd?: number) => {
    const t0 = now + startOffset;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, t0);
    if (fEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);
    } else {
      osc.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur);
    }

    lfo.frequency.setValueAtTime(22, t0);
    lfoGain.gain.setValueAtTime(28, t0);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(0.18, t0 + 0.03);
    gain.gain.setValueAtTime(0.16, t0 + Math.max(0.05, dur - 0.06));
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    lfo.start(t0);
    osc.stop(t0 + dur + 0.02);
    lfo.stop(t0 + dur + 0.02);
  };

  makeGlide(0, 0.28, 1080, 2180);
  makeGlide(0.36, 0.56, 1750, 2650, 1480);
}

function playDrumrollSound(ctx: AudioContext) {
  // Accelerating snare roll crescendo followed by a bright cymbal crash
  const sampleRate = ctx.sampleRate;
  const totalRoll = 1.45;
  const hitTimes: number[] = [];
  let cursor = 0;
  while (cursor < totalRoll) {
    hitTimes.push(cursor);
    const progress = cursor / totalRoll;
    const step = 0.095 - progress * 0.055; // Accelerates from ~10.5 hits/s to ~25 hits/s
    cursor += Math.max(0.038, step);
  }

  const noiseDur = 0.06;
  const noiseBuf = ctx.createBuffer(1, Math.floor(sampleRate * noiseDur), sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) {
    nd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.018));
  }

  hitTimes.forEach((offset, idx) => {
    const t0 = ctx.currentTime + offset;
    const intensity = 0.08 + (idx / hitTimes.length) * 0.26;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, t0);
    filter.Q.setValueAtTime(1.1, t0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(intensity, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + noiseDur);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t0);

    if (idx % 2 === 0) {
      playTone(ctx, 185, offset, 0.055, 'triangle', intensity * 0.55, 115);
    }
  });

  // Final cymbal crash + punchy kick accent
  const crashDur = 0.85;
  const crashBuf = ctx.createBuffer(1, Math.floor(sampleRate * crashDur), sampleRate);
  const cd = crashBuf.getChannelData(0);
  for (let i = 0; i < cd.length; i++) {
    cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.28));
  }
  const crashSrc = ctx.createBufferSource();
  crashSrc.buffer = crashBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 3400;
  const cg = ctx.createGain();
  const tCrash = ctx.currentTime + totalRoll;
  cg.gain.setValueAtTime(0.28, tCrash);
  cg.gain.exponentialRampToValueAtTime(0.001, tCrash + crashDur);
  crashSrc.connect(hp);
  hp.connect(cg);
  cg.connect(ctx.destination);
  crashSrc.start(tCrash);

  playTone(ctx, 150, totalRoll, 0.26, 'sine', 0.24, 52);
}

function playKissSound(ctx: AudioContext) {
  // Playful "mwah!" pop + soft air puff + sweet chime
  const sampleRate = ctx.sampleRate;
  const now = ctx.currentTime;

  // Lip smack upward pop
  playTone(ctx, 320, 0, 0.11, 'sine', 0.22, 1150);
  playTone(ctx, 560, 0.04, 0.14, 'triangle', 0.14, 1520);

  // Short airy puff
  const puffDur = 0.16;
  const puffBuf = ctx.createBuffer(1, Math.floor(sampleRate * puffDur), sampleRate);
  const pd = puffBuf.getChannelData(0);
  for (let i = 0; i < pd.length; i++) {
    const t = i / sampleRate;
    pd[i] = (Math.random() * 2 - 1) * Math.sin((t / puffDur) * Math.PI);
  }
  const src = ctx.createBufferSource();
  src.buffer = puffBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(2400, now + 0.06);
  bp.Q.value = 1.6;
  const pg = ctx.createGain();
  pg.gain.setValueAtTime(0.18, now + 0.06);
  pg.gain.exponentialRampToValueAtTime(0.001, now + 0.06 + puffDur);
  src.connect(bp);
  bp.connect(pg);
  pg.connect(ctx.destination);
  src.start(now + 0.06);

  // Gentle sparkling chime tail
  playTone(ctx, 880, 0.16, 0.26, 'sine', 0.09);
  playTone(ctx, 1318.5, 0.22, 0.34, 'sine', 0.08);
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
    case 'whistle':
      playWhistleSound(ctx);
      break;
    case 'drumroll':
      playDrumrollSound(ctx);
      break;
    case 'kiss':
      playKissSound(ctx);
      break;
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

function dispatchBannerSound(ctx: AudioContext, theme: BannerTheme) {
  if (theme === 'birthday') {
    // Festive celebratory birthday-style chime (C5-C5-D5-C5-F5-E5)
    const notes = [
      { f: 523.25, t: 0, d: 0.16 },
      { f: 523.25, t: 0.18, d: 0.16 },
      { f: 587.33, t: 0.36, d: 0.24 },
      { f: 523.25, t: 0.62, d: 0.24 },
      { f: 698.46, t: 0.88, d: 0.26 },
      { f: 659.25, t: 1.16, d: 0.48 },
    ];
    notes.forEach((n) => playTone(ctx, n.f, n.t, n.d, 'triangle', 0.15));
    return;
  }

  // Bright celebratory fanfare chord arpeggio for New Year / Party / Custom banners
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
    playTone(ctx, f, idx * 0.08, 0.42, 'triangle', 0.14);
  });
}

export function playBannerSound(theme: BannerTheme) {
  const ctx = getAudioCtx();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(() => dispatchBannerSound(ctx, theme))
      .catch(() => {});
    return;
  }

  dispatchBannerSound(ctx, theme);
}
