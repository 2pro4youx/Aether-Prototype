import React, { useState } from 'react';
import { Check, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/useOnlineStatus';
import type { ColorPalette } from '../types';

interface PWAInstallButtonProps {
  activePalette?: ColorPalette;
  darkMode?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  activePalette,
  darkMode = true,
  className = '',
}) => {
  const { isInstalled, isIOS, isOfflineReady, canInstall, canInstallNatively, install } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold border ${
          darkMode
            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
        } ${className}`}
      >
        <Check className="w-3.5 h-3.5" />
        Installed App
      </span>
    );
  }

  if (!canInstall) {
    return isOfflineReady ? (
      <span
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border ${
          darkMode
            ? 'bg-white/5 border-white/10 text-slate-300'
            : 'bg-slate-100 border-slate-200 text-slate-600'
        } ${className}`}
      >
        <Check className="w-3.5 h-3.5 text-emerald-400" />
        Offline Ready
      </span>
    ) : null;
  }

  const handleInstallClick = async () => {
    const result = await install();
    if (result === 'ios') {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        style={
          activePalette
            ? {
                background: `${activePalette.primary}20`,
                borderColor: `${activePalette.primary}45`,
                color: darkMode ? '#ffffff' : activePalette.primary,
              }
            : undefined
        }
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition hover:brightness-110 active:scale-[0.98] cursor-pointer ${
          !activePalette
            ? darkMode
              ? 'bg-white/10 border-white/15 text-white'
              : 'bg-slate-900 text-white border-slate-900'
            : ''
        } ${className}`}
      >
        {isIOS && !canInstallNatively ? (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{isIOS && !canInstallNatively ? 'Install on iPhone / iPad' : 'Install Aether App'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 shadow-2xl space-y-4 ${
              darkMode
                ? 'bg-[#09090d] border-white/15 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-bold">Install Aether on iOS</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className={`text-xs leading-relaxed ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
              Install Aether as an offline standalone app on your home screen:
            </p>
            <ol className={`space-y-2 text-xs ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
              <li className="flex items-center gap-2">
                <span className="font-bold text-sky-400">1.</span>
                <span>Tap the</span>
                <Share className="w-3.5 h-3.5 inline text-sky-400" />
                <span className="font-semibold">Share</span>
                <span>button in Safari.</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="font-bold text-sky-400">2.</span>
                <span>
                  Scroll down and tap <strong className="font-semibold">Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="font-bold text-sky-400">3.</span>
                <span>
                  Tap <strong className="font-semibold">Add</strong> to launch offline anytime.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className={`w-full py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                darkMode
                  ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-900 text-white'
              }`}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
