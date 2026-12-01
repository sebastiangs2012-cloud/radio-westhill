import type { RefObject } from 'react';
import { Film, QrCode, Radio } from 'lucide-react';
import {
  formatTimecode,
  isVideoEpisode,
  type JukeboxCameraPreset,
  type PlaybackSpeed,
  type PodcastEpisode,
} from '../utils/jukeboxLogic';
import type { LiveRadioState } from '../utils/radioLogic';
import { Jukebox3DScene } from './Jukebox3DScene';
import { Mp4VideoScreen } from './Mp4VideoScreen';

interface JukeboxCabinetProps {
  episodes: PodcastEpisode[];
  episode: PodcastEpisode | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  stageView: '3d' | 'video';
  isCinemaMode: boolean;
  mediaError: string | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  playbackSpeed: PlaybackSpeed;
  vuLevels: { left: number; right: number };
  spectrumBars: number[];
  cameraPreset: JukeboxCameraPreset;
  discFocusSeq?: number;
  radioState: LiveRadioState;
  isTunedToLiveRadio: boolean;
  onChangeStageView: (view: '3d' | 'video') => void;
  onToggleCinemaMode: () => void;
  onTogglePlay: () => void;
  onRequestUploadMp4: () => void;
  onToggleLiveRadio: () => void;
  onSelectCameraPreset: (preset: JukeboxCameraPreset) => void;
  onSelectDiscEpisode: (episode: PodcastEpisode) => void;
  onDiscTransferComplete?: (episodeId: string) => void;
  onSeek: (nextTime: number) => void;
  onOpenEpisodeQr: (episode: PodcastEpisode) => void;
  onOpenLiveQr: () => void;
}

