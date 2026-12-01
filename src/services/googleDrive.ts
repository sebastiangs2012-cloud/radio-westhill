import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AUTHORIZED_DRIVE_OWNER_EMAIL,
  isAuthorizedDriveOwner,
  isLockedFolderMatch,
  isSupportedDriveMediaFile,
  LOCKED_DRIVE_FOLDER_NAME,
  mapDriveFileToEpisode,
  type DriveApiFile,
  type DriveManifestItem,
  type PodcastEpisode,
} from '../utils/jukeboxLogic';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
];

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ login_hint: AUTHORIZED_DRIVE_OWNER_EMAIL });

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface DriveFolder {
  id: string;
  name: string;
  modifiedTime?: string;
}

export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void,
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (!isAuthorizedDriveOwner(user.email)) {
        cachedAccessToken = null;
        void auth.signOut();
        onAuthFailure?.(null);
        return;
      }
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
};

export const signInWithGoogleDrive = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    if (!isAuthorizedDriveOwner(result.user.email)) {
      cachedAccessToken = null;
      await auth.signOut();
      throw new Error(
        `Acceso denegado: esta consola está bloqueada exclusivamente para la carpeta "${LOCKED_DRIVE_FOLDER_NAME}" del propietario autorizado.`,
      );
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google no entregó el token de acceso a Drive. Vuelve a iniciar sesión aceptando los permisos de Google Drive.',
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes o abre la app en una pestaña nueva.',
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Se cerró la ventana de acceso antes de completar la conexión con Google Drive.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
};

export const getDriveAccessToken = (): string | null => cachedAccessToken;

export const signOutDrive = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
};

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('La sesión del propietario expiró. Vuelve a validar el acceso.');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Error de Google Drive (${res.status}): ${errText || res.statusText}`);
  }
  return res;
}

export async function findLockedPodcastFolders(token: string): Promise<DriveFolder[]> {
  const fields = encodeURIComponent('files(id,name,modifiedTime)');
  const primaryQuery = encodeURIComponent(
    `mimeType = 'application/vnd.google-apps.folder' and name contains 'PODCAST' and trashed = false`,
  );
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${primaryQuery}&fields=${fields}&orderBy=modifiedTime desc&pageSize=50&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    token,
  );
  const data = (await res.json()) as { files?: DriveFolder[] };
  let matches = (data.files ?? []).filter((folder) => isLockedFolderMatch(folder.name));

  if (matches.length === 0) {
    const fallbackQuery = encodeURIComponent(
      `'root' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    );
    const fallbackRes = await driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${fallbackQuery}&fields=${fields}&orderBy=modifiedTime desc&pageSize=100`,
      token,
    );
    const fallbackData = (await fallbackRes.json()) as { files?: DriveFolder[] };
    matches = (fallbackData.files ?? []).filter((folder) => isLockedFolderMatch(folder.name));
  }

  return matches;
}

export async function findLockedPodcastFolder(token: string): Promise<DriveFolder | null> {
  const matches = await findLockedPodcastFolders(token);
  return matches[0] ?? null;
}

async function listAllChildrenInFolder(
  token: string,
  parentFolderId: string,
): Promise<DriveApiFile[]> {
  const collected: DriveApiFile[] = [];
  let pageToken: string | undefined;
  let pages = 0;

  const q = encodeURIComponent(`'${parentFolderId}' in parents and trashed = false`);
  const fields = encodeURIComponent(
    'nextPageToken,files(id,name,mimeType,size,webViewLink,webContentLink,createdTime,description,shortcutDetails(targetId,targetMimeType))',
  );

  do {
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=name&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true${pageParam}`,
      token,
    );
    const data = (await res.json()) as { files?: DriveApiFile[]; nextPageToken?: string };
    if (data.files && data.files.length > 0) {
      collected.push(...data.files);
    }
    pageToken = data.nextPageToken;
    pages += 1;
  } while (pageToken && pages < 3);

  return collected;
}

