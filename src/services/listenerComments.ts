import { getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  COMMENT_LIMITS,
  type ListenerCommentRecord,
  type NormalizedCommentPayload,
} from '../utils/commentsLogic';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

const COMMENTS_COLLECTION = 'listener_comments';

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function subscribeListenerComments(
  onComments: (comments: ListenerCommentRecord[]) => void,
  onError: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, COMMENTS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(COMMENT_LIMITS.queryLimit),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const records: ListenerCommentRecord[] = snapshot.docs.map((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        const ts = raw.createdAt;
        let createdAtMs = Date.now();
        if (ts instanceof Timestamp) {
          createdAtMs = ts.toMillis();
        } else if (ts && typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
          createdAtMs = (ts as { toMillis: () => number }).toMillis();
        }
        return {
          id: docSnap.id,
          authorName: typeof raw.authorName === 'string' ? raw.authorName : 'Oyente',
          message: typeof raw.message === 'string' ? raw.message : '',
          episodeCode: typeof raw.episodeCode === 'string' ? raw.episodeCode : undefined,
          episodeTitle: typeof raw.episodeTitle === 'string' ? raw.episodeTitle : undefined,
          createdAtMs,
        };
      });
      onComments(records);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COMMENTS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function postListenerComment(payload: NormalizedCommentPayload): Promise<void> {
  try {
    await addDoc(collection(db, COMMENTS_COLLECTION), {
      authorName: payload.authorName,
      message: payload.message,
      ...(payload.episodeCode ? { episodeCode: payload.episodeCode } : {}),
      ...(payload.episodeTitle ? { episodeTitle: payload.episodeTitle } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, COMMENTS_COLLECTION);
  }
}

export async function deleteListenerComment(commentId: string): Promise<void> {
  const docPath = `${COMMENTS_COLLECTION}/${commentId}`;
  try {
    await deleteDoc(doc(db, COMMENTS_COLLECTION, commentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export interface SharedLiveStationStatus {
  isLive: boolean;
  streamUrl: string;
  showTitle: string;
  hostName: string;
}

const RADIO_STATUS_DOC_PATH = 'radio_status/live';

export function subscribeLiveStationStatus(
  onStatus: (status: SharedLiveStationStatus | null) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    doc(db, 'radio_status', 'live'),
    (snapshot) => {
      if (!snapshot.exists()) {
        onStatus(null);
        return;
      }
      const raw = snapshot.data() as Record<string, unknown>;
      onStatus({
        isLive: Boolean(raw.isLive),
        streamUrl: typeof raw.streamUrl === 'string' ? raw.streamUrl : '',
        showTitle:
          typeof raw.showTitle === 'string' && raw.showTitle.trim()
            ? raw.showTitle
            : 'Radio Westhill en Vivo',
        hostName:
          typeof raw.hostName === 'string' && raw.hostName.trim()
            ? raw.hostName
            : 'Cabina Central',
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, RADIO_STATUS_DOC_PATH);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function publishLiveStationStatus(payload: SharedLiveStationStatus): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, 'radio_status', 'live'), {
      isLive: Boolean(payload.isLive),
      streamUrl: payload.streamUrl.trim().slice(0, 300),
      showTitle: (payload.showTitle.trim() || 'Radio Westhill en Vivo').slice(0, 80),
      hostName: (payload.hostName.trim() || 'Cabina Central').slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, RADIO_STATUS_DOC_PATH);
  }
}

