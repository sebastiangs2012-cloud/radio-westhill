import { Film, FolderLock, Pause, Play, QrCode, RefreshCw, Search, Upload, X } from 'lucide-react';
import {
  formatFileSize,
  formatTimecode,
  isVideoEpisode,
  LOCKED_DRIVE_FOLDER_NAME,
  type PodcastEpisode,
  type PodcastSource,
} from '../utils/jukeboxLogic';
import { PodcastArtwork } from './PodcastArtwork';

interface PodcastCatalogProps {
  episodes: PodcastEpisode[];
  activeEpisodeId: string;
  isPlaying: boolean;
  searchQuery: string;
  sourceFilter: 'all' | PodcastSource;
  totalCount: number;
  driveCount: number;
  demoCount: number;
  isDriveConnected: boolean;
  isLoggingInDrive: boolean;
  isSyncingDrive: boolean;
  lockedFolderFound: boolean;
  onSearchChange: (q: string) => void;
  onSourceFilterChange: (filter: 'all' | PodcastSource) => void;
  onSelectEpisode: (episode: PodcastEpisode, autoplay?: boolean) => void;
  onOpenQr: (episode: PodcastEpisode) => void;
  onRequestUploadMp4: () => void;
  onConnectDrive: () => void;
  onRefreshDrive: () => void;
}

