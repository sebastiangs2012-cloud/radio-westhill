import {
  Coins,
  Pause,
  Play,
  QrCode,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlaybackSpeed, PodcastEpisode } from '../utils/jukeboxLogic';
import { RotaryKnob } from './RotaryKnob';

interface PhysicalControlsDeckProps {
  episodes: PodcastEpisode[];
  activeEpisode: PodcastEpisode | null;
  isPlaying: boolean;
  isShuffle: boolean;
  volume: number;
  bassTone: number;
  playbackSpeed: PlaybackSpeed;
  mechanicalSound: boolean;
  coinCredits: number;
  onSelectEpisode: (episode: PodcastEpisode, autoplay?: boolean) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleShuffle: () => void;
  onChangeVolume: (val: number) => void;
  onChangeBassTone: (val: number) => void;
  onChangeSpeed: (speed: PlaybackSpeed) => void;
  onToggleMechanicalSound: () => void;
  onInsertCoin: () => void;
  onOpenActiveQr: () => void;
}

const SPEED_OPTIONS: PlaybackSpeed[] = [0.8, 1, 1.25, 1.5];

export function PhysicalControlsDeck({
  episodes,
  activeEpisode,
  isPlaying,
  isShuffle,
  volume,
  bassTone,
  playbackSpeed,
  mechanicalSound,
  coinCredits,
  onSelectEpisode,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleShuffle,
  onChangeVolume,
  onChangeBassTone,
  onChangeSpeed,
  onToggleMechanicalSound,
  onInsertCoin,
  onOpenActiveQr,
}: PhysicalControlsDeckProps) {
  const selectorSlots = episodes.slice(0, 16);

  return (
    <section
      aria-label="Consola de controles físicos"
      className="brushed-chrome rounded-[24px] border border-white/12 p-4 sm:p-6"
    >
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-stretch">
        {/* Left: Mechanical Jukebox Selector Keypad */}
        <div className="xl:col-span-4 rounded-2xl border border-white/10 bg-[#120E16] p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[#F5EFE6]">
              Teclado de Selección Directa
            </h2>
            <span className="font-mono text-xs tabular-nums text-[#FF9E2C]">
              Créditos: {coinCredits}
            </span>
          </div>

          {selectorSlots.length === 0 ? (
            <div className="flex min-h-[168px] flex-col items-center justify-center rounded-xl border border-dashed border-white/12 bg-[#0D0A10] px-4 py-6 text-center">
              <p className="text-xs font-semibold text-[#F5EFE6]">
                Teclado en espera de archivos
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#9E93A6]">
                Los botones 801-1 a 804-4 se activarán automáticamente al sincronizar PODCAST 2026 o subir un MP4 / audio local.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {selectorSlots.map((ep) => {
                const isActive = ep.id === activeEpisode?.id;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => onSelectEpisode(ep, true)}
                    aria-label={`Seleccionar episodio ${ep.code}: ${ep.title}`}
                    aria-pressed={isActive}
                    className={`min-h-[48px] rounded-xl px-1.5 py-2 flex flex-col items-center justify-center border transition-all ${
                      isActive
                        ? 'physical-key-active border-[#FFD599]'
                        : 'physical-key border-white/10 text-[#E5DCE9] hover:border-[#FF9E2C]/50'
                    }`}
                  >
                    <span className="font-display text-lg font-extrabold leading-none tracking-wide">
                      {ep.code}
                    </span>
                    <span className="mt-1 w-full truncate text-[10px] opacity-80 text-center">
                      {ep.showName}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Center: Heavy Chrome Transport Keys & Coin Slot */}
        <div className="xl:col-span-4 flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#120E16] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F5EFE6]">
              Transporte y Ficha
            </h2>
            <button
              type="button"
              onClick={onToggleMechanicalSound}
              aria-pressed={mechanicalSound}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#1D1723] px-3 py-1.5 text-xs font-medium text-[#BFB5C4] hover:text-white transition-colors whitespace-nowrap"
            >
              {mechanicalSound ? (
                <Volume2 className="h-3.5 w-3.5 text-[#2CE6C8]" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-[#8E8396]" />
              )}
              <span>Clic mecánico</span>
            </button>
          </div>

          {/* Main Transport Keys */}
          <div className="grid grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={onPrev}
              disabled={!activeEpisode}
              aria-label="Episodio anterior"
              className="physical-key min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl border border-white/12 text-[#E4DCE8] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <SkipBack className="h-5 w-5" />
              <span className="text-[11px]">Anterior</span>
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!activeEpisode}
              aria-label={isPlaying ? 'Pausar reproducción' : 'Reproducir episodio'}
              className={`col-span-2 min-h-[52px] flex items-center justify-center gap-2 rounded-xl border font-semibold text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                isPlaying
                  ? 'physical-key-active border-[#FFD599]'
                  : 'physical-key border-[#FF2E7E]/50 text-[#F5EFE6] hover:border-[#FF2E7E]'
              }`}
            >
              {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
              <span>{isPlaying ? 'Pausar' : 'Reproducir'}</span>
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={!activeEpisode}
              aria-label="Siguiente episodio"
              className="physical-key min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl border border-white/12 text-[#E4DCE8] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <SkipForward className="h-5 w-5" />
              <span className="text-[11px]">Siguiente</span>
            </button>
          </div>

          {/* Secondary Hardware Row: Shuffle, Coin Slot, Quick QR */}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-pressed={isShuffle}
              className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                isShuffle
                  ? 'border-[#2CE6C8] bg-[#0B2320] text-[#2CE6C8]'
                  : 'physical-key border-white/10 text-[#BFB5C4]'
              }`}
            >
              <Shuffle className="h-3.5 w-3.5 shrink-0" />
              <span>Aleatorio</span>
            </button>

            <button
              type="button"
              onClick={onInsertCoin}
              className="physical-key min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#FF9E2C]/35 px-3 py-2 text-xs font-semibold text-[#FF9E2C] whitespace-nowrap hover:border-[#FF9E2C]"
            >
              <Coins className="h-3.5 w-3.5 shrink-0" />
              <span>Ficha +1</span>
            </button>

            <button
              type="button"
              onClick={onOpenActiveQr}
              disabled={!activeEpisode}
              className="physical-key min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2CE6C8]/35 px-3 py-2 text-xs font-semibold text-[#2CE6C8] whitespace-nowrap hover:border-[#2CE6C8] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0" />
              <span>QR Actual</span>
            </button>
          </div>
        </div>

        {/* Right: Rotary Potentiometers & Speed Toggle */}
        <div className="xl:col-span-4 flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#120E16] p-4">
          <div className="grid grid-cols-2 gap-3">
            <RotaryKnob
              label="Volumen"
              value={volume}
              min={0}
              max={100}
              step={5}
              unit="%"
              accentColor="amber"
              onChange={onChangeVolume}
            />
            <RotaryKnob
              label="Graves / Tono"
              value={bassTone}
              min={-10}
              max={10}
              step={2}
              unit=" dB"
              accentColor="teal"
              onChange={onChangeBassTone}
            />
          </div>

          <div className="border-t border-white/8 pt-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-[#BFB5C4]">Velocidad de cinta</span>
              <span className="font-mono text-xs tabular-nums text-[#FF9E2C]">
                {playbackSpeed}x
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {SPEED_OPTIONS.map((spd) => {
                const active = playbackSpeed === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onChangeSpeed(spd)}
                    aria-pressed={active}
                    className={`min-h-[40px] rounded-lg font-mono text-xs font-semibold tabular-nums transition-colors border ${
                      active
                        ? 'border-[#FF9E2C] bg-[#2D1D0C] text-[#FF9E2C]'
                        : 'border-white/10 bg-[#1A1520] text-[#BFB5C4] hover:text-white'
                    }`}
                  >
                    {spd}x
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
