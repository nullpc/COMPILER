import React, { useRef, useEffect, useState } from 'react';
import { ExecutionResult, CompilerTheme, DebugTraceResult, ExecutionEngineMode } from '../types/compiler';
import { renderBgiCommandsToCanvas } from '../engine/bgiRenderer';
import { DebuggerPanel } from './DebuggerPanel';
import {
  Terminal,
  Shapes,
  AlertTriangle,
  Eraser,
  Copy,
  Check,
  RefreshCw,
  Send,
  Keyboard,
  Play,
  Bug
} from 'lucide-react';

interface OutputConsoleProps {
  result: ExecutionResult | null;
  isRunning: boolean;
  theme: CompilerTheme;
  customStdin: string;
  onCustomStdinChange: (val: string) => void;
  onRunWithCustomStdin: (val: string) => void;
  onClear: () => void;
  onReRun: () => void;
  onSendInput: (input: string) => void;
  debugTrace?: DebugTraceResult | null;
  debugStepIndex?: number;
  onDebugStepChange?: (idx: number) => void;
  onStartDebugTrace?: () => void;
  onClearDebugTrace?: () => void;
  engineMode?: ExecutionEngineMode;
}

export function OutputConsole({
  result,
  isRunning,
  customStdin,
  onCustomStdinChange,
  onRunWithCustomStdin,
  onClear,
  onReRun,
  onSendInput,
  debugTrace = null,
  debugStepIndex = 0,
  onDebugStepChange,
  onStartDebugTrace,
  onClearDebugTrace,
  engineMode = 'browser'
}: OutputConsoleProps) {
  const [activeTab, setActiveTab] = useState<'console' | 'input' | 'graphics' | 'diagnostics' | 'debugger'>('console');
  const [consoleInput, setConsoleInput] = useState('');
  const [isCopied, setIsCopied] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const terminalScrollRef = useRef<HTMLDivElement>(null);

  // Auto-switch to debugger tab whenever a fresh debug trace starts
  useEffect(() => {
    if (debugTrace) {
      setActiveTab('debugger');
    }
  }, [debugTrace]);

  // Auto switch to graphics tab if graphics output is detected, or diagnostics on failure
  useEffect(() => {
    if (result?.hasGraphics && result.graphicsCommands.length > 0) {
      const hasDrawable = result.graphicsCommands.some(
        (c) => c.type !== 'init' && c.type !== 'color' && c.type !== 'bkcolor'
      );
      if (hasDrawable) {
        setActiveTab('graphics');
        return;
      }
    }
    if (result && result.errors.length > 0 && !result.success) {
      setActiveTab('diagnostics');
    } else if (result && (activeTab === 'input' || activeTab === 'debugger')) {
      setActiveTab('console');
    }
  }, [result]);

  // Auto scroll console to bottom
  useEffect(() => {
    if (terminalScrollRef.current) {
      terminalScrollRef.current.scrollTop = terminalScrollRef.current.scrollHeight;
    }
  }, [result?.logs, isRunning]);

  // Render BGI graphics commands onto canvas via shared renderer
  useEffect(() => {
    if (activeTab !== 'graphics' || !canvasRef.current || !result) return;
    renderBgiCommandsToCanvas(canvasRef.current, result.graphicsCommands);
  }, [result?.graphicsCommands, activeTab]);

  const handleInputSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (consoleInput.trim() || consoleInput === '0') {
      onSendInput(consoleInput);
      setConsoleInput('');
    }
  };

  const handleCopyLogs = () => {
    if (!result) return;
    const allText = result.logs.map((l) => l.text).join('\n');
    navigator.clipboard.writeText(allText);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const errorCount = result?.errors.filter((e) => e.severity === 'error').length || 0;
  const warningCount = result?.errors.filter((e) => e.severity === 'warning').length || 0;
  const hasCustomInput = customStdin.trim().length > 0;

  return (
    <div className="flex flex-col h-full bg-[#050608] rounded-xl border border-neutral-800 overflow-hidden shadow-xl text-neutral-100">
      {/* Console Tabs & Actions */}
      <div className="bg-neutral-900/90 border-b border-neutral-800 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs select-none">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 flex-wrap">
          <button
            onClick={() => setActiveTab('console')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              activeTab === 'console'
                ? 'bg-neutral-800 text-white font-semibold shadow-xs'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Terminal size={13} className="text-emerald-400" />
            <span>Output</span>
          </button>

          <button
            onClick={() => setActiveTab('input')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              activeTab === 'input'
                ? 'bg-neutral-800 text-white font-semibold shadow-xs'
                : 'text-neutral-400 hover:text-white'
            }`}
            title="Provide multi-line stdin inputs for heavy programs (scanf / cin)"
          >
            <Keyboard size={13} className="text-sky-400" />
            <span>Custom Input</span>
            {hasCustomInput && <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />}
          </button>

          <button
            onClick={() => setActiveTab('graphics')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              activeTab === 'graphics'
                ? 'bg-neutral-800 text-white font-semibold shadow-xs'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Shapes size={13} className="text-purple-400" />
            <span>Graphics</span>
            {result?.hasGraphics && (
              <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
            )}
          </button>

          <button
            onClick={() => setActiveTab('debugger')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              activeTab === 'debugger'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40 font-semibold shadow-xs'
                : 'text-neutral-400 hover:text-white'
            }`}
            title="Step-by-step line execution & variable/array/pointer dry-run visualizer"
          >
            <Bug size={13} className="text-amber-400" />
            <span>Dry-Run</span>
            {debugTrace && debugTrace.steps.length > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            )}
          </button>

          <button
            onClick={() => setActiveTab('diagnostics')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              activeTab === 'diagnostics'
                ? 'bg-neutral-800 text-white font-semibold shadow-xs'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <AlertTriangle size={13} className={errorCount > 0 ? 'text-rose-400' : 'text-neutral-400'} />
            <span>Diagnostics</span>
            {(errorCount > 0 || warningCount > 0) && (
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-300">
                {errorCount}E · {warningCount}W
              </span>
            )}
          </button>
        </div>

        {/* Console Action Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleCopyLogs}
            className="p-1.5 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded transition-colors cursor-pointer"
            title="Copy Output"
          >
            {isCopied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
          </button>

          <button
            onClick={onClear}
            className="p-1.5 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded transition-colors cursor-pointer"
            title="Clear Console (clrscr)"
          >
            <Eraser size={13} />
          </button>

          <button
            onClick={onReRun}
            className="p-1.5 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded transition-colors cursor-pointer"
            title="Re-run (Ctrl+F9)"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* Main Screen Body */}
      <div className="relative flex-1 overflow-hidden bg-black flex flex-col">
        {/* Tab 1: Authentic DOS Console Screen */}
        {activeTab === 'console' && (
          <div
            ref={terminalScrollRef}
            className="flex-1 p-4 overflow-y-auto font-mono text-xs leading-relaxed text-[#55ff55] selection:bg-[#00aa00] selection:text-black space-y-1"
          >
            {!result && !isRunning && (
              <div className="text-neutral-500 space-y-2 py-4">
                <p>CForge Advanced C &amp; C++ Runtime initialized.</p>
                <p>Supports pointers, structs, linked lists, trees, STL, macros, conio.h, and BGI graphics.</p>
                <p className="text-neutral-600">
                  Press <span className="text-neutral-400">Ctrl + F9</span> or click{' '}
                  <span className="text-emerald-400">RUN</span> above.
                </p>
              </div>
            )}

            {isRunning && (
              <div className="text-amber-400 flex items-center gap-2 py-2">
                <span className="animate-spin">◴</span>
                <span>Compiling &amp; executing program...</span>
              </div>
            )}

            {result?.logs.map((log, idx) => (
              <div
                key={idx}
                className={`whitespace-pre-wrap break-words ${
                  log.type === 'stderr'
                    ? 'text-rose-400 font-bold'
                    : log.type === 'system'
                    ? 'text-cyan-400'
                    : 'text-[#e5e5e5]'
                }`}
              >
                {log.text}
              </div>
            ))}

            {result?.pendingInputPrompt && (
              <div className="pt-2 text-amber-300 font-bold flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800 mt-2">
                <span>► {result.pendingInputPrompt}</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('input')}
                  className="text-[11px] font-sans px-2 py-0.5 rounded bg-sky-900/60 hover:bg-sky-800 text-sky-200 border border-sky-700/60 cursor-pointer"
                >
                  Enter Bulk Input
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Multi-line Custom Stdin Input Box (for heavy programs!) */}
        {activeTab === 'input' && (
          <div className="flex-1 p-4 flex flex-col gap-3 bg-[#07090e] overflow-y-auto">
            <div className="space-y-1">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Keyboard size={14} className="text-sky-400" />
                <span>Custom Program Input (stdin)</span>
              </div>
              <p className="text-[11px] text-neutral-400 leading-relaxed">
                Enter all inputs your program expects via <code className="text-amber-300 font-mono">scanf()</code>,{' '}
                <code className="text-amber-300 font-mono">cin</code>, or{' '}
                <code className="text-amber-300 font-mono">getline()</code>, separated by spaces or new lines.
              </p>
            </div>

            <textarea
              value={customStdin}
              onChange={(e) => onCustomStdinChange(e.target.value)}
              placeholder={"Example for array input:\n5\n12 45 7 89 23\n\nExample for menu-driven program:\n1 10 20\n2 5 6\n0"}
              className="flex-1 min-h-[160px] w-full p-3 bg-neutral-950 border border-neutral-800 rounded-lg font-mono text-xs text-white focus:outline-none focus:border-sky-500 resize-none leading-relaxed"
              spellCheck={false}
            />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onCustomStdinChange('')}
                className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg text-xs font-medium cursor-pointer"
              >
                Clear Input
              </button>
              <button
                type="button"
                onClick={() => {
                  onRunWithCustomStdin(customStdin);
                  setActiveTab('console');
                }}
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-neutral-950 font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Play size={12} fill="currentColor" />
                <span>Run with This Input</span>
              </button>
            </div>
          </div>
        )}

        {/* Tab 3: HTML5 Canvas for <graphics.h> */}
        {activeTab === 'graphics' && (
          <div className="flex-1 bg-black flex flex-col items-center justify-center p-3 overflow-auto">
            <div className="relative border border-neutral-800 rounded shadow-2xl bg-black">
              <canvas
                ref={canvasRef}
                width={640}
                height={480}
                className="max-w-full h-auto block aspect-4/3"
              />
              <div className="absolute top-2 right-2 text-[10px] font-mono text-neutral-500 bg-black/70 px-2 py-0.5 rounded">
                640 x 480 BGI VGA
              </div>
            </div>
            <p className="text-xs text-neutral-400 mt-2 font-mono">
              Rendered via Borland BGI (circle, line, rectangle, bar3d, arc, ellipse, poly, putpixel)
            </p>
          </div>
        )}

        {/* Tab 4: Diagnostics & Compiler Errors */}
        {activeTab === 'diagnostics' && (
          <div className="flex-1 p-4 overflow-y-auto space-y-3 font-mono text-xs">
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <span>Compilation &amp; Linker Diagnostics</span>
              <span className="text-neutral-400 text-xs">
                (Runtime: {result?.executionTimeMs || 0} ms)
              </span>
            </div>

            {result?.errors && result.errors.length > 0 ? (
              <div className="space-y-2">
                {result.errors.map((err, i) => (
                  <div
                    key={i}
                    className={`p-3 rounded-lg border ${
                      err.severity === 'error'
                        ? 'bg-rose-950/30 border-rose-800/60 text-rose-300'
                        : 'bg-amber-950/30 border-amber-800/60 text-amber-300'
                    }`}
                  >
                    <div className="flex justify-between font-bold">
                      <span>
                        Line {err.line}: {err.severity.toUpperCase()}
                      </span>
                    </div>
                    <p className="mt-1 font-sans text-xs text-neutral-200">{err.message}</p>
                    {err.codeSnippet && (
                      <pre className="mt-1.5 p-1.5 bg-black/60 rounded text-[11px] text-neutral-400 overflow-x-auto">
                        {err.codeSnippet}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 bg-emerald-950/20 border border-emerald-800/40 rounded-lg text-emerald-300 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Check size={14} className="text-emerald-400" />
                  <span>Success: 0 Errors, 0 Warnings</span>
                </div>
                <p className="text-xs text-neutral-400 font-sans">
                  Compiled cleanly and linked against C/C++ standard runtime libraries.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Tab 5: Step-by-Step Debugger / Dry-Run Visualizer */}
        {activeTab === 'debugger' && (
          <div className="flex-1 min-h-0 overflow-hidden">
            <DebuggerPanel
              trace={debugTrace}
              stepIndex={debugStepIndex}
              onStepChange={(idx) => onDebugStepChange?.(idx)}
              onStartTrace={() => onStartDebugTrace?.()}
              onClearTrace={() => {
                onClearDebugTrace?.();
                setActiveTab('console');
              }}
            />
          </div>
        )}

        {/* Interactive scanf / cin Quick Input Bar */}
        <form
          onSubmit={handleInputSubmit}
          className={`border-t px-3 py-2 flex items-center gap-2 text-xs transition-colors ${
            result?.pendingInputPrompt
              ? 'bg-amber-950/35 border-amber-500/70'
              : 'bg-neutral-900 border-neutral-800'
          }`}
        >
          <span
            className={`font-mono font-bold shrink-0 ${
              result?.pendingInputPrompt ? 'text-amber-300' : 'text-emerald-400'
            }`}
          >
            stdin &gt;
          </span>
          <input
            type="text"
            placeholder={
              result?.pendingInputPrompt
                ? 'Program paused — enter input value(s) and press Enter...'
                : 'Type space-separated inputs for scanf() / cin and press Enter...'
            }
            value={consoleInput}
            onChange={(e) => setConsoleInput(e.target.value)}
            className={`flex-1 bg-neutral-950 border rounded px-2.5 py-1 text-white font-mono text-xs focus:outline-none ${
              result?.pendingInputPrompt
                ? 'border-amber-500/80 focus:border-amber-400'
                : 'border-neutral-700/80 focus:border-emerald-500'
            }`}
          />
          <button
            type="submit"
            className={`px-3 py-1 font-bold rounded text-xs transition-colors flex items-center gap-1 cursor-pointer ${
              result?.pendingInputPrompt
                ? 'bg-amber-500 hover:bg-amber-400 text-neutral-950'
                : 'bg-emerald-600 hover:bg-emerald-500 text-neutral-950'
            }`}
          >
            <span>Send</span>
            <Send size={11} />
          </button>
        </form>
      </div>

      {/* Console Bottom Status */}
      <div className="bg-neutral-950 border-t border-neutral-800 px-3 py-1 flex items-center justify-between text-[11px] font-mono text-neutral-400 select-none">
        <div className="flex items-center gap-2 truncate">
          <span className={engineMode === 'gcc' ? 'text-sky-400 font-bold' : ''}>
            {engineMode === 'gcc' ? 'Strict GNU GCC / G++ (Native)' : 'CForge Browser Engine (Offline · BGI)'}
          </span>
          <span>·</span>
          <span>multi-file .h/.c, STL, dry-run</span>
        </div>
        <div className="shrink-0">
          <span>{result?.executionTimeMs || 0}ms</span>
        </div>
      </div>
    </div>
  );
}