export function PodcastCatalog({
  episodes,
  activeEpisodeId,
  isPlaying,
  searchQuery,
  sourceFilter,
  totalCount,
  driveCount,
  demoCount,
  isDriveConnected,
  isLoggingInDrive,
  isSyncingDrive,
  lockedFolderFound,
  onSearchChange,
  onSourceFilterChange,
  onSelectEpisode,
  onOpenQr,
  onRequestUploadMp4,
  onConnectDrive,
  onRefreshDrive,
}: PodcastCatalogProps) {
  return (
    <section
      id="podcast-catalog"
      aria-label="Catálogo de episodios"
      className="rounded-[24px] border border-white/10 bg-[#130F17] p-4 sm:p-6"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-[#F5EFE6]">
            Archivo de Podcasts
          </h2>
          <p className="mt-1 text-sm text-[#BFB5C4]">
            {totalCount} {totalCount === 1 ? 'episodio cargado' : 'episodios cargados'} ·{' '}
            {driveCount} en Google Drive · {demoCount} locales
          </p>
        </div>

        {/* Search + Filter Controls */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative">
            <label htmlFor="catalog-search" className="sr-only">
              Buscar podcast por título, código o conductor
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9E93A6]" />
            <input
              id="catalog-search"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar por código, título o conductor..."
              className="min-h-[44px] w-full sm:w-64 rounded-xl border border-white/12 bg-[#0B090C] pl-9 pr-9 text-sm text-[#F5EFE6] placeholder:text-[#7E7387] focus:border-[#2CE6C8]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-[#9E93A6] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filtrar por origen"
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0B090C] p-1"
          >
            {[
              { id: 'all' as const, label: 'Todos' },
              { id: 'drive' as const, label: 'Google Drive' },
              { id: 'demo' as const, label: 'Local' },
            ].map((tab) => {
              const active = sourceFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSourceFilterChange(tab.id)}
                  aria-pressed={active}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#FF9E2C] text-[#170F05]'
                      : 'text-[#BFB5C4] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onRequestUploadMp4}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#2CE6C8]/45 bg-[#0A1E1C] px-4 py-2 text-xs font-semibold text-[#2CE6C8] hover:bg-[#102E2B] transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span>Cargar MP4</span>
          </button>
        </div>
      </div>

      {/* Episode Strips */}
      {episodes.length === 0 ? (
        sourceFilter === 'drive' && !searchQuery.trim() ? (
          <div className="mt-6 rounded-2xl border border-[#2CE6C8]/25 bg-[#0D0A10] px-6 py-10 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[#2CE6C8]/35 bg-[#0B2220] text-[#2CE6C8]">
              <FolderLock className="h-5 w-5" />
            </div>
            {!isDriveConnected ? (
              <>
                <p className="text-base font-semibold text-[#F5EFE6]">
                  Conecta tu Google Drive para cargar {LOCKED_DRIVE_FOLDER_NAME}
                </p>
                <p className="mx-auto mt-1.5 max-w-lg text-sm text-[#9E93A6]">
                  Inicia sesión como propietario autorizado para sincronizar automáticamente los archivos MP3, M4A, WAV y videos MP4 que subiste a la carpeta {LOCKED_DRIVE_FOLDER_NAME}.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onConnectDrive}
                    disabled={isLoggingInDrive}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#2CE6C8] px-5 py-2 text-sm font-bold text-[#051211] hover:bg-[#52F0D6] transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    <FolderLock className="h-4 w-4" />
                    <span>
                      {isLoggingInDrive
                        ? 'Conectando Google Drive...'
                        : `Conectar ${LOCKED_DRIVE_FOLDER_NAME}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSourceFilterChange('all')}
                    className="min-h-[44px] rounded-xl border border-white/15 bg-[#1B1620] px-4 py-2 text-sm font-medium text-[#F5EFE6] hover:border-[#FF9E2C] whitespace-nowrap"
                  >
                    Ver todos los episodios
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-base font-semibold text-[#F5EFE6]">
                  {lockedFolderFound
                    ? `No se detectaron archivos compatibles en ${LOCKED_DRIVE_FOLDER_NAME}`
                    : `No se encontró la carpeta ${LOCKED_DRIVE_FOLDER_NAME} en tu Google Drive`}
                </p>
                <p className="mx-auto mt-1.5 max-w-lg text-sm text-[#9E93A6]">
                  {lockedFolderFound
                    ? `Asegúrate de subir archivos .mp3, .m4a, .wav, .ogg, .mp4, .mov o .webm dentro de "${LOCKED_DRIVE_FOLDER_NAME}" (o sus subcarpetas) y vuelve a sincronizar.`
                    : `Crea una carpeta llamada "${LOCKED_DRIVE_FOLDER_NAME}" en la raíz de tu Google Drive con tus audios o videos MP4 y presiona Sincronizar.`}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onRefreshDrive}
                    disabled={isSyncingDrive}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#2CE6C8] px-5 py-2 text-sm font-bold text-[#051211] hover:bg-[#52F0D6] transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    <RefreshCw className={`h-4 w-4 ${isSyncingDrive ? 'animate-spin' : ''}`} />
                    <span>
                      {isSyncingDrive
                        ? 'Sincronizando...'
                        : `Sincronizar ${LOCKED_DRIVE_FOLDER_NAME}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSourceFilterChange('all')}
                    className="min-h-[44px] rounded-xl border border-white/15 bg-[#1B1620] px-4 py-2 text-sm font-medium text-[#F5EFE6] hover:border-[#FF9E2C] whitespace-nowrap"
                  >
                    Ver todos los episodios
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-white/10 bg-[#0D0A10] px-6 py-10 text-center">
            {totalCount === 0 && !searchQuery.trim() ? (
              <>
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[#2CE6C8]/35 bg-[#0B2220] text-[#2CE6C8]">
                  <FolderLock className="h-5 w-5" />
                </div>
                <p className="text-base font-semibold text-[#F5EFE6]">
                  Tu rockola está lista para tus archivos
                </p>
                <p className="mx-auto mt-1.5 max-w-lg text-sm text-[#9E93A6]">
                  Conecta tu carpeta {LOCKED_DRIVE_FOLDER_NAME} en Google Drive o carga archivos MP4 y de audio directamente desde tu equipo.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  {!isDriveConnected ? (
                    <button
                      type="button"
                      onClick={onConnectDrive}
                      disabled={isLoggingInDrive}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#2CE6C8] px-5 py-2 text-sm font-bold text-[#051211] hover:bg-[#52F0D6] transition-colors disabled:opacity-60 whitespace-nowrap"
                    >
                      <FolderLock className="h-4 w-4" />
                      <span>
                        {isLoggingInDrive
                          ? 'Conectando Google Drive...'
                          : `Conectar ${LOCKED_DRIVE_FOLDER_NAME}`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onRefreshDrive}
                      disabled={isSyncingDrive}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#2CE6C8] px-5 py-2 text-sm font-bold text-[#051211] hover:bg-[#52F0D6] transition-colors disabled:opacity-60 whitespace-nowrap"
                    >
                      <RefreshCw className={`h-4 w-4 ${isSyncingDrive ? 'animate-spin' : ''}`} />
                      <span>
                        {isSyncingDrive
                          ? 'Sincronizando...'
                          : `Sincronizar ${LOCKED_DRIVE_FOLDER_NAME}`}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onRequestUploadMp4}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#FF9E2C]/50 bg-[#26180B] px-5 py-2 text-sm font-semibold text-[#FF9E2C] hover:bg-[#382310] transition-colors whitespace-nowrap"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Cargar MP4 / Audio</span>
                  </button>
                </div>
              </>
            ) : sourceFilter === 'demo' && !searchQuery.trim() ? (
              <>
                <p className="text-base font-semibold text-[#F5EFE6]">
                  No has cargado archivos locales todavía
                </p>
                <p className="mt-1 text-sm text-[#9E93A6]">
                  Sube un video MP4 o audio desde tu dispositivo, o cambia el filtro para ver tus episodios de Google Drive.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onRequestUploadMp4}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#FF9E2C] px-5 py-2 text-sm font-bold text-[#170F05] hover:bg-[#FFB357] transition-colors whitespace-nowrap"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Cargar MP4 / Audio</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSourceFilterChange('all')}
                    className="min-h-[44px] rounded-xl border border-white/15 bg-[#1B1620] px-4 py-2 text-sm font-medium text-[#F5EFE6] hover:border-[#FF9E2C] whitespace-nowrap"
                  >
                    Ver todos los episodios
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-base font-semibold text-[#F5EFE6]">
                  No hay episodios que coincidan con tu búsqueda
                </p>
                <p className="mt-1 text-sm text-[#9E93A6]">
                  Prueba otro término o cambia el filtro de origen para ver más podcasts.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    onSourceFilterChange('all');
                  }}
                  className="mt-4 min-h-[44px] rounded-xl border border-white/15 bg-[#1B1620] px-4 py-2 text-sm font-medium text-[#F5EFE6] hover:border-[#FF9E2C]"
                >
                  Restablecer filtros
                </button>
              </>
            )}
          </div>
        )
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
          {episodes.map((ep) => {
            const isActive = ep.id === activeEpisodeId;
            const isCurrentlyPlaying = isActive && isPlaying;
            const epIsVideo = isVideoEpisode(ep);
            return (
              <li
                key={ep.id}
                className={`group flex items-center justify-between gap-3 rounded-2xl border p-3.5 transition-colors ${
                  isActive
                    ? 'border-[#FF9E2C]/65 bg-[#1F1713]'
                    : 'border-white/8 bg-[#0E0B11] hover:border-white/20'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  {/* Artwork + Code */}
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/12">
                    <PodcastArtwork theme={ep.artworkTheme} code={ep.code} className="h-full w-full" />
                  </div>

                  {/* Clean unboxed metadata */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#9E93A6]">
                      <span className="font-mono font-semibold text-[#FF9E2C]">{ep.code}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{ep.showName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">
                        {ep.source === 'drive' ? 'Drive' : ep.isLocalUpload ? 'Subido' : 'Local'}
                      </span>
                      {epIsVideo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 shrink-0 font-semibold text-[#2CE6C8]">
                            <Film className="h-3 w-3" />
                            <span>Video MP4</span>
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-0.5 truncate text-sm sm:text-base font-semibold text-[#F5EFE6]">
                      {ep.title}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-[#BFB5C4]">
                      {ep.host} · {ep.category} ·{' '}
                      <span className="font-mono tabular-nums">
                        {ep.fileSizeBytes
                          ? formatFileSize(ep.fileSizeBytes, ep.mediaType)
                          : formatTimecode(ep.durationSec)}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Row Actions */}
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenQr(ep)}
                    aria-label={`Ver código QR del episodio ${ep.code}: ${ep.title}`}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[#2CE6C8]/30 bg-[#0A1E1C] text-[#2CE6C8] hover:bg-[#102E2B] transition-colors"
                  >
                    <QrCode className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectEpisode(ep, !isCurrentlyPlaying)}
                    aria-label={
                      isCurrentlyPlaying
                        ? `Pausar episodio ${ep.code}: ${ep.title}`
                        : `Reproducir episodio ${ep.code}: ${ep.title}`
                    }
                    className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                      isCurrentlyPlaying
                        ? 'border-[#FF9E2C] bg-[#FF9E2C] text-[#170F05]'
                        : 'border-white/15 bg-[#1B1620] text-[#F5EFE6] hover:border-[#FF9E2C]'
                    }`}
                  >
                    {isCurrentlyPlaying ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
