import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  ExecutionEngineMode,
  LabAssignment,
  LabGradingReport,
  LabTestCase,
  ProjectFile,
} from '../types/compiler';
import { PRESET_LAB_ASSIGNMENTS, gradeLabAssignment } from '../services/labGraderService';
import { encodeLabAssignmentUrl } from '../services/shareService';

interface LabAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeAssignment: LabAssignment | null;
  gradingReport: LabGradingReport | null;
  projectFiles: ProjectFile[];
  entryFile: string;
  engineMode: ExecutionEngineMode;
  onActivateAssignment: (assignment: LabAssignment, loadStarter: boolean) => void;
  onClearAssignment: () => void;
  onGradingComplete: (report: LabGradingReport) => void;
  onExportVerifiedPdf: () => void;
}

const DEFAULT_C_STARTER = `#include <stdio.h>

long long fact(int n) {
    if (n <= 1) return 1;
    return n * fact(n - 1);
}

int main() {
    int n;
    scanf("%d", &n);
    printf("%lld\\n", fact(n));
    return 0;
}
`;

const DEFAULT_CPP_STARTER = `#include <iostream>
using namespace std;

long long fact(int n) {
    if (n <= 1) return 1;
    return n * fact(n - 1);
}

int main() {
    int n;
    cin >> n;
    cout << fact(n) << endl;
    return 0;
}
`;

