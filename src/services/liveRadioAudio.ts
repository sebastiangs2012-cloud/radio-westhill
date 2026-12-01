import {
  calculateRmsLevel,
  computeAutoDuckingGain,
  decodeInt16PcmToFloat32,
  downsampleAndEncodeInt16Pcm,
  LIVE_RADIO_SAMPLE_RATE,
} from '../utils/radioLogic';

export type RadioStingerId = 'intro' | 'chime' | 'outro';

export interface MixerLevels {
  mic: number;
  music: number;
  master: number;
}

export class LiveRadioMixer {
  private ctx: AudioContext | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private monitorGain: GainNode | null = null;
  private micGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private musicAnalyser: AnalyserNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentSinkGain: GainNode | null = null;

  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private musicAudioEl: HTMLAudioElement | null = null;
  private musicSource: MediaElementAudioSourceNode | null = null;

  private micVolume = 1.0; // 0..1.5
  private micMuted = false;
  private musicVolume = 0.85; // 0..1.0
  private autoDuckEnabled = true;
  private monitorEnabled = false;
  private streamingActive = false;

  private onPcmFrame: ((frame: ArrayBuffer) => void) | null = null;
  private onLevels: ((levels: MixerLevels) => void) | null = null;
  private onTrackProgress: ((currentTime: number, duration: number) => void) | null = null;
  private onTrackEnded: (() => void) | null = null;

  private meterTimerId: number | null = null;
  private micBuf = new Float32Array(256);
  private musicBuf = new Float32Array(256);
  private masterBuf = new Float32Array(256);

  constructor(callbacks: {
    onPcmFrame?: (frame: ArrayBuffer) => void;
    onLevels?: (levels: MixerLevels) => void;
    onTrackProgress?: (currentTime: number, duration: number) => void;
    onTrackEnded?: () => void;
  }) {
    this.onPcmFrame = callbacks.onPcmFrame ?? null;
    this.onLevels = callbacks.onLevels ?? null;
    this.onTrackProgress = callbacks.onTrackProgress ?? null;
    this.onTrackEnded = callbacks.onTrackEnded ?? null;
  }

  private ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.2;
    this.masterCompressor = compressor;

    const micGain = ctx.createGain();
    micGain.gain.value = 0;
    this.micGain = micGain;

    const musicGain = ctx.createGain();
    musicGain.gain.value = this.musicVolume;
    this.musicGain = musicGain;

    const micAnalyser = ctx.createAnalyser();
    micAnalyser.fftSize = 256;
    this.micAnalyser = micAnalyser;

    const musicAnalyser = ctx.createAnalyser();
    musicAnalyser.fftSize = 256;
    this.musicAnalyser = musicAnalyser;

    const masterAnalyser = ctx.createAnalyser();
    masterAnalyser.fftSize = 256;
    this.masterAnalyser = masterAnalyser;

    const monitorGain = ctx.createGain();
    monitorGain.gain.value = this.monitorEnabled ? 0.9 : 0;
    this.monitorGain = monitorGain;

    const processor = ctx.createScriptProcessor(2048, 2, 1);
    processor.onaudioprocess = (event) => {
      if (!this.streamingActive || !this.onPcmFrame) return;
      const left = event.inputBuffer.getChannelData(0);
      const right =
        event.inputBuffer.numberOfChannels > 1 ? event.inputBuffer.getChannelData(1) : left;
      const mono = new Float32Array(left.length);
      for (let i = 0; i < left.length; i++) {
        mono[i] = (left[i] + right[i]) * 0.5;
      }
      const encoded = downsampleAndEncodeInt16Pcm(mono, ctx.sampleRate, LIVE_RADIO_SAMPLE_RATE);
      if (encoded.length > 0) {
        this.onPcmFrame(encoded.buffer as ArrayBuffer);
      }
    };
    this.processorNode = processor;

