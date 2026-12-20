import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Library,
  Play,
  Search,
  Terminal,
  X,
} from 'lucide-react';
import {
  CODE_BANK_C,
  CODE_BANK_CPP,
  CodeBankProgram,
} from '../data/codeBankPrograms';

interface CodeBankModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadProgram: (program: CodeBankProgram, autoRun?: boolean) => void;
}

export function CodeBankModal({ isOpen, onClose, onLoadProgram }: CodeBankModalProps) {
  const [activeLang, setActiveLang] = useState<'c' | 'cpp'>('c');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const list = activeLang === 'c' ? CODE_BANK_C : CODE_BANK_CPP;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.filename.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }, [list, searchQuery]);

  if (!isOpen) return null;

  const handleCopy = async (item: CodeBankProgram) => {
    try {
      await navigator.clipboard.writeText(item.code);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-w-4xl w-full bg-[#0c0f16] border border-neutral-800 rounded-xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 bg-[#090b10] border-b border-neutral-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-400 shrink-0">
              <Library size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white truncate">
                Code Bank — Quick Starter Programs
              </h3>
              <p className="text-[11px] text-neutral-400 truncate">
                15 simple C programs &amp; 15 simple C++ programs ready to load and run
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1.5 rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
            aria-label="Close Code Bank"
          >
            <X size={18} />
          </button>
        </div>

        {/* Language Tabs + Search */}
        <div className="px-4 sm:px-5 py-3 bg-[#0a0d13] border-b border-neutral-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-800 rounded-lg p-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setActiveLang('c');
                setExpandedId(null);
              }}
              className={`flex-1 sm:flex-none px-4 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                activeLang === 'c'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <span>C Programs</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono leading-none ${
                  activeLang === 'c'
                    ? 'bg-sky-900/60 text-sky-100'
                    : 'bg-neutral-800 text-neutral-400'
                }`}
              >
                {CODE_BANK_C.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveLang('cpp');
                setExpandedId(null);
              }}
              className={`flex-1 sm:flex-none px-4 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                activeLang === 'cpp'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <span>C++ Programs</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono leading-none ${
                  activeLang === 'cpp'
                    ? 'bg-violet-900/60 text-violet-100'
                    : 'bg-neutral-800 text-neutral-400'
                }`}
              >
                {CODE_BANK_CPP.length}
              </span>
            </button>
          </div>

          <div className="relative flex-1 sm:max-w-xs">
            <Search size={14} className="text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeLang === 'c' ? 'C' : 'C++'} programs...`}
              className="w-full rounded-lg border border-neutral-800 bg-neutral-950 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Programs List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-3 content-start">
          {filtered.length === 0 ? (
            <div className="md:col-span-2 text-center py-12 text-xs text-neutral-400">
              No programs match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            filtered.map((item) => {
              const originalIndex = list.findIndex((x) => x.id === item.id) + 1;
              const isExpanded = expandedId === item.id;
              const isCopied = copiedId === item.id;
              const isCpp = item.language === 'cpp';

              return (
                <div
                  key={item.id}
                  className="p-3.5 bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 rounded-xl transition-all flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                            isCpp
                              ? 'bg-violet-500/15 text-violet-300 border border-violet-500/30'
                              : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                          }`}
                        >
                          {String(originalIndex).padStart(2, '0')}
                        </span>
                        <span
                          className={`font-mono text-xs font-bold truncate ${
                            isCpp ? 'text-violet-300' : 'text-sky-300'
                          }`}
                        >
                          {item.filename}
                        </span>
                      </div>
                      {item.sampleInput && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-neutral-950 border border-neutral-800 text-[10px] font-mono text-neutral-400 shrink-0"
                          title="Sample stdin pre-filled when loaded"
                        >
                          <Terminal size={10} className="text-emerald-400" />
                          {item.sampleInput}
                        </span>
                      )}
                    </div>

                    <h4 className="text-xs font-bold text-white">{item.title}</h4>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">{item.description}</p>

                    {isExpanded && (
                      <pre className="mt-2 p-2.5 rounded-lg bg-[#05070b] border border-neutral-800 font-mono text-[10.5px] leading-relaxed text-neutral-200 overflow-x-auto max-h-48">
                        {item.code.trimEnd()}
                      </pre>
                    )}
                  </div>

                  <div className="pt-2 border-t border-neutral-800/80 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="px-2 py-1 rounded-md text-[11px] text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        <span>{isExpanded ? 'Hide' : 'Code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(item)}
                        className="px-2 py-1 rounded-md text-[11px] text-neutral-400 hover:text-white hover:bg-neutral-800 flex items-center gap-1 cursor-pointer transition-colors"
                        title="Copy source code"
                      >
                        {isCopied ? (
                          <>
                            <Check size={12} className="text-emerald-400" />
                            <span className="text-emerald-300">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onLoadProgram(item, false);
                          onClose();
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                          isCpp
                            ? 'bg-neutral-800 hover:bg-violet-600 text-neutral-200 hover:text-white'
                            : 'bg-neutral-800 hover:bg-sky-600 text-neutral-200 hover:text-white'
                        }`}
                      >
                        <span>Load</span>
                        <ArrowRight size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onLoadProgram(item, true);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-neutral-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        title="Load program with sample input and run immediately"
                      >
                        <Play size={11} fill="currentColor" />
                        <span>Run</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
