import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiveRadioQrUrl,
  calculateRmsLevel,
  computeAutoDuckingGain,
  decodeInt16PcmToFloat32,
  downsampleAndEncodeInt16Pcm,
  formatMicrophoneAccessError,
  getAudioFormatLabel,
  isSupportedAudioFile,
  isZenoStationPageUrl,
  LIVE_RADIO_SAMPLE_RATE,
  normalizeZenoStreamUrl,
  parseLiveRadioDeepLink,
  parseLiveRadioParams,
} from './radioLogic';

test('parseLiveRadioDeepLink and buildLiveRadioQrUrl handle live station links cleanly', () => {
  assert.equal(parseLiveRadioDeepLink(''), false);
  assert.equal(parseLiveRadioDeepLink('?podcast=801-1'), false);
  assert.equal(parseLiveRadioDeepLink('?radio=live'), true);
  assert.equal(parseLiveRadioDeepLink('?live=1'), true);

  assert.equal(buildLiveRadioQrUrl('https://neonvox.app/'), 'https://neonvox.app/?radio=live');

  assert.equal(
    normalizeZenoStreamUrl('stream.zeno.fm/abc123def456'),
    'https://stream.zeno.fm/abc123def456',
  );
  assert.equal(normalizeZenoStreamUrl('javascript:alert(1)'), null);
  assert.equal(isZenoStationPageUrl('https://zeno.fm/radio/mi-radio/'), true);
  assert.equal(isZenoStationPageUrl('https://stream.zeno.fm/abc123def456'), false);

  const zenoQr = buildLiveRadioQrUrl('https://radiowesthill.app', {
    streamUrl: 'https://stream.zeno.fm/xyz987',
    showTitle: 'Tarde Westhill',
    hostName: 'Sebastian',
  });
  const parsed = parseLiveRadioParams(new URL(zenoQr).search);
  assert.equal(parsed.isLiveLink, true);
  assert.equal(parsed.streamUrl, 'https://stream.zeno.fm/xyz987');
  assert.equal(parsed.showTitle, 'Tarde Westhill');
  assert.equal(parsed.hostName, 'Sebastian');
});

test('isSupportedAudioFile and getAudioFormatLabel recognize common audio formats', () => {
  assert.equal(isSupportedAudioFile('tema-intro.mp3'), true);
  assert.equal(isSupportedAudioFile('mezcla.WAV'), true);
  assert.equal(isSupportedAudioFile('episodio.m4a'), true);
  assert.equal(isSupportedAudioFile('grabacion.ogg'), true);
  assert.equal(isSupportedAudioFile('master.flac'), true);
  assert.equal(isSupportedAudioFile('cortina.aac'), true);
  assert.equal(isSupportedAudioFile('stream.opus'), true);
  assert.equal(isSupportedAudioFile('audio.webm'), true);
  assert.equal(isSupportedAudioFile('documento.pdf', 'application/pdf'), false);
  assert.equal(isSupportedAudioFile('sin_ext', 'audio/mpeg'), true);

  assert.equal(getAudioFormatLabel('cancion.mp3'), 'MP3');
  assert.equal(getAudioFormatLabel('pista.m4a'), 'M4A');
  assert.equal(getAudioFormatLabel('sin_ext', 'audio/ogg; codecs=opus'), 'OGG');
});

test('downsampleAndEncodeInt16Pcm and decodeInt16PcmToFloat32 preserve audio signal cleanly', () => {
  // 48kHz -> 24kHz exact 2:1 downsample of a 0.5 constant / ramp signal
  const source = new Float32Array(960);
  for (let i = 0; i < source.length; i++) {
    source[i] = Math.sin((i / source.length) * Math.PI * 4) * 0.75;
  }

  const encoded = downsampleAndEncodeInt16Pcm(source, 48000, LIVE_RADIO_SAMPLE_RATE);
  assert.equal(encoded.length, 480);

  const decoded = decodeInt16PcmToFloat32(encoded.buffer);
  assert.equal(decoded.length, 480);

  // Check peak and zero-crossing accuracy within Int16 quantization tolerance
  assert.ok(Math.abs(decoded[60] - source[120]) < 0.01);
  assert.ok(Math.abs(decoded[180] - source[360]) < 0.01);

  // Clamping guard for overdrive samples > 1.0 or < -1.0
  const overdrive = downsampleAndEncodeInt16Pcm(new Float32Array([2.5, -3.0]), 24000, 24000);
  assert.equal(overdrive[0], 32767);
  assert.equal(overdrive[1], -32768);
});

test('computeAutoDuckingGain ducks background music when mic is active and calculates RMS levels', () => {
  assert.equal(computeAutoDuckingGain(0.8, false, true, 50), 0.8);
  assert.equal(computeAutoDuckingGain(0.8, true, false, 50), 0.8);
  assert.ok(computeAutoDuckingGain(1.0, true, true, 25) < 0.35);
  assert.ok(computeAutoDuckingGain(1.0, true, true, 0) < 0.5);

  assert.equal(calculateRmsLevel(new Float32Array(0)), 0);
  assert.equal(calculateRmsLevel(new Float32Array([0, 0, 0, 0])), 0);
  assert.ok(calculateRmsLevel(new Float32Array([0.3, -0.3, 0.3, -0.3])) > 50);
});

test('formatMicrophoneAccessError classifies DOMException & environment errors clearly', () => {
  assert.match(formatMicrophoneAccessError(new Error('UNSUPPORTED_MEDIA_DEVICES')), /HTTPS/);
  assert.match(
    formatMicrophoneAccessError({ name: 'NotAllowedError', message: 'Permission denied' }),
    /NotAllowedError/,
  );
  assert.match(
    formatMicrophoneAccessError({ name: 'NotFoundError', message: 'Requested device not found' }),
    /No se detectó ningún micrófono/,
  );
  assert.match(
    formatMicrophoneAccessError({ name: 'NotReadableError', message: 'Could not start audio source' }),
    /ocupado/,
  );
});

