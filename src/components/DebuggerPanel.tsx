import React, { useEffect, useState } from 'react';
import {
  Bug,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  RefreshCw,
  ArrowRight,
  Layers,
  Terminal,
  AlertCircle,
} from 'lucide-react';
import { DebugTraceResult, DebugVarSnapshot } from '../types/compiler';

interface DebuggerPanelProps {
  trace: DebugTraceResult | null;
  stepIndex: number;
  onStepChange: (index: number) => void;
  onStartTrace: () => void;
  onClearTrace: () => void;
}

export const DebuggerPanel: React.FC<DebuggerPanelProps> = ({
  trace,
  stepIndex,
  onStepChange,
  onStartTrace,
  onClearTrace,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState<number>(650);

  const totalSteps = trace?.steps.length ?? 0;
  const currentStep = trace && totalSteps > 0 ? trace.steps[Math.min(stepIndex, totalSteps - 1)] : null;

  useEffect(() => {
    if (!isPlaying || !trace || totalSteps === 0) return;
    if (stepIndex >= totalSteps - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      onStepChange(Math.min(stepIndex + 1, totalSteps - 1));
    }, speedMs);
    return () => clearTimeout(timer);
  }, [isPlaying, stepIndex, totalSteps, speedMs, trace, onStepChange]);

  // Stop auto-play if trace resets
  useEffect(() => {
    setIsPlaying(false);
  }, [trace]);

  if (!trace) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6 text-center text-slate-400">
        <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400 mb-3">
          <Bug className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-bold text-slate-200 mb-1">Step-by-Step Dry-Run Visualizer</h3>
        <p className="text-xs text-slate-400 max-w-sm leading-relaxed mb-4">
          Execute your program line by line, highlight the active line in the editor, and watch live variable values, array cells, and pointer offsets change on each step.
        </p>
        <button
          type="button"
          onClick={onStartTrace}
          className="inline-flex items-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-4 py-2 transition-colors shadow-lg cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Start Step-by-Step Trace</span>
        </button>
      </div>
    );
  }

  const varEntries = currentStep ? Object.entries(currentStep.variables) : [];
  const scalarAndStructVars = varEntries.filter(
    ([, snap]) => snap.kind === 'scalar' || snap.kind === 'struct'
  );
  const arrayAndPtrVars = varEntries.filter(
    ([, snap]) => snap.kind === 'array' || snap.kind === 'pointer'
  );
  const changedSet = new Set(currentStep?.changedVars ?? []);

  return (
    <div className="flex flex-col h-full bg-[#090d14] text-slate-200 overflow-hidden">
      {/* Control Bar */}
      <div className="px-3 py-2 bg-[#0d121c] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onStepChange(0);
            }}
            disabled={totalSteps === 0 || stepIndex === 0}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 transition-colors cursor-pointer"
            title="Reset to Step 1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onStepChange(Math.max(0, stepIndex - 1));
            }}
            disabled={totalSteps === 0 || stepIndex === 0}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-xs font-semibold flex items-center gap-0.5 cursor-pointer"
            title="Step Back"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (stepIndex >= totalSteps - 1) onStepChange(0);
              setIsPlaying((p) => !p);
            }}
            disabled={totalSteps === 0}
            className={`px-2.5 py-1 rounded text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer ${
              isPlaying
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onStepChange(Math.min(totalSteps - 1, stepIndex + 1));
            }}
            disabled={totalSteps === 0 || stepIndex >= totalSteps - 1}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-xs font-semibold flex items-center gap-0.5 cursor-pointer"
            title="Step Forward"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded p-0.5">
            {[
              { label: '0.5x', ms: 1200 },
              { label: '1x', ms: 650 },
              { label: '2x', ms: 260 },
            ].map((sp) => (
              <button
                key={sp.label}
                type="button"
                onClick={() => setSpeedMs(sp.ms)}
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold cursor-pointer ${
                  speedMs === sp.ms ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onStartTrace}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-400 cursor-pointer"
            title="Re-trace current code"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClearTrace}
            className="px-2 py-1 rounded text-[10px] font-semibold text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            Stop
          </button>
        </div>
      </div>

      {/* Step Slider & Active Line Info */}
      {totalSteps > 0 && currentStep && (
        <div className="px-3 py-2 bg-[#0b1019] border-b border-slate-800/80 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold shrink-0">
                Line {currentStep.line}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 shrink-0">
                {currentStep.fnName}()
              </span>
              <span className="text-slate-300 truncate">{currentStep.codeLine || '(block boundary)'}</span>
            </div>
            <span className="text-slate-400 shrink-0">
              Step {stepIndex + 1} / {totalSteps}
              {trace.truncated ? '+' : ''}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, totalSteps - 1)}
            value={stepIndex}
            onChange={(e) => {
              setIsPlaying(false);
              onStepChange(Number(e.target.value));
            }}
            className="w-full accent-amber-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
          />
        </div>
      )}

      {/* Trace Error / Info Banner */}
      {trace.error && (
        <div className="mx-3 mt-2 px-3 py-2 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{trace.error}</span>
        </div>
      )}

      {/* Live Memory & Variable Inspector */}
      {currentStep && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Scalar & Struct Watch Table */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Layers className="w-3 h-3 text-sky-400" />
                Variables in Scope ({scalarAndStructVars.length})
              </span>
              {currentStep.changedVars.length > 0 && (
                <span className="text-[10px] text-amber-300 font-mono">
                  Changed: {currentStep.changedVars.join(', ')}
                </span>
              )}
            </div>

            {scalarAndStructVars.length === 0 ? (
              <div className="text-xs text-slate-500 italic bg-slate-900/40 border border-slate-800/60 rounded-lg px-3 py-2">
                No scalar variables initialized yet at this line.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {scalarAndStructVars.map(([name, snap]) => {
                  const isChanged = changedSet.has(name);
                  return (
                    <div
                      key={name}
                      className={`rounded-lg border px-2.5 py-1.5 font-mono transition-colors ${
                        isChanged
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-100'
                          : 'bg-slate-900/70 border-slate-800 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="font-bold text-sky-300 truncate">{name}</span>
                        <span className="text-slate-500 text-[9px]">
                          {snap.kind === 'scalar' ? snap.typeHint : 'struct'}
                        </span>
                      </div>
                      {snap.kind === 'scalar' ? (
                        <div className="text-xs font-bold mt-0.5 truncate">{snap.value}</div>
                      ) : snap.kind === 'struct' ? (
                        <div className="text-[10px] mt-1 space-y-0.5 text-slate-300">
                          {Object.entries(snap.fields).map(([fk, fv]) => (
                            <div key={fk} className="truncate">
                              <span className="text-slate-500">.{fk}=</span>
                              <span className="text-emerald-300">{fv}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Visual Arrays & Pointers Memory Explorer */}
          {arrayAndPtrVars.length > 0 && (
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Arrays &amp; Pointers Visualizer
              </div>
              {arrayAndPtrVars.map(([name, snap]) => (
                <ArrayOrPointerCard
                  key={name}
                  name={name}
                  snap={snap}
                  isChanged={changedSet.has(name)}
                />
              ))}
            </div>
          )}

          {/* Incremental Output at this step */}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1.5">
              <Terminal className="w-3 h-3 text-emerald-400" />
              Stdout Output at Step {stepIndex + 1}
            </div>
            <pre className="rounded-lg bg-[#05080d] border border-slate-800 px-3 py-2 text-xs font-mono text-emerald-300 whitespace-pre-wrap min-h-[42px] max-h-28 overflow-y-auto">
              {currentStep.stdoutSoFar || '(no output printed yet)'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};

const ArrayOrPointerCard: React.FC<{
  name: string;
  snap: DebugVarSnapshot;
  isChanged: boolean;
}> = ({ name, snap, isChanged }) => {
  if (snap.kind === 'array') {
    const changedIdx = new Set(snap.changedIndices ?? []);
    return (
      <div
        className={`rounded-lg border p-2.5 ${
          isChanged ? 'bg-amber-500/10 border-amber-500/40' : 'bg-slate-900/70 border-slate-800'
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-mono mb-2">
          <span className="font-bold text-emerald-300">{name}[]</span>
          <span className="text-[10px] text-slate-400">length: {snap.length}</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {snap.elements.map((val, idx) => {
            const cellChanged = changedIdx.has(idx);
            return (
              <div
                key={idx}
                className={`flex flex-col items-center rounded border px-2 py-1 min-w-[36px] font-mono ${
                  cellChanged
                    ? 'bg-amber-500/25 border-amber-400 text-amber-100 scale-105 transition-transform'
                    : 'bg-slate-950 border-slate-700/80 text-slate-200'
                }`}
              >
                <span className="text-[9px] text-slate-500">[{idx}]</span>
                <span className="text-xs font-bold">{val}</span>
              </div>
            );
          })}
          {snap.length > snap.elements.length && (
            <div className="flex items-center px-2 text-[10px] text-slate-500 font-mono">
              +{snap.length - snap.elements.length} more
            </div>
          )}
        </div>
      </div>
    );
  }

  if (snap.kind === 'pointer') {
    return (
      <div
        className={`rounded-lg border p-2.5 ${
          isChanged ? 'bg-sky-500/12 border-sky-400/50' : 'bg-slate-900/70 border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono mb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-purple-300">*{name}</span>
            <ArrowRight className="w-3 h-3 text-slate-500" />
            {snap.isNull ? (
              <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[10px]">
                NULL
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 font-bold text-[10px]">
                *({name}) = {snap.derefValue}
              </span>
            )}
          </div>
          {!snap.isNull && snap.targetElements && (
            <span className="text-[10px] text-sky-300">offset [{snap.offset}]</span>
          )}
        </div>
        {!snap.isNull && snap.targetElements && snap.targetElements.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {snap.targetElements.map((val, idx) => {
              const isPointed = idx === snap.offset;
              return (
                <div
                  key={idx}
                  className={`flex flex-col items-center rounded border px-2 py-1 min-w-[36px] font-mono ${
                    isPointed
                      ? 'bg-purple-500/30 border-purple-400 text-white ring-1 ring-purple-400/60'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  <span className="text-[9px] text-slate-400">
                    {isPointed ? `↑[${idx}]` : `[${idx}]`}
                  </span>
                  <span className="text-xs font-bold">{val}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return null;
};
