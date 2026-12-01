import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { TopNavBar, type ActiveSection } from './components/TopNavBar';
import { JukeboxCabinet } from './components/JukeboxCabinet';
import { PhysicalControlsDeck } from './components/PhysicalControlsDeck';
import { ListenerCommentsSection } from './components/ListenerCommentsSection';
import { PodcastCatalog } from './components/PodcastCatalog';
import { DriveDatabasePanel } from './components/DriveDatabasePanel';
import { LiveRadioStudio } from './components/LiveRadioStudio';
import { QrAccessModal } from './components/QrAccessModal';
import { QrDirectoryModal } from './components/QrDirectoryModal';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import type { ListenerCommentRecord } from './utils/commentsLogic';
import {
  assignJukeboxCode,
  calculateVuLevels,
  createLocalMediaEpisode,
  filterEpisodes,
  findEpisodeByCodeOrDriveId,
  isAdminConsoleMode,
  isAuthorizedDriveOwner,
  isVideoEpisode,
  LOCKED_DRIVE_FOLDER_NAME,
  parseDeepLinkParams,
  type JukeboxCameraPreset,
  type PlaybackSpeed,
  type PodcastEpisode,
  type PodcastSource,
} from './utils/jukeboxLogic';
import {
  DEFAULT_LIVE_RADIO_STATE,
  normalizeZenoStreamUrl,
  parseLiveRadioDeepLink,
  parseLiveRadioParams,
  type LiveRadioState,
} from './utils/radioLogic';
import {
  attachAudioGraph,
  playMechanicalClick,
  type AudioGraphNodes,
} from './utils/audioSynth';
import { ExternalRadioStreamPlayer } from './services/liveRadioAudio';
import {
  createLockedPodcastFolder,
  fetchDriveAudioBlobUrl,
  getDriveAccessToken,
  initDriveAuth,
  loadDrivePodcastDatabase,
  saveDriveCatalogManifest,
  signInWithGoogleDrive,
  signOutDrive,
  type DriveFolder,
} from './services/googleDrive';
import {
  deleteListenerComment,
  postListenerComment,
  publishLiveStationStatus,
  subscribeListenerComments,
  subscribeLiveStationStatus,
} from './services/listenerComments';

type PendingDriveMutation =
  | { kind: 'create-locked-folder' }
  | { kind: 'save-manifest' }
  | null;

const IDLE_SPECTRUM = [14, 18, 22, 16, 20, 26, 18, 24, 16, 14, 18, 12];
const ZENO_STORAGE_KEY = 'radiowesthill_zeno_config';

interface SavedZenoConfig {
  streamUrl: string;
  showTitle: string;
  hostName: string;
  active: boolean;
}

function readSavedZenoConfig(): SavedZenoConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ZENO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedZenoConfig>;
    if (!parsed || typeof parsed.streamUrl !== 'string') return null;
    return {
      streamUrl: parsed.streamUrl,
      showTitle: parsed.showTitle || 'Radio Westhill en Vivo',
      hostName: parsed.hostName || 'Cabina Central',
      active: Boolean(parsed.active),
    };
  } catch {
    return null;
  }
}