    // ScriptProcessor needs an active downstream connection to run in Chromium
    const silentSink = ctx.createGain();
    silentSink.gain.value = 0;
    this.silentSinkGain = silentSink;

    micGain.connect(micAnalyser);
    micAnalyser.connect(compressor);

    musicGain.connect(musicAnalyser);
    musicAnalyser.connect(compressor);

    compressor.connect(masterAnalyser);
    masterAnalyser.connect(monitorGain);
    monitorGain.connect(ctx.destination);

    masterAnalyser.connect(processor);
    processor.connect(silentSink);
    silentSink.connect(ctx.destination);

    // Persistent <audio> deck element for common formats (MP3, WAV, M4A, OGG, FLAC, AAC, OPUS, WEBM)
    const audioEl = new Audio();
    audioEl.crossOrigin = 'anonymous';
    audioEl.preload = 'auto';
    audioEl.addEventListener('timeupdate', () => {
      this.onTrackProgress?.(audioEl.currentTime || 0, audioEl.duration || 0);
    });
    audioEl.addEventListener('loadedmetadata', () => {
      this.onTrackProgress?.(audioEl.currentTime || 0, audioEl.duration || 0);
    });
    audioEl.addEventListener('ended', () => {
      this.onTrackEnded?.();
    });
    this.musicAudioEl = audioEl;

    const musicSource = ctx.createMediaElementSource(audioEl);
    musicSource.connect(musicGain);
    this.musicSource = musicSource;

