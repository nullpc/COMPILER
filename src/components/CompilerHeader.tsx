import { 
  Play, 
  CheckCircle, 
  Save, 
  FolderOpen, 
  FileCode, 
  BookOpen, 
  HelpCircle, 
  Download, 
  Upload, 
  Printer,
  Home,
  FilePlus,
  Share2,
  Bug,
  GraduationCap,
  Cpu,
  Library
} from 'lucide-react';
import { CompilerTheme, ExecutionEngineMode } from '../types/compiler';
import { PWAInstallButton } from './PWAInstallButton';

interface CompilerHeaderProps {
  filename: string;
  isModified: boolean;
  savedCount: number;
  theme: CompilerTheme;
  compilerName?: string;
  compilerSubtitle?: string;
  engineMode?: ExecutionEngineMode;
  gccAvailable?: boolean;
  activeLabBadge?: string | null;
  onEngineModeChange?: (mode: ExecutionEngineMode) => void;
  onThemeChange: (theme: CompilerTheme) => void;
  onRun: () => void;
  onCompile: () => void;
  onSave: () => void;
  onNewFile?: () => void;
  onStartDebug?: () => void;
  onOpenShare?: () => void;
  onOpenLabMode?: () => void;
  onOpenSavedDrawer: () => void;
  onOpenCodeBank?: () => void;
  onOpenExamples: () => void;
  onOpenPasteModal: () => void;
  onOpenShortcuts: () => void;
  onOpenLabReport: () => void;
  onDownload: () => void;
  onImportClick: () => void;
  onBackToPortal?: () => void;
}

