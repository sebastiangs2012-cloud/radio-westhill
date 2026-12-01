export type QrTargetMode = 'jukebox' | 'drive';
export type PlaybackSpeed = 0.8 | 1 | 1.25 | 1.5;
export type ArtworkTheme = 'medianoche' | 'vinilo' | 'orbital' | 'cafeteria' | 'drive';
export type PodcastSource = 'demo' | 'drive';
export type EpisodeMediaType = 'audio' | 'video';

export const LOCKED_DRIVE_FOLDER_NAME = 'PODCAST 2026';
export const AUTHORIZED_DRIVE_OWNER_EMAIL = 'sebastiangs2012@gmail.com';

export function isAuthorizedDriveOwner(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === AUTHORIZED_DRIVE_OWNER_EMAIL;
}

export function isAdminConsoleMode(search: string): boolean {
  const cleaned = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(cleaned);
  return params.get('admin') === '1' || params.get('propietario') === '1';
}

export function isLockedFolderMatch(folderName?: string | null): boolean {
  if (!folderName) return false;
  const normalized = folderName.trim().replace(/[_\s-]+/g, ' ').toUpperCase();
  return (
    normalized === LOCKED_DRIVE_FOLDER_NAME ||
    normalized === 'PODCAST2026' ||
    normalized === 'PODCASTS 2026' ||
    normalized === 'PODCASTS2026'
  );
}

export function inferPodcastGroupFromFolderName(folderName?: string | null): string | undefined {
  if (!folderName) return undefined;
  const trimmed = folderName.trim();
  const groupMatch = trimmed.match(/^(?:grupo\s*)?(80[1-4])$/i);
  if (groupMatch) {
    return `Grupo ${groupMatch[1]}`;
  }
  return undefined;
}

export function isVideoFileNameOrMime(
  fileName?: string | null,
  mimeType?: string | null,
): boolean {
  const normalizedMime = mimeType?.trim().toLowerCase() ?? '';
  if (normalizedMime.startsWith('video/')) {
    return true;
  }
  const normalizedName = fileName?.trim().toLowerCase() ?? '';
  return /\.(mp4|m4v|webm|mov|ogv)$/i.test(normalizedName);
}

export function isSupportedDriveMediaFile(
  fileName?: string | null,
  mimeType?: string | null,
): boolean {
  const normalizedMime = mimeType?.trim().toLowerCase() ?? '';
  const normalizedName = fileName?.trim().toLowerCase() ?? '';
  if (
    normalizedMime === 'application/vnd.google-apps.folder' ||
    normalizedMime === 'application/vnd.google-apps.shortcut' ||
    normalizedName === 'jukebox-podcasts.json'
  ) {
    return false;
  }
  if (normalizedMime.startsWith('audio/') || normalizedMime.startsWith('video/')) {
    return true;
  }
  return /\.(mp3|m4a|wav|ogg|aac|flac|opus|wma|mp4|m4v|webm|mov|ogv|mpeg|mpg|3gp)$/i.test(
    normalizedName,
  );
}

export interface PodcastEpisode {
  id: string;
  code: string;
  title: string;
  showName: string;
  host: string;
  description: string;
  durationSec: number;
  category: string;
  source: PodcastSource;
  artworkTheme: ArtworkTheme;
  mediaType?: EpisodeMediaType;
  localMediaUrl?: string;
  isLocalUpload?: boolean;
  driveFileId?: string;
  driveWebViewLink?: string;
  driveWebContentLink?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  createdAt?: string;
  seedIndex?: number;
}

export function isVideoEpisode(episode?: Partial<PodcastEpisode> | null): boolean {
  if (!episode) return false;
  if (episode.mediaType === 'video') return true;
  if (episode.mediaType === 'audio') return false;
  return isVideoFileNameOrMime(episode.title, episode.mimeType);
}

export interface DriveApiFile {
  id: string;
  name: string;
  mimeType?: string;
  size?: string;
  webViewLink?: string;
  webContentLink?: string;
  createdTime?: string;
  description?: string;
  shortcutDetails?: {
    targetId?: string;
    targetMimeType?: string;
  };
  resolvedDriveFileId?: string;
}

export interface DriveManifestItem {
  driveFileId?: string;
  fileName?: string;
  code?: string;
  title?: string;
  showName?: string;
  host?: string;
  description?: string;
  durationSec?: number;
  category?: string;
  mediaType?: EpisodeMediaType;
  mimeType?: string;
}