    this.startMeterLoop();
    return ctx;
  }

  private startMeterLoop(): void {
    if (this.meterTimerId !== null) return;
    this.meterTimerId = window.setInterval(() => {
      if (!this.ctx) return;

      let micLvl = 0;
      let musicLvl = 0;
      let masterLvl = 0;

      if (this.micAnalyser && this.micStream && !this.micMuted) {
        this.micAnalyser.getFloatTimeDomainData(this.micBuf);
        micLvl = calculateRmsLevel(this.micBuf);
      }
      if (this.musicAnalyser) {
        this.musicAnalyser.getFloatTimeDomainData(this.musicBuf);
        musicLvl = calculateRmsLevel(this.musicBuf);
      }
      if (this.masterAnalyser) {
        this.masterAnalyser.getFloatTimeDomainData(this.masterBuf);
        masterLvl = calculateRmsLevel(this.masterBuf);
      }

      if (this.musicGain) {
        const micLive = Boolean(this.micStream && !this.micMuted);
        const targetGain = computeAutoDuckingGain(
          this.musicVolume,
          micLive,
          this.autoDuckEnabled,
          micLvl,
        );
        this.musicGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.12);
      }

      this.onLevels?.({ mic: micLvl, music: musicLvl, master: masterLvl });
    }, 65);
  }

  async enableMicrophone(deviceId?: string): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('UNSUPPORTED_MEDIA_DEVICES');
    }

    const ctx = this.ensureContext();
    this.disableMicrophone();

    const preferredConstraints: MediaStreamConstraints = {
      audio: deviceId
        ? {
            deviceId: { ideal: deviceId },
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          }
        : {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
    };

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(preferredConstraints);
    } catch (err) {
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name: unknown }).name)
          : '';
      if (
        errName === 'OverconstrainedError' ||
        errName === 'ConstraintNotSatisfiedError' ||
        errName === 'NotFoundError' ||
        errName === 'TypeError'
      ) {
        // Retry with minimal constraints in case virtual/Bluetooth mic rejects DSP or deviceId
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } else {
        throw err;
      }
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      for (const t of stream.getTracks()) t.stop();
      throw new Error('NO_AUDIO_INPUT_TRACK');
    }
    audioTracks.forEach((track) => {
      track.enabled = true;
    });

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.micStream = stream;
    const source = ctx.createMediaStreamSource(stream);
    this.micSource = source;
    if (this.micGain) {
      this.micGain.gain.setValueAtTime(this.micMuted ? 0 : this.micVolume, ctx.currentTime);
      source.connect(this.micGain);
    }
  }

  disableMicrophone(): void {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.micSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    if (this.micGain && this.ctx) {
      this.micGain.gain.setValueAtTime(0, this.ctx.currentTime);
    }
  }

  setMicMuted(muted: boolean): void {
    this.micMuted = muted;
    if (this.micGain && this.ctx) {
      this.micGain.gain.setTargetAtTime(
        this.micStream && !muted ? this.micVolume : 0,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  setMicVolume(value01To15: number): void {
    this.micVolume = Math.max(0, Math.min(1.5, value01To15));
    if (this.micGain && this.ctx && this.micStream && !this.micMuted) {
      this.micGain.gain.setTargetAtTime(this.micVolume, this.ctx.currentTime, 0.04);
    }
  }

  setMusicVolume(value01: number): void {
    this.musicVolume = Math.max(0, Math.min(1, value01));
    if (this.musicGain && this.ctx) {
      const micLive = Boolean(this.micStream && !this.micMuted);
      const target = computeAutoDuckingGain(this.musicVolume, micLive, this.autoDuckEnabled, 0);
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
    }
  }

  setAutoDuck(enabled: boolean): void {
    this.autoDuckEnabled = enabled;
  }

  setLocalMonitor(enabled: boolean): void {
    this.monitorEnabled = enabled;
    const ctx = this.ensureContext();
    if (this.monitorGain) {
      this.monitorGain.gain.setTargetAtTime(enabled ? 0.9 : 0, ctx.currentTime, 0.05);
    }
  }

  setStreamingActive(active: boolean): void {
    this.ensureContext();
    this.streamingActive = active;
  }

  async playTrackUrl(url: string): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (!this.musicAudioEl) return;
    this.musicAudioEl.src = url;
    this.musicAudioEl.load();
    await this.musicAudioEl.play();
  }

  async toggleMusicPlay(): Promise<boolean> {
    this.ensureContext();
    if (!this.musicAudioEl || !this.musicAudioEl.src) return false;
    if (this.musicAudioEl.paused) {
      await this.musicAudioEl.play();
      return true;
    }
    this.musicAudioEl.pause();
    return false;
  }

  pauseMusic(): void {
    this.musicAudioEl?.pause();
  }

  seekMusic(seconds: number): void {
    if (!this.musicAudioEl || !Number.isFinite(this.musicAudioEl.duration)) return;
    this.musicAudioEl.currentTime = Math.max(0, Math.min(this.musicAudioEl.duration, seconds));
  }

  triggerStinger(kind: RadioStingerId): void {
    const ctx = this.ensureContext();
    if (!this.masterCompressor) return;
    const now = ctx.currentTime;
    const stingerGain = ctx.createGain();
    stingerGain.gain.setValueAtTime(0.32, now);
    stingerGain.connect(this.masterCompressor);

    if (kind === 'intro') {
      const notes = [261.63, 329.63, 392.0, 523.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sawtooth';
        const t0 = now + idx * 0.11;
        osc.frequency.setValueAtTime(freq, t0);
        env.gain.setValueAtTime(0.001, t0);
        env.gain.linearRampToValueAtTime(0.28, t0 + 0.02);
        env.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
        osc.connect(env);
        env.connect(stingerGain);
        osc.start(t0);
        osc.stop(t0 + 0.44);
      });
      return;
    }

    if (kind === 'chime') {
      const notes = [587.33, 880.0];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        const t0 = now + idx * 0.18;
        osc.frequency.setValueAtTime(freq, t0);
        env.gain.setValueAtTime(0.35, t0);
        env.gain.exponentialRampToValueAtTime(0.001, t0 + 0.65);
        osc.connect(env);
        env.connect(stingerGain);
        osc.start(t0);
        osc.stop(t0 + 0.68);
      });
      return;
    }

    // outro warm chord sweep
    [220, 277.18, 329.63, 440].forEach((freq) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.22, now + 0.06);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.connect(env);
      env.connect(stingerGain);
      osc.start(now);
      osc.stop(now + 1.0);
    });
  }

  dispose(): void {
    if (this.meterTimerId !== null) {
      window.clearInterval(this.meterTimerId);
      this.meterTimerId = null;
    }
    this.streamingActive = false;
    this.disableMicrophone();
    if (this.musicAudioEl) {
      this.musicAudioEl.pause();
      this.musicAudioEl.src = '';
    }
    if (this.musicSource) {
      try {
        this.musicSource.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.silentSinkGain) {
      try {
        this.silentSinkGain.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export class LiveRadioPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;
  private dataArray: Uint8Array<ArrayBuffer> | null = null;
  private nextStartTime = 0;
  private sampleRate = LIVE_RADIO_SAMPLE_RATE;
  private volume = 0.75;
  private bassGainDb = 2;

  setSampleRate(sampleRate: number): void {
    if (sampleRate > 8000 && sampleRate <= 48000) {
      this.sampleRate = sampleRate;
    }
  }

  ensureStarted(): void {
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      this.ctx = ctx;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowshelf';
      filter.frequency.value = 240;
      filter.gain.value = this.bassGainDb;
      this.filterNode = filter;

      const gain = ctx.createGain();
      gain.gain.value = this.volume;
      this.gainNode = gain;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      this.analyser = analyser;
      this.dataArray = new Uint8Array(analyser.frequencyBinCount) as Uint8Array<ArrayBuffer>;

      filter.connect(gain);
      gain.connect(analyser);
      analyser.connect(ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setVolume(volume0To100: number): void {
    this.volume = Math.max(0, Math.min(1, volume0To100 / 100));
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setBassTone(gainDb: number): void {
    this.bassGainDb = gainDb;
    if (this.filterNode && this.ctx) {
      this.filterNode.gain.setTargetAtTime(gainDb, this.ctx.currentTime, 0.05);
    }
  }

  enqueuePcmFrame(buffer: ArrayBuffer): void {
    if (!this.ctx || !this.filterNode) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const samples = decodeInt16PcmToFloat32(buffer);
    if (samples.length === 0) return;

    const audioBuffer = this.ctx.createBuffer(1, samples.length, this.sampleRate);
    audioBuffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);

    const source = this.ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.filterNode);

    const now = this.ctx.currentTime;
    // Keep jitter buffer tight (~90ms..320ms) so live speech feels immediate
    if (this.nextStartTime < now + 0.02 || this.nextStartTime > now + 0.45) {
      this.nextStartTime = now + 0.09;
    }
    source.start(this.nextStartTime);
    this.nextStartTime += audioBuffer.duration;
  }

  getFrequencyData(): Uint8Array<ArrayBuffer> | null {
    if (!this.analyser || !this.dataArray) return null;
    this.analyser.getByteFrequencyData(this.dataArray);
    return this.dataArray;
  }

  stop(): void {
    this.nextStartTime = 0;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.gainNode = null;
      this.filterNode = null;
      this.analyser = null;
      this.dataArray = null;
    }
  }
}

export class ExternalRadioStreamPlayer {
  private audio: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;
  private volume = 0.75;

  private ensureAudio(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const audio = new Audio();
    // Do NOT set crossOrigin='anonymous' so Zeno.fm / Icecast streams play even without CORS headers
    audio.preload = 'none';
    audio.volume = this.volume;
    this.audio = audio;
    return audio;
  }

  async play(url: string): Promise<void> {
    const audio = this.ensureAudio();
    if (this.currentUrl !== url || audio.src !== url) {
      this.currentUrl = url;
      audio.src = url;
      audio.load();
    }
    audio.volume = this.volume;
    await audio.play();
  }

  setVolume(volume0To100: number): void {
    this.volume = Math.max(0, Math.min(1, volume0To100 / 100));
    if (this.audio) {
      this.audio.volume = this.volume;
    }
  }

  stop(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.currentUrl = null;
  }
}

