import {
  AlertCircle,
  CheckCircle2,
  FolderLock,
  FolderPlus,
  Lock,
  Radio,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { LOCKED_DRIVE_FOLDER_NAME, type PodcastEpisode } from '../utils/jukeboxLogic';

interface DriveDatabasePanelProps {
  isAdminMode: boolean;
  isStudioVisible: boolean;
  isConnected: boolean;
  isLoggingIn: boolean;
  isSyncing: boolean;
  lockedFolderFound: boolean;
  driveEpisodeCount: number;
  errorMessage: string | null;
  statusMessage: string | null;
  episodes: PodcastEpisode[];
  onSignIn: () => void;
  onToggleStudio: () => void;
  onRefreshSync: () => void;
  onRequestCreateLockedFolder: () => void;
  onRequestSaveManifest: () => void;
}

export function DriveDatabasePanel({
  isAdminMode,
  isStudioVisible,
  isConnected,
  isLoggingIn,
  isSyncing,
  lockedFolderFound,
  driveEpisodeCount,
  errorMessage,
  statusMessage,
  onSignIn,
  onToggleStudio,
  onRefreshSync,
  onRequestCreateLockedFolder,
  onRequestSaveManifest,
}: DriveDatabasePanelProps) {
  return (
    <section
      id="drive-database"
      aria-label={`Fuente exclusiva ${LOCKED_DRIVE_FOLDER_NAME}`}
      className="rounded-[24px] border border-white/10 bg-[#130F17] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2CE6C8]/35 bg-[#0B2220] text-[#2CE6C8]">
            <FolderLock className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-2xl font-extrabold tracking-wide text-[#F5EFE6]">
                Carpeta Exclusiva: {LOCKED_DRIVE_FOLDER_NAME}
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#FF2E7E]/40 bg-[#250E19] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FF8BB7]">
                <Lock className="h-3 w-3" />
                <span>Acceso externo bloqueado</span>
              </span>
            </div>
            <p className="mt-1 text-sm text-[#BFB5C4] max-w-2xl">
              Esta consola está vinculada únicamente a la carpeta{' '}
              <strong className="text-[#F5EFE6]">{LOCKED_DRIVE_FOLDER_NAME}</strong>. Ningún otro usuario puede abrir ni conectar su Google Drive personal a la jukebox.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleStudio}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#FF2E7E]/45 bg-[#250E19] px-4 py-2 text-xs font-semibold text-[#FF8BB7] hover:bg-[#351324] transition-colors whitespace-nowrap"
          >
            <Radio className="h-4 w-4" />
            <span>{isStudioVisible ? 'Ocultar Cabina de Radio' : 'Abrir Cabina de Radio'}</span>
          </button>

          {/* Owner Google Sign-In button (owner email verified via isAuthorizedDriveOwner) */}
          {!isConnected && (
            <button
              type="button"
              onClick={onSignIn}
              disabled={isLoggingIn}
              className="gsi-material-button"
              data-admin-mode={isAdminMode ? '1' : '0'}
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isLoggingIn ? 'Validando propietario...' : 'Conectar PODCAST 2026 (Google)'}
                </span>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* Feedback messages */}
      {errorMessage && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#FF2E7E]/40 bg-[#2A0E1A] px-4 py-3 text-sm text-[#FFD2E3]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-[#FF2E7E]" />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#2CE6C8]/35 bg-[#09211F] px-4 py-3 text-sm text-[#B8F5EB]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2CE6C8]" />
          <span>{statusMessage}</span>
        </div>
      )}

      {isConnected ? (
        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Locked Folder Status & Sync */}
          <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#0D0A10] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#BFB5C4]">
                <ShieldCheck className="h-4 w-4 text-[#2CE6C8]" />
                <span>
                  Carpeta fija:{' '}
                  <strong className="text-[#F5EFE6]">{LOCKED_DRIVE_FOLDER_NAME}</strong>
                </span>
              </span>
              <span className="font-mono text-xs tabular-nums text-[#2CE6C8]">
                {driveEpisodeCount} archivos multimedia
              </span>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex-1 min-h-[44px] flex items-center justify-between rounded-xl border border-[#2CE6C8]/30 bg-[#17121C] px-3.5 text-sm text-[#F5EFE6]">
                <span className="font-mono text-xs sm:text-sm">
                  Google Drive / {LOCKED_DRIVE_FOLDER_NAME}
                </span>
                <Lock className="h-4 w-4 shrink-0 text-[#2CE6C8]" />
              </div>

              <button
                type="button"
                onClick={onRefreshSync}
                disabled={isSyncing}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#2CE6C8] px-4 py-2 text-xs font-semibold text-[#051211] hover:bg-[#52F0D6] transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Sincronizando...' : `Sincronizar ${LOCKED_DRIVE_FOLDER_NAME}`}</span>
              </button>
            </div>

            {!lockedFolderFound && !isSyncing ? (
              <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-[#FF9E2C]/35 bg-[#22160A] p-3 text-xs text-[#F8DFC0] sm:flex-row sm:items-center sm:justify-between">
                <span>
                  No se encontró la carpeta <strong>{LOCKED_DRIVE_FOLDER_NAME}</strong> en la raíz del propietario.
                </span>
                <button
                  type="button"
                  onClick={onRequestCreateLockedFolder}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FF9E2C] px-3 py-1.5 text-xs font-semibold text-[#160E05] hover:bg-[#FFB257] transition-colors whitespace-nowrap shrink-0"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span>Crear {LOCKED_DRIVE_FOLDER_NAME}</span>
                </button>
              </div>
            ) : (
              driveEpisodeCount === 0 &&
              !isSyncing && (
                <p className="mt-3 text-xs leading-relaxed text-[#9E93A6]">
                  La carpeta {LOCKED_DRIVE_FOLDER_NAME} está lista, sin archivos detectados todavía. Sube archivos .mp4, .mp3, .m4a o .wav (o subcarpetas 801, 802, 803, 804) dentro de {LOCKED_DRIVE_FOLDER_NAME}.
                </p>
              )
            )}
          </div>

          {/* Save Locked Manifest (Confirmation-gated) */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-[#0D0A10] p-4">
            <div>
              <h3 className="text-sm font-semibold text-[#F5EFE6]">
                Índice de {LOCKED_DRIVE_FOLDER_NAME}
              </h3>
              <p className="mt-1 text-xs text-[#9E93A6]">
                Guarda el archivo jukebox-podcasts.json dentro de {LOCKED_DRIVE_FOLDER_NAME} con los códigos 801-1 a 804-4 asignados.
              </p>
            </div>

            <button
              type="button"
              onClick={onRequestSaveManifest}
              disabled={!lockedFolderFound || driveEpisodeCount === 0}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#FF9E2C]/40 bg-[#26190B] px-4 py-2 text-xs font-semibold text-[#FF9E2C] hover:bg-[#33210E] transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Save className="h-4 w-4" />
              <span>Guardar índice en {LOCKED_DRIVE_FOLDER_NAME}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-white/8 pt-5 text-xs text-[#BFB5C4]">
          <div className="rounded-xl border border-white/8 bg-[#0D0A10] p-3.5">
            <p className="font-semibold text-[#F5EFE6]">1. Carpeta única fijada</p>
            <p className="mt-1 text-[#9E93A6]">
              Solo se lee contenido de la carpeta {LOCKED_DRIVE_FOLDER_NAME} y sus grupos 801, 802, 803 y 804.
            </p>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#0D0A10] p-3.5">
            <p className="font-semibold text-[#F5EFE6]">2. Sin conexión externa</p>
            <p className="mt-1 text-[#9E93A6]">
              No hay selector de cuentas ni opción para que otros usuarios abran su Google Drive en la consola.
            </p>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#0D0A10] p-3.5">
            <p className="font-semibold text-[#F5EFE6]">3. Acceso directo por QR</p>
            <p className="mt-1 text-[#9E93A6]">
              Cada disco (801-1 a 804-4) conserva su enlace y tarjeta QR para escucharlo al instante.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
