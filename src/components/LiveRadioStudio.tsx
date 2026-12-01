import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ExternalLink,
  EyeOff,
  Headphones,
  Lock,
  Mic,
  MicOff,
  Music2,
  Pause,
  Play,
  QrCode,
  Radio,
  SkipForward,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { formatTimecode, type PodcastEpisode } from '../utils/jukeboxLogic';
import {
  formatMicrophoneAccessError,
  getAudioFormatLabel,
  isSupportedAudioFile,
  isZenoStationPageUrl,
  normalizeZenoStreamUrl,
  type LiveRadioState,
} from '../utils/radioLogic';
import {
  LiveRadioMixer,
  type MixerLevels,
  type RadioStingerId,
} from '../services/liveRadioAudio';
import { fetchDriveAudioBlobUrl, getDriveAccessToken } from '../services/googleDrive';

interface MixerTrack {
  id: string;
  title: string;
  formatLabel: string;
  url: string;
  isObjectUrl: boolean;
}

interface LiveRadioStudioProps {
  isAuthenticatedOwner: boolean;
  isLoggingInOwner?: boolean;
  episodes: PodcastEpisode[];
  radioState: LiveRadioState;
  broadcastError: string | null;
  zenoStreamUrl: string;
  isTunedToLiveRadio: boolean;
  onSaveZenoConfig: (payload: {
    streamUrl: string;
    showTitle: string;
    hostName: string;
    active: boolean;
  }) => void;
  onToggleLiveRadio: () => void;
  onAuthenticateOwner?: () => void;
  onHideStudio?: () => void;
  onOpenLiveQr: () => void;
}