export function assignJukeboxCode(index: number): string {
  const safeIndex = Math.max(0, Math.floor(index));
  const groupNum = 801 + Math.floor(safeIndex / 4);
  const slotNum = (safeIndex % 4) + 1;
  return `${groupNum}-${slotNum}`;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '00:00';
  }
  const rounded = Math.floor(seconds);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes?: number, mediaType?: EpisodeMediaType): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) {
    return mediaType === 'video' ? 'Video MP4' : 'Audio';
  }
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(1)} MB`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}

export function parseDeepLinkParams(search: string): {
  podcastCode?: string;
  driveId?: string;
} {
  const cleaned = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(cleaned);
  const rawCode = params.get('podcast')?.trim();
  const rawDriveId = params.get('driveId')?.trim();
  return {
    podcastCode: rawCode ? rawCode.toUpperCase() : undefined,
    driveId: rawDriveId || undefined,
  };
}

export function buildPodcastQrUrl(
  episode: PodcastEpisode,
  origin: string,
  mode: QrTargetMode,
): string {
  const normalizedOrigin = origin.replace(/\/+$/, '');
  if (mode === 'drive') {
    if (episode.driveWebViewLink) {
      return episode.driveWebViewLink;
    }
    if (episode.driveWebContentLink) {
      return episode.driveWebContentLink;
    }
    if (episode.driveFileId) {
      return `https://drive.google.com/file/d/${encodeURIComponent(episode.driveFileId)}/view`;
    }
  }
  if (episode.source === 'drive' && episode.driveFileId) {
    return `${normalizedOrigin}/?podcast=${encodeURIComponent(episode.code)}&driveId=${encodeURIComponent(episode.driveFileId)}`;
  }
  return `${normalizedOrigin}/?podcast=${encodeURIComponent(episode.code)}`;
}

