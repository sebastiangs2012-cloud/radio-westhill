// Synthesizes real playable RIFF WAV Blob URLs for built-in podcast episodes
// plus subtle Web Audio mechanical jukebox sounds and live filter/analyser wiring.

const demoUrlCache = new Map<number, string>();

const CHORD_PROGRESSIONS: number[][] = [
  [220.0, 261.63, 329.63, 392.0], // Am7
  [174.61, 220.0, 261.63, 349.23], // Fmaj7
  [196.0, 246.94, 293.66, 392.0], // G6
  [164.81, 196.0, 246.94, 329.63], // Em7
  [146.83, 174.61, 220.0, 261.63], // Dm7
  [207.65, 261.63, 311.13, 392.0], // Abmaj7
  [185.0, 220.0, 277.18, 329.63], // F#m7
  [233.08, 293.66, 349.23, 440.0], // Bbmaj7
  [155.56, 196.0, 233.08, 293.66], // Ebmaj7
  [246.94, 293.66, 369.99, 440.0], // Bm7
  [130.81, 164.81, 196.0, 246.94], // Cmaj7
  [261.63, 311.13, 392.0, 466.16], // Cm7
  [138.59, 174.61, 207.65, 261.63], // Dbmaj7
  [293.66, 349.23, 440.0, 523.25], // Dm9
  [164.81, 207.65, 246.94, 311.13], // Emaj7
  [207.65, 246.94, 311.13, 369.99], // G#m7
];

export function createDemoPodcastAudioUrl(seedIndex: number, durationSec = 36): string {
  const cached = demoUrlCache.get(seedIndex);
  if (cached) return cached;

  const sampleRate = 11025; // lightweight, warm lo-fi fidelity, ~790KB WAV per track
  const totalSamples = sampleRate * durationSec;
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // Standard PCM WAV header
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, totalSamples * 2, true);

  const baseChord = CHORD_PROGRESSIONS[seedIndex % CHORD_PROGRESSIONS.length];
  const tempoHz = 1.6 + (seedIndex % 4) * 0.25;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const step = Math.floor(t * tempoHz);
    const noteFreq = baseChord[step % baseChord.length];
    const subFreq = baseChord[0] * 0.5;
    const stepPhase = (t * tempoHz) % 1;
    const env = Math.sin(Math.min(1, stepPhase * 4) * (Math.PI / 2)) * Math.exp(-stepPhase * 2.2);

    // Warm analog pad + gentle arpeggio + subtle vinyl crackle texture
    const arp = Math.sin(2 * Math.PI * noteFreq * t) * 0.35 * env;
    const pad = Math.sin(2 * Math.PI * subFreq * t) * 0.28;
    const harmonic = Math.sin(2 * Math.PI * (noteFreq * 1.5) * t) * 0.12 * env;
    const fadeIn = Math.min(1, t / 0.4);
    const fadeOut = Math.min(1, (durationSec - t) / 0.6);

    const sample = (arp + pad + harmonic) * fadeIn * fadeOut;
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 28000), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  demoUrlCache.set(seedIndex, url);
  return url;
}

let sharedUiAudioCtx: AudioContext | null = null;

function getUiAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedUiAudioCtx) {
    try {
      sharedUiAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (sharedUiAudioCtx.state === 'suspended') {
    sharedUiAudioCtx.resume().catch(() => {});
  }
  return sharedUiAudioCtx;
}

export function playMechanicalClick(
  kind: 'key' | 'toggle' | 'coin' | 'select',
  enabled: boolean,
): void {
  if (!enabled) return;
  const ctx = getUiAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'coin') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.setValueAtTime(1560, now + 0.06);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.29);
      return;
    }

    osc.type = kind === 'select' ? 'sine' : 'square';
    const startFreq = kind === 'select' ? 420 : kind === 'toggle' ? 280 : 210;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.045);

    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  } catch {
    // Ignore audio context autoplay limits cleanly
  }
}

export interface AudioGraphNodes {
  ctx: AudioContext;
  filter: BiquadFilterNode;
  analyser: AnalyserNode;
  dataArray: Uint8Array<ArrayBuffer>;
}

export function attachAudioGraph(mediaEl: HTMLMediaElement): AudioGraphNodes | null {
  const ctx = getUiAudioContext();
  if (!ctx) return null;

  try {
    const source = ctx.createMediaElementSource(mediaEl);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowshelf';
    filter.frequency.value = 240;
    filter.gain.value = 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.78;

    source.connect(filter);
    filter.connect(analyser);
    analyser.connect(ctx.destination);

    const dataArray = new Uint8Array(analyser.frequencyBinCount) as Uint8Array<ArrayBuffer>;
    return { ctx, filter, analyser, dataArray };
  } catch {
    return null;
  }
}
