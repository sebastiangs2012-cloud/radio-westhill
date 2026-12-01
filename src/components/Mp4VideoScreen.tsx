import { useRef, useState, type RefObject } from 'react';
import {
  Disc3,
  Expand,
  Film,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Upload,
} from 'lucide-react';
import { formatTimecode, type PodcastEpisode } from '../utils/jukeboxLogic';
import { PodcastArtwork } from './PodcastArtwork';

interface Mp4VideoScreenProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  episode: PodcastEpisode | null;
  isVideoEpisode: boolean;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  isCinemaMode: boolean;
  errorMessage: string | null;
  onTogglePlay: () => void;
  onSeek: (nextTime: number) => void;
  onToggleCinemaMode: () => void;
  onSwitchTo3D: () => void;
  onRequestUploadMp4: () => void;
}

export function Mp4VideoScreen({
  videoRef,
  episode,
  isVideoEpisode,
  isPlaying,
  isBuffering,
  currentTime,
  duration,
  isCinemaMode,
  errorMessage,
  onTogglePlay,
  onSeek,
  onToggleCinemaMode,
  onSwitchTo3D,
  onRequestUploadMp4,
}: Mp4VideoScreenProps) {
  const frameContainerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const safeDuration = duration > 0 ? duration : episode?.durationSec || 0;
  const clampedTime = safeDuration > 0 ? Math.min(currentTime, safeDuration) : 0;
  const progressPct = safeDuration > 0 ? (clampedTime / safeDuration) * 100 : 0;

  const handleToggleFullscreen = async () => {
    const target = frameContainerRef.current ?? videoRef.current;
    if (!target || typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch {
      // Ignore fullscreen denial in restricted iframes
    }
  };

  return (
    <div
      ref={frameContainerRef}
      data-testid="mp4-player-stage"
      className="relative flex flex-col overflow-hidden rounded-2xl border border-[#2CE6C8]/35 bg-[#09070C]"
    >
      {/* Viewport Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-[#100D14] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-[#BFB5C4] min-w-0">
          <Film className="h-3.5 w-3.5 shrink-0 text-[#2CE6C8]" />
          <span className="truncate">Visor MP4 · {episode ? episode.code : 'Sin archivo'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[#FF9E2C] whitespace-nowrap">
            {!episode
              ? 'Sin archivos'
              : isBuffering
                ? 'Cargando MP4'
                : isVideoEpisode
                  ? isPlaying
                    ? 'Video al aire'
                    : 'Video listo'
                  : 'Solo audio'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onSwitchTo3D}
            className="min-h-[32px] inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#09070C] px-2.5 py-1 text-[11px] font-semibold text-[#BFB5C4] hover:border-[#FF9E2C] hover:text-white transition-colors whitespace-nowrap"
          >
            <Disc3 className="h-3.5 w-3.5 text-[#FF9E2C]" />
            <span>Disco 3D</span>
          </button>

          <button
            type="button"
            onClick={onToggleCinemaMode}
            aria-pressed={isCinemaMode}
            className={`min-h-[32px] inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              isCinemaMode
                ? 'border-[#2CE6C8] bg-[#0B2320] text-[#2CE6C8]'
                : 'border-white/12 bg-[#09070C] text-[#BFB5C4] hover:border-[#2CE6C8] hover:text-white'
            }`}
          >
            {isCinemaMode ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span>{isCinemaMode ? 'Vista normal' : 'Modo cine'}</span>
          </button>
        </div>
      </div>

      {/* 16:9 Cinema Video Viewport */}
      <div
        className={`relative w-full bg-[#040307] flex items-center justify-center overflow-hidden ${
          isCinemaMode
            ? 'aspect-video sm:aspect-auto sm:h-[460px]'
            : 'aspect-video sm:aspect-auto sm:h-[312px]'
        }`}
      >
        <video
          ref={videoRef}
          data-testid="rockola-mp4-video"
          playsInline
          preload="metadata"
          onClick={() => {
            if (isVideoEpisode) onTogglePlay();
          }}
          className={
            isVideoEpisode
              ? 'h-full w-full bg-black object-contain cursor-pointer'
              : 'hidden'
          }
          aria-label={
            episode
              ? `Reproductor MP4 para ${episode.code}: ${episode.title}`
              : 'Reproductor MP4 de Radio Westhill'
          }
        />

        {episode && isVideoEpisode ? (
          <>
            {isBuffering && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 px-4 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-[#2CE6C8]" />
                <p className="text-sm font-semibold text-[#F5EFE6]">
                  Cargando archivo MP4 de la rockola...
                </p>
              </div>
            )}

            {!isPlaying && !isBuffering && !errorMessage && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/75 via-black/25 to-transparent">
                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={`Reproducir video ${episode.code}: ${episode.title}`}
                  className="pointer-events-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#FF9E2C] bg-[#160F08]/90 text-[#FF9E2C] hover:scale-105 hover:bg-[#FF9E2C] hover:text-[#160F08] transition-all shadow-[0_0_24px_rgba(255,158,44,0.35)]"
                >
                  <Play className="ml-1 h-7 w-7" />
                </button>
              </div>
            )}

            {errorMessage && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 text-center">
                <p className="text-sm font-semibold text-[#FFD2E3]">{errorMessage}</p>
                <button
                  type="button"
                  onClick={onRequestUploadMp4}
                  className="mt-3 min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[#2CE6C8]/45 bg-[#0B2220] px-4 py-2 text-xs font-semibold text-[#2CE6C8] hover:bg-[#11312E] transition-colors"
                >
                  <Upload className="h-4 w-4" />
                  <span>Cargar otro MP4</span>
                </button>
              </div>
            )}
          </>
        ) : episode ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 sm:gap-4 bg-[#08060B] px-4 py-4 sm:px-6 sm:py-5 text-center">
            <div className="h-14 w-14 sm:h-20 sm:w-20 overflow-hidden rounded-2xl border border-white/15 shadow-lg shrink-0">
              <PodcastArtwork
                theme={episode.artworkTheme}
                code={episode.code}
                className="h-full w-full"
              />
            </div>
            <div className="max-w-md">
              <p className="text-xs sm:text-sm font-semibold text-[#F5EFE6]">
                {episode.code} · {episode.title} es solo audio
              </p>
              <p className="mt-1 text-[11px] sm:text-xs leading-relaxed text-[#BFB5C4]">
                Selecciona cualquier archivo MP4 de tu carpeta PODCAST 2026 o carga un MP4 local para visualizarlo aquí en la rockola.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onRequestUploadMp4}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#FF9E2C] px-3.5 py-2 text-xs font-bold text-[#170F05] hover:bg-[#FFB357] transition-colors whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                <span>Cargar MP4 a la Rockola</span>
              </button>
              <button
                type="button"
                onClick={onSwitchTo3D}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#16121B] px-3.5 py-2 text-xs font-semibold text-[#E5DCE9] hover:border-[#FF9E2C] transition-colors whitespace-nowrap"
              >
                <Disc3 className="h-4 w-4 text-[#FF9E2C]" />
                <span>Ver Disco 3D</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 sm:gap-4 bg-[#08060B] px-4 py-4 sm:px-6 sm:py-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#2CE6C8]/35 bg-[#0B2220] text-[#2CE6C8] shrink-0">
              <Film className="h-7 w-7" />
            </div>
            <div className="max-w-md">
              <p className="text-xs sm:text-sm font-semibold text-[#F5EFE6]">
                Ningún archivo cargado en la rockola
              </p>
              <p className="mt-1 text-[11px] sm:text-xs leading-relaxed text-[#BFB5C4]">
                Conecta tu carpeta PODCAST 2026 en Google Drive o carga un MP4 desde tu dispositivo para reproducirlo aquí.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onRequestUploadMp4}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#FF9E2C] px-3.5 py-2 text-xs font-bold text-[#170F05] hover:bg-[#FFB357] transition-colors whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                <span>Cargar MP4 a la Rockola</span>
              </button>
              <button
                type="button"
                onClick={onSwitchTo3D}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#16121B] px-3.5 py-2 text-xs font-semibold text-[#E5DCE9] hover:border-[#FF9E2C] transition-colors whitespace-nowrap"
              >
                <Disc3 className="h-4 w-4 text-[#FF9E2C]" />
                <span>Ver Disco 3D</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Video Control Strip */}
      <div className="flex flex-col gap-2 border-t border-white/8 bg-[#100D14] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!episode}
            aria-label={isPlaying ? 'Pausar reproducción' : 'Reproducir archivo'}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-[#FF9E2C]/45 bg-[#26180B] text-[#FF9E2C] hover:bg-[#382310] transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>

          <input
            type="range"
            aria-label="Línea de tiempo del video MP4"
            min={0}
            max={Math.max(1, safeDuration)}
            step={0.5}
            value={clampedTime}
            disabled={!episode}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="h-2 flex-1 min-w-0 cursor-pointer appearance-none rounded-full bg-[#092925] accent-[#2CE6C8] disabled:opacity-40 disabled:cursor-not-allowed"
            style={{
              background: `linear-gradient(90deg, #2CE6C8 ${progressPct}%, #092925 ${progressPct}%)`,
            }}
          />

          <span className="font-mono text-[11px] tabular-nums text-[#2CE6C8] whitespace-nowrap shrink-0">
            {formatTimecode(clampedTime)} / {formatTimecode(safeDuration)}
          </span>
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onRequestUploadMp4}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#2CE6C8]/35 bg-[#0A1E1C] px-3 py-1.5 text-[11px] font-semibold text-[#2CE6C8] hover:bg-[#102E2B] transition-colors whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>+ MP4</span>
          </button>

          {isVideoEpisode && (
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-white/12 bg-[#17121C] text-[#E5DCE9] hover:border-[#2CE6C8] hover:text-white transition-colors"
            >
              <Expand className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