export function filterEpisodes(
  episodes: PodcastEpisode[],
  query: string,
  sourceFilter: 'all' | PodcastSource,
): PodcastEpisode[] {
  const normalizedQuery = query.trim().toLowerCase();
  return episodes.filter((ep) => {
    if (sourceFilter !== 'all' && ep.source !== sourceFilter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    const videoMatch =
      isVideoEpisode(ep) &&
      ('mp4'.includes(normalizedQuery) || 'video'.includes(normalizedQuery));
    return (
      videoMatch ||
      ep.code.toLowerCase().includes(normalizedQuery) ||
      ep.title.toLowerCase().includes(normalizedQuery) ||
      ep.showName.toLowerCase().includes(normalizedQuery) ||
      ep.host.toLowerCase().includes(normalizedQuery) ||
      ep.category.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function stripAudioExtension(filename: string): string {
  return filename
    .replace(/\.(mp3|m4a|wav|ogg|aac|flac|opus|webm|mp4|m4v|mov|ogv)$/i, '')
    .trim();
}

export const stripMediaExtension = stripAudioExtension;

export function createLocalMediaEpisode(
  file: { name: string; type?: string; size?: number },
  objectUrl: string,
  index: number,
): PodcastEpisode {
  const isVideo = isVideoFileNameOrMime(file.name, file.type);
  const baseName = stripMediaExtension(file.name) || 'Archivo sin título';
  const parts = baseName.split(/\s+[-–—]\s+/);
  const title = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : baseName;
  const showName = parts.length >= 2 ? parts[0].trim() : isVideo ? 'Video MP4' : 'Archivo Local';

  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    code: assignJukeboxCode(index),
    title: title || baseName,
    showName,
    host: 'Radio Westhill',
    description: isVideo
      ? 'Archivo de video MP4 cargado en la rockola para reproducción visual y sonora.'
      : 'Archivo de audio local cargado en la rockola.',
    durationSec: 180,
    category: isVideo ? 'Video MP4' : 'Audio Local',
    source: 'demo',
    artworkTheme: isVideo ? 'orbital' : 'vinilo',
    mediaType: isVideo ? 'video' : 'audio',
    localMediaUrl: objectUrl,
    isLocalUpload: true,
    mimeType: file.type || (isVideo ? 'video/mp4' : undefined),
    fileSizeBytes: file.size,
  };
}

export function mapDriveFileToEpisode(
  file: DriveApiFile,
  index: number,
  manifestByFileId?: Record<string, DriveManifestItem>,
  parentFolderName?: string,
): PodcastEpisode {
  const effectiveDriveId = file.resolvedDriveFileId || file.shortcutDetails?.targetId || file.id;
  const effectiveMime = file.shortcutDetails?.targetMimeType || file.mimeType;
  const meta = manifestByFileId?.[effectiveDriveId] ?? manifestByFileId?.[file.id];
  const baseName = stripMediaExtension(file.name);
  const parts = baseName.split(/\s+[-–—]\s+/);
  const inferredFolderGroup = inferPodcastGroupFromFolderName(parentFolderName);
  const inferredShow =
    parts.length >= 2 ? parts[0].trim() : inferredFolderGroup || LOCKED_DRIVE_FOLDER_NAME;
  const inferredTitle = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : baseName;
  const isVideo =
    meta?.mediaType === 'video' || isVideoFileNameOrMime(file.name, effectiveMime || meta?.mimeType);

  return {
    id: `drive-${effectiveDriveId}`,
    code: meta?.code?.trim().toUpperCase() || assignJukeboxCode(index),
    title: meta?.title?.trim() || inferredTitle || 'Episodio sin título',
    showName: meta?.showName?.trim() || inferredShow,
    host: meta?.host?.trim() || LOCKED_DRIVE_FOLDER_NAME,
    description:
      meta?.description?.trim() ||
      file.description?.trim() ||
      `${isVideo ? 'Video MP4' : 'Episodio'} reproducido desde la carpeta exclusiva ${LOCKED_DRIVE_FOLDER_NAME} en Google Drive.`,
    durationSec: typeof meta?.durationSec === 'number' && meta.durationSec > 0 ? meta.durationSec : 180,
    category: meta?.category?.trim() || (isVideo ? 'Drive Video MP4' : 'Drive Podcast'),
    source: 'drive',
    artworkTheme: 'drive',
    mediaType: isVideo ? 'video' : 'audio',
    driveFileId: effectiveDriveId,
    driveWebViewLink:
      file.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(effectiveDriveId)}/view`,
    driveWebContentLink: file.webContentLink,
    mimeType: effectiveMime || meta?.mimeType || (isVideo ? 'video/mp4' : undefined),
    fileSizeBytes: file.size ? Number(file.size) : undefined,
    createdAt: file.createdTime,
  };
}

export function clampKnobValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function valueToKnobAngle(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  const clamped = clampKnobValue(value, min, max);
  const ratio = (clamped - min) / (max - min);
  return -135 + ratio * 270;
}

export function findEpisodeByCodeOrDriveId(
  episodes: PodcastEpisode[],
  params: { podcastCode?: string; driveId?: string },
): PodcastEpisode | undefined {
  if (params.driveId) {
    const byDrive = episodes.find((ep) => ep.driveFileId === params.driveId);
    if (byDrive) return byDrive;
  }
  if (params.podcastCode) {
    const target = params.podcastCode.toUpperCase();
    return episodes.find((ep) => ep.code.toUpperCase() === target);
  }
  return undefined;
}

export function calculateVuLevels(
  analyserData: Uint8Array | null,
  isPlaying: boolean,
  tick: number,
  volume: number,
): { left: number; right: number } {
  if (!isPlaying || volume <= 0) {
    return { left: 4, right: 4 };
  }
  const volFactor = clampKnobValue(volume, 0, 100) / 100;

  if (analyserData && analyserData.length >= 8) {
    let leftSum = 0;
    let rightSum = 0;
    const half = Math.floor(analyserData.length / 2);
    for (let i = 0; i < half; i++) {
      leftSum += analyserData[i];
    }
    for (let i = half; i < analyserData.length; i++) {
      rightSum += analyserData[i];
    }
    const leftAvg = leftSum / Math.max(1, half);
    const rightAvg = rightSum / Math.max(1, analyserData.length - half);
    if (leftAvg > 1 || rightAvg > 1) {
      return {
        left: clampKnobValue(Math.round((leftAvg / 255) * 100 * (0.5 + 0.5 * volFactor)), 8, 98),
        right: clampKnobValue(Math.round((rightAvg / 255) * 100 * (0.5 + 0.5 * volFactor)), 8, 98),
      };
    }
  }

  // Smooth deterministic rhythmic fallback when audio element is CORS-isolated
  const leftWave = 48 + Math.sin(tick * 0.27) * 24 + Math.cos(tick * 0.61) * 12;
  const rightWave = 46 + Math.cos(tick * 0.31) * 23 + Math.sin(tick * 0.53) * 13;
  return {
    left: clampKnobValue(Math.round(leftWave * (0.4 + 0.6 * volFactor)), 10, 96),
    right: clampKnobValue(Math.round(rightWave * (0.4 + 0.6 * volFactor)), 10, 96),
  };
}

export type JukeboxCameraPreset = 'cabina' | 'vinilo' | 'aguja';

export const CAMERA_PRESET_TARGETS: Record<
  JukeboxCameraPreset,
  { pos: [number, number, number]; target: [number, number, number]; label: string }
> = {
  cabina: {
    pos: [0, 2.45, 5.75],
    target: [0, 1.05, -0.2],
    label: 'Vista Cabina',
  },
  vinilo: {
    pos: [-0.22, 1.95, 1.95],
    target: [-0.22, 0.38, 0.22],
    label: 'Disco 3D',
  },
  aguja: {
    pos: [2.05, 1.35, 2.25],
    target: [0.55, 0.35, 0.2],
    label: 'Brazo y Aguja',
  },
};

export function computeTonearmAngles(
  isPlaying: boolean,
  progressRatio: number,
): { yaw: number; pitch: number } {
  if (!isPlaying) {
    return { yaw: -0.04, pitch: 0.14 }; // lifted and parked on rest cradle
  }
  const clampedProgress = clampKnobValue(progressRatio, 0, 1);
  // Sweeps inward from outer rim (~0.34 rad) to inner runout groove (~0.64 rad)
  return {
    yaw: 0.34 + clampedProgress * 0.3,
    pitch: -0.025, // lowered onto vinyl surface
  };
}

export function computeVinylAngularVelocity(
  isPlaying: boolean,
  playbackSpeed: PlaybackSpeed,
): number {
  if (!isPlaying) return 0;
  // Base visual 33 RPM cadence scaled by tape/motor speed
  return 1.65 * playbackSpeed;
}

export const MAGAZINE_DISC_COUNT = 16;

export type DiscTransferPhase = 'idle' | 'reaching' | 'carrying' | 'lowering';

export interface DiscPose3D {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

export interface ChangerTransferPose {
  phase: DiscTransferPhase;
  armAngleY: number;
  armReach: number;
  clawY: number;
  discPos: { x: number; y: number; z: number };
  discRot: { x: number; y: number; z: number };
  platterDiscVisible: boolean;
}

export const CHANGER_ANCHOR_POS = { x: -0.22, y: 0.31, z: -0.46 } as const;
export const PLATTER_REST_POS = { x: -0.22, y: 0.408, z: 0.22 } as const;

export function computeMagazineDiscSlotPose(
  index: number,
  totalSlots: number = MAGAZINE_DISC_COUNT,
): DiscPose3D {
  const safeTotal = Math.max(1, totalSlots);
  const clampedIdx = clampKnobValue(index, 0, safeTotal - 1);
  const centered = clampedIdx - (safeTotal - 1) / 2;
  const x = centered * 0.155;
  // Gentle curved Wurlitzer rack arc in z
  const z = -0.96 - Math.abs(centered) * 0.012;
  return {
    x,
    y: 0.62,
    z,
    rotX: 0.07,
    rotY: -0.44 + (clampedIdx / Math.max(1, safeTotal - 1)) * 0.14,
    rotZ: Math.PI / 2,
  };
}

function smoothstep01(value: number): number {
  const t = clampKnobValue(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function computeChangerTransferPose(
  progress: number,
  slotPose: DiscPose3D,
  platterPos: { x: number; y: number; z: number } = PLATTER_REST_POS,
  anchorPos: { x: number; y: number; z: number } = CHANGER_ANCHOR_POS,
): ChangerTransferPose {
  const t = clampKnobValue(progress, 0, 1);

  const slotDx = slotPose.x - anchorPos.x;
  const slotDz = slotPose.z - anchorPos.z;
  const slotAngle = Math.atan2(slotDx, slotDz);
  const slotDist = Math.hypot(slotDx, slotDz);

  const platDx = platterPos.x - anchorPos.x;
  const platDz = platterPos.z - anchorPos.z;
  const platAngle = Math.atan2(platDx, platDz);

  if (t <= 0 || t >= 1) {
    return {
      phase: 'idle',
      armAngleY: Math.PI,
      armReach: 0.26,
      clawY: 0.2,
      discPos: { x: platterPos.x, y: platterPos.y, z: platterPos.z },
      discRot: { x: 0, y: 0, z: 0 },
      platterDiscVisible: true,
    };
  }

  // Phase 1: Mechanical arm pivots back and extends to grab the clicked magazine disc
  if (t < 0.34) {
    const u = smoothstep01(t / 0.34);
    const armAngleY = lerpNum(Math.PI, slotAngle, u);
    const armReach = lerpNum(0.26, Math.max(0.32, slotDist - 0.12), u);
    const clawY = lerpNum(0.2, slotPose.y - anchorPos.y + 0.04, u);
    return {
      phase: 'reaching',
      armAngleY,
      armReach,
      clawY,
      discPos: { x: slotPose.x, y: slotPose.y, z: slotPose.z },
      discRot: { x: slotPose.rotX, y: slotPose.rotY, z: slotPose.rotZ },
      platterDiscVisible: false,
    };
  }

  // Phase 2: Arm lifts the disc out of the magazine and arcs it horizontally over the platter
  if (t < 0.76) {
    const u = smoothstep01((t - 0.34) / 0.42);
    const arcLift = Math.sin(u * Math.PI) * 0.44;
    const dx = lerpNum(slotPose.x, platterPos.x, u);
    const dy = lerpNum(slotPose.y + 0.08, platterPos.y + 0.22, u) + arcLift;
    const dz = lerpNum(slotPose.z, platterPos.z, u);

    const armDx = dx - anchorPos.x;
    const armDz = dz - anchorPos.z;
    // Sweep smoothly via the right/rear arc so arm angle doesn't snap across +/-PI
    const armAngleY = Math.atan2(armDx, armDz);
    const armReach = Math.max(0.3, Math.hypot(armDx, armDz) * 0.88);
    const clawY = Math.max(0.18, dy - anchorPos.y);

    return {
      phase: 'carrying',
      armAngleY,
      armReach,
      clawY,
      discPos: { x: dx, y: dy, z: dz },
      discRot: {
        x: lerpNum(slotPose.rotX, 0, u),
        y: lerpNum(slotPose.rotY, 0, u),
        z: lerpNum(slotPose.rotZ, 0, u),
      },
      platterDiscVisible: false,
    };
  }

  // Phase 3: Lower disc onto spindle (0.76..0.90), then retract changer arm cleanly (0.90..1.0)
  const lowerU = smoothstep01((t - 0.76) / 0.14);
  const retractU = smoothstep01((t - 0.9) / 0.1);
  const discSettled = t >= 0.9;
  const discY = lerpNum(platterPos.y + 0.22, platterPos.y, lowerU);

  return {
    phase: 'lowering',
    armAngleY: lerpNum(platAngle, Math.PI, retractU),
    armReach: lerpNum(Math.hypot(platDx, platDz) * 0.88, 0.26, retractU),
    clawY: lerpNum(discY - anchorPos.y, 0.2, retractU),
    discPos: { x: platterPos.x, y: discY, z: platterPos.z },
    discRot: { x: 0, y: 0, z: 0 },
    platterDiscVisible: discSettled,
  };
}

export interface CameraPose3D {
  pos: [number, number, number];
  target: [number, number, number];
}

export function computeDiscFocusCameraPose(
  progress: number,
  slotPose: DiscPose3D,
  platterPos: { x: number; y: number; z: number } = PLATTER_REST_POS,
): CameraPose3D {
  const t = clampKnobValue(progress, 0, 1);
  const closeup = CAMERA_PRESET_TARGETS.vinilo;

  if (t < 0.42) {
    const u = smoothstep01(t / 0.42);
    return {
      pos: [
        lerpNum(slotPose.x * 0.42, -0.1, u),
        lerpNum(2.25, 2.12, u),
        lerpNum(3.25, 2.55, u),
      ],
      target: [
        lerpNum(slotPose.x * 0.72, (slotPose.x + platterPos.x) * 0.5, u),
        lerpNum(slotPose.y + 0.08, platterPos.y + 0.25, u),
        lerpNum(slotPose.z * 0.85, (slotPose.z + platterPos.z) * 0.5, u),
      ],
    };
  }

  const u = smoothstep01((t - 0.42) / 0.58);
  const midPos: [number, number, number] = [-0.1, 2.12, 2.55];
  const midTarget: [number, number, number] = [
    (slotPose.x + platterPos.x) * 0.5,
    platterPos.y + 0.25,
    (slotPose.z + platterPos.z) * 0.5,
  ];

  return {
    pos: [
      lerpNum(midPos[0], closeup.pos[0], u),
      lerpNum(midPos[1], closeup.pos[1], u),
      lerpNum(midPos[2], closeup.pos[2], u),
    ],
    target: [
      lerpNum(midTarget[0], closeup.target[0], u),
      lerpNum(midTarget[1], closeup.target[1], u),
      lerpNum(midTarget[2], closeup.target[2], u),
    ],
  };
}