export function JukeboxCabinet({
  episodes,
  episode,
  videoRef,
  stageView,
  isCinemaMode,
  mediaError,
  isPlaying,
  isBuffering,
  currentTime,
  duration,
  playbackSpeed,
  vuLevels,
  spectrumBars,
  cameraPreset,
  discFocusSeq = 0,
  radioState,
  isTunedToLiveRadio,
  onChangeStageView,
  onToggleCinemaMode,
  onTogglePlay,
  onRequestUploadMp4,
  onToggleLiveRadio,
  onSelectCameraPreset,
  onSelectDiscEpisode,
  onDiscTransferComplete,
  onSeek,
  onOpenEpisodeQr,
  onOpenLiveQr,
}: JukeboxCabinetProps) {
  const episodeIsVideo = episode ? isVideoEpisode(episode) : false;
  const showCinemaSpan = stageView === 'video' && isCinemaMode;
  const safeDuration = duration > 0 ? duration : episode?.durationSec || 0;
  const progressRatio = isTunedToLiveRadio
    ? 0.45
    : safeDuration > 0
      ? Math.min(1, Math.max(0, currentTime / safeDuration))
      : 0;
  const progressPct = progressRatio * 100;
  const vuAverage = Math.round((vuLevels.left + vuLevels.right) / 2);

  // Needle angle from -42deg (rest) to +42deg (peak)
  const leftNeedleDeg = -42 + (vuLevels.left / 100) * 84;
  const rightNeedleDeg = -42 + (vuLevels.right / 100) * 84;

  return (
    <section
      id="jukebox-stage"
      aria-label="Cabina principal de la jukebox"
      className="cabinet-chassis relative overflow-hidden rounded-t-[84px] sm:rounded-t-[136px] rounded-b-[28px] border-2 border-[#FF9E2C]/35 p-4 pt-6 sm:p-6 sm:pt-8 lg:px-8 lg:pb-7 shadow-[0_0_50px_rgba(255,46,126,0.12)]"
    >
      {/* Outer Cathedral Neon Arch Tube */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 top-3 h-28 rounded-t-[76px] sm:rounded-t-[124px] border-t-4 border-x-2 border-[#FF2E7E]/65 shadow-[0_-6px_28px_rgba(255,46,126,0.3)]"
      />

      {/* Classic Wurlitzer Curved Crown Marquee */}
      <div className="relative mx-auto mb-6 max-w-4xl rounded-t-[56px] sm:rounded-t-[90px] rounded-b-2xl border border-[#FF9E2C]/45 bg-[#120D16] px-5 py-4 neon-arch-tube animate-tube">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-center sm:text-left">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#FF9E2C]/60 bg-[#26180B] text-[#FF9E2C]">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wider text-[#F5EFE6] leading-none">
                Jukebox Estéreo 3D · Radio Westhill
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#BFB5C4]">
                Mecanismo de vinilo 3D conectado a Google Drive y acceso inmediato por QR
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 shrink-0">
            {radioState.isLive && (
              <button
                type="button"
                onClick={onToggleLiveRadio}
                className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isTunedToLiveRadio
                    ? 'border-[#FF2E7E] bg-[#FF2E7E] text-white'
                    : 'border-[#FF2E7E]/65 bg-[#2A0D1B] text-[#FF8BB7] hover:bg-[#3A1225]'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-current animate-pulse" />
                <span>
                  {isTunedToLiveRadio ? 'Escuchando En Vivo' : 'Sintonizar Radio En Vivo'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onChangeStageView(stageView === 'video' ? '3d' : 'video')}
              aria-pressed={stageView === 'video'}
              className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                stageView === 'video'
                  ? 'border-[#FF9E2C] bg-[#FF9E2C] text-[#170F05]'
                  : 'border-white/15 bg-[#19131F] text-[#F5EFE6] hover:border-[#FF9E2C]'
              }`}
            >
              <Film className="h-4 w-4 shrink-0" />
              <span>{stageView === 'video' ? 'Ver Disco 3D' : 'Reproductor MP4'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isTunedToLiveRadio) {
                  onOpenLiveQr();
                } else if (episode) {
                  onOpenEpisodeQr(episode);
                }
              }}
              disabled={!isTunedToLiveRadio && !episode}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#2CE6C8]/45 bg-[#0B2220] px-4 py-2 text-sm font-semibold text-[#2CE6C8] hover:bg-[#11312E] transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <QrCode className="h-4 w-4 shrink-0" />
              <span>
                {isTunedToLiveRadio
                  ? 'QR Radio En Vivo'
                  : episode
                    ? `Código QR · ${episode.code}`
                    : 'Código QR'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Jukebox Interior Showcase flanked by Neon Pilaster Tubes */}
      <div className="relative flex items-stretch gap-3 lg:gap-4">
        {/* Left Vertical Bubble Neon Pilaster */}
        <div
          aria-hidden="true"
          className="hidden md:flex w-4 shrink-0 flex-col items-center justify-between rounded-full border border-white/15 bg-[#110D15] p-1"
        >
          <div className="h-4 w-full rounded-full brushed-chrome" />
          <div className="my-1.5 w-2 flex-1 rounded-full jukebox-pilaster-glow" />
          <div className="h-4 w-full rounded-full brushed-chrome" />
        </div>

        {/* Center Showcase: 3D Vinyl Turntable / MP4 Video Screen + VFD / VU / Spectrum */}
        <div className="flex-1 grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch min-w-0">
          {/* Left (or Full-Width Cinema): Interactive 3D Vinyl & MP4 Screen */}
          <div className={`${showCinemaSpan ? 'lg:col-span-12' : 'lg:col-span-6'} min-w-0`}>
            <div className={stageView === '3d' ? 'block' : 'hidden'}>
              <Jukebox3DScene
                episodes={episodes}
                episode={episode}
                isPlaying={isPlaying && stageView === '3d'}
                progressRatio={progressRatio}
                playbackSpeed={playbackSpeed}
                vuAverage={vuAverage}
                cameraPreset={cameraPreset}
                discFocusSeq={discFocusSeq}
                isVideoActive={episodeIsVideo}
                onSelectPreset={onSelectCameraPreset}
                onSelectDiscEpisode={onSelectDiscEpisode}
                onDiscTransferComplete={onDiscTransferComplete}
                onSwitchToMp4={() => onChangeStageView('video')}
              />
            </div>

            <div
              aria-hidden={stageView !== 'video'}
              className={`transition-opacity duration-500 ease-out ${
                stageView === 'video'
                  ? 'opacity-100'
                  : 'h-0 overflow-hidden opacity-0 pointer-events-none'
              }`}
            >
              <Mp4VideoScreen
                videoRef={videoRef}
                episode={episode}
                isVideoEpisode={episodeIsVideo}
                isPlaying={isPlaying}
                isBuffering={isBuffering}
                currentTime={currentTime}
                duration={duration}
                isCinemaMode={isCinemaMode}
                errorMessage={mediaError}
                onTogglePlay={onTogglePlay}
                onSeek={onSeek}
                onToggleCinemaMode={onToggleCinemaMode}
                onSwitchTo3D={() => onChangeStageView('3d')}
                onRequestUploadMp4={onRequestUploadMp4}
              />
            </div>
          </div>

          {/* Right (or Full-Width Below in Cinema Mode): VFD Phosphor Display + Dual Analog VU Meters + Neon Equalizer */}
          <div
            className={`${
              showCinemaSpan ? 'lg:col-span-12' : 'lg:col-span-6'
            } flex flex-col justify-between gap-4 min-w-0`}
          >
            {/* Backlit Title-Strip & VFD Phosphor Display */}
            <div
              data-testid="vfd-display"
              className="vfd-screen rounded-2xl border border-[#2CE6C8]/30 p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2CE6C8]/15 pb-3 mb-3">
                <span className="font-mono text-xs text-[#9AD8CE]">
                  {isTunedToLiveRadio
                    ? radioState.isLive
                      ? radioState.mode === 'zeno'
                        ? 'Zeno.fm · Transmisión en vivo'
                        : 'Transmisión en vivo · Al aire'
                      : 'Radio en vivo · Esperando señal'
                    : !episode
                      ? 'Sin archivos cargados'
                      : isBuffering
                        ? 'Cargando desde Drive...'
                        : episodeIsVideo
                          ? isPlaying
                            ? 'Reproductor MP4 · Video en reproducción'
                            : 'Reproductor MP4 · Video listo'
                          : isPlaying
                            ? 'Aguja en surco · Reproduciendo'
                            : 'Brazo en reposo · Listo'}
                </span>
                <span className="font-mono text-xs text-[#FF9E2C] tabular-nums">
                  {isTunedToLiveRadio
                    ? radioState.mode === 'zeno'
                      ? 'Zeno.fm Gratis'
                      : `${radioState.listenerCount} oyentes`
                    : !episode
                      ? 'PODCAST 2026 · Vacío'
                      : episode.source === 'drive'
                        ? episodeIsVideo
                          ? 'PODCAST 2026 · MP4'
                          : 'PODCAST 2026'
                        : episodeIsVideo
                          ? 'MP4 Local'
                          : 'Archivo Local'}
                </span>
              </div>

              {isTunedToLiveRadio ? (
                <>
                  <div className="flex items-baseline gap-3 min-w-0">
                    <span className="font-display text-4xl font-extrabold tracking-wider text-[#FF2E7E] shrink-0">
                      EN VIVO
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-lg sm:text-xl font-bold text-[#2CE6C8] vfd-text-glow line-clamp-2">
                        {radioState.showTitle}
                      </h2>
                      <p className="mt-0.5 text-xs sm:text-sm text-[#9AD8CE] truncate">
                        Cabina: {radioState.hostName}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-xs sm:text-sm leading-relaxed text-[#B6D4CF] line-clamp-2">
                    {radioState.isLive
                      ? radioState.currentTrackTitle
                        ? `Sonando en mezcla: ${radioState.currentTrackTitle}`
                        : radioState.mode === 'zeno'
                          ? 'Señal en vivo vía Zeno.fm sin servidor de pago.'
                          : 'Locución directa desde el estudio de Radio Westhill.'
                      : 'La estación está esperando señal en vivo o enlace Zeno.fm.'}
                  </p>

                  <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#2CE6C8]/25 bg-[#061C19] px-3.5 py-2.5 font-mono text-xs text-[#2CE6C8]">
                    <span>
                      {radioState.mode === 'zeno'
                        ? 'Stream externo Zeno.fm · En directo'
                        : 'Señal de estudio en directo · 24 kHz'}
                    </span>
                    <button
                      type="button"
                      onClick={onToggleLiveRadio}
                      className="font-semibold text-[#FF9E2C] hover:underline whitespace-nowrap"
                    >
                      Volver a discos
                    </button>
                  </div>
                </>
              ) : episode ? (
                <>
                  <div className="flex items-baseline gap-3 min-w-0">
                    <span className="font-display text-4xl font-extrabold tracking-wider text-[#FF9E2C] tabular-nums shrink-0">
                      {episode.code}
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-lg sm:text-xl font-bold text-[#2CE6C8] vfd-text-glow line-clamp-2">
                        {episode.title}
                      </h2>
                      <p className="mt-0.5 text-xs sm:text-sm text-[#9AD8CE] truncate">
                        {episode.showName} · Conduce {episode.host}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-xs sm:text-sm leading-relaxed text-[#B6D4CF] line-clamp-2">
                    {episode.description}
                  </p>

                  {/* Interactive Scrub Rail & Tabular Timecode */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between font-mono text-xs tabular-nums text-[#2CE6C8]">
                      <span data-testid="time-current">{formatTimecode(currentTime)}</span>
                      <span data-testid="time-total">{formatTimecode(safeDuration)}</span>
                    </div>
                    <div className="relative mt-2 flex items-center">
                      <input
                        type="range"
                        aria-label="Posición de reproducción del episodio"
                        min={0}
                        max={Math.max(1, safeDuration)}
                        step={0.5}
                        value={Math.min(currentTime, safeDuration)}
                        onChange={(e) => onSeek(Number(e.target.value))}
                        className="h-2.5 w-full cursor-pointer appearance-none rounded-full bg-[#092925] accent-[#2CE6C8]"
                        style={{
                          background: `linear-gradient(90deg, #2CE6C8 ${progressPct}%, #092925 ${progressPct}%)`,
                        }}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-baseline gap-3 min-w-0">
                    <span className="font-display text-4xl font-extrabold tracking-wider text-[#FF9E2C] tabular-nums shrink-0">
                      ---
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-lg sm:text-xl font-bold text-[#2CE6C8] vfd-text-glow line-clamp-2">
                        Rockola vacía · Radio Westhill
                      </h2>
                      <p className="mt-0.5 text-xs sm:text-sm text-[#9AD8CE] truncate">
                        Conecta Google Drive (PODCAST 2026) o carga un MP4 / audio local
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-xs sm:text-sm leading-relaxed text-[#B6D4CF] line-clamp-2">
                    Los archivos que sincronices desde tu carpeta exclusiva PODCAST 2026 o subas desde tu dispositivo aparecerán aquí automáticamente.
                  </p>

                  <div className="mt-4">
                    <div className="flex items-center justify-between font-mono text-xs tabular-nums text-[#2CE6C8]">
                      <span data-testid="time-current">00:00</span>
                      <span data-testid="time-total">00:00</span>
                    </div>
                    <div className="relative mt-2 flex items-center">
                      <input
                        type="range"
                        aria-label="Posición de reproducción del episodio"
                        min={0}
                        max={1}
                        step={0.5}
                        value={0}
                        disabled
                        readOnly
                        className="h-2.5 w-full appearance-none rounded-full bg-[#092925] opacity-40 cursor-not-allowed"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Analog Dual VU Meters + 12-Band Neon Spectrum */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-7 grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-[#0D0A10] p-3.5">
                {[
                  { label: 'VU · Canal L', deg: leftNeedleDeg, val: vuLevels.left },
                  { label: 'VU · Canal R', deg: rightNeedleDeg, val: vuLevels.right },
                ].map((meter) => (
                  <div
                    key={meter.label}
                    className="relative overflow-hidden rounded-xl border border-[#FF9E2C]/25 bg-gradient-to-b from-[#2A1D0F] via-[#1C140C] to-[#120D08] p-2.5 shadow-inner"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#FFD599]/80">
                      <span>{meter.label}</span>
                      <span className="tabular-nums">{meter.val}%</span>
                    </div>
                    <div className="relative mt-1 h-16 overflow-hidden">
                      <svg viewBox="0 0 120 68" className="h-full w-full">
                        <path
                          d="M 18 58 A 44 44 0 0 1 80 28"
                          fill="none"
                          stroke="#F5EFE6"
                          strokeOpacity="0.45"
                          strokeWidth="2"
                        />
                        <path
                          d="M 80 28 A 44 44 0 0 1 102 58"
                          fill="none"
                          stroke="#FF2E7E"
                          strokeWidth="2.5"
                        />
                        <text x="10" y="43" fill="#F5EFE6" fillOpacity="0.7" fontSize="8" fontFamily="JetBrains Mono">
                          -20
                        </text>
                        <text x="57" y="16" fill="#F5EFE6" fillOpacity="0.7" fontSize="8" fontFamily="JetBrains Mono">
                          0
                        </text>
                        <text x="97" y="43" fill="#FF2E7E" fontSize="8" fontFamily="JetBrains Mono">
                          +3
                        </text>
                      </svg>
                      <div
                        className="absolute bottom-0 left-1/2 h-12 w-0.5 -translate-x-1/2 origin-bottom bg-[#FF4D4D] shadow-[0_0_6px_#FF4D4D] transition-transform duration-100"
                        style={{ transform: `translateX(-50%) rotate(${meter.deg}deg)` }}
                      />
                      <div className="absolute -bottom-2 left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border border-white/30 bg-[#1B1620]" />
                    </div>
                  </div>
                ))}
              </div>

              {/* 12-Band Neon Equalizer */}
              <div className="sm:col-span-5 flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0D0A10] p-3.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#BFB5C4]">
                  <span>Espectro Estéreo</span>
                  <span className="text-[#FF2E7E]">12 Bandas</span>
                </div>
                <div
                  className="mt-2 flex h-16 items-end justify-between gap-1.5"
                  aria-hidden="true"
                >
                  {spectrumBars.map((level, idx) => {
                    const pct = Math.max(10, Math.min(100, level));
                    const color =
                      idx >= 9 ? '#FF2E7E' : idx >= 5 ? '#FF9E2C' : '#2CE6C8';
                    return (
                      <div
                        key={idx}
                        className="flex-1 rounded-t-sm transition-[height] duration-100"
                        style={{
                          height: `${pct}%`,
                          backgroundColor: color,
                          boxShadow: isPlaying ? `0 0 8px ${color}66` : 'none',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Vertical Bubble Neon Pilaster */}
        <div
          aria-hidden="true"
          className="hidden md:flex w-4 shrink-0 flex-col items-center justify-between rounded-full border border-white/15 bg-[#110D15] p-1"
        >
          <div className="h-4 w-full rounded-full brushed-chrome" />
          <div className="my-1.5 w-2 flex-1 rounded-full jukebox-pilaster-glow" />
          <div className="h-4 w-full rounded-full brushed-chrome" />
        </div>
      </div>

      {/* Bottom Classic Speaker Grille & Chrome Fin Strip */}
      <div
        aria-hidden="true"
        className="mt-5 flex items-center gap-4 rounded-xl border border-white/10 speaker-grille px-5 py-3"
      >
        <div className="h-1.5 flex-1 rounded-full brushed-chrome" />
        <span className="font-mono text-xs tracking-wide text-[#BFB5C4]">
          Cámara Acústica Estéreo · NeonVox
        </span>
        <div className="h-1.5 flex-1 rounded-full brushed-chrome" />
      </div>
    </section>
  );
}