export function LiveRadioStudio({
  isAuthenticatedOwner,
  isLoggingInOwner = false,
  episodes,
  radioState,
  broadcastError,
  zenoStreamUrl,
  isTunedToLiveRadio,
  onSaveZenoConfig,
  onToggleLiveRadio,
  onAuthenticateOwner,
  onHideStudio,
  onOpenLiveQr,
}: LiveRadioStudioProps) {
  const [showTitle, setShowTitle] = useState(radioState.showTitle || 'Radio Westhill en Vivo');
  const [hostName, setHostName] = useState(radioState.hostName || 'Sebastian');
  const [zenoInput, setZenoInput] = useState(zenoStreamUrl || '');
  const [zenoNotice, setZenoNotice] = useState<string | null>(null);

  // Microphone & mixer controls
  const [micEnabled, setMicEnabled] = useState(false);
  const [isEnablingMic, setIsEnablingMic] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [micVolumePct, setMicVolumePct] = useState(105);
  const [musicVolumePct, setMusicVolumePct] = useState(85);
  const [autoDuck, setAutoDuck] = useState(true);
  const [localMonitor, setLocalMonitor] = useState(false);
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState('');

  // Multi-format audio deck & queue
  const [queue, setQueue] = useState<MixerTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [trackTime, setTrackTime] = useState(0);
  const [trackDuration, setTrackDuration] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);
  const [levels, setLevels] = useState<MixerLevels>({ mic: 0, music: 0, master: 0 });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mixerRef = useRef<LiveRadioMixer | null>(null);
  const queueRef = useRef<MixerTrack[]>(queue);
  const activeTrackIdRef = useRef<string | null>(activeTrackId);

  queueRef.current = queue;
  activeTrackIdRef.current = activeTrackId;

  const activeTrack = queue.find((t) => t.id === activeTrackId) ?? null;

  const playTrackItem = useCallback(async (track: MixerTrack) => {
    const mixer = mixerRef.current;
    if (!mixer) return;
    try {
      setStudioNotice(null);
      setActiveTrackId(track.id);
      setTrackTime(0);
      await mixer.playTrackUrl(track.url);
      setIsMusicPlaying(true);
    } catch {
      setIsMusicPlaying(false);
      setStudioNotice(`No se pudo reproducir "${track.title}" en este navegador.`);
    }
  }, []);

  // Initialize Web Audio LiveRadioMixer once
  useEffect(() => {
    const mixer = new LiveRadioMixer({
      onPcmFrame: () => {},
      onLevels: (nextLevels) => setLevels(nextLevels),
      onTrackProgress: (cur, dur) => {
        setTrackTime(cur);
        if (Number.isFinite(dur) && dur > 0) {
          setTrackDuration(dur);
        }
      },
      onTrackEnded: () => {
        const list = queueRef.current;
        const currentIdx = list.findIndex((item) => item.id === activeTrackIdRef.current);
        if (currentIdx >= 0 && currentIdx + 1 < list.length) {
          void playTrackItem(list[currentIdx + 1]);
        } else {
          setIsMusicPlaying(false);
        }
      },
    });
    mixerRef.current = mixer;

    return () => {
      mixer.dispose();
      mixerRef.current = null;
      for (const item of queueRef.current) {
        if (item.isObjectUrl) {
          URL.revokeObjectURL(item.url);
        }
      }
    };
  }, [playTrackItem]);

  // Keep local mixer monitoring state synced without a paid streaming server
  useEffect(() => {
    mixerRef.current?.setStreamingActive(false);
  }, [radioState.isLive]);

  const refreshMicDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter((d) => d.kind === 'audioinput');
      setMicDevices(audioInputs);
      if (audioInputs.length > 0 && !selectedMicId) {
        const firstValid = audioInputs.find((d) => d.deviceId) ?? audioInputs[0];
        if (firstValid?.deviceId) {
          setSelectedMicId(firstValid.deviceId);
        }
      }
    } catch {
      // Ignore enumerateDevices denial
    }
  }, [selectedMicId]);

  useEffect(() => {
    void refreshMicDevices();
    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!mediaDevices?.addEventListener) return;
    const onDeviceChange = () => {
      void refreshMicDevices();
    };
    mediaDevices.addEventListener('devicechange', onDeviceChange);
    return () => {
      mediaDevices.removeEventListener('devicechange', onDeviceChange);
    };
  }, [refreshMicDevices]);

  const handleToggleMic = async () => {
    const mixer = mixerRef.current;
    if (!mixer || isEnablingMic) return;
    setStudioNotice(null);

    if (micEnabled) {
      mixer.disableMicrophone();
      setMicEnabled(false);
      setMicMuted(false);
      return;
    }

    setIsEnablingMic(true);
    try {
      await mixer.enableMicrophone(selectedMicId || undefined);
      mixer.setMicVolume(micVolumePct / 100);
      mixer.setMicMuted(false);
      setMicEnabled(true);
      setMicMuted(false);
      void refreshMicDevices();
    } catch (err) {
      setMicEnabled(false);
      setStudioNotice(formatMicrophoneAccessError(err));
    } finally {
      setIsEnablingMic(false);
    }
  };

  const handleSelectMicDevice = async (nextDeviceId: string) => {
    setSelectedMicId(nextDeviceId);
    if (micEnabled && mixerRef.current) {
      setIsEnablingMic(true);
      try {
        await mixerRef.current.enableMicrophone(nextDeviceId || undefined);
        mixerRef.current.setMicVolume(micVolumePct / 100);
        mixerRef.current.setMicMuted(micMuted);
      } catch (err) {
        setStudioNotice(formatMicrophoneAccessError(err));
      } finally {
        setIsEnablingMic(false);
      }
    }
  };

  const handleToggleMicMute = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    mixerRef.current?.setMicMuted(nextMuted);
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setStudioNotice(null);
    const added: MixerTrack[] = [];
    const rejected: string[] = [];

    for (const file of Array.from(fileList)) {
      if (!isSupportedAudioFile(file.name, file.type)) {
        rejected.push(file.name);
        continue;
      }
      const objectUrl = URL.createObjectURL(file);
      added.push({
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        formatLabel: getAudioFormatLabel(file.name, file.type),
        url: objectUrl,
        isObjectUrl: true,
      });
    }

    if (rejected.length > 0) {
      setStudioNotice(
        `Formato no compatible ignorado (${rejected.join(', ')}). Usa MP3, WAV, M4A, AAC, OGG, FLAC, OPUS o WEBM.`,
      );
    }

    if (added.length > 0) {
      setQueue((prev) => [...prev, ...added]);
      if (!activeTrackId) {
        void playTrackItem(added[0]);
      }
    }
  };

  const handleImportFromJukebox = async () => {
    setStudioNotice(null);
    if (episodes.length === 0) {
      setStudioNotice('No hay archivos en la jukebox todavía. Conecta PODCAST 2026 o sube audios desde tu equipo.');
      return;
    }
    const token = getDriveAccessToken();
    const firstCandidates = episodes.slice(0, 6);
    const imported: MixerTrack[] = [];

    for (const ep of firstCandidates) {
      if (ep.source === 'drive' && ep.driveFileId && token) {
        try {
          const blobUrl = await fetchDriveAudioBlobUrl(token, ep.driveFileId);
          imported.push({
            id: `juke-${ep.id}-${Date.now()}`,
            title: `${ep.code} · ${ep.title}`,
            formatLabel: getAudioFormatLabel(ep.title, ep.mimeType || 'audio/mpeg'),
            url: blobUrl,
            isObjectUrl: true,
          });
        } catch {
          // skip failed Drive file
        }
      } else if (ep.localMediaUrl) {
        imported.push({
          id: `juke-${ep.id}-${Date.now()}`,
          title: `${ep.code} · ${ep.title}`,
          formatLabel: getAudioFormatLabel(ep.title, ep.mimeType || 'audio/mpeg'),
          url: ep.localMediaUrl,
          isObjectUrl: false,
        });
      }
    }

    if (imported.length > 0) {
      setQueue((prev) => [...prev, ...imported]);
      if (!activeTrackId) {
        void playTrackItem(imported[0]);
      }
    } else {
      setStudioNotice('Inicia sesión como propietario para importar los archivos desde Google Drive PODCAST 2026.');
    }
  };

  const handleRemoveTrack = (id: string) => {
    const target = queue.find((item) => item.id === id);
    if (target?.isObjectUrl) {
      URL.revokeObjectURL(target.url);
    }
    const remaining = queue.filter((item) => item.id !== id);
    setQueue(remaining);
    if (activeTrackId === id) {
      mixerRef.current?.pauseMusic();
      setIsMusicPlaying(false);
      setActiveTrackId(remaining[0]?.id ?? null);
    }
  };

  const handleTogglePlayDeck = async () => {
    if (!activeTrack && queue.length > 0) {
      await playTrackItem(queue[0]);
      return;
    }
    if (!mixerRef.current) return;
    const playing = await mixerRef.current.toggleMusicPlay();
    setIsMusicPlaying(playing);
  };

  const handleNextTrack = () => {
    if (queue.length === 0) return;
    const currentIdx = queue.findIndex((t) => t.id === activeTrackId);
    const nextTrack = queue[(currentIdx + 1) % queue.length];
    void playTrackItem(nextTrack);
  };

  const handleTriggerStinger = (kind: RadioStingerId) => {
    mixerRef.current?.triggerStinger(kind);
  };

  const normalizedZenoInput = normalizeZenoStreamUrl(zenoInput);
  const isZenoLive = radioState.isLive && radioState.mode === 'zeno';
  const zenoPageWarning = isZenoStationPageUrl(zenoInput);

  const handleActivateZeno = () => {
    setZenoNotice(null);
    if (zenoPageWarning) {
      setZenoNotice(
        'Pegaste el enlace de la página web de Zeno.fm. Usa el enlace directo de audio ("Stream URL"), normalmente https://stream.zeno.fm/tu-codigo.',
      );
      return;
    }
    const normalized = normalizeZenoStreamUrl(zenoInput);
    if (!normalized) {
      setZenoNotice('Ingresa una URL de transmisión válida, por ejemplo: https://stream.zeno.fm/abc123def456');
      return;
    }
    setZenoInput(normalized);
    onSaveZenoConfig({
      streamUrl: normalized,
      showTitle: showTitle.trim() || 'Radio Westhill en Vivo',
      hostName: hostName.trim() || 'Cabina Central',
      active: true,
    });
  };

  const handleDeactivateZeno = () => {
    setZenoNotice(null);
    onSaveZenoConfig({
      streamUrl: normalizedZenoInput || zenoInput.trim(),
      showTitle: showTitle.trim() || 'Radio Westhill en Vivo',
      hostName: hostName.trim() || 'Cabina Central',
      active: false,
    });
  };

  return (
    <section
      id="live-radio-studio"
      aria-label="Estudio de Radio en Vivo del Propietario"
      className="rounded-[24px] border border-[#FF2E7E]/35 bg-[#130F17] p-5 sm:p-6 shadow-[0_0_36px_rgba(255,46,126,0.08)]"
    >
      {/* Top Studio Header */}
      <div className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
              radioState.isLive
                ? 'border-[#FF2E7E] bg-[#2D0D1C] text-[#FF2E7E]'
                : 'border-[#FF9E2C]/40 bg-[#241709] text-[#FF9E2C]'
            }`}
          >
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-2xl font-extrabold tracking-wide text-[#F5EFE6]">
                Cabina de Radio en Vivo
              </h2>
              {radioState.isLive ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#FF2E7E] tabular-nums">
                  <span className="h-2 w-2 rounded-full bg-[#FF2E7E] animate-pulse" />
                  <span>AL AIRE · {radioState.listenerCount} oyentes</span>
                </span>
              ) : (
                <span className="font-mono text-xs text-[#9E93A6]">
                  Fuera del aire · Modo prueba local disponible
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-[#BFB5C4]">
              Mezcla tu micrófono en directo con audios MP3, WAV, M4A, OGG, FLAC o pistas de PODCAST 2026 con atenuación automática de voz.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !localMonitor;
              setLocalMonitor(next);
              mixerRef.current?.setLocalMonitor(next);
            }}
            aria-pressed={localMonitor}
            className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              localMonitor
                ? 'border-[#2CE6C8] bg-[#0B2220] text-[#2CE6C8]'
                : 'border-white/15 bg-[#1B1620] text-[#BFB5C4] hover:text-white'
            }`}
          >
            <Headphones className="h-4 w-4" />
            <span>{localMonitor ? 'Monitoreo activo' : 'Monitorear en audífonos'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenLiveQr}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#2CE6C8]/40 bg-[#0B2220] px-3.5 py-2 text-xs font-semibold text-[#2CE6C8] hover:bg-[#10302D] transition-colors whitespace-nowrap"
          >
            <QrCode className="h-4 w-4" />
            <span>QR Radio en Vivo</span>
          </button>

          {onHideStudio && (
            <button
              type="button"
              onClick={onHideStudio}
              aria-label="Ocultar cabina de radio"
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#19141D] px-3 py-2 text-xs font-medium text-[#BFB5C4] hover:text-white transition-colors whitespace-nowrap"
            >
              <EyeOff className="h-4 w-4" />
              <span>Vista oyente</span>
            </button>
          )}
        </div>
      </div>

      {/* Zeno.fm Free Broadcast Setup (No Paid Server Required) */}
      <div className="mt-4 rounded-2xl border border-[#2CE6C8]/35 bg-[#0A1817] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#2CE6C8]/40 bg-[#0D2623] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#2CE6C8]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Zeno.fm · Transmisión 100% Gratuita</span>
              </span>
              {isZenoLive && (
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#FF2E7E]">
                  <span className="h-2 w-2 rounded-full bg-[#FF2E7E] animate-pulse" />
                  <span>SEÑAL ACTIVA EN LA JUKEBOX</span>
                </span>
              )}
            </div>
            <h3 className="mt-2 text-base font-bold text-[#F5EFE6]">
              Conectar emisora gratuita de Zeno.fm (sin servidor de pago)
            </h3>
            <p className="mt-1 text-xs text-[#B6D4CF] max-w-3xl">
              1. Crea tu estación gratis en Zeno.fm · 2. Transmite desde tu PC/celular con BUTT o Mixxx usando tus datos Icecast de Zeno · 3. Pega aquí tu <strong>Stream URL</strong> (<code>https://stream.zeno.fm/...</code>) y compártela con <strong>QR Radio en Vivo</strong>.
            </p>
          </div>
          <a
            href="https://zeno.fm/"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#112422] px-3 py-1.5 text-xs font-semibold text-[#F5EFE6] hover:border-[#2CE6C8] transition-colors whitespace-nowrap"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#2CE6C8]" />
            <span>Ir a Zeno.fm</span>
          </a>
        </div>

        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="flex-1">
            <label htmlFor="zeno-stream-url" className="block text-xs font-medium text-[#9AD8CE] mb-1.5">
              Stream URL de tu emisora Zeno.fm
            </label>
            <input
              id="zeno-stream-url"
              type="url"
              value={zenoInput}
              onChange={(e) => {
                setZenoInput(e.target.value);
                if (zenoNotice) setZenoNotice(null);
              }}
              placeholder="https://stream.zeno.fm/tu-codigo-de-estacion"
              className="min-h-[44px] w-full rounded-xl border border-[#2CE6C8]/30 bg-[#070E0E] px-3.5 font-mono text-xs sm:text-sm text-[#F5EFE6] placeholder:text-[#658480]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isZenoLive ? (
              <button
                type="button"
                onClick={handleDeactivateZeno}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#FF2E7E] bg-[#2D0D1C] px-4 py-2 text-xs font-semibold text-[#FFD2E3] hover:bg-[#3F1327] transition-colors whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Desactivar Zeno.fm</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleActivateZeno}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#2CE6C8] px-4 py-2 text-xs font-bold text-[#051211] hover:bg-[#52F0D6] transition-colors whitespace-nowrap"
              >
                <Radio className="h-4 w-4" />
                <span>Activar señal Zeno.fm</span>
              </button>
            )}

            {isZenoLive && (
              <button
                type="button"
                onClick={onToggleLiveRadio}
                className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  isTunedToLiveRadio
                    ? 'border-[#FF2E7E] bg-[#FF2E7E] text-white'
                    : 'border-[#FF9E2C]/50 bg-[#241709] text-[#FF9E2C] hover:bg-[#33200D]'
                }`}
              >
                {isTunedToLiveRadio ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isTunedToLiveRadio ? 'Pausar escucha' : 'Escuchar en Jukebox'}</span>
              </button>
            )}
          </div>
        </div>

        {(zenoNotice || zenoPageWarning) && (
          <p className="mt-2.5 text-xs text-[#FF9E2C]">
            {zenoNotice ||
              'Nota: copia la "Stream URL" (stream.zeno.fm/...) de tu panel de Zeno.fm, no la página web de perfil.'}
          </p>
        )}
      </div>

      {/* Authorization hint if owner hasn't signed in yet */}
      {!isAuthenticatedOwner && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#FF9E2C]/35 bg-[#22160A] px-4 py-3 text-xs text-[#F8DFC0] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#FF9E2C]" />
            <span>
              Zeno.fm funciona gratis sin iniciar sesión. Si además validas tu acceso de propietario, tu señal Zeno.fm y la carpeta PODCAST 2026 se sincronizarán para todos los escuchas.
            </span>
          </div>
          {onAuthenticateOwner && (
            <button
              type="button"
              onClick={onAuthenticateOwner}
              disabled={isLoggingInOwner}
              className="min-h-[38px] shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF9E2C] px-3.5 py-1.5 text-xs font-semibold text-[#160E05] hover:bg-[#FFB257] transition-colors whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>{isLoggingInOwner ? 'Validando...' : 'Validar propietario'}</span>
            </button>
          )}
        </div>
      )}

      {(broadcastError || studioNotice) && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#FF2E7E]/40 bg-[#2A0E1A] px-4 py-3 text-sm text-[#FFD2E3]"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#FF2E7E]" />
            <span>{broadcastError || studioNotice}</span>
          </div>
          {studioNotice?.includes('NotAllowedError') && typeof window !== 'undefined' && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center rounded-lg border border-[#FF2E7E]/50 bg-[#3B1325] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#521A33] transition-colors whitespace-nowrap"
            >
              Abrir cabina en pestaña nueva
            </a>
          )}
        </div>
      )}

      {/* Program Info + Master Level Strip */}
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12 items-end">
        <div className="md:col-span-5">
          <label htmlFor="live-show-title" className="block text-xs font-medium text-[#BFB5C4] mb-1.5">
            Nombre del programa en vivo
          </label>
          <input
            id="live-show-title"
            type="text"
            value={showTitle}
            onChange={(e) => setShowTitle(e.target.value)}
            placeholder="Ej. Noches de Vinilo 801"
            className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#0B090C] px-3.5 text-sm text-[#F5EFE6]"
          />
        </div>

        <div className="md:col-span-4">
          <label htmlFor="live-host-name" className="block text-xs font-medium text-[#BFB5C4] mb-1.5">
            Locutor / Cabina
          </label>
          <input
            id="live-host-name"
            type="text"
            value={hostName}
            onChange={(e) => setHostName(e.target.value)}
            placeholder="Tu nombre en cabina"
            className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#0B090C] px-3.5 text-sm text-[#F5EFE6]"
          />
        </div>

        <div className="md:col-span-3 rounded-xl border border-white/10 bg-[#0B090C] px-3.5 py-2.5">
          <div className="flex items-center justify-between text-xs font-mono text-[#BFB5C4] mb-1.5">
            <span>Salida Master</span>
            <span className="tabular-nums text-[#2CE6C8]">{levels.master}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#1C1622]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#2CE6C8] via-[#FF9E2C] to-[#FF2E7E] transition-[width] duration-75"
              style={{ width: `${levels.master}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main 2-Column Mixing Console */}
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Channel 1: Live Microphone & Stingers */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#0D0A10] p-4 sm:p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mic className="h-4 w-4 text-[#FF2E7E]" />
                <h3 className="text-base font-bold text-[#F5EFE6]">1. Micrófono en Vivo</h3>
              </div>
              <span className="font-mono text-xs tabular-nums text-[#BFB5C4]">
                Nivel: {levels.mic}%
              </span>
            </div>

            {/* Mic Level Bar */}
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#1B1620]">
              <div
                className="h-full rounded-full bg-[#FF2E7E] transition-[width] duration-75"
                style={{ width: `${levels.mic}%` }}
              />
            </div>

            {/* Mic Action Buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleToggleMic()}
                disabled={isEnablingMic}
                className={`min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                  micEnabled
                    ? 'border border-[#FF2E7E] bg-[#2D0D1C] text-[#FFD2E3]'
                    : 'bg-[#2CE6C8] text-[#051211] hover:bg-[#52F0D6]'
                }`}
              >
                {micEnabled ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span>
                  {isEnablingMic
                    ? 'Abriendo micrófono...'
                    : micEnabled
                      ? 'Apagar micrófono'
                      : 'Activar micrófono'}
                </span>
              </button>

              {micEnabled && (
                <button
                  type="button"
                  onClick={handleToggleMicMute}
                  aria-pressed={micMuted}
                  className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    micMuted
                      ? 'border-[#FF9E2C] bg-[#26190B] text-[#FF9E2C]'
                      : 'border-white/15 bg-[#1B1620] text-[#F5EFE6]'
                  }`}
                >
                  <span>{micMuted ? 'Silenciado' : 'Mic Abierto'}</span>
                </button>
              )}
            </div>

            {/* Microphone Device Picker */}
            {micDevices.length > 0 && (
              <div className="mt-3">
                <label htmlFor="mic-device-select" className="block text-xs text-[#9E93A6] mb-1">
                  Entrada de audio
                </label>
                <select
                  id="mic-device-select"
                  value={selectedMicId}
                  onChange={(e) => void handleSelectMicDevice(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/15 bg-[#17121C] px-3 text-xs text-[#F5EFE6]"
                >
                  {micDevices.map((dev, i) => (
                    <option key={dev.deviceId || i} value={dev.deviceId}>
                      {dev.label || `Micrófono ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Mic Gain Slider */}
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-[#BFB5C4] mb-1.5">
                <label htmlFor="mic-volume-slider">Ganancia de voz</label>
                <span className="font-mono tabular-nums text-[#F5EFE6]">{micVolumePct}%</span>
              </div>
              <input
                id="mic-volume-slider"
                type="range"
                min={0}
                max={150}
                step={5}
                value={micVolumePct}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMicVolumePct(val);
                  mixerRef.current?.setMicVolume(val / 100);
                }}
                className="h-2 w-full cursor-pointer accent-[#FF2E7E]"
              />
            </div>

            {/* Auto-Ducking Toggle */}
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#141019] px-3.5 py-2.5">
              <div>
                <p className="text-xs font-semibold text-[#F5EFE6]">
                  Auto-atenuar música al hablar
                </p>
                <p className="text-[11px] text-[#9E93A6]">
                  Baja suavemente el volumen musical cuando usas el micrófono.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoDuck}
                aria-label="Auto-atenuar música al hablar"
                onClick={() => {
                  const next = !autoDuck;
                  setAutoDuck(next);
                  mixerRef.current?.setAutoDuck(next);
                }}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                  autoDuck ? 'bg-[#2CE6C8]' : 'bg-[#2A2232]'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-[#0B090C] transition-transform ${
                    autoDuck ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Radio Stingers Soundboard */}
          <div className="border-t border-white/10 pt-4">
            <p className="text-xs font-medium text-[#BFB5C4] mb-2">
              Cortinillas rápidas de estudio
            </p>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'intro' as const, label: 'Intro', icon: Sparkles },
                { id: 'chime' as const, label: 'Campana', icon: Bell },
                { id: 'outro' as const, label: 'Cierre', icon: Radio },
              ].map((btn) => {
                const Icon = btn.icon;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => handleTriggerStinger(btn.id)}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#1B1620] px-2.5 py-2 text-xs font-semibold text-[#F5EFE6] hover:border-[#FF9E2C] transition-colors whitespace-nowrap"
                  >
                    <Icon className="h-3.5 w-3.5 text-[#FF9E2C]" />
                    <span>{btn.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Channel 2: Multi-Format Audio Mixer & Queue */}
        <div className="lg:col-span-7 flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#0D0A10] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Music2 className="h-4 w-4 text-[#2CE6C8]" />
              <h3 className="text-base font-bold text-[#F5EFE6]">
                2. Mezclador de Audios (MP3, WAV, M4A, OGG, FLAC, AAC)
              </h3>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#BFB5C4]">
              Nivel: {levels.music}%
            </span>
          </div>

          {/* Dropzone + File Upload + Import from Jukebox */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              handleFilesSelected(e.dataTransfer.files);
            }}
            className={`flex flex-col gap-3 rounded-xl border border-dashed p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
              isDragOver
                ? 'border-[#2CE6C8] bg-[#0B2220]'
                : 'border-white/20 bg-[#141019]'
            }`}
          >
            <div>
              <p className="text-sm font-semibold text-[#F5EFE6]">
                Arrastra tus audios aquí o selecciónalos desde tu dispositivo
              </p>
              <p className="mt-0.5 text-xs text-[#9E93A6]">
                Compatible con MP3, WAV, M4A, AAC, OGG, FLAC, OPUS y WEBM.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,audio/*"
                multiple
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
                className="sr-only"
                id="radio-audio-upload"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#2CE6C8] px-3.5 py-2 text-xs font-semibold text-[#051211] hover:bg-[#52F0D6] transition-colors whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Subir audios</span>
              </button>
              <button
                type="button"
                onClick={() => void handleImportFromJukebox()}
                disabled={episodes.length === 0}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#1D1723] px-3 py-2 text-xs font-semibold text-[#F5EFE6] hover:border-[#FF9E2C] transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span>Cargar de Jukebox</span>
              </button>
            </div>
          </div>

          {/* Active Deck Transport + Music Volume */}
          <div className="rounded-xl border border-white/10 bg-[#141019] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[#F5EFE6]">
                  {activeTrack ? activeTrack.title : 'Ninguna pista cargada en el plato de mezcla'}
                </p>
                <p className="font-mono text-xs tabular-nums text-[#9E93A6]">
                  {activeTrack
                    ? `${activeTrack.formatLabel} · ${formatTimecode(trackTime)} / ${formatTimecode(trackDuration)}`
                    : 'Sube o carga pistas para mezclarlas con tu voz'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleTogglePlayDeck()}
                  disabled={queue.length === 0}
                  aria-label={isMusicPlaying ? 'Pausar música de mezcla' : 'Reproducir música de mezcla'}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#FF9E2C] px-3.5 py-2 text-xs font-semibold text-[#160E05] disabled:opacity-40 whitespace-nowrap"
                >
                  {isMusicPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  <span>{isMusicPlaying ? 'Pausar' : 'Reproducir'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleNextTrack}
                  disabled={queue.length < 2}
                  aria-label="Siguiente pista en mezcla"
                  className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-white/15 bg-[#1B1620] text-[#F5EFE6] disabled:opacity-40"
                >
                  <SkipForward className="h-4 w-4" />
                </button>
              </div>
            </div>

            {activeTrack && trackDuration > 0 && (
              <input
                type="range"
                aria-label="Posición de pista en el mezclador"
                min={0}
                max={trackDuration}
                step={0.5}
                value={Math.min(trackTime, trackDuration)}
                onChange={(e) => mixerRef.current?.seekMusic(Number(e.target.value))}
                className="mt-3 h-1.5 w-full cursor-pointer accent-[#2CE6C8]"
              />
            )}

            <div className="mt-3 flex items-center gap-3">
              <Volume2 className="h-4 w-4 shrink-0 text-[#2CE6C8]" />
              <label htmlFor="music-volume-slider" className="text-xs text-[#BFB5C4] whitespace-nowrap">
                Volumen música
              </label>
              <input
                id="music-volume-slider"
                type="range"
                min={0}
                max={100}
                step={2}
                value={musicVolumePct}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMusicVolumePct(val);
                  mixerRef.current?.setMusicVolume(val / 100);
                }}
                className="h-2 flex-1 cursor-pointer accent-[#2CE6C8]"
              />
              <span className="w-10 text-right font-mono text-xs tabular-nums text-[#F5EFE6]">
                {musicVolumePct}%
              </span>
            </div>
          </div>

          {/* Audio Queue List */}
          {queue.length > 0 ? (
            <ul className="max-h-56 overflow-y-auto divide-y divide-white/8 rounded-xl border border-white/10 bg-[#141019]">
              {queue.map((track, idx) => {
                const isCurrent = track.id === activeTrackId;
                return (
                  <li
                    key={track.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                      isCurrent ? 'bg-[#1D1624]' : 'hover:bg-[#18131E]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void playTrackItem(track)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span className="font-mono text-[#9E93A6] tabular-nums w-5">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate font-semibold text-[#F5EFE6]">
                        {track.title}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[#2CE6C8]">
                        {track.formatLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveTrack(track.id)}
                      aria-label={`Quitar ${track.title}`}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-[#9E93A6] hover:text-[#FF2E7E]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="rounded-xl border border-white/8 bg-[#141019] px-4 py-5 text-center text-xs text-[#9E93A6]">
              La cola de mezcla está vacía. Sube archivos desde tu equipo o importa episodios de la jukebox.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