export const LabAssignmentModal: React.FC<LabAssignmentModalProps> = ({
  isOpen,
  onClose,
  activeAssignment,
  gradingReport,
  projectFiles,
  entryFile,
  engineMode,
  onActivateAssignment,
  onClearAssignment,
  onGradingComplete,
  onExportVerifiedPdf,
}) => {
  const [mode, setMode] = useState<'student' | 'faculty'>('student');
  const [isRunningTests, setIsRunningTests] = useState(false);

  // Race-condition guard for async grading (e.g. Strict GCC mode)
  const gradingRunRef = useRef(0);
  const activeAssignmentIdRef = useRef<string | null>(activeAssignment?.id ?? null);
  useEffect(() => {
    activeAssignmentIdRef.current = activeAssignment?.id ?? null;
    if (!activeAssignment) {
      gradingRunRef.current += 1;
      setIsRunningTests(false);
    }
  }, [activeAssignment]);

  // Auto-switch to Student Grader whenever a new assignment becomes active (e.g. via #lab= link)
  const lastActiveIdRef = useRef<string | null>(activeAssignment?.id ?? null);
  useEffect(() => {
    if (activeAssignment && activeAssignment.id !== lastActiveIdRef.current) {
      setMode('student');
    }
    lastActiveIdRef.current = activeAssignment?.id ?? null;
  }, [activeAssignment]);

  // Faculty builder state
  const [draftTitle, setDraftTitle] = useState('Factorial Using Recursion');
  const [draftPracticalNo, setDraftPracticalNo] = useState('05');
  const [draftAim, setDraftAim] = useState(
    'Write a C program to read a non-negative integer N and print N! (factorial of N).'
  );
  const [draftLang, setDraftLang] = useState<'c' | 'cpp'>('c');
  const [draftStarter, setDraftStarter] = useState(DEFAULT_C_STARTER);
  const [draftTests, setDraftTests] = useState<LabTestCase[]>([
    { id: 'f-1', label: 'Factorial of 5', input: '5', expectedOutput: '120', isHidden: false },
    { id: 'f-2', label: 'Base case 0', input: '0', expectedOutput: '1', isHidden: false },
    { id: 'f-3', label: 'Hidden: Factorial of 10', input: '10', expectedOutput: '3628800', isHidden: true },
  ]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [facultyError, setFacultyError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleRunAutoGrader = async () => {
    if (!activeAssignment || activeAssignment.testCases.length === 0) return;
    const runId = ++gradingRunRef.current;
    const targetId = activeAssignment.id;
    setIsRunningTests(true);
    try {
      const report = await gradeLabAssignment({
        assignment: activeAssignment,
        projectFiles,
        entryFile,
        engineMode,
      });
      if (gradingRunRef.current === runId && activeAssignmentIdRef.current === targetId) {
        onGradingComplete(report);
      }
    } finally {
      if (gradingRunRef.current === runId) {
        setIsRunningTests(false);
      }
    }
  };

  const validDraftTests = draftTests.filter((t) => t.expectedOutput.trim().length > 0);
  const skippedDraftTestCount = draftTests.length - validDraftTests.length;

  const validateFacultyDraft = (): string | null => {
    if (!draftTitle.trim()) return 'Please enter a Practical Title.';
    if (!draftStarter.trim()) return 'Starter code cannot be empty.';
    if (validDraftTests.length === 0) {
      return 'Add at least 1 test case with a non-empty expected output before sharing or testing.';
    }
    return null;
  };

  const buildDraftAssignment = (): LabAssignment => ({
    id: `lab-${Date.now().toString(36)}`,
    title: draftTitle.trim() || 'Untitled Practical',
    practicalNo: draftPracticalNo.trim() || '01',
    aim: draftAim.trim() || draftTitle.trim(),
    language: draftLang,
    starterCode: draftStarter,
    testCases: validDraftTests,
    author: 'Faculty Mode',
  });

  const copyTextWithFallback = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall through to execCommand fallback
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyAssignmentLink = async () => {
    const err = validateFacultyDraft();
    if (err) {
      setFacultyError(err);
      setGeneratedLink(null);
      return;
    }
    setFacultyError(null);
    const built = buildDraftAssignment();
    const url = encodeLabAssignmentUrl(built);
    setGeneratedLink(url);
    const ok = await copyTextWithFallback(url);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    } else {
      setFacultyError('Clipboard blocked by browser. Copy the generated link manually below.');
    }
  };

  const handleLanguageChange = (nextLang: 'c' | 'cpp') => {
    setDraftLang(nextLang);
    if (nextLang === 'cpp' && draftStarter.trim() === DEFAULT_C_STARTER.trim()) {
      setDraftStarter(DEFAULT_CPP_STARTER);
    } else if (nextLang === 'c' && draftStarter.trim() === DEFAULT_CPP_STARTER.trim()) {
      setDraftStarter(DEFAULT_C_STARTER);
    }
  };

  const handleAddTestCase = (hidden: boolean) => {
    setFacultyError(null);
    setDraftTests((prev) => [
      ...prev,
      {
        id: `tc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        label: hidden ? `Hidden Test ${prev.length + 1}` : `Visible Test ${prev.length + 1}`,
        input: '',
        expectedOutput: '',
        isHidden: hidden,
      },
    ]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl border border-slate-700/90 bg-[#0d111a] text-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#090c14] border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
              <GraduationCap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Lab Assignment &amp; Faculty Auto-Grader</h2>
              <p className="text-[11px] text-slate-400">
                Hidden test-case grading with verified A4 PDF submission certificate
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-900 border border-slate-700/80 rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMode('student')}
                className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  mode === 'student' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Student Grader
              </button>
              <button
                type="button"
                onClick={() => setMode('faculty')}
                className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  mode === 'faculty' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Faculty Creator
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Close Lab Assignment modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {mode === 'student' ? (
            <>
              {!activeAssignment ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                      Ready-to-Solve College Practicals
                    </h3>
                    <p className="text-xs text-slate-400">
                      Pick a lab practical below to test auto-grading with hidden test cases, or open a Faculty Assignment Link sent by your teacher.
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-3">
                    {PRESET_LAB_ASSIGNMENTS.map((preset) => {
                      const vis = preset.testCases.filter((t) => !t.isHidden).length;
                      const hid = preset.testCases.filter((t) => t.isHidden).length;
                      return (
                        <div
                          key={preset.id}
                          className="rounded-xl border border-slate-800 bg-[#0a0e16] p-4 flex flex-col justify-between hover:border-emerald-500/40 transition-colors"
                        >
                          <div>
                            <div className="flex items-center justify-between text-[11px] mb-2">
                              <div className="flex items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold">
                                  Practical {preset.practicalNo}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px] uppercase">
                                  {preset.language === 'cpp' ? 'C++' : 'C'}
                                </span>
                              </div>
                              <span className="text-slate-500 font-mono">
                                {vis} visible · {hid} hidden
                              </span>
                            </div>
                            <h4 className="text-sm font-bold text-white mb-1">{preset.title}</h4>
                            <p className="text-xs text-slate-400 leading-relaxed mb-4">{preset.aim}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onActivateAssignment(preset, true)}
                            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer"
                          >
                            Start Practical
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Active Assignment Card */}
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs">
                          Practical {activeAssignment.practicalNo}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px] uppercase">
                          {activeAssignment.language === 'cpp' ? 'C++' : 'C'}
                        </span>
                        <h3 className="text-base font-bold text-white">{activeAssignment.title}</h3>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onActivateAssignment(activeAssignment, true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                          title="Reset editor to starter code"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset Starter</span>
                        </button>
                        <button
                          type="button"
                          onClick={onClearAssignment}
                          className="px-2.5 py-1 rounded-md bg-slate-800/70 hover:bg-rose-900/50 text-slate-400 hover:text-rose-200 text-xs cursor-pointer"
                        >
                          Exit Lab
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{activeAssignment.aim}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleRunAutoGrader()}
                        disabled={isRunningTests || activeAssignment.testCases.length === 0}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-lg cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>
                          {isRunningTests
                            ? 'Grading Test Cases...'
                            : activeAssignment.testCases.length === 0
                            ? 'No Test Cases Defined'
                            : `Run All ${activeAssignment.testCases.length} Test Cases (${engineMode === 'gcc' ? 'Strict GCC' : 'Browser'})`}
                        </span>
                      </button>

                      {gradingReport && gradingReport.assignmentId === activeAssignment.id && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onExportVerifiedPdf();
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Export Verified Lab PDF</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Grading Summary Banner */}
                  {gradingReport && gradingReport.assignmentId === activeAssignment.id && (
                    <div
                      className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                        gradingReport.totalCount > 0 && gradingReport.passedCount === gradingReport.totalCount
                          ? 'bg-emerald-500/12 border-emerald-500/45'
                          : 'bg-amber-500/10 border-amber-500/40'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Award
                          className={`w-8 h-8 ${
                            gradingReport.totalCount > 0 && gradingReport.passedCount === gradingReport.totalCount
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                          }`}
                        />
                        <div>
                          <div className="text-sm font-black text-white">
                            Score: {gradingReport.passedCount} / {gradingReport.totalCount} Test Cases Passed
                          </div>
                          <div className="text-xs text-slate-300">
                            Visible: {gradingReport.visiblePassed}/{gradingReport.visibleTotal} · Hidden:{' '}
                            {gradingReport.hiddenPassed}/{gradingReport.hiddenTotal} · Verification ID:{' '}
                            <span className="font-mono text-emerald-300 font-bold">
                              {gradingReport.verificationCode}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">{gradingReport.gradedAt}</span>
                    </div>
                  )}

                  {/* Test Cases List */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Test Suite ({activeAssignment.testCases.length})
                    </h4>
                    <div className="grid gap-2">
                      {activeAssignment.testCases.map((tc, idx) => {
                        const res =
                          gradingReport?.assignmentId === activeAssignment.id
                            ? gradingReport.results.find((r) => r.testCaseId === tc.id)
                            : undefined;

                        return (
                          <div
                            key={tc.id}
                            className={`rounded-lg border p-3 ${
                              res
                                ? res.passed
                                  ? 'bg-emerald-950/20 border-emerald-500/40'
                                  : 'bg-rose-950/20 border-rose-500/40'
                                : 'bg-slate-900/60 border-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <div className="flex items-center gap-2 text-xs font-bold text-white">
                                <span className="text-slate-500 font-mono">#{idx + 1}</span>
                                <span>{tc.isHidden ? `Hidden Test Case ${idx + 1}` : tc.label}</span>
                                {tc.isHidden && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-500/35 text-purple-300 text-[10px]">
                                    <Lock className="w-2.5 h-2.5" />
                                    Hidden
                                  </span>
                                )}
                              </div>
                              {res ? (
                                <span
                                  className={`inline-flex items-center gap-1 text-xs font-bold ${
                                    res.passed ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  {res.passed ? (
                                    <CheckCircle2 className="w-4 h-4" />
                                  ) : (
                                    <XCircle className="w-4 h-4" />
                                  )}
                                  <span>{res.passed ? 'PASSED' : 'FAILED'}</span>
                                  <span className="text-[10px] text-slate-500 font-mono">
                                    ({res.executionTimeMs}ms)
                                  </span>
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-500 font-mono">Not run yet</span>
                              )}
                            </div>

                            {tc.isHidden ? (
                              <p className="text-[11px] text-slate-400 italic">
                                Hidden test inputs and expected outputs are locked by faculty.
                                {res && !res.passed && res.error ? ` Error: ${res.error}` : ''}
                              </p>
                            ) : (
                              <div className="grid sm:grid-cols-3 gap-2 text-[11px] font-mono mt-2">
                                <div className="rounded bg-[#060910] border border-slate-800 p-2">
                                  <div className="text-[9px] uppercase text-slate-500 mb-0.5">Input</div>
                                  <pre className="text-slate-200 whitespace-pre-wrap">{tc.input || '(none)'}</pre>
                                </div>
                                <div className="rounded bg-[#060910] border border-slate-800 p-2">
                                  <div className="text-[9px] uppercase text-slate-500 mb-0.5">Expected</div>
                                  <pre className="text-emerald-300 whitespace-pre-wrap">{tc.expectedOutput}</pre>
                                </div>
                                <div className="rounded bg-[#060910] border border-slate-800 p-2">
                                  <div className="text-[9px] uppercase text-slate-500 mb-0.5">Your Output</div>
                                  <pre
                                    className={`whitespace-pre-wrap ${
                                      res
                                        ? res.passed
                                          ? 'text-emerald-300'
                                          : 'text-rose-300'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {res ? res.error || res.actualOutput || '(empty)' : '—'}
                                  </pre>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Faculty Creator Mode */
            <div className="space-y-4">
              <div className="grid sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Practical Title
                  </label>
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#070a10] px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Practical No.
                  </label>
                  <input
                    type="text"
                    value={draftPracticalNo}
                    onChange={(e) => setDraftPracticalNo(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#070a10] px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Language
                  </label>
                  <select
                    value={draftLang}
                    onChange={(e) => handleLanguageChange(e.target.value as 'c' | 'cpp')}
                    className="w-full rounded-lg border border-slate-700 bg-[#070a10] px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                  >
                    <option value="c">C (main.c)</option>
                    <option value="cpp">C++ (main.cpp)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Aim / Problem Statement
                </label>
                <textarea
                  rows={2}
                  value={draftAim}
                  onChange={(e) => setDraftAim(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#070a10] px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Starter Code for Students
                </label>
                <textarea
                  rows={5}
                  value={draftStarter}
                  onChange={(e) => setDraftStarter(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#070a10] px-3 py-2 text-xs font-mono text-sky-200 focus:outline-none focus:border-sky-500"
                />
              </div>

              {/* Test Cases Builder */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Test Cases ({draftTests.length})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAddTestCase(false)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Visible Test</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddTestCase(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-950/60 hover:bg-purple-900/60 border border-purple-500/35 text-xs font-semibold text-purple-200 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-purple-400" />
                      <span>Hidden Test</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {draftTests.map((tc, idx) => (
                    <div
                      key={tc.id}
                      className="rounded-lg border border-slate-800 bg-[#080c14] p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          value={tc.label}
                          onChange={(e) =>
                            setDraftTests((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                            )
                          }
                          placeholder="Test case label"
                          className="flex-1 min-w-[160px] rounded border border-slate-700 bg-[#05080f] px-2.5 py-1 text-xs text-white focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftTests((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, isHidden: !item.isHidden } : item
                                )
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                              tc.isHidden
                                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {tc.isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            <span>{tc.isHidden ? 'Hidden' : 'Visible'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDraftTests((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                            title="Delete test case"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-2">
                        <textarea
                          rows={2}
                          value={tc.input}
                          onChange={(e) =>
                            setDraftTests((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, input: e.target.value } : item))
                            )
                          }
                          placeholder="stdin input (e.g. 5 10)"
                          className="rounded border border-slate-700 bg-[#05080f] px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none"
                        />
                        <textarea
                          rows={2}
                          value={tc.expectedOutput}
                          onChange={(e) =>
                            setDraftTests((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, expectedOutput: e.target.value } : item
                              )
                            )
                          }
                          placeholder="Expected stdout output"
                          className="rounded border border-slate-700 bg-[#05080f] px-2.5 py-1.5 text-xs font-mono text-emerald-300 focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Validation / Fallback Link Box */}
              {skippedDraftTestCount > 0 && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
                  {skippedDraftTestCount} test case{skippedDraftTestCount === 1 ? '' : 's'} with empty Expected Output will be ignored when sharing or previewing.
                </div>
              )}

              {facultyError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/25 px-3 py-2 text-xs text-rose-200">
                  {facultyError}
                </div>
              )}

              {generatedLink && (
                <div className="rounded-lg border border-sky-500/35 bg-sky-950/20 p-3 space-y-1.5">
                  <div className="text-[11px] font-semibold text-sky-300">
                    Shareable Student Assignment Link ({validDraftTests.length} test case{validDraftTests.length === 1 ? '' : 's'} encoded):
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={generatedLink}
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 rounded border border-slate-700 bg-[#05080f] px-2.5 py-1.5 text-[11px] font-mono text-slate-200 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextWithFallback(generatedLink).then((ok) => {
                          if (ok) {
                            setCopiedLink(true);
                            setTimeout(() => setCopiedLink(false), 2400);
                          }
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Faculty Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const err = validateFacultyDraft();
                    if (err) {
                      setFacultyError(err);
                      return;
                    }
                    setFacultyError(null);
                    const built = buildDraftAssignment();
                    onActivateAssignment(built, true);
                    setMode('student');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Preview &amp; Test Locally</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyAssignmentLink()}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white shadow-lg transition-colors cursor-pointer ${
                    copiedLink ? 'bg-emerald-600' : 'bg-sky-600 hover:bg-sky-500'
                  }`}
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Student Assignment Link Copied!' : 'Copy Student Assignment Link'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
