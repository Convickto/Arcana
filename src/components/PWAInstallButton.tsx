import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="btn-pwa-install"
        onClick={() => void install()}
        aria-label="Instalar ARCANA no dispositivo"
        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D4A359]/65 bg-[#D4A359]/18 px-2.5 text-[11px] font-semibold text-[#F6DD9C] transition-colors hover:border-[#FFE19A] hover:bg-[#D4A359]/28 hover:text-[#FFF3D1] whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Instalar</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-testid="btn-pwa-install-ios"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Como instalar ARCANA no iPhone ou iPad"
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D4A359]/55 bg-[#0C1018]/80 px-2.5 text-[11px] font-medium text-[#F4D38B] transition-colors hover:border-[#FFE19A] whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Instalar</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-ios-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-sm rounded-xl border border-[#D4A359]/45 bg-[#0F131C] p-5 text-[#F5EFE3] shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <h3 id="pwa-ios-title" className="font-display text-base font-bold text-[#F6DD9C]">
                  Instalar no iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar"
                  className="rounded-md p-1 text-[#9C968A] hover:text-[#F5EFE3]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-[#D4CEC2]">
                <li className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[#F4D38B]">1.</span>
                  Toque em <Share className="inline h-4 w-4 text-[#F4D38B]" /> <strong>Compartilhar</strong> no Safari.
                </li>
                <li className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[#F4D38B]">2.</span>
                  Role e escolha <strong>Adicionar à Tela de Início</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg border border-[#D4A359]/60 bg-[#D4A359]/20 py-2.5 text-sm font-semibold text-[#F6DD9C] hover:bg-[#D4A359]/30"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
