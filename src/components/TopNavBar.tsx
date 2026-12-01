import { Lock, LogOut, QrCode, Radio } from 'lucide-react';
import { LOCKED_DRIVE_FOLDER_NAME } from '../utils/jukeboxLogic';

export type ActiveSection = 'jukebox' | 'catalogo' | 'drive' | 'qr' | 'radio';

interface TopNavBarProps {
  activeSection: ActiveSection;
  onSelectSection: (section: ActiveSection) => void;
  isDriveConnected: boolean;
  isLiveRadioOnAir: boolean;
  onSignOutDrive: () => void;
  onOpenQrDirectory: () => void;
  onEnterLiveRadio: () => void;
}

export function TopNavBar({
  activeSection,
  onSelectSection,
  isDriveConnected,
  isLiveRadioOnAir,
  onSignOutDrive,
  onOpenQrDirectory,
  onEnterLiveRadio,
}: TopNavBarProps) {
  const scrollTo = (section: ActiveSection, elementId?: string) => {
    onSelectSection(section);
    if (section === 'qr') {
      onOpenQrDirectory();
      return;
    }
    if (elementId) {
      const el = document.getElementById(elementId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B090C]/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3.5 sm:gap-6 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#top"
          className="font-display text-base sm:text-2xl font-extrabold tracking-wide sm:tracking-wider text-[#F5EFE6] whitespace-nowrap shrink-0 hover:text-[#FF9E2C] transition-colors"
        >
          Radio Westhill
        </a>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#BFB5C4]"
        >
          <button
            type="button"
            onClick={() => scrollTo('jukebox', 'jukebox-stage')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-[#F5EFE6] border-b-2 ${
              activeSection === 'jukebox'
                ? 'border-[#FF9E2C] text-[#F5EFE6]'
                : 'border-transparent'
            }`}
          >
            Jukebox
          </button>
          <button
            type="button"
            onClick={() => scrollTo('catalogo', 'podcast-catalog')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-[#F5EFE6] border-b-2 ${
              activeSection === 'catalogo'
                ? 'border-[#FF9E2C] text-[#F5EFE6]'
                : 'border-transparent'
            }`}
          >
            Catálogo
          </button>
          <button
            type="button"
            onClick={() => scrollTo('drive', 'drive-database')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-[#F5EFE6] border-b-2 ${
              activeSection === 'drive'
                ? 'border-[#FF9E2C] text-[#F5EFE6]'
                : 'border-transparent'
            }`}
          >
            {LOCKED_DRIVE_FOLDER_NAME}
          </button>
          <button
            type="button"
            onClick={() => scrollTo('qr')}
            className={`py-1 whitespace-nowrap shrink-0 transition-colors hover:text-[#F5EFE6] border-b-2 ${
              activeSection === 'qr'
                ? 'border-[#FF9E2C] text-[#F5EFE6]'
                : 'border-transparent'
            }`}
          >
            Acceso QR
          </button>
        </nav>

        {/* Zone 3: Red Live Radio entry + primary QR / Owner status action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectSection('radio');
              onEnterLiveRadio();
            }}
            aria-label="Ingresar a la radio en vivo"
            className={`min-h-[44px] inline-flex items-center gap-1 sm:gap-2 rounded-lg border px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white whitespace-nowrap shrink-0 transition-all shadow-[0_0_16px_rgba(220,38,38,0.38)] ${
              activeSection === 'radio'
                ? 'border-[#FCA5A5] bg-[#EF4444]'
                : 'border-[#F87171]/50 bg-[#DC2626] hover:bg-[#EF4444]'
            }`}
          >
            <Radio className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            <span>Radio en Vivo</span>
            {isLiveRadioOnAir && (
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-white animate-pulse"
              />
            )}
          </button>

          {isDriveConnected ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollTo('drive', 'drive-database')}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#2CE6C8]/40 bg-[#0D211F] px-3 py-2 text-xs font-semibold text-[#2CE6C8] whitespace-nowrap shrink-0 hover:bg-[#132E2B] transition-colors"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{LOCKED_DRIVE_FOLDER_NAME}</span>
              </button>
              <button
                type="button"
                onClick={onSignOutDrive}
                aria-label="Cerrar sesión del propietario"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-white/15 bg-[#19141D] text-[#BFB5C4] hover:text-white hover:border-white/30 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenQrDirectory}
              aria-label="Directorio QR"
              className="min-h-[44px] inline-flex items-center gap-1 sm:gap-2 rounded-lg bg-[#FF9E2C] px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-[#160E05] whitespace-nowrap shrink-0 hover:bg-[#FFB257] transition-colors"
            >
              <QrCode className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
              <span className="sm:hidden">QR</span>
              <span className="hidden sm:inline">Directorio QR</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
