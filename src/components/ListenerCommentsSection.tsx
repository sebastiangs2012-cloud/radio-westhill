import { useEffect, useState, type FormEvent } from 'react';
import { MessageSquare, Radio, Send, Trash2, User } from 'lucide-react';
import {
  COMMENT_LIMITS,
  formatRelativeCommentTime,
  getAuthorInitials,
  validateAndNormalizeCommentInput,
  type ListenerCommentRecord,
} from '../utils/commentsLogic';

interface ListenerCommentsSectionProps {
  comments: ListenerCommentRecord[];
  isLoading: boolean;
  loadError: string | null;
  activeContextCode?: string | null;
  activeContextTitle?: string | null;
  isOwnerConnected: boolean;
  onSubmitComment: (payload: {
    authorName: string;
    message: string;
    episodeCode?: string;
    episodeTitle?: string;
  }) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
}

const AUTHOR_NAME_STORAGE_KEY = 'radiowesthill_listener_name_v1';

export function ListenerCommentsSection({
  comments,
  isLoading,
  loadError,
  activeContextCode,
  activeContextTitle,
  isOwnerConnected,
  onSubmitComment,
  onDeleteComment,
}: ListenerCommentsSectionProps) {
  const [authorName, setAuthorName] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem(AUTHOR_NAME_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const validation = validateAndNormalizeCommentInput(authorName, message, {
      episodeCode: activeContextCode,
      episodeTitle: activeContextTitle,
    });

    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmitComment(validation.data);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(AUTHOR_NAME_STORAGE_KEY, validation.data.authorName);
        } catch {
          // Ignore storage quota errors
        }
      }
      setMessage('');
      setFormSuccess('¡Gracias! Tu comentario ya aparece en el muro de Radio Westhill.');
    } catch {
      setFormError('No se pudo publicar tu comentario. Inténtalo nuevamente en unos segundos.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    setFormError(null);
    setDeletingId(commentId);
    try {
      await onDeleteComment(commentId);
    } catch {
      setFormError('No se pudo eliminar el comentario. Verifica tu sesión de propietario.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      id="listener-comments"
      aria-label="Comentarios de escuchas"
      className="rounded-[24px] border border-white/12 bg-[#110D16] p-5 sm:p-6 shadow-[0_12px_36px_rgba(0,0,0,0.38)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4 mb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#FF9E2C]/45 bg-[#25170B] text-[#FF9E2C]">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-wide text-[#F5EFE6]">
              Comentarios de Escuchas
            </h2>
            <p className="text-xs sm:text-sm text-[#BFB5C4]">
              Deja tu saludo, opinión o petición solo con tu nombre, sin iniciar sesión.
            </p>
          </div>
        </div>

        <span
          data-testid="comments-count-badge"
          className="inline-flex items-center gap-2 rounded-lg border border-[#2CE6C8]/35 bg-[#0C211F] px-3 py-1.5 font-mono text-xs font-semibold tabular-nums text-[#2CE6C8]"
        >
          {comments.length} {comments.length === 1 ? 'comentario' : 'comentarios'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Guest Comment Composer */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#17121E] p-4 sm:p-5 space-y-4"
        >
          {activeContextTitle && (
            <div className="flex items-center gap-2 rounded-lg border border-[#FF9E2C]/30 bg-[#23180C] px-3 py-2 text-xs text-[#F5EFE6]">
              <Radio className="h-3.5 w-3.5 shrink-0 text-[#FF9E2C]" />
              <span className="truncate">
                Sonando:{' '}
                <strong className="text-[#FF9E2C]">
                  {activeContextCode ? `${activeContextCode} · ` : ''}
                </strong>
                {activeContextTitle}
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="listener-comment-name"
              className="block text-xs font-semibold uppercase tracking-wider text-[#BFB5C4] mb-1.5"
            >
              Tu nombre
            </label>
            <div className="relative">
              <User
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9E93A6]"
              />
              <input
                id="listener-comment-name"
                type="text"
                value={authorName}
                onChange={(e) => {
                  setAuthorName(e.target.value);
                  if (formError) setFormError(null);
                  if (formSuccess) setFormSuccess(null);
                }}
                maxLength={COMMENT_LIMITS.authorNameMax}
                placeholder="Ej. Sofía Ramírez"
                autoComplete="nickname"
                className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#0D0A12] pl-9 pr-3 py-2 text-sm text-[#F5EFE6] placeholder:text-[#7D7286] focus:border-[#FF9E2C] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="listener-comment-message"
                className="block text-xs font-semibold uppercase tracking-wider text-[#BFB5C4]"
              >
                Tu comentario
              </label>
              <span className="font-mono text-[11px] tabular-nums text-[#8F8499]">
                {message.length}/{COMMENT_LIMITS.messageMax}
              </span>
            </div>
            <textarea
              id="listener-comment-message"
              rows={3}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (formError) setFormError(null);
                if (formSuccess) setFormSuccess(null);
              }}
              maxLength={COMMENT_LIMITS.messageMax}
              placeholder="Escribe tu saludo para Radio Westhill, qué te pareció el episodio o pide una canción..."
              className="w-full resize-y rounded-xl border border-white/15 bg-[#0D0A12] px-3 py-2.5 text-sm text-[#F5EFE6] placeholder:text-[#7D7286] focus:border-[#FF9E2C] focus:outline-none"
            />
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-[#EF4444]/40 bg-[#2A1116] px-3 py-2 text-xs text-[#FCA5A5]"
            >
              {formError}
            </p>
          )}

          {formSuccess && (
            <p
              role="status"
              className="rounded-xl border border-[#2CE6C8]/35 bg-[#0D2320] px-3 py-2 text-xs text-[#9AD8CE]"
            >
              {formSuccess}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF9E2C] px-4 py-2.5 text-sm font-bold text-[#170F05] hover:bg-[#FFB257] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <Send className="h-4 w-4 shrink-0" />
            <span>{isSubmitting ? 'Publicando...' : 'Publicar comentario'}</span>
          </button>
        </form>

        {/* Live Comments Feed */}
        <div className="lg:col-span-7">
          {loadError ? (
            <div
              role="alert"
              className="rounded-2xl border border-[#EF4444]/35 bg-[#241116] p-4 text-sm text-[#FCA5A5]"
            >
              {loadError}
            </div>
          ) : isLoading ? (
            <div className="space-y-3" aria-busy="true">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-24 animate-pulse rounded-2xl border border-white/8 bg-[#17121E]/75"
                />
              ))}
            </div>
          ) : comments.length === 0 ? (
            <div className="flex min-h-[210px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#15101B] p-6 text-center">
              <MessageSquare className="h-7 w-7 text-[#FF9E2C]/80 mb-2" />
              <p className="text-sm font-semibold text-[#F5EFE6]">
                Aún no hay comentarios en el muro
              </p>
              <p className="mt-1 max-w-md text-xs text-[#9E93A6]">
                Sé el primero en dejar tu nombre y un mensaje para los locutores y la comunidad de
                Radio Westhill.
              </p>
            </div>
          ) : (
            <ul
              data-testid="listener-comments-list"
              className="max-h-[420px] space-y-3 overflow-y-auto pr-1"
            >
              {comments.map((item) => (
                <li
                  key={item.id}
                  className="rounded-2xl border border-white/10 bg-[#17121E] p-4 transition-colors hover:border-white/20"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#FF9E2C]/40 bg-[#25170B] font-mono text-xs font-bold text-[#FF9E2C]"
                      >
                        {getAuthorInitials(item.authorName)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[#F5EFE6]">
                            {item.authorName}
                          </span>
                          <span className="font-mono text-[11px] text-[#8F8499]">
                            {formatRelativeCommentTime(item.createdAtMs, nowMs)}
                          </span>
                        </div>
                        {(item.episodeCode || item.episodeTitle) && (
                          <p className="mt-0.5 truncate text-[11px] text-[#2CE6C8]">
                            {item.episodeCode ? `${item.episodeCode} · ` : ''}
                            {item.episodeTitle ?? ''}
                          </p>
                        )}
                      </div>
                    </div>

                    {isOwnerConnected && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        disabled={deletingId === item.id}
                        aria-label={`Eliminar comentario de ${item.authorName}`}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#110D16] text-[#9E93A6] hover:border-[#EF4444]/50 hover:text-[#FCA5A5] transition-colors disabled:opacity-45"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <p className="mt-2.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#E5DCE9]">
                    {item.message}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
