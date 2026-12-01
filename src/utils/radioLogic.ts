export const LIVE_RADIO_SAMPLE_RATE = 24000;

export const SUPPORTED_AUDIO_EXTENSIONS = [
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
  '.opus',
  '.webm',
] as const;

export interface LiveRadioState {
  isLive: boolean;
  mode?: 'studio' | 'zeno';
  streamUrl?: string | null;
  showTitle: string;
  hostName: string;
  currentTrackTitle: string | null;
  startedAt: number | null;
  listenerCount: number;
  sampleRate: number;
}

export const DEFAULT_LIVE_RADIO_STATE: LiveRadioState = {
  isLive: false,
  mode: 'studio',
  streamUrl: null,
  showTitle: 'Radio Westhill en Vivo',
  hostName: 'Cabina Central',
  currentTrackTitle: null,
  startedAt: null,
  listenerCount: 0,
  sampleRate: LIVE_RADIO_SAMPLE_RATE,
};

export function normalizeZenoStreamUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const withProtocol =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : trimmed.startsWith('stream.zeno.fm/') || trimmed.startsWith('listen.zeno.fm/')
        ? `https://${trimmed}`
        : '';

  if (!withProtocol) return null;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isZenoStationPageUrl(rawInput: string): boolean {
  const trimmed = rawInput.trim().toLowerCase();
  return (
    trimmed.includes('zeno.fm/radio/') &&
    !trimmed.includes('stream.zeno.fm/')
  );
}

export interface LiveRadioDeepLinkParams {
  isLiveLink: boolean;
  streamUrl: string | null;
  showTitle: string | null;
  hostName: string | null;
}

export function parseLiveRadioParams(search: string): LiveRadioDeepLinkParams {
  const cleaned = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(cleaned);
  const isLiveLink = params.get('radio') === 'live' || params.get('live') === '1';
  const rawStream = params.get('stream');
  const streamUrl = rawStream ? normalizeZenoStreamUrl(rawStream) : null;
  const rawShow = params.get('show')?.trim() || null;
  const rawHost = params.get('host')?.trim() || null;

  return {
    isLiveLink,
    streamUrl,
    showTitle: rawShow,
    hostName: rawHost,
  };
}

export function parseLiveRadioDeepLink(search: string): boolean {
  return parseLiveRadioParams(search).isLiveLink;
}

export function buildLiveRadioQrUrl(
  origin: string,
  options?: {
    streamUrl?: string | null;
    showTitle?: string | null;
    hostName?: string | null;
  },
): string {
  const normalizedOrigin = origin.replace(/\/+$/, '');
  const normalizedStream = options?.streamUrl
    ? normalizeZenoStreamUrl(options.streamUrl)
    : null;

  if (!normalizedStream) {
    return `${normalizedOrigin}/?radio=live`;
  }

  const params = new URLSearchParams();
  params.set('radio', 'live');
  params.set('stream', normalizedStream);
  if (options?.showTitle?.trim()) {
    params.set('show', options.showTitle.trim());
  }
  if (options?.hostName?.trim()) {
    params.set('host', options.hostName.trim());
  }
  return `${normalizedOrigin}/?${params.toString()}`;
}

export function isSupportedAudioFile(fileName: string, mimeType?: string): boolean {
  if (mimeType && mimeType.toLowerCase().startsWith('audio/')) {
    return true;
  }
  const lower = fileName.trim().toLowerCase();
  return SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function getAudioFormatLabel(fileName: string, mimeType?: string): string {
  const lower = fileName.trim().toLowerCase();
  const match = lower.match(/\.([a-z0-9]+)$/);
  if (match) {
    return match[1].toUpperCase();
  }
  if (mimeType) {
    const sub = mimeType.split('/')[1]?.split(';')[0]?.trim();
    if (sub) {
      return sub.toUpperCase();
    }
  }
  return 'AUDIO';
}

export function calculateRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  // Boost gently for human-readable VU meter response
  return Math.min(100, Math.max(0, Math.round(rms * 240)));
}

export function computeAutoDuckingGain(
  baseMusicGain: number,
  micActive: boolean,
  autoDuckEnabled: boolean,
  micLevel: number,
): number {
  const safeBase = Math.min(1.5, Math.max(0, baseMusicGain));
  if (!micActive || !autoDuckEnabled) {
    return safeBase;
  }
  // Duck to 28% when speaking (micLevel >= 6), or 45% while mic is live/open
  const duckFactor = micLevel >= 6 ? 0.28 : 0.45;
  return Number((safeBase * duckFactor).toFixed(4));
}

export function downsampleAndEncodeInt16Pcm(
  input: Float32Array,
  sourceSampleRate: number,
  targetSampleRate: number = LIVE_RADIO_SAMPLE_RATE,
): Int16Array {
  if (input.length === 0 || sourceSampleRate <= 0 || targetSampleRate <= 0) {
    return new Int16Array(0);
  }

  if (sourceSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    }
    return out;
  }

  const ratio = sourceSampleRate / targetSampleRate;
  const targetLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(targetLength);

  for (let i = 0; i < targetLength; i++) {
    const exactIndex = i * ratio;
    const lowIndex = Math.floor(exactIndex);
    const highIndex = Math.min(input.length - 1, lowIndex + 1);
    const frac = exactIndex - lowIndex;
    const sample = input[lowIndex] + (input[highIndex] - input[lowIndex]) * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }

  return out;
}

export function decodeInt16PcmToFloat32(buffer: ArrayBufferLike | Uint8Array): Float32Array {
  const view =
    buffer instanceof Uint8Array
      ? new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      : new DataView(buffer);
  const sampleCount = Math.floor(view.byteLength / 2);
  const floatOut = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const intSample = view.getInt16(i * 2, true);
    floatOut[i] = intSample < 0 ? intSample / 32768 : intSample / 32767;
  }
  return floatOut;
}

export function formatMicrophoneAccessError(err: unknown): string {
  const name =
    err && typeof err === 'object' && 'name' in err && typeof (err as { name: unknown }).name === 'string'
      ? (err as { name: string }).name
      : '';
  const message =
    err instanceof Error
      ? err.message
      : err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
        ? (err as { message: string }).message
        : '';
  const lowerMsg = message.toLowerCase();

  if (message === 'UNSUPPORTED_MEDIA_DEVICES') {
    return 'Este navegador o contexto no expone acceso al micrófono (requiere HTTPS y contexto compatible).';
  }
  if (message === 'NO_AUDIO_INPUT_TRACK') {
    return 'Se abrió el stream de audio, pero no contiene ninguna pista de micrófono activa.';
  }
  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError' ||
    lowerMsg.includes('permission') ||
    lowerMsg.includes('policy')
  ) {
    return 'El marco del navegador bloqueó la apertura del micrófono (NotAllowedError). Recarga la vista tras habilitar el permiso o abre la app directamente en una pestaña nueva.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No se detectó ningún micrófono conectado en este equipo.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return 'El micrófono está ocupado por otra aplicación o el sistema operativo impidió abrirlo.';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'La configuración solicitada para el micrófono no es compatible con el dispositivo seleccionado.';
  }
  return 'No se pudo abrir el micrófono. Verifica que no esté ocupado por otra aplicación y recarga la página.';
}

