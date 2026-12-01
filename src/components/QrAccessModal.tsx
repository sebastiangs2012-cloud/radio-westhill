import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, Play, X } from 'lucide-react';
import {
  buildPodcastQrUrl,
  type PodcastEpisode,
  type QrTargetMode,
} from '../utils/jukeboxLogic';
import { buildLiveRadioQrUrl } from '../utils/radioLogic';

interface QrAccessModalProps {
  episode: PodcastEpisode | null;
  liveRadioInfo?: {
    showTitle: string;
    hostName: string;
    streamUrl?: string | null;
  } | null;
  onClose: () => void;
  onTestDeepLinkPlay: (episode: PodcastEpisode) => void;
  onTestLiveRadioPlay?: () => void;
}

export function QrAccessModal({
  episode,
  liveRadioInfo,
  onClose,
  onTestDeepLinkPlay,
  onTestLiveRadioPlay,
}: QrAccessModalProps) {
  const [mode, setMode] = useState<QrTargetMode>('jukebox');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const isLiveQr = Boolean(!episode && liveRadioInfo);
  const hasDriveLink = Boolean(episode?.driveFileId || episode?.driveWebViewLink);

  useEffect(() => {
    if (!episode) return;
    if (mode === 'drive' && !hasDriveLink) {
      setMode('jukebox');
    }
  }, [episode, hasDriveLink, mode]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://neonvox.app';

  const qrUrl = isLiveQr
    ? buildLiveRadioQrUrl(origin, {
        streamUrl: liveRadioInfo?.streamUrl,
        showTitle: liveRadioInfo?.showTitle,
        hostName: liveRadioInfo?.hostName,
      })
    : episode
      ? buildPodcastQrUrl(episode, origin, mode)
      : '';

  useEffect(() => {
    if (!qrUrl) return;
    let cancelled = false;
    QRCode.toDataURL(qrUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#0B090C',
        light: '#F5EFE6',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [qrUrl]);

  if (!episode && !liveRadioInfo) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
    >
      <div className="w-full max-w-lg rounded-3xl border border-[#2CE6C8]/35 bg-[#141019] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold text-[#2CE6C8]">
              {isLiveQr ? 'Acceso directo QR · Radio En Vivo' : `Acceso directo QR · Pista ${episode!.code}`}
            </p>
            <h2 id="qr-modal-title" className="mt-1 text-xl font-bold text-[#F5EFE6]">
              {isLiveQr ? liveRadioInfo!.showTitle : episode!.title}
            </h2>
            <p className="mt-0.5 text-sm text-[#BFB5C4]">
              {isLiveQr ? `Cabina: ${liveRadioInfo!.hostName}` : `${episode!.showName} · ${episode!.host}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de código QR"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 inline-flex items-center justify-center rounded-xl text-[#A398AA] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Toggle */}
        {!isLiveQr && (
          <div className="mt-5 flex items-center gap-1 rounded-xl border border-white/10 bg-[#0B090C] p-1">
            <button
              type="button"
              onClick={() => setMode('jukebox')}
              aria-pressed={mode === 'jukebox'}
              className={`flex-1 min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'jukebox'
                  ? 'bg-[#2CE6C8] text-[#051211]'
                  : 'text-[#BFB5C4] hover:text-white'
              }`}
            >
              Enlace a la Jukebox
            </button>
            <button
              type="button"
              onClick={() => setMode('drive')}
              disabled={!hasDriveLink}
              aria-pressed={mode === 'drive'}
              className={`flex-1 min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                mode === 'drive'
                  ? 'bg-[#FF9E2C] text-[#170F05]'
                  : 'text-[#BFB5C4] hover:text-white'
              }`}
            >
              Archivo en Google Drive
            </button>
          </div>
        )}

        {/* Scannable QR Preview */}
        <div className="mt-5 flex flex-col items-center rounded-2xl border border-white/10 bg-[#0B090C] p-5">
          {qrDataUrl ? (
            <div className="rounded-2xl border-4 border-[#FF2E7E]/50 bg-[#F5EFE6] p-3 shadow-[0_0_24px_rgba(255,46,126,0.2)]">
              <img
                src={qrDataUrl}
                alt={
                  isLiveQr
                    ? `Código QR para sintonizar radio en vivo: ${liveRadioInfo!.showTitle}`
                    : `Código QR para reproducir ${episode!.code}: ${episode!.title}`
                }
                className="h-52 w-52 block"
              />
            </div>
          ) : (
            <div className="flex h-56 w-56 items-center justify-center rounded-2xl border border-white/10 bg-[#141019] text-sm text-[#BFB5C4]">
              Generando QR...
            </div>
          )}

          <p className="mt-4 w-full truncate rounded-lg bg-[#15111A] px-3 py-2 text-center font-mono text-xs text-[#2CE6C8]">
            {qrUrl}
          </p>
        </div>

        {/* Modal Actions */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1D1723] px-3 py-2 text-xs font-semibold text-[#F5EFE6] hover:border-white/30 transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="h-4 w-4 text-[#2CE6C8]" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
          </button>

          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download={isLiveQr ? 'neonvox-qr-radio-envivo.png' : `neonvox-qr-${episode!.code}.png`}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1D1723] px-3 py-2 text-xs font-semibold text-[#F5EFE6] hover:border-white/30 transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>Descargar PNG</span>
            </a>
          )}

          {!isLiveQr && mode === 'drive' && hasDriveLink ? (
            <a
              href={qrUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF9E2C] px-3 py-2 text-xs font-semibold text-[#170F05] hover:bg-[#FFB257] transition-colors whitespace-nowrap"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Abrir en Drive</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (isLiveQr) {
                  onTestLiveRadioPlay?.();
                } else if (episode) {
                  onTestDeepLinkPlay(episode);
                }
                onClose();
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#2CE6C8] px-3 py-2 text-xs font-semibold text-[#051211] hover:bg-[#52F0D6] transition-colors whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              <span>{isLiveQr ? 'Sintonizar ahora' : 'Probar enlace QR'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
