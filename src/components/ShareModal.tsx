import React, { useMemo, useState } from 'react';
import { Check, Copy, Files, Link2, Share2, Terminal, X } from 'lucide-react';
import { ProjectFile } from '../types/compiler';
import { encodeCodeShareUrl } from '../services/shareService';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  files: ProjectFile[];
  activeFile: string;
  stdin: string;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  files,
  activeFile,
  stdin,
}) => {
  const [includeStdin, setIncludeStdin] = useState(Boolean(stdin.trim()));
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => {
    if (!isOpen) return '';
    return encodeCodeShareUrl({
      activeFile,
      files,
      stdin: includeStdin ? stdin : undefined,
    });
  }, [isOpen, files, activeFile, stdin, includeStdin]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback selection copy
      const input = document.getElementById('cforge-share-url-input') as HTMLInputElement | null;
      if (input) {
        input.select();
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2200);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-700/90 bg-[#0d111a] text-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5 bg-[#090c14]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Share2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Shareable Code Link</h2>
              <p className="text-[11px] text-slate-400">
                Instant link — zero login required, opens and runs exact code
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-800/90 border border-slate-700 px-2.5 py-1 text-slate-300 font-medium">
              <Files className="w-3.5 h-3.5 text-sky-400" />
              {files.length} {files.length === 1 ? 'file' : 'project files'} ({files.map((f) => f.name).join(', ')})
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-slate-800/90 border border-slate-700 px-2.5 py-1 text-slate-400 font-mono text-[11px]">
              {shareUrl.length.toLocaleString()} chars
            </span>
          </div>

          {stdin.trim().length > 0 && (
            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
              <input
                type="checkbox"
                checked={includeStdin}
                onChange={(e) => setIncludeStdin(e.target.checked)}
                className="rounded border-slate-600 bg-slate-800 text-sky-500 focus:ring-sky-500"
              />
              <Terminal className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Include current stdin input buffer in link</span>
            </label>
          )}

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Direct Link (WhatsApp / Classroom / Email ready)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2 className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="cforge-share-url-input"
                  type="text"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.target.select()}
                  className="w-full rounded-lg border border-slate-700 bg-[#070a10] pl-8 pr-3 py-2 text-xs font-mono text-sky-300 focus:outline-none focus:border-sky-500"
                />
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors shrink-0 ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-sky-600 hover:bg-sky-500 text-white'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied!' : 'Copy Link'}</span>
              </button>
            </div>
            {shareUrl.length > 6000 && (
              <p className="mt-2 text-[11px] text-amber-300">
                Large program detected — link is compressed, though some chat apps shorten URLs over 8,000 characters.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