export default function App() {
  // Drive Auth & Locked "PODCAST 2026" Database state
  const isOwnerAdminMode = useMemo(
    () => (typeof window !== 'undefined' ? isAdminConsoleMode(window.location.search) : false),
    [],
  );
  const [, setDriveUser] = useState<User | null>(null);
  const [isDriveConnected, setIsDriveConnected] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [lockedFolder, setLockedFolder] = useState<DriveFolder | null>(null);
  const [driveEpisodes, setDriveEpisodes] = useState<PodcastEpisode[]>([]);
  const [manifestFileId, setManifestFileId] = useState<string | undefined>(undefined);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveStatus, setDriveStatus] = useState<string | null>(null);
  const [pendingMutation, setPendingMutation] = useState<PendingDriveMutation>(null);
  const [isMutatingDrive, setIsMutatingDrive] = useState(false);
  const [localEpisodes, setLocalEpisodes] = useState<PodcastEpisode[]>([]);

  // Merged catalog with unique jukebox codes (only local uploads + Google Drive PODCAST 2026)
  const allEpisodes = useMemo<PodcastEpisode[]>(() => {
    const combined = [...localEpisodes, ...driveEpisodes];
    return combined.map((ep, idx) => ({
      ...ep,
      code: assignJukeboxCode(idx),
    }));
  }, [localEpisodes, driveEpisodes]);

  // Initial deep-link resolution (?podcast=801-1 or ?driveId=...)
  const initialDeepLink = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parseDeepLinkParams(window.location.search)
        : {},
    [],
  );

  // Jukebox & playback state
  const [activeEpisodeId, setActiveEpisodeId] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(75);
  const [bassTone, setBassTone] = useState(2);
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);
  const [isShuffle, setIsShuffle] = useState(false);
  const [mechanicalSound, setMechanicalSound] = useState(true);
  const [coinCredits, setCoinCredits] = useState(3);

  // Navigation, search, filters, modals
  const [activeSection, setActiveSection] = useState<ActiveSection>('jukebox');
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | PodcastSource>('all');
  const [qrModalEpisode, setQrModalEpisode] = useState<PodcastEpisode | null>(null);
  const [qrLiveModalOpen, setQrLiveModalOpen] = useState(false);
  const [qrDirectoryOpen, setQrDirectoryOpen] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<JukeboxCameraPreset>('cabina');
  const [discFocusSeq, setDiscFocusSeq] = useState(0);
  const [stageView, setStageView] = useState<'3d' | 'video'>('3d');
  const [isCinemaMode, setIsCinemaMode] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Live Radio (Zeno.fm external stream + WebSocket studio) State
  const initialLiveParams = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parseLiveRadioParams(window.location.search)
        : { isLiveLink: false, streamUrl: null, showTitle: null, hostName: null },
    [],
  );
  const initialSavedZeno = useMemo(() => readSavedZenoConfig(), []);

  const [zenoStreamUrl, setZenoStreamUrl] = useState<string>(
    () => initialLiveParams.streamUrl ?? initialSavedZeno?.streamUrl ?? '',
  );
  const [radioState, setRadioState] = useState<LiveRadioState>(() => {
    if (initialLiveParams.isLiveLink && initialLiveParams.streamUrl) {
      return {
        ...DEFAULT_LIVE_RADIO_STATE,
        isLive: true,
        mode: 'zeno',
        streamUrl: initialLiveParams.streamUrl,
        showTitle: initialLiveParams.showTitle || 'Radio Westhill en Vivo',
        hostName: initialLiveParams.hostName || 'Zeno.fm',
        currentTrackTitle: 'Señal externa Zeno.fm',
      };
    }
    if (initialSavedZeno?.active) {
      const normalized = normalizeZenoStreamUrl(initialSavedZeno.streamUrl);
      if (normalized) {
        return {
          ...DEFAULT_LIVE_RADIO_STATE,
          isLive: true,
          mode: 'zeno',
          streamUrl: normalized,
          showTitle: initialSavedZeno.showTitle || 'Radio Westhill en Vivo',
          hostName: initialSavedZeno.hostName || 'Cabina Central',
          currentTrackTitle: 'Señal externa Zeno.fm',
        };
      }
    }
    return DEFAULT_LIVE_RADIO_STATE;
  });
  const [isTunedToLiveRadio, setIsTunedToLiveRadio] = useState<boolean>(() =>
    typeof window !== 'undefined' ? parseLiveRadioDeepLink(window.location.search) : false,
  );
  const [isStudioVisible, setIsStudioVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const hasEpisodeQr = Boolean(initialDeepLink.podcastCode || initialDeepLink.driveId);
    const hasLiveQr = parseLiveRadioDeepLink(window.location.search);
    return !(hasEpisodeQr || hasLiveQr);
  });
  const [broadcastError, setBroadcastError] = useState<string | null>(null);

  // Guest Listener Comments State
  const [listenerComments, setListenerComments] = useState<ListenerCommentRecord[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentsError, setCommentsError] = useState<string | null>(null);

  // Visualizers
  const [vuLevels, setVuLevels] = useState({ left: 4, right: 4 });
  const [spectrumBars, setSpectrumBars] = useState<number[]>(IDLE_SPECTRUM);

  // Audio, Video & WebSocket refs
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const graphRef = useRef<AudioGraphNodes | null>(null);
  const videoGraphRef = useRef<AudioGraphNodes | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const loadedSourceRef = useRef<string | null>(null);
  const driveBlobCacheRef = useRef<Map<string, string>>(new Map());
  const localEpisodesRef = useRef<PodcastEpisode[]>(localEpisodes);
  const deepLinkAppliedRef = useRef(false);
  const externalStreamPlayerRef = useRef<ExternalRadioStreamPlayer | null>(null);
  const localZenoActiveRef = useRef(
    Boolean(
      (initialLiveParams.isLiveLink && initialLiveParams.streamUrl) ||
        (initialSavedZeno?.active && normalizeZenoStreamUrl(initialSavedZeno.streamUrl)),
    ),
  );
  localEpisodesRef.current = localEpisodes;

  const activeEpisode = useMemo<PodcastEpisode | null>(
    () => allEpisodes.find((ep) => ep.id === activeEpisodeId) ?? allEpisodes[0] ?? null,
    [allEpisodes, activeEpisodeId],
  );
  const activeIsVideo = isVideoEpisode(activeEpisode);
  const activeIsVideoRef = useRef(activeIsVideo);
  const activeEpisodeIdRef = useRef(activeEpisodeId);
  const isPlayingRef = useRef(isPlaying);
  const stageViewRef = useRef<'3d' | 'video'>(stageView);
  const selectionSeqRef = useRef(0);
  const pendingVideoOpenRef = useRef<{ episodeId: string; autoplay: boolean } | null>(null);
  const pendingVideoTimerRef = useRef<number | null>(null);
  activeIsVideoRef.current = activeIsVideo;
  activeEpisodeIdRef.current = activeEpisodeId;
  isPlayingRef.current = isPlaying;
  stageViewRef.current = stageView;

  const filteredEpisodes = useMemo(
    () => filterEpisodes(allEpisodes, searchQuery, sourceFilter),
    [allEpisodes, searchQuery, sourceFilter],
  );

  // Initialize Firebase Auth listener (owner-only)
  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (user) => {
        if (!isAuthorizedDriveOwner(user.email)) {
          setDriveUser(null);
          setIsDriveConnected(false);
          return;
        }
        setDriveUser(user);
        setIsDriveConnected(true);
      },
      (user) => {
        setDriveUser(user);
        setIsDriveConnected(false);
      },
    );
    return () => unsubscribe();
  }, []);

  // Subscribe to public listener comments (no sign-in required)
  useEffect(() => {
    const unsubscribe = subscribeListenerComments(
      (items) => {
        setListenerComments(items);
        setCommentsLoading(false);
        setCommentsError(null);
      },
      () => {
        setCommentsLoading(false);
        setCommentsError(
          'No se pudieron cargar los comentarios en este momento. Intenta recargar la página.',
        );
      },
    );
    return () => unsubscribe();
  }, []);

  // Re-check deep link when Drive or local episodes arrive
  useEffect(() => {
    if (deepLinkAppliedRef.current || allEpisodes.length === 0) return;
    if (initialDeepLink.driveId || initialDeepLink.podcastCode) {
      const matched = findEpisodeByCodeOrDriveId(allEpisodes, initialDeepLink);
      if (matched) {
        setActiveEpisodeId(matched.id);
        setDuration(matched.durationSec);
        deepLinkAppliedRef.current = true;
      }
    }
  }, [allEpisodes, initialDeepLink]);

  // Create persistent audio element & wire video element events once
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audioRef.current = audio;

    const handleAudioTimeUpdate = () => {
      if (!activeIsVideoRef.current) {
        setCurrentTime(audio.currentTime || 0);
      }
    };
    const handleAudioLoadedMeta = () => {
      if (!activeIsVideoRef.current && Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const handleAudioEnded = () => {
      if (!activeIsVideoRef.current) {
        setIsPlaying(false);
        setCurrentTime(0);
      }
    };

    audio.addEventListener('timeupdate', handleAudioTimeUpdate);
    audio.addEventListener('loadedmetadata', handleAudioLoadedMeta);
    audio.addEventListener('ended', handleAudioEnded);

    const video = videoRef.current;
    const handleVideoTimeUpdate = () => {
      if (video && activeIsVideoRef.current) {
        setCurrentTime(video.currentTime || 0);
      }
    };
    const handleVideoLoadedMeta = () => {
      if (video && activeIsVideoRef.current && Number.isFinite(video.duration) && video.duration > 0) {
        setDuration(video.duration);
      }
    };
    const handleVideoEnded = () => {
      if (activeIsVideoRef.current) {
        setIsPlaying(false);
        setCurrentTime(0);
      }
    };
    const handleVideoError = () => {
      if (activeIsVideoRef.current && video?.getAttribute('src')) {
        setIsPlaying(false);
        setMediaError('No se pudo decodificar este video MP4 en este navegador.');
      }
    };

    if (video) {
      video.addEventListener('timeupdate', handleVideoTimeUpdate);
      video.addEventListener('loadedmetadata', handleVideoLoadedMeta);
      video.addEventListener('ended', handleVideoEnded);
      video.addEventListener('error', handleVideoError);
    }

    const blobCache = driveBlobCacheRef.current;

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', handleAudioTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleAudioLoadedMeta);
      audio.removeEventListener('ended', handleAudioEnded);
      if (video) {
        video.pause();
        video.removeEventListener('timeupdate', handleVideoTimeUpdate);
        video.removeEventListener('loadedmetadata', handleVideoLoadedMeta);
        video.removeEventListener('ended', handleVideoEnded);
        video.removeEventListener('error', handleVideoError);
      }
      for (const url of blobCache.values()) {
        URL.revokeObjectURL(url);
      }
      blobCache.clear();
      for (const ep of localEpisodesRef.current) {
        if (ep.localMediaUrl) {
          URL.revokeObjectURL(ep.localMediaUrl);
        }
      }
      if (pendingVideoTimerRef.current !== null) {
        window.clearTimeout(pendingVideoTimerRef.current);
        pendingVideoTimerRef.current = null;
      }
      pendingVideoOpenRef.current = null;
    };
  }, []);

  // Static Zeno.fm External Stream Player & Firestore shared live station status
  useEffect(() => {
    const externalPlayer = new ExternalRadioStreamPlayer();
    externalStreamPlayerRef.current = externalPlayer;

    const unsubscribeStatus = subscribeLiveStationStatus((remoteStatus) => {
      if (!remoteStatus) return;
      if (initialLiveParams.isLiveLink && initialLiveParams.streamUrl) {
        return;
      }
      const normalizedRemote = normalizeZenoStreamUrl(remoteStatus.streamUrl);
      if (remoteStatus.isLive && normalizedRemote) {
        localZenoActiveRef.current = true;
        setZenoStreamUrl(normalizedRemote);
        setRadioState({
          ...DEFAULT_LIVE_RADIO_STATE,
          isLive: true,
          mode: 'zeno',
          streamUrl: normalizedRemote,
          showTitle: remoteStatus.showTitle,
          hostName: remoteStatus.hostName,
          currentTrackTitle: 'Señal externa Zeno.fm',
          startedAt: Date.now(),
        });
      } else if (!localZenoActiveRef.current) {
        setRadioState(DEFAULT_LIVE_RADIO_STATE);
      }
    });

    return () => {
      unsubscribeStatus();
      externalPlayer.stop();
      externalStreamPlayerRef.current = null;
    };
  }, [initialLiveParams.isLiveLink, initialLiveParams.streamUrl]);

  // Route Live Radio playback directly through Zeno.fm external stream
  useEffect(() => {
    if (!isTunedToLiveRadio) {
      externalStreamPlayerRef.current?.stop();
      return;
    }

    audioRef.current?.pause();
    videoRef.current?.pause();
    setIsPlaying(false);
    setBroadcastError(null);

    if (radioState.mode === 'zeno' && radioState.streamUrl) {
      externalStreamPlayerRef.current?.setVolume(volume);
      void externalStreamPlayerRef.current?.play(radioState.streamUrl).catch((err) => {
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          return;
        }
        setBroadcastError(
          'No se pudo abrir el audio de Zeno.fm. Verifica que estés transmitiendo hacia Zeno.fm o revisa la Stream URL.',
        );
      });
    } else {
      externalStreamPlayerRef.current?.stop();
    }
  }, [isTunedToLiveRadio, radioState.mode, radioState.streamUrl, volume]);

  // Sync audio & video volume, speed, and bass EQ filter
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = volume / 100;
      audio.playbackRate = playbackSpeed;
    }
    const video = videoRef.current;
    if (video) {
      video.volume = volume / 100;
      video.playbackRate = playbackSpeed;
    }
    if (graphRef.current) {
      graphRef.current.filter.gain.value = bassTone;
    }
    if (videoGraphRef.current) {
      videoGraphRef.current.filter.gain.value = bassTone;
    }
    externalStreamPlayerRef.current?.setVolume(volume);
  }, [volume, playbackSpeed, bassTone]);

  const jukeboxVisuallyActive = isPlaying || (isTunedToLiveRadio && radioState.isLive);

  // Meter & Spectrum animation loop (~16Hz while playing episode, MP4 video, or listening live)
  useEffect(() => {
    if (!jukeboxVisuallyActive) {
      setVuLevels({ left: 4, right: 4 });
      setSpectrumBars(IDLE_SPECTRUM);
      return;
    }

    let tick = 0;
    const intervalId = window.setInterval(() => {
      tick += 1;
      let data: Uint8Array | null = null;
      if (isTunedToLiveRadio) {
        data = null;
      } else if (activeIsVideoRef.current && videoGraphRef.current) {
        videoGraphRef.current.analyser.getByteFrequencyData(videoGraphRef.current.dataArray);
        data = videoGraphRef.current.dataArray;
      } else if (!activeIsVideoRef.current && graphRef.current) {
        graphRef.current.analyser.getByteFrequencyData(graphRef.current.dataArray);
        data = graphRef.current.dataArray;
      }

      setVuLevels(calculateVuLevels(data, true, tick, volume));

      if (data && data.some((v) => v > 2)) {
        const nextBars = Array.from({ length: 12 }, (_, idx) => {
          const bin = data![Math.min(data!.length - 1, idx * 2)];
          return Math.max(12, Math.round((bin / 255) * 100));
        });
        setSpectrumBars(nextBars);
      } else {
        const fallbackBars = Array.from({ length: 12 }, (_, idx) => {
          const wave = 35 + Math.sin(tick * 0.45 + idx * 0.65) * 28 + Math.cos(tick * 0.3 - idx) * 18;
          return Math.max(12, Math.min(96, Math.round(wave * (0.4 + 0.6 * (volume / 100)))));
        });
        setSpectrumBars(fallbackBars);
      }
    }, 65);

    return () => window.clearInterval(intervalId);
  }, [jukeboxVisuallyActive, isTunedToLiveRadio, volume]);

  const clearPendingVideoOpen = useCallback(() => {
    if (pendingVideoTimerRef.current !== null) {
      window.clearTimeout(pendingVideoTimerRef.current);
      pendingVideoTimerRef.current = null;
    }
    pendingVideoOpenRef.current = null;
  }, []);

  const completePendingVideoReveal = useCallback((episodeId: string) => {
    const pending = pendingVideoOpenRef.current;
    if (!pending || pending.episodeId !== episodeId) return;

    if (pendingVideoTimerRef.current !== null) {
      window.clearTimeout(pendingVideoTimerRef.current);
      pendingVideoTimerRef.current = null;
    }
    pendingVideoOpenRef.current = null;

    setStageView('video');
    if (!pending.autoplay) return;

    const videoEl = videoRef.current;
    if (!videoEl || !videoEl.src) return;
    if (videoGraphRef.current?.ctx.state === 'suspended') {
      videoGraphRef.current.ctx.resume().catch(() => {});
    }
    if (videoEl.currentTime > 0.3) {
      videoEl.currentTime = 0;
    }
    void videoEl
      .play()
      .then(() => {
        setIsPlaying(true);
      })
      .catch(() => {
        setIsPlaying(false);
      });
  }, []);

  const loadAndOptionallyPlay = useCallback(
    async (
      episode: PodcastEpisode,
      autoplay: boolean,
      options?: { deferVideoOpen?: boolean; focusDiscCamera?: boolean },
    ) => {
      const targetIsVideo = isVideoEpisode(episode);
      const mediaEl = targetIsVideo ? videoRef.current : audioRef.current;
      const inactiveEl = targetIsVideo ? audioRef.current : videoRef.current;
      const targetGraphRef = targetIsVideo ? videoGraphRef : graphRef;
      if (!mediaEl) return;

      clearPendingVideoOpen();
      const mySelectionSeq = ++selectionSeqRef.current;
      inactiveEl?.pause();
      activeIsVideoRef.current = targetIsVideo;

      const shouldDeferVideo = Boolean(targetIsVideo && options?.deferVideoOpen);
      if (options?.focusDiscCamera || shouldDeferVideo) {
        setCameraPreset('vinilo');
        setDiscFocusSeq((seq) => seq + 1);
      }

      setIsTunedToLiveRadio(false);
      setDriveError(null);
      setMediaError(null);
      setActiveEpisodeId(episode.id);
      setCurrentTime(0);
      setDuration(episode.durationSec);
      setStageView(targetIsVideo && !shouldDeferVideo ? 'video' : '3d');

      if (shouldDeferVideo) {
        pendingVideoOpenRef.current = { episodeId: episode.id, autoplay };
        pendingVideoTimerRef.current = window.setTimeout(() => {
          completePendingVideoReveal(episode.id);
        }, 3400);
      }

      if (autoplay) {
        if (!targetGraphRef.current) {
          targetGraphRef.current = attachAudioGraph(mediaEl);
          if (targetGraphRef.current) {
            targetGraphRef.current.filter.gain.value = bassTone;
          }
        }
        if (targetGraphRef.current?.ctx.state === 'suspended') {
          targetGraphRef.current.ctx.resume().catch(() => {});
        }
      }

      let targetUrl = '';
      if (episode.localMediaUrl) {
        targetUrl = episode.localMediaUrl;
      } else if (episode.source === 'drive' && episode.driveFileId) {
        const cached = driveBlobCacheRef.current.get(episode.driveFileId);
        if (cached) {
          targetUrl = cached;
        } else {
          const token = getDriveAccessToken();
          if (!token) {
            setIsPlaying(false);
            const authMsg = `El ${targetIsVideo ? 'video MP4' : 'audio'} de la carpeta "${LOCKED_DRIVE_FOLDER_NAME}" requiere sesión activa del propietario autorizado.`;
            setDriveError(authMsg);
            if (targetIsVideo) {
              clearPendingVideoOpen();
              setStageView('video');
              setMediaError(authMsg);
            }
            return;
          }
          setIsBuffering(true);
          try {
            const blobUrl = await fetchDriveAudioBlobUrl(
              token,
              episode.driveFileId,
              episode.mimeType || (targetIsVideo ? 'video/mp4' : undefined),
            );
            driveBlobCacheRef.current.set(episode.driveFileId, blobUrl);
            targetUrl = blobUrl;
          } catch (err) {
            setIsBuffering(false);
            setIsPlaying(false);
            const dlMsg =
              err instanceof Error
                ? err.message
                : `No se pudo descargar el ${targetIsVideo ? 'video MP4' : 'audio'} desde Drive.`;
            setDriveError(dlMsg);
            if (targetIsVideo) {
              clearPendingVideoOpen();
              setStageView('video');
              setMediaError(dlMsg);
            }
            return;
          }
          setIsBuffering(false);
        }
      } else {
        clearPendingVideoOpen();
        setIsPlaying(false);
        return;
      }

      if (selectionSeqRef.current !== mySelectionSeq) {
        return;
      }

      if (loadedSourceRef.current !== episode.id || mediaEl.src !== targetUrl) {
        mediaEl.src = targetUrl;
        mediaEl.load();
        loadedSourceRef.current = episode.id;
      }

      mediaEl.volume = volume / 100;
      mediaEl.playbackRate = playbackSpeed;

      if (shouldDeferVideo && pendingVideoOpenRef.current?.episodeId === episode.id) {
        if (autoplay) {
          // Prime browser user-activation on <video> while keeping playback paused until camera reaches the disc
          void mediaEl
            .play()
            .then(() => {
              if (pendingVideoOpenRef.current?.episodeId === episode.id) {
                mediaEl.pause();
                mediaEl.currentTime = 0;
                setIsPlaying(false);
              }
            })
            .catch(() => {});
        } else {
          mediaEl.pause();
          setIsPlaying(false);
        }
        return;
      }

      if (autoplay) {
        try {
          await mediaEl.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      } else {
        mediaEl.pause();
        setIsPlaying(false);
      }
    },
    [bassTone, clearPendingVideoOpen, completePendingVideoReveal, playbackSpeed, volume],
  );

  const handleSelectEpisode = (episode: PodcastEpisode, autoplay = true) => {
    playMechanicalClick('select', mechanicalSound);
    const currentlyIn3D = stageViewRef.current === '3d';
    void loadAndOptionallyPlay(episode, autoplay, {
      deferVideoOpen: currentlyIn3D,
      focusDiscCamera: currentlyIn3D,
    });
  };

  const handleTogglePlay = async () => {
    if (!activeEpisode) return;
    playMechanicalClick('key', mechanicalSound);
    const episodeIsVideo = isVideoEpisode(activeEpisode);
    const mediaEl = episodeIsVideo ? videoRef.current : audioRef.current;
    const activeGraph = episodeIsVideo ? videoGraphRef.current : graphRef.current;
    if (!mediaEl) return;

    if (isPlaying) {
      mediaEl.pause();
      setIsPlaying(false);
      return;
    }

    if (loadedSourceRef.current !== activeEpisode.id || !mediaEl.src) {
      await loadAndOptionallyPlay(activeEpisode, true);
      return;
    }

    if (activeGraph?.ctx.state === 'suspended') {
      activeGraph.ctx.resume().catch(() => {});
    }

    try {
      await mediaEl.play();
      setIsPlaying(true);
    } catch {
      await loadAndOptionallyPlay(activeEpisode, true);
    }
  };

  const handleStepEpisode = (direction: -1 | 1) => {
    if (allEpisodes.length === 0 || !activeEpisode) return;
    playMechanicalClick('key', mechanicalSound);
    const currentIdx = allEpisodes.findIndex((ep) => ep.id === activeEpisode.id);
    let nextIdx: number;
    if (isShuffle && allEpisodes.length > 1) {
      nextIdx = (currentIdx + Math.max(1, Math.floor(allEpisodes.length / 2))) % allEpisodes.length;
    } else {
      nextIdx = (currentIdx + direction + allEpisodes.length) % allEpisodes.length;
    }
    void loadAndOptionallyPlay(allEpisodes[nextIdx], true);
  };

  const handleSeek = (nextTime: number) => {
    if (!activeEpisode) return;
    const mediaEl = isVideoEpisode(activeEpisode) ? videoRef.current : audioRef.current;
    setCurrentTime(nextTime);
    if (mediaEl && Number.isFinite(mediaEl.duration) && mediaEl.duration > 0) {
      mediaEl.currentTime = Math.min(mediaEl.duration, Math.max(0, nextTime));
    }
  };

  const handleInsertCoin = () => {
    playMechanicalClick('coin', mechanicalSound);
    setCoinCredits((c) => c + 1);
    if (!isPlaying && activeEpisode) {
      void loadAndOptionallyPlay(activeEpisode, true);
    }
  };

  const handleRequestUploadMp4 = useCallback(() => {
    localFileInputRef.current?.click();
  }, []);

  const handleLocalMediaFilesSelected = useCallback(
    (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      const created: PodcastEpisode[] = [];
      for (const [idx, file] of Array.from(fileList).entries()) {
        const objectUrl = URL.createObjectURL(file);
        created.push(
          createLocalMediaEpisode(
            { name: file.name, type: file.type, size: file.size },
            objectUrl,
            idx,
          ),
        );
      }
      if (created.length === 0) return;
      setLocalEpisodes((prev) => [...created, ...prev]);
      const currentlyIn3D = stageViewRef.current === '3d';
      void loadAndOptionallyPlay(created[0], true, {
        deferVideoOpen: currentlyIn3D,
        focusDiscCamera: currentlyIn3D,
      });
    },
    [loadAndOptionallyPlay],
  );

  // Locked Google Drive ("PODCAST 2026") handlers
  const syncDriveDatabase = useCallback(async (token: string) => {
    setIsSyncingDrive(true);
    setDriveError(null);
    setDriveStatus(null);
    try {
      const db = await loadDrivePodcastDatabase(token);
      setLockedFolder(db.lockedFolder);
      setDriveEpisodes(db.episodes);
      setManifestFileId(db.manifestFileId);
      if (!db.lockedFolder) {
        setDriveError(
          `No se encontró la carpeta "${LOCKED_DRIVE_FOLDER_NAME}" en el Google Drive del propietario.`,
        );
      } else if (db.episodes.length > 0) {
        const videoCount = db.episodes.filter((ep) => isVideoEpisode(ep)).length;
        const audioCount = db.episodes.length - videoCount;
        setDriveStatus(
          `Sincronizados ${db.episodes.length} archivo(s) desde "${db.lockedFolder.name}" (${audioCount} audio(s), ${videoCount} video(s) MP4).`,
        );
        const nextCombinedIds = new Set([
          ...localEpisodesRef.current.map((ep) => ep.id),
          ...db.episodes.map((ep) => ep.id),
        ]);
        if (
          !isPlayingRef.current &&
          !initialDeepLink.driveId &&
          !initialDeepLink.podcastCode &&
          (!activeEpisodeIdRef.current || !nextCombinedIds.has(activeEpisodeIdRef.current))
        ) {
          setActiveEpisodeId(db.episodes[0].id);
          setDuration(db.episodes[0].durationSec);
          setStageView('3d');
        }
      } else {
        setDriveStatus(
          `Carpeta "${db.lockedFolder.name}" encontrada, pero sin archivos .mp3, .m4a, .wav o .mp4 detectados todavía.`,
        );
      }
    } catch (err) {
      setDriveError(
        err instanceof Error
          ? err.message
          : `Error al sincronizar la carpeta "${LOCKED_DRIVE_FOLDER_NAME}".`,
      );
    } finally {
      setIsSyncingDrive(false);
    }
  }, [initialDeepLink.driveId, initialDeepLink.podcastCode]);

  const handleGoogleDriveSignIn = async () => {
    setIsLoggingIn(true);
    setDriveError(null);
    try {
      const { user, accessToken } = await signInWithGoogleDrive();
      setDriveUser(user);
      setIsDriveConnected(true);
      await syncDriveDatabase(accessToken);
    } catch (err) {
      setIsDriveConnected(false);
      setDriveUser(null);
      setDriveError(
        err instanceof Error ? err.message : 'No se pudo validar el acceso del propietario.',
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleDriveSignOut = async () => {
    await signOutDrive();
    setDriveUser(null);
    setIsDriveConnected(false);
    setLockedFolder(null);
    setDriveEpisodes([]);
    setManifestFileId(undefined);
    if (!activeEpisodeIdRef.current.startsWith('local-')) {
      audioRef.current?.pause();
      videoRef.current?.pause();
      loadedSourceRef.current = null;
      setIsPlaying(false);
      setCurrentTime(0);
      const fallbackLocal = localEpisodesRef.current[0] ?? null;
      setActiveEpisodeId(fallbackLocal?.id ?? '');
      setDuration(fallbackLocal?.durationSec ?? 0);
    }
    setDriveStatus(`Sesión desconectada. Carpeta bloqueada: ${LOCKED_DRIVE_FOLDER_NAME}.`);
  };

  const handleRefreshDrive = () => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveError(
        `Solo el propietario autorizado puede sincronizar la carpeta "${LOCKED_DRIVE_FOLDER_NAME}".`,
      );
      return;
    }
    void syncDriveDatabase(token);
  };

  const executePendingDriveMutation = async () => {
    if (!pendingMutation) return;
    const token = getDriveAccessToken();
    if (!token) {
      setPendingMutation(null);
      setDriveError('La sesión del propietario no está activa.');
      return;
    }

    setIsMutatingDrive(true);
    setDriveError(null);
    try {
      if (pendingMutation.kind === 'create-locked-folder') {
        const created = await createLockedPodcastFolder(token);
        setLockedFolder(created);
        await syncDriveDatabase(token);
        setDriveStatus(`Carpeta exclusiva "${created.name}" lista en Google Drive.`);
      } else if (pendingMutation.kind === 'save-manifest') {
        if (!lockedFolder) {
          throw new Error(`No se encontró la carpeta "${LOCKED_DRIVE_FOLDER_NAME}".`);
        }
        const saved = await saveDriveCatalogManifest(
          token,
          driveEpisodes,
          lockedFolder.id,
          manifestFileId,
        );
        setManifestFileId(saved.id);
        setDriveStatus(`Índice jukebox-podcasts.json guardado en "${LOCKED_DRIVE_FOLDER_NAME}".`);
      }
      setPendingMutation(null);
    } catch (err) {
      setDriveError(
        err instanceof Error ? err.message : 'No se pudo actualizar Google Drive.',
      );
      setPendingMutation(null);
    } finally {
      setIsMutatingDrive(false);
    }
  };

  const handleToggleLiveRadio = useCallback(() => {
    playMechanicalClick('toggle', mechanicalSound);
    clearPendingVideoOpen();
    setIsTunedToLiveRadio((prev) => !prev);
  }, [clearPendingVideoOpen, mechanicalSound]);

  const handleSaveZenoConfig = useCallback(
    (payload: { streamUrl: string; showTitle: string; hostName: string; active: boolean }) => {
      setBroadcastError(null);
      const normalized = normalizeZenoStreamUrl(payload.streamUrl);
      setZenoStreamUrl(normalized ?? payload.streamUrl);

      const nextActive = Boolean(payload.active && normalized);
      localZenoActiveRef.current = nextActive;

      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            ZENO_STORAGE_KEY,
            JSON.stringify({
              streamUrl: normalized ?? payload.streamUrl,
              showTitle: payload.showTitle,
              hostName: payload.hostName,
              active: nextActive,
            }),
          );
        } catch {
          // Ignore storage quota errors
        }
      }

      if (nextActive && normalized) {
        setRadioState({
          ...DEFAULT_LIVE_RADIO_STATE,
          isLive: true,
          mode: 'zeno',
          streamUrl: normalized,
          showTitle: payload.showTitle,
          hostName: payload.hostName,
          currentTrackTitle: 'Señal externa Zeno.fm',
          startedAt: Date.now(),
        });
      } else {
        setIsTunedToLiveRadio(false);
        externalStreamPlayerRef.current?.stop();
        setRadioState(DEFAULT_LIVE_RADIO_STATE);
      }

      // Sync Zeno.fm config via Firestore for all listeners when signed in as owner
      void publishLiveStationStatus({
        isLive: nextActive,
        streamUrl: normalized ?? '',
        showTitle: payload.showTitle,
        hostName: payload.hostName,
      }).catch(() => {});
    },
    [],
  );

  const handleTestDeepLinkPlay = (episode: PodcastEpisode) => {
    if (typeof window !== 'undefined') {
      const nextUrl = `${window.location.pathname}?podcast=${encodeURIComponent(episode.code)}`;
      window.history.replaceState(null, '', nextUrl);
    }
    void loadAndOptionallyPlay(episode, true);
  };

  return (
    <div id="top" className="min-h-screen bg-[#0B090C] text-[#F5EFE6]">
      <TopNavBar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        isDriveConnected={isDriveConnected}
        isLiveRadioOnAir={radioState.isLive}
        onSignOutDrive={() => void handleGoogleDriveSignOut()}
        onOpenQrDirectory={() => setQrDirectoryOpen(true)}
        onEnterLiveRadio={() => {
          playMechanicalClick('toggle', mechanicalSound);
          setIsStudioVisible(true);
          if (typeof window !== 'undefined') {
            window.setTimeout(() => {
              document.getElementById('live-radio-studio')?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              });
            }, 60);
          }
        }}
      />

      <main className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <input
          ref={localFileInputRef}
          data-testid="rockola-mp4-upload"
          type="file"
          accept=".mp4,.m4v,.webm,.mov,.mp3,.m4a,.wav,.ogg,video/mp4,video/webm,audio/*"
          multiple
          onChange={(e) => {
            handleLocalMediaFilesSelected(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />

        {/* Animated Jukebox Centerpiece */}
        <JukeboxCabinet
          episodes={allEpisodes}
          episode={activeEpisode}
          videoRef={videoRef}
          stageView={stageView}
          isCinemaMode={isCinemaMode}
          mediaError={mediaError}
          isPlaying={jukeboxVisuallyActive}
          isBuffering={isBuffering}
          currentTime={currentTime}
          duration={duration}
          playbackSpeed={playbackSpeed}
          vuLevels={vuLevels}
          spectrumBars={spectrumBars}
          cameraPreset={cameraPreset}
          discFocusSeq={discFocusSeq}
          radioState={radioState}
          isTunedToLiveRadio={isTunedToLiveRadio}
          onChangeStageView={(view) => {
            playMechanicalClick('toggle', mechanicalSound);
            clearPendingVideoOpen();
            setStageView(view);
          }}
          onToggleCinemaMode={() => {
            playMechanicalClick('toggle', mechanicalSound);
            setIsCinemaMode((prev) => !prev);
          }}
          onTogglePlay={() => void handleTogglePlay()}
          onRequestUploadMp4={handleRequestUploadMp4}
          onToggleLiveRadio={handleToggleLiveRadio}
          onSelectCameraPreset={(preset) => {
            playMechanicalClick('toggle', mechanicalSound);
            setCameraPreset(preset);
          }}
          onSelectDiscEpisode={(ep) => void handleSelectEpisode(ep, true)}
          onDiscTransferComplete={completePendingVideoReveal}
          onSeek={handleSeek}
          onOpenEpisodeQr={(ep) => {
            setQrLiveModalOpen(false);
            setQrModalEpisode(ep);
          }}
          onOpenLiveQr={() => {
            setQrModalEpisode(null);
            setQrLiveModalOpen(true);
          }}
        />

        {/* Simulated Physical Controls Console */}
        <PhysicalControlsDeck
          episodes={allEpisodes}
          activeEpisode={activeEpisode}
          isPlaying={isPlaying}
          isShuffle={isShuffle}
          volume={volume}
          bassTone={bassTone}
          playbackSpeed={playbackSpeed}
          mechanicalSound={mechanicalSound}
          coinCredits={coinCredits}
          onSelectEpisode={handleSelectEpisode}
          onTogglePlay={() => void handleTogglePlay()}
          onPrev={() => handleStepEpisode(-1)}
          onNext={() => handleStepEpisode(1)}
          onToggleShuffle={() => {
            playMechanicalClick('toggle', mechanicalSound);
            setIsShuffle((s) => !s);
          }}
          onChangeVolume={setVolume}
          onChangeBassTone={setBassTone}
          onChangeSpeed={(spd) => {
            playMechanicalClick('toggle', mechanicalSound);
            setPlaybackSpeed(spd);
          }}
          onToggleMechanicalSound={() => setMechanicalSound((m) => !m)}
          onInsertCoin={handleInsertCoin}
          onOpenActiveQr={() => {
            if (activeEpisode) setQrModalEpisode(activeEpisode);
          }}
        />

        {/* Public Guest Listener Comments (no login required) */}
        <ListenerCommentsSection
          comments={listenerComments}
          isLoading={commentsLoading}
          loadError={commentsError}
          activeContextCode={isTunedToLiveRadio ? 'EN VIVO' : activeEpisode?.code ?? null}
          activeContextTitle={isTunedToLiveRadio ? radioState.showTitle : activeEpisode?.title ?? null}
          isOwnerConnected={isDriveConnected}
          onSubmitComment={postListenerComment}
          onDeleteComment={deleteListenerComment}
        />

        {/* Searchable Podcast & MP4 Rack */}
        <PodcastCatalog
          episodes={filteredEpisodes}
          activeEpisodeId={activeEpisode?.id ?? ''}
          isPlaying={isPlaying}
          searchQuery={searchQuery}
          sourceFilter={sourceFilter}
          totalCount={allEpisodes.length}
          driveCount={driveEpisodes.length}
          demoCount={localEpisodes.length}
          isDriveConnected={isDriveConnected}
          isLoggingInDrive={isLoggingIn}
          isSyncingDrive={isSyncingDrive}
          lockedFolderFound={lockedFolder !== null}
          onSearchChange={setSearchQuery}
          onSourceFilterChange={setSourceFilter}
          onSelectEpisode={handleSelectEpisode}
          onOpenQr={(ep) => setQrModalEpisode(ep)}
          onRequestUploadMp4={handleRequestUploadMp4}
          onConnectDrive={() => void handleGoogleDriveSignIn()}
          onRefreshDrive={handleRefreshDrive}
        />

        {/* Locked Google Drive Folder: PODCAST 2026 */}
        <DriveDatabasePanel
          isAdminMode={isOwnerAdminMode}
          isStudioVisible={isStudioVisible}
          isConnected={isDriveConnected}
          isLoggingIn={isLoggingIn}
          isSyncing={isSyncingDrive}
          lockedFolderFound={lockedFolder !== null}
          driveEpisodeCount={driveEpisodes.length}
          errorMessage={driveError}
          statusMessage={driveStatus}
          episodes={driveEpisodes}
          onSignIn={() => void handleGoogleDriveSignIn()}
          onToggleStudio={() => {
            setIsStudioVisible((prev) => {
              const next = !prev;
              if (next && typeof window !== 'undefined') {
                window.setTimeout(() => {
                  document.getElementById('live-radio-studio')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                  });
                }, 60);
              }
              return next;
            });
          }}
          onRefreshSync={handleRefreshDrive}
          onRequestCreateLockedFolder={() => setPendingMutation({ kind: 'create-locked-folder' })}
          onRequestSaveManifest={() => setPendingMutation({ kind: 'save-manifest' })}
        />

        {/* Owner-Authenticated Live Radio Mixer & Zeno.fm Free Broadcast Studio (hidden by default on QR deep-links) */}
        {isStudioVisible && (
          <LiveRadioStudio
            isAuthenticatedOwner={isDriveConnected}
            isLoggingInOwner={isLoggingIn}
            episodes={allEpisodes}
            radioState={radioState}
            broadcastError={broadcastError}
            zenoStreamUrl={zenoStreamUrl}
            isTunedToLiveRadio={isTunedToLiveRadio}
            onSaveZenoConfig={handleSaveZenoConfig}
            onToggleLiveRadio={handleToggleLiveRadio}
            onAuthenticateOwner={() => void handleGoogleDriveSignIn()}
            onHideStudio={() => setIsStudioVisible(false)}
            onOpenLiveQr={() => {
              setQrModalEpisode(null);
              setQrLiveModalOpen(true);
            }}
          />
        )}
      </main>

      <footer className="border-t border-white/8 py-6 text-center text-xs text-[#8E8396]">
        <p>Radio Westhill · Jukebox de podcasts · Carpeta exclusiva {LOCKED_DRIVE_FOLDER_NAME} y códigos QR</p>
      </footer>

      {/* Modals */}
      <QrAccessModal
        episode={qrModalEpisode}
        liveRadioInfo={
          qrLiveModalOpen
            ? {
                showTitle: radioState.showTitle || 'Radio Westhill en Vivo',
                hostName: radioState.hostName || 'Cabina Central',
                streamUrl:
                  radioState.mode === 'zeno'
                    ? radioState.streamUrl
                    : normalizeZenoStreamUrl(zenoStreamUrl),
              }
            : null
        }
        onClose={() => {
          setQrModalEpisode(null);
          setQrLiveModalOpen(false);
        }}
        onTestDeepLinkPlay={handleTestDeepLinkPlay}
        onTestLiveRadioPlay={() => {
          setIsTunedToLiveRadio(true);
        }}
      />

      <QrDirectoryModal
        open={qrDirectoryOpen}
        episodes={allEpisodes}
        liveRadioInfo={{
          showTitle: radioState.showTitle || 'Radio Westhill en Vivo',
          hostName: radioState.hostName || 'Cabina Central',
          streamUrl:
            radioState.mode === 'zeno'
              ? radioState.streamUrl
              : normalizeZenoStreamUrl(zenoStreamUrl),
        }}
        onClose={() => setQrDirectoryOpen(false)}
        onJumpToEpisode={handleTestDeepLinkPlay}
        onJumpToLiveRadio={() => {
          setIsTunedToLiveRadio(true);
        }}
      />

      <ConfirmActionModal
        open={pendingMutation !== null}
        title={
          pendingMutation?.kind === 'create-locked-folder'
            ? `Crear carpeta ${LOCKED_DRIVE_FOLDER_NAME}`
            : `Guardar índice en ${LOCKED_DRIVE_FOLDER_NAME}`
        }
        description={
          pendingMutation?.kind === 'create-locked-folder'
            ? `¿Confirmas que deseas crear la carpeta exclusiva "${LOCKED_DRIVE_FOLDER_NAME}" en Google Drive?`
            : `¿Confirmas que deseas ${manifestFileId ? 'actualizar' : 'crear'} el archivo jukebox-podcasts.json con ${driveEpisodes.length} episodio(s) dentro de "${LOCKED_DRIVE_FOLDER_NAME}"?`
        }
        confirmLabel={
          pendingMutation?.kind === 'create-locked-folder' ? `Crear ${LOCKED_DRIVE_FOLDER_NAME}` : 'Guardar índice'
        }
        isBusy={isMutatingDrive}
        onConfirm={() => void executePendingDriveMutation()}
        onCancel={() => setPendingMutation(null)}
      />
    </div>
  );
}
