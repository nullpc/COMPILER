import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;
  if (!canInstall && !isIOS) return null;

  return (
    <>
      <button
        type="button"
        onClick={canInstall ? () => void promptInstall() : () => setShowIOSGuide(true)}
        className={`inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20 hover:border-emerald-400/50 transition-colors font-semibold whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
        } ${className}`}
        title="Install CForge as an offline app on your device"
      >
        {isIOS ? <Smartphone className="w-3.5 h-3.5 shrink-0" /> : <Download className="w-3.5 h-3.5 shrink-0" />}
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-700 bg-[#0d111a] p-5 shadow-2xl text-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                <span>Install CForge on iPhone / iPad</span>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 text-slate-400 hover:text-white rounded"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed mb-3">
              Use CForge offline in college labs without Wi-Fi (including compilation and A4 PDF report export):
            </p>
            <ol className="text-xs text-slate-300 space-y-2 list-decimal list-inside bg-slate-900/80 border border-slate-800 rounded-lg p-3">
              <li>Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.</li>
              <li>Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.</li>
              <li>Tap <strong className="text-emerald-300">Add</strong> to launch CForge offline anytime.</li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
};
