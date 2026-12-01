export const COMMENT_LIMITS = {
  authorNameMin: 1,
  authorNameMax: 50,
  messageMin: 1,
  messageMax: 500,
  episodeCodeMax: 16,
  episodeTitleMax: 120,
  queryLimit: 60,
} as const;

export interface ListenerCommentRecord {
  id: string;
  authorName: string;
  message: string;
  episodeCode?: string;
  episodeTitle?: string;
  createdAtMs: number;
}

export interface NormalizedCommentPayload {
  authorName: string;
  message: string;
  episodeCode?: string;
  episodeTitle?: string;
}

export type CommentValidationResult =
  | { ok: true; data: NormalizedCommentPayload }
  | { ok: false; error: string };

export function validateAndNormalizeCommentInput(
  rawAuthorName: string,
  rawMessage: string,
  context?: { episodeCode?: string | null; episodeTitle?: string | null },
): CommentValidationResult {
  const authorName = rawAuthorName.replace(/\s+/g, ' ').trim();
  const message = rawMessage.replace(/\r\n/g, '\n').trim();

  if (authorName.length < COMMENT_LIMITS.authorNameMin) {
    return {
      ok: false,
      error: 'Escribe tu nombre para publicar el comentario.',
    };
  }
  if (authorName.length > COMMENT_LIMITS.authorNameMax) {
    return {
      ok: false,
      error: `El nombre no puede superar ${COMMENT_LIMITS.authorNameMax} caracteres.`,
    };
  }
  if (message.length < COMMENT_LIMITS.messageMin) {
    return {
      ok: false,
      error: 'Escribe un comentario antes de enviarlo.',
    };
  }
  if (message.length > COMMENT_LIMITS.messageMax) {
    return {
      ok: false,
      error: `El comentario no puede superar ${COMMENT_LIMITS.messageMax} caracteres.`,
    };
  }

  const episodeCode = (context?.episodeCode ?? '')
    .trim()
    .slice(0, COMMENT_LIMITS.episodeCodeMax);
  const episodeTitle = (context?.episodeTitle ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, COMMENT_LIMITS.episodeTitleMax);

  const data: NormalizedCommentPayload = {
    authorName,
    message,
    ...(episodeCode ? { episodeCode } : {}),
    ...(episodeTitle ? { episodeTitle } : {}),
  };

  return { ok: true, data };
}

export function getAuthorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function formatRelativeCommentTime(createdAtMs: number, nowMs: number = Date.now()): string {
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) {
    return 'Ahora';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - createdAtMs) / 1000));
  if (diffSec < 45) return 'Ahora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Ayer';
  if (diffDays < 7) return `Hace ${diffDays} días`;

  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(createdAtMs));
}
