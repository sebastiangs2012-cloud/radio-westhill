import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ArrowRight, Download, Printer, X } from 'lucide-react';
import {
  buildPodcastQrUrl,
  findEpisodeByCodeOrDriveId,
  type PodcastEpisode,
} from '../utils/jukeboxLogic';
import { buildLiveRadioQrUrl } from '../utils/radioLogic';

interface QrDirectoryModalProps {
  open: boolean;
  episodes: PodcastEpisode[];
  liveRadioInfo?: {
    showTitle: string;
    hostName: string;
    streamUrl?: string | null;
  };
  onClose: () => void;
  onJumpToEpisode: (episode: PodcastEpisode) => void;
  onJumpToLiveRadio?: () => void;
}

export function QrDirectoryModal({
  open,
  episodes,
  liveRadioInfo,
  onClose,
  onJumpToEpisode,
  onJumpToLiveRadio,
}: QrDirectoryModalProps) {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [liveQrSrc, setLiveQrSrc] = useState<string>('');
  const [codeInput, setCodeInput] = useState('');
  const [lookupError, setLookupError] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://neonvox.app';

    Promise.all([
      QRCode.toDataURL(
        buildLiveRadioQrUrl(origin, {
          streamUrl: liveRadioInfo?.streamUrl,
          showTitle: liveRadioInfo?.showTitle,
          hostName: liveRadioInfo?.hostName,
        }),
        {
          width: 180,
          margin: 1,
          color: { dark: '#0B090C', light: '#F5EFE6' },
        },
      ),
      ...episodes.slice(0, 16).map(async (ep) => {
        const url = buildPodcastQrUrl(ep, origin, 'jukebox');
        const dataUrl = await QRCode.toDataURL(url, {
          width: 180,
          margin: 1,
          color: { dark: '#0B090C', light: '#F5EFE6' },
        });
        return [ep.id, dataUrl] as const;
      }),
    ])
      .then(([liveUrl, ...entries]) => {
        if (!cancelled) {
          setLiveQrSrc(liveUrl as string);
          setQrMap(Object.fromEntries(entries as Array<readonly [string, string]>));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [open, episodes, liveRadioInfo]);

  if (!open) return null;

  const handleCodeJump = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = codeInput.trim().toUpperCase();
    if (!cleaned) {
      setLookupError('Ingresa un código como 801-1 o 802-2.');
      return;
    }
    const found = findEpisodeByCodeOrDriveId(episodes, { podcastCode: cleaned });
    if (!found) {
      setLookupError(`No existe ningún episodio con el código "${cleaned}".`);
      return;
    }
    setLookupError('');
    setCodeInput('');
    onJumpToEpisode(found);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-directory-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-3xl border border-white/15 bg-[#141019] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 p-6">
          <div>
            <h2 id="qr-directory-title" className="font-display text-2xl font-extrabold text-[#F5EFE6]">
              Directorio de Códigos QR
            </h2>
            <p className="mt-1 text-sm text-[#BFB5C4]">
              Escanea o descarga tarjetas QR para acceder directamente a cada episodio desde cualquier dispositivo.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#1D1723] px-3.5 py-2 text-xs font-semibold text-[#F5EFE6] hover:border-[#FF9E2C] transition-colors whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              <span>Imprimir tarjetas</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar directorio QR"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-[#A398AA] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Direct Code Lookup Bar */}
        <form
          onSubmit={handleCodeJump}
          className="flex flex-col gap-2 border-b border-white/10 bg-[#0E0B11] px-6 py-4 sm:flex-row sm:items-center"
        >
          <label htmlFor="qr-code-jump" className="text-xs font-medium text-[#BFB5C4] whitespace-nowrap">
            Abrir episodio por código:
          </label>
          <div className="flex flex-1 items-center gap-2">
            <input
              id="qr-code-jump"
              type="text"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
                if (lookupError) setLookupError('');
              }}
              placeholder="Ej. 801-2, 804-1..."
              className="min-h-[44px] w-full sm:max-w-[200px] rounded-xl border border-white/15 bg-[#17121C] px-3.5 font-mono text-sm uppercase text-[#F5EFE6] placeholder:normal-case placeholder:text-[#7E7387]"
            />
            <button
              type="submit"
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#FF9E2C] px-4 py-2 text-xs font-semibold text-[#170F05] hover:bg-[#FFB257] transition-colors whitespace-nowrap"
            >
              <span>Cargar</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          {lookupError && <p className="text-xs text-[#FF2E7E]">{lookupError}</p>}
        </form>

        {/* QR Grid */}
        <div className="overflow-y-auto p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Live Radio QR Card */}
            <div className="flex items-center gap-3.5 rounded-2xl border border-[#FF2E7E]/45 bg-[#1B0F18] p-3.5">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#F5EFE6] p-1.5">
                {liveQrSrc ? (
                  <img src={liveQrSrc} alt="QR Radio En Vivo" className="h-full w-full block" />
                ) : (
                  <div className="h-full w-full bg-[#1B1620]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-xs font-semibold text-[#FF2E7E]">
                  EN VIVO · Radio Directa
                </div>
                <h3 className="mt-0.5 truncate text-sm font-semibold text-[#F5EFE6]">
                  Transmisión de Estudio
                </h3>
                <p className="truncate text-xs text-[#9E93A6]">Sintonización inmediata</p>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToLiveRadio?.();
                      onClose();
                    }}
                    className="min-h-[34px] rounded-lg bg-[#FF2E7E] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#FF4F92] transition-colors"
                  >
                    Sintonizar
                  </button>
                  {liveQrSrc && (
                    <a
                      href={liveQrSrc}
                      download="neonvox-qr-radio-envivo.png"
                      aria-label="Descargar QR Radio En Vivo"
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-white/12 text-[#BFB5C4] hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {episodes.length === 0 ? (
              <div className="sm:col-span-1 lg:col-span-2 flex flex-col justify-center rounded-2xl border border-dashed border-white/12 bg-[#0D0A10] p-5 text-left">
                <p className="text-sm font-semibold text-[#F5EFE6]">
                  Aún no hay episodios cargados en la rockola
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#9E93A6]">
                  Conecta tu carpeta PODCAST 2026 en Google Drive o carga archivos MP4 / audio locales para generar automáticamente sus códigos QR (801-1 a 804-4).
                </p>
              </div>
            ) : (
              episodes.slice(0, 16).map((ep) => {
                const qrSrc = qrMap[ep.id];
                return (
                  <div
                    key={ep.id}
                    className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-[#0D0A10] p-3.5"
                  >
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#F5EFE6] p-1.5">
                      {qrSrc ? (
                        <img
                          src={qrSrc}
                          alt={`QR ${ep.code}`}
                          className="h-full w-full block"
                        />
                      ) : (
                        <div className="h-full w-full bg-[#1B1620]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-xs font-semibold text-[#FF9E2C]">
                        {ep.code} · {ep.source === 'drive' ? 'Drive' : 'Local'}
                      </div>
                      <h3 className="mt-0.5 truncate text-sm font-semibold text-[#F5EFE6]">
                        {ep.title}
                      </h3>
                      <p className="truncate text-xs text-[#9E93A6]">{ep.showName}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToEpisode(ep);
                            onClose();
                          }}
                          className="min-h-[34px] rounded-lg bg-[#1F1826] px-2.5 py-1 text-xs font-medium text-[#2CE6C8] hover:bg-[#2A2033] transition-colors"
                        >
                          Reproducir
                        </button>
                        {qrSrc && (
                          <a
                            href={qrSrc}
                            download={`neonvox-qr-${ep.code}.png`}
                            aria-label={`Descargar QR ${ep.code}`}
                            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-white/12 text-[#BFB5C4] hover:text-white"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