export function CompilerHeader({
  filename,
  isModified,
  savedCount,
  theme,
  compilerName = 'CForge',
  compilerSubtitle = 'Developed by Maaz Patwekar',
  engineMode = 'browser',
  gccAvailable = false,
  activeLabBadge = null,
  onEngineModeChange,
  onThemeChange,
  onRun,
  onCompile,
  onSave,
  onNewFile,
  onStartDebug,
  onOpenShare,
  onOpenLabMode,
  onOpenSavedDrawer,
  onOpenCodeBank,
  onOpenExamples,
  onOpenPasteModal,
  onOpenShortcuts,
  onOpenLabReport,
  onDownload,
  onImportClick,
  onBackToPortal
}: CompilerHeaderProps) {
  return (
    <header className="border-b border-neutral-800 bg-[#090b10] text-neutral-100 select-none">
      {/* Top Identity Row */}
      <div className="max-w-[1580px] mx-auto px-3 sm:px-6 py-2 sm:py-2.5 flex flex-col md:flex-row md:items-center md:justify-between gap-2 sm:gap-3">
        {/* Brand Lockup + Mobile Active File Chip */}
        <div className="flex items-center justify-between gap-2 w-full md:w-auto min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {onBackToPortal && (
              <button
                onClick={onBackToPortal}
                className="p-1.5 sm:px-2.5 sm:py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
                title="Return to Overview & Guides"
                aria-label="Return to Overview & Guides"
              >
                <Home size={14} className="text-blue-400" />
                <span className="hidden sm:inline">Overview &amp; Guides</span>
              </button>
            )}

            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-gradient-to-br from-amber-500 via-orange-600 to-rose-600 border border-amber-400/50 flex items-center justify-center text-white font-mono font-black text-xs sm:text-sm shadow-md shadow-orange-950/30 shrink-0">
              CF
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="font-bold text-sm sm:text-base tracking-tight text-white font-sans truncate">
                  {compilerName}
                </span>
                <span className="text-[10px] bg-blue-950 text-blue-300 border border-blue-800/80 px-1.5 py-0.5 rounded font-mono font-medium leading-none shrink-0">
                  v3.2
                </span>
              </div>
              <div className="hidden sm:flex text-[11px] text-amber-400 font-medium items-center gap-1.5 font-sans">
                <span>{compilerSubtitle}</span>
              </div>
            </div>
          </div>

          {/* Compact Mobile Active File Pill */}
          <div className="flex md:hidden items-center gap-1.5 px-2 py-1 bg-neutral-900 border border-neutral-800 rounded-lg text-[11px] font-mono shrink-0 max-w-[140px]">
            <FileCode size={12} className="text-blue-400 shrink-0" />
            <span className="text-white font-semibold truncate">{filename}</span>
            {isModified && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
                title="Unsaved changes"
              />
            )}
          </div>
        </div>

        {/* Desktop Current Active File Info */}
        <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-neutral-900 border border-neutral-800 rounded-lg text-xs font-mono shrink-0">
          <FileCode size={14} className="text-blue-400" />
          <span className="text-white font-semibold">{filename}</span>
          {isModified && (
            <span className="text-amber-400 text-[10px] bg-amber-950/60 border border-amber-800/50 px-1.5 py-0.5 rounded leading-none">
              Unsaved
            </span>
          )}
        </div>

        {/* Action Controls & Modal Triggers */}
        <div className="grid grid-cols-5 md:flex md:items-center gap-1 sm:gap-1.5 md:gap-2 w-full md:w-auto">
          {/* Theme switcher */}
          <div className="hidden xl:flex items-center gap-1 bg-neutral-900 p-1 border border-neutral-800 rounded-lg text-xs">
            <button
              onClick={() => onThemeChange('retro-dos')}
              title="Classic Borland Turbo C Blue"
              className={`px-2 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                theme === 'retro-dos' ? 'bg-blue-900 text-white font-bold' : 'text-neutral-400 hover:text-white'
              }`}
            >
              DOS Blue
            </button>
            <button
              onClick={() => onThemeChange('modern-dark')}
              title="Modern Dark Studio"
              className={`px-2 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                theme === 'modern-dark' ? 'bg-neutral-800 text-white font-bold' : 'text-neutral-400 hover:text-white'
              }`}
            >
              Modern
            </button>
            <button
              onClick={() => onThemeChange('amber-crt')}
              title="Retro Amber Phosphor CRT"
              className={`px-2 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                theme === 'amber-crt' ? 'bg-amber-950 text-amber-300 font-bold' : 'text-neutral-400 hover:text-white'
              }`}
            >
              CRT
            </button>
          </div>

          {/* Saved Codes Drawer Button - KEY USER FEATURE */}
          <button
            onClick={onOpenSavedDrawer}
            className="flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700/80 rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap min-w-0"
            title="Open Saved Codes Library (F3)"
          >
            <FolderOpen size={13} className="text-amber-400 shrink-0" />
            <span className="sm:hidden">Saved</span>
            <span className="hidden sm:inline">Saved Codes</span>
            <span className="px-1 sm:px-1.5 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-full text-[9px] sm:text-[10px] font-mono font-bold leading-none shrink-0">
              {savedCount}
            </span>
          </button>

          {/* Quick Save Button */}
          <button
            onClick={onSave}
            className={`flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer border whitespace-nowrap min-w-0 ${
              isModified
                ? 'bg-amber-600 hover:bg-amber-500 text-neutral-950 border-amber-400 shadow-xs'
                : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border-neutral-700'
            }`}
            title="Save Current Code to Browser (F2)"
          >
            <Save size={13} className="shrink-0" />
            <span>Save</span>
            <span className="hidden lg:inline">(F2)</span>
          </button>

          {/* Export Code PDF Button */}
          <button
            onClick={onOpenLabReport}
            className="flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1.5 bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/30 hover:to-orange-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer shadow-xs whitespace-nowrap min-w-0"
            title="Export Student Code Sheet (PDF / Print)"
          >
            <Printer size={13} className="text-amber-400 shrink-0" />
            <span className="sm:hidden">PDF</span>
            <span className="hidden sm:inline">Export PDF</span>
          </button>

          {/* Compile Button */}
          <button
            onClick={onCompile}
            className="flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0"
            title="Compile & Syntax Check (Alt+F9)"
          >
            <CheckCircle size={13} className="text-emerald-400 shrink-0" />
            <span className="sm:hidden">Check</span>
            <span className="hidden sm:inline">Compile</span>
            <span className="hidden lg:inline">(Alt+F9)</span>
          </button>

          {/* Run Button (Primary) */}
          <button
            onClick={onRun}
            className="flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-neutral-950 font-bold text-[11px] sm:text-xs rounded-lg transition-colors cursor-pointer shadow-md whitespace-nowrap min-w-0"
            title="Run Code in Emulator (Ctrl+F9)"
          >
            <Play size={13} className="fill-neutral-950 shrink-0" />
            <span>Run</span>
            <span className="hidden lg:inline">(Ctrl+F9)</span>
          </button>
        </div>
      </div>

      {/* Secondary Fast Utility Bar */}
      <div className="relative bg-neutral-950 border-t border-neutral-800/80 px-3 sm:px-6 py-1.5 text-xs text-neutral-400">
        <div className="max-w-[1580px] mx-auto flex items-center justify-between overflow-x-auto no-scrollbar gap-4 pr-6 sm:pr-0">
          <div className="flex items-center gap-3 shrink-0">
            {onNewFile && (
              <>
                <button
                  onClick={onNewFile}
                  className="hover:text-amber-300 text-amber-400 font-medium transition-colors flex items-center gap-1 cursor-pointer"
                  title="Create a new file with default Hello World in C"
                >
                  <FilePlus size={12} className="text-amber-400" />
                  <span>New (main.c)</span>
                </button>
                <span>·</span>
              </>
            )}
            <button
              onClick={onOpenExamples}
              className="hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
            >
              <BookOpen size={12} className="text-blue-400" />
              <span>Syllabus Examples</span>
            </button>
            {onOpenCodeBank && (
              <>
                <span>·</span>
                <button
                  onClick={onOpenCodeBank}
                  className="hover:text-cyan-300 text-cyan-400 font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  title="Browse 15 C & 15 C++ beginner programs (Code Bank)"
                >
                  <Library size={12} />
                  <span>Code Bank</span>
                </button>
              </>
            )}
            <span>·</span>
            <button
              onClick={onOpenPasteModal}
              className="hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
            >
              <FileCode size={12} className="text-purple-400" />
              <span>Paste / Insert Code</span>
            </button>
            <span>·</span>
            <button
              onClick={onImportClick}
              className="hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
            >
              <Upload size={12} className="text-emerald-400" />
              <span>Import .C / .CPP</span>
            </button>
            <span>·</span>
            <button
              onClick={onDownload}
              className="hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
            >
              <Download size={12} className="text-sky-400" />
              <span>Download</span>
            </button>
            {onStartDebug && (
              <>
                <span>·</span>
                <button
                  onClick={onStartDebug}
                  className="hover:text-amber-300 text-amber-400 font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  title="Step-by-step line debugger & variable/array/pointer visualizer"
                >
                  <Bug size={12} />
                  <span>Step Debug</span>
                </button>
              </>
            )}
            {onOpenLabMode && (
              <>
                <span>·</span>
                <button
                  onClick={onOpenLabMode}
                  className="hover:text-emerald-300 text-emerald-400 font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  title="Lab Assignments & Faculty Auto-Grader Mode"
                >
                  <GraduationCap size={13} />
                  <span>Lab Mode</span>
                  {activeLabBadge && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold leading-none">
                      {activeLabBadge}
                    </span>
                  )}
                </button>
              </>
            )}
            {onOpenShare && (
              <>
                <span>·</span>
                <button
                  onClick={onOpenShare}
                  className="hover:text-sky-300 text-sky-400 font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  title="Generate instant shareable link for this project"
                >
                  <Share2 size={12} />
                  <span>Share Link</span>
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Engine Mode Toggle: Browser Engine (Default, Offline) vs Strict GCC/G++ */}
            {onEngineModeChange && (
              <div
                className="flex items-center gap-0.5 bg-neutral-900 border border-neutral-800 rounded-md p-0.5 text-[10px] font-mono"
                title={
                  gccAvailable
                    ? 'Switch between instant offline Browser Engine and native Linux GCC/G++'
                    : 'Browser Engine active (Strict GCC/G++ requires backend server)'
                }
              >
                <Cpu size={11} className="text-neutral-400 mx-1 shrink-0" />
                <button
                  type="button"
                  onClick={() => onEngineModeChange('browser')}
                  className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                    engineMode === 'browser'
                      ? 'bg-emerald-600 text-neutral-950'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Browser
                </button>
                <button
                  type="button"
                  onClick={() => onEngineModeChange('gcc')}
                  className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                    engineMode === 'gcc'
                      ? 'bg-sky-500 text-neutral-950'
                      : gccAvailable
                      ? 'text-sky-300 hover:text-white'
                      : 'text-neutral-500 hover:text-neutral-300'
                  }`}
                >
                  <span>Strict GCC</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      gccAvailable ? 'bg-emerald-400' : 'bg-neutral-600'
                    }`}
                  />
                </button>
              </div>
            )}

            <PWAInstallButton compact />

            <button
              onClick={onOpenShortcuts}
              className="hover:text-white transition-colors flex items-center gap-1 cursor-pointer text-neutral-400 font-mono text-[11px]"
            >
              <HelpCircle size={12} />
              <span>Help</span>
            </button>
          </div>
        </div>
        {/* Mobile right-edge fade scroll hint */}
        <div
          aria-hidden="true"
          className="pointer-events-none md:hidden absolute top-0 right-0 bottom-0 w-10 bg-gradient-to-l from-neutral-950 via-neutral-950/80 to-transparent"
        />
      </div>
    </header>
  );
}