export async function loadDrivePodcastDatabase(token: string): Promise<{
  episodes: PodcastEpisode[];
  manifestFileId?: string;
  lockedFolder: DriveFolder | null;
}> {
  const lockedFolders = await findLockedPodcastFolders(token);
  if (lockedFolders.length === 0) {
    return {
      episodes: [],
      lockedFolder: null,
    };
  }

  const primaryFolder = lockedFolders[0];

  // 1. Check for optional jukebox-podcasts.json catalog manifest inside PODCAST 2026
  let manifestFileId: string | undefined;
  const manifestByFileId: Record<string, DriveManifestItem> = {};

  for (const folder of lockedFolders) {
    const manifestQuery = encodeURIComponent(
      `'${folder.id}' in parents and name = 'jukebox-podcasts.json' and trashed = false`,
    );
    const manifestListRes = await driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${manifestQuery}&fields=files(id,name)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`,
      token,
    );
    const manifestList = (await manifestListRes.json()) as { files?: Array<{ id: string }> };
    if (manifestList.files && manifestList.files.length > 0) {
      manifestFileId = manifestList.files[0].id;
      try {
        const jsonRes = await driveFetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(manifestFileId)}?alt=media`,
          token,
        );
        const parsed = (await jsonRes.json()) as
          | DriveManifestItem[]
          | { episodes?: DriveManifestItem[] };
        const items = Array.isArray(parsed) ? parsed : parsed.episodes || [];
        for (const item of items) {
          if (item.driveFileId) {
            manifestByFileId[item.driveFileId] = item;
          }
        }
      } catch {
        // Ignore malformed manifest and fall back to media file metadata
      }
      break;
    }
  }

  // 2. Recursively scan PODCAST 2026 (including duplicate folders & subfolders up to depth 3)
  const visitedFolderIds = new Set<string>();
  const folderQueue: Array<{ id: string; name: string; depth: number }> = lockedFolders.map(
    (folder) => ({ id: folder.id, name: folder.name, depth: 0 }),
  );
  const discoveredFiles: Array<{ file: DriveApiFile; parentName: string }> = [];

  while (folderQueue.length > 0 && visitedFolderIds.size < 50) {
    const batch = folderQueue.splice(0, 6);
    const batchResults = await Promise.all(
      batch.map(async (folder) => {
        if (visitedFolderIds.has(folder.id)) return null;
        visitedFolderIds.add(folder.id);
        const children = await listAllChildrenInFolder(token, folder.id);
        return { folder, children };
      }),
    );

    for (const entry of batchResults) {
      if (!entry) continue;
      for (const item of entry.children) {
        const isFolder = item.mimeType === 'application/vnd.google-apps.folder';
        const isShortcut = item.mimeType === 'application/vnd.google-apps.shortcut';

        if (isFolder) {
          if (entry.folder.depth < 3 && !visitedFolderIds.has(item.id)) {
            folderQueue.push({ id: item.id, name: item.name, depth: entry.folder.depth + 1 });
          }
          continue;
        }

        if (isShortcut && item.shortcutDetails?.targetId) {
          const targetMime = item.shortcutDetails.targetMimeType;
          if (targetMime === 'application/vnd.google-apps.folder') {
            if (entry.folder.depth < 3 && !visitedFolderIds.has(item.shortcutDetails.targetId)) {
              folderQueue.push({
                id: item.shortcutDetails.targetId,
                name: item.name,
                depth: entry.folder.depth + 1,
              });
            }
            continue;
          }
          if (isSupportedDriveMediaFile(item.name, targetMime)) {
            discoveredFiles.push({
              file: {
                ...item,
                resolvedDriveFileId: item.shortcutDetails.targetId,
                mimeType: targetMime || item.mimeType,
              },
              parentName: entry.folder.name,
            });
          }
          continue;
        }

        if (isSupportedDriveMediaFile(item.name, item.mimeType)) {
          discoveredFiles.push({ file: item, parentName: entry.folder.name });
        }
      }
    }
  }

  const seenDriveIds = new Set<string>();
  const uniqueFiles = discoveredFiles.filter(({ file }) => {
    const resolvedId = file.resolvedDriveFileId || file.id;
    if (seenDriveIds.has(resolvedId)) return false;
    seenDriveIds.add(resolvedId);
    return true;
  });

  const episodes = uniqueFiles.slice(0, 64).map(({ file, parentName }, idx) =>
    mapDriveFileToEpisode(file, idx, manifestByFileId, parentName),
  );

  return { episodes, manifestFileId, lockedFolder: primaryFolder };
}

export async function fetchDriveAudioBlobUrl(
  token: string,
  fileId: string,
  fallbackMimeType?: string,
): Promise<string> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    token,
  );
  const rawBlob = await res.blob();
  const resolvedBlob =
    (!rawBlob.type || rawBlob.type === 'application/octet-stream') && fallbackMimeType
      ? new Blob([rawBlob], { type: fallbackMimeType })
      : rawBlob;
  return URL.createObjectURL(resolvedBlob);
}

export async function createLockedPodcastFolder(token: string): Promise<DriveFolder> {
  const existing = await findLockedPodcastFolder(token);
  if (existing) return existing;

  const res = await driveFetch('https://www.googleapis.com/drive/v3/files', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: LOCKED_DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  return (await res.json()) as DriveFolder;
}

export async function saveDriveCatalogManifest(
  token: string,
  episodes: PodcastEpisode[],
  lockedFolderId: string,
  existingFileId?: string,
): Promise<{ id: string; name: string }> {
  if (!lockedFolderId) {
    throw new Error(`No se encontró la carpeta exclusiva "${LOCKED_DRIVE_FOLDER_NAME}".`);
  }

  const manifestPayload = {
    folder: LOCKED_DRIVE_FOLDER_NAME,
    updatedAt: new Date().toISOString(),
    episodes: episodes.map((ep) => ({
      driveFileId: ep.driveFileId,
      code: ep.code,
      title: ep.title,
      showName: ep.showName,
      host: ep.host,
      description: ep.description,
      durationSec: ep.durationSec,
      category: ep.category,
      mediaType: ep.mediaType,
      mimeType: ep.mimeType,
    })),
  };

  if (existingFileId) {
    const res = await driveFetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=media`,
      token,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(manifestPayload, null, 2),
      },
    );
    return (await res.json()) as { id: string; name: string };
  }

  const metadata: Record<string, unknown> = {
    name: 'jukebox-podcasts.json',
    mimeType: 'application/json',
    parents: [lockedFolderId],
  };

  const boundary = 'neonvox_drive_boundary_79';
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(manifestPayload, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    token,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  return (await res.json()) as { id: string; name: string };
}
