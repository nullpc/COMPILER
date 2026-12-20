import React, { useState, useEffect, useRef, useMemo } from 'react';
import { CompilerHeader } from './components/CompilerHeader';
import { TouchBar } from './components/TouchBar';
import { CodeEditor } from './components/CodeEditor';
import { OutputConsole } from './components/OutputConsole';
import { SavedCodesDrawer } from './components/SavedCodesDrawer';
import { PasteCodeModal } from './components/PasteCodeModal';
import { ExamplesModal } from './components/ExamplesModal';
import { CodeBankModal } from './components/CodeBankModal';
import { ShortcutsGuideModal } from './components/ShortcutsGuideModal';
import { LabReportModal } from './components/LabReportModal';
import { ShareModal } from './components/ShareModal';
import { LabAssignmentModal } from './components/LabAssignmentModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { CompilerPortalPage } from './components/CompilerPortalPage';
import { CodeBankProgram } from './data/codeBankPrograms';
import { storageService, DEFAULT_PROGRAM } from './services/storageService';
import { CInterpreter } from './engine/cInterpreter';
import { runDebugTrace } from './engine/debuggerEngine';
import { checkGccBackendStatus, executeWithGccBackend } from './services/gccBackendService';
import {
  clearUrlHash,
  decodeCodeShareFromHash,
  decodeLabAssignmentFromHash,
} from './services/shareService';
import {
  SavedProgram,
  CompilerTheme,
  ExecutionResult,
  SampleProgram,
  ProjectFile,
  ExecutionEngineMode,
  DebugTraceResult,
  LabAssignment,
  LabGradingReport,
} from './types/compiler';
import { Check, Info, AlertCircle } from 'lucide-react';

function toFilesRecord(files: ProjectFile[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of files) {
    map[f.name] = f.content;
  }
  return map;
}

export default function App() {
  // Navigation view: 'portal' (landing & guide page) or 'compiler' (IDE workspace)
  const [currentView, setCurrentView] = useState<'portal' | 'compiler'>(() => {
    if (typeof window !== 'undefined') {
      if (window.location.hash.startsWith('#share=') || window.location.hash.startsWith('#lab=')) {
        return 'compiler';
      }
    }
    return 'portal';
  });

  // Fixed Compiler Branding (CForge Developed by Maaz Patwekar)
  const compilerName = 'CForge';
  const compilerSubtitle = 'Developed by Maaz Patwekar';

  // Load saved files from storage
  const [savedPrograms, setSavedPrograms] = useState<SavedProgram[]>(() => {
    return storageService.getSavedPrograms();
  });

  // Multi-file project state (entry file is always projectFiles[0])
  const initialDraft = useMemo(() => storageService.loadProjectDraft(), []);

  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>(() => {
    return initialDraft?.files?.length
      ? initialDraft.files
      : [{ name: DEFAULT_PROGRAM.filename, content: DEFAULT_PROGRAM.code }];
  });

  const [activeFileName, setActiveFileName] = useState<string>(() => {
    return initialDraft?.activeFileName || DEFAULT_PROGRAM.filename;
  });

  const [activeProgramId, setActiveProgramId] = useState<string | null>(() => {
    return initialDraft ? initialDraft.activeProgramId : DEFAULT_PROGRAM.id;
  });

  const [isModified, setIsModified] = useState(false);
  const [theme, setTheme] = useState<CompilerTheme>('retro-dos');

  // Derived active file & entry file
  const entryFile = projectFiles[0] || { name: DEFAULT_PROGRAM.filename, content: DEFAULT_PROGRAM.code };
  const activeFile =
    projectFiles.find((f) => f.name === activeFileName) || entryFile;
  const code = activeFile.content;
  const filename = activeFile.name;

  // Execution engine state (default: instant offline Browser Engine; optional: Strict GCC / G++)
  const [engineMode, setEngineMode] = useState<ExecutionEngineMode>('browser');
  const [gccAvailable, setGccAvailable] = useState<boolean>(false);

  // Execution state
  const [isRunning, setIsRunning] = useState(false);
  const [executionResult, setExecutionResult] = useState<ExecutionResult | null>(null);
  const [inputBuffer, setInputBuffer] = useState<string[]>([]);
  const [customStdin, setCustomStdin] = useState<string>('');

  // Step-by-step Debugger / Dry-Run Visualizer state
  const [debugTrace, setDebugTrace] = useState<DebugTraceResult | null>(null);
  const [debugStepIndex, setDebugStepIndex] = useState<number>(0);

  // Lab Assignment / Faculty Mode state
  const [activeLabAssignment, setActiveLabAssignment] = useState<LabAssignment | null>(null);
  const [labGradingReport, setLabGradingReport] = useState<LabGradingReport | null>(null);

  // Mobile layout state: toggle between editor view and output console
  const [mobileTab, setMobileTab] = useState<'editor' | 'output'>('editor');

  // Modals state
  const [isSavedDrawerOpen, setIsSavedDrawerOpen] = useState(false);
  const [isExamplesOpen, setIsExamplesOpen] = useState(false);
  const [isCodeBankOpen, setIsCodeBankOpen] = useState(false);
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isLabReportOpen, setIsLabReportOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isLabModeOpen, setIsLabModeOpen] = useState(false);

  // Toast notification state
  const [toastMsg, setToastMsg] = useState<{ text: string; type: 'success' | 'info' | 'error' } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToastMsg({ text, type });
    setTimeout(() => setToastMsg(null), 2800);
  };

  // Sync browser document title
  useEffect(() => {
    document.title = 'CForge — Online C/C++ Compiler | Developed by Maaz Patwekar';
  }, []);

  // Probe optional Strict GCC/G++ backend availability on startup
  useEffect(() => {
    checkGccBackendStatus().then((st) => {
      setGccAvailable(st.available);
    });
  }, []);

  // Decode Shareable Code Links (#share=...) or Lab Assignment Links (#lab=...) on mount & hashchange
  useEffect(() => {
    const applyHashPayload = () => {
      const shared = decodeCodeShareFromHash();
      if (shared) {
        setProjectFiles(shared.files);
        setActiveFileName(shared.activeFile);
        setActiveProgramId(null);
        setIsModified(false);
        setExecutionResult(null);
        setDebugTrace(null);
        setLabGradingReport(null);
        setInputBuffer([]);
        setCustomStdin(shared.stdin || '');
        setCurrentView('compiler');
        clearUrlHash();
        showToast(
          `Loaded shared project (${shared.files.length} ${shared.files.length === 1 ? 'file' : 'files'})!`,
          'success'
        );
        return;
      }

      const lab = decodeLabAssignmentFromHash();
      if (lab) {
        const entryName = lab.language === 'cpp' ? 'main.cpp' : 'main.c';
        const files: ProjectFile[] = [
          { name: entryName, content: lab.starterCode },
          ...(lab.extraFiles ?? []),
        ];
        setActiveLabAssignment(lab);
        setLabGradingReport(null);
        setProjectFiles(files);
        setActiveFileName(entryName);
        setActiveProgramId(null);
        setIsModified(false);
        setExecutionResult(null);
        setDebugTrace(null);
        setInputBuffer([]);
        setCustomStdin('');
        setCurrentView('compiler');
        setIsLabModeOpen(true);
        clearUrlHash();
        showToast(`Loaded Lab Practical ${lab.practicalNo}: ${lab.title}`, 'info');
      }
    };

    applyHashPayload();
    window.addEventListener('hashchange', applyHashPayload);
    return () => window.removeEventListener('hashchange', applyHashPayload);
  }, []);

  // Auto-save multi-file draft on every change
  useEffect(() => {
    storageService.saveProjectDraft(projectFiles, activeFileName, activeProgramId);
  }, [projectFiles, activeFileName, activeProgramId]);

  // Auto-save interval (30s)
  useEffect(() => {
    const autoSaveTimer = setInterval(() => {
      storageService.saveProjectDraft(projectFiles, activeFileName, activeProgramId);

      if (isModified) {
        if (activeProgramId) {
          storageService.saveProgram({
            id: activeProgramId,
            filename: entryFile.name,
            title: entryFile.name,
            code: entryFile.content,
            extraFiles: projectFiles.slice(1),
          });
          setSavedPrograms(storageService.getSavedPrograms());
        }
        setIsModified(false);
        showToast(`Auto-saved "${entryFile.name}" (30s interval)`, 'info');
      }
    }, 30000);

    return () => clearInterval(autoSaveTimer);
  }, [projectFiles, activeFileName, entryFile.name, entryFile.content, isModified, activeProgramId]);

  // Multi-file editing handlers
  const handleCodeChange = (newCode: string) => {
    setProjectFiles((prev) =>
      prev.map((f) => (f.name === activeFile.name ? { ...f, content: newCode } : f))
    );
    setIsModified(true);
    if (debugTrace) {
      setDebugTrace(null);
    }
    if (labGradingReport) {
      setLabGradingReport(null);
    }
  };

  const handleCreateProjectFile = (newName: string) => {
    const exists = projectFiles.some((f) => f.name.toLowerCase() === newName.toLowerCase());
    if (exists) {
      const existing = projectFiles.find((f) => f.name.toLowerCase() === newName.toLowerCase());
      if (existing) setActiveFileName(existing.name);
      showToast(`Switched to existing "${newName}"`, 'info');
      return;
    }
    const isHeader = /\.(h|hpp)$/i.test(newName);
    const guard = newName.toUpperCase().replace(/[^A-Z0-9]/g, '_');
    const starter = isHeader
      ? `#ifndef ${guard}\n#define ${guard}\n\n// Declare helper functions, macros, or structs here\n// Then #include "${newName}" inside ${entryFile.name}\n\nint add(int a, int b) {\n    return a + b;\n}\n\n#endif\n`
      : `// Helper source file: ${newName}\n#include <stdio.h>\n\n`;

    setProjectFiles((prev) => [...prev, { name: newName, content: starter }]);
    setActiveFileName(newName);
    setIsModified(true);
    setLabGradingReport(null);
    showToast(`Added "${newName}" to project`, 'success');
  };

  const handleDeleteProjectFile = (targetName: string) => {
    if (projectFiles.length <= 1 || targetName === entryFile.name) return;
    setProjectFiles((prev) => prev.filter((f) => f.name !== targetName));
    if (activeFileName === targetName) {
      setActiveFileName(entryFile.name);
    }
    setIsModified(true);
    setLabGradingReport(null);
    showToast(`Removed "${targetName}" from project`, 'info');
  };

  const handleEngineModeChange = async (mode: ExecutionEngineMode) => {
    if (mode === 'gcc' && !gccAvailable) {
      const status = await checkGccBackendStatus();
      setGccAvailable(status.available);
      if (!status.available) {
        showToast(
          'Strict GCC/G++ server not reachable (offline or static host). Using Browser Engine.',
          'info'
        );
        return;
      }
    }
    setEngineMode(mode);
    showToast(
      mode === 'gcc'
        ? 'Switched to Strict GNU GCC / G++ Mode (Native Compiler)'
        : 'Switched to Instant Browser Engine (Offline · conio.h & graphics.h)',
      'info'
    );
  };

  // RUN CODE (Ctrl + F9)
  const executeCode = (filesToRun: ProjectFile[], explicitInputs?: string[]) => {
    setIsRunning(true);
    setMobileTab('output');

    const targetEntry = filesToRun[0] || entryFile;
    const filesMap = toFilesRecord(filesToRun);

    const effectiveInput =
      explicitInputs !== undefined
        ? explicitInputs
        : customStdin.trim().length > 0
        ? [customStdin]
        : inputBuffer;

    if (engineMode === 'gcc') {
      void (async () => {
        const stdinStr = effectiveInput.join('\n');
        const res = await executeWithGccBackend({
          files: filesMap,
          entryFile: targetEntry.name,
          stdin: stdinStr,
          compileOnly: false,
        });
        setExecutionResult(res);
        setIsRunning(false);
        if (res.success) {
          showToast(`Strict GCC/G++ ran in ${res.executionTimeMs}ms!`, 'success');
        } else {
          showToast('Strict GCC/G++ error. Check Output / Diagnostics.', 'error');
        }
      })();
      return;
    }

    setTimeout(() => {
      const res = CInterpreter.run(targetEntry.content, effectiveInput, filesMap, targetEntry.name);
      setExecutionResult(res);
      setIsRunning(false);

      if (res.pendingInputPrompt) {
        showToast('Program paused — enter input in stdin below', 'info');
      } else if (res.success) {
        showToast(`Compiled & ran in ${res.executionTimeMs}ms!`, 'success');
      } else {
        showToast('Compilation or runtime error. Check Output / Diagnostics.', 'error');
      }
    }, 50);
  };

  const handleRun = () => {
    executeCode(projectFiles);
  };

  const handleRunWithCustomStdin = (stdinText: string) => {
    setCustomStdin(stdinText);
    const trimmed = stdinText.trim();
    executeCode(projectFiles, trimmed ? [trimmed] : []);
  };

  // STEP-BY-STEP DEBUGGER / DRY-RUN VISUALIZER
  const handleStartDebugTrace = () => {
    setActiveFileName(entryFile.name);
    setMobileTab('output');
    const filesMap = toFilesRecord(projectFiles);
    const effectiveInput =
      customStdin.trim().length > 0 ? [customStdin] : inputBuffer;
    const trace = runDebugTrace(entryFile.content, effectiveInput, filesMap, entryFile.name);
    setDebugTrace(trace);
    setDebugStepIndex(0);
    if (trace.success && trace.steps.length > 0) {
      showToast(`Dry-Run captured ${trace.steps.length} execution steps!`, 'success');
    } else if (trace.error) {
      showToast(trace.error, 'error');
    } else {
      showToast('No executable lines found to trace.', 'info');
    }
  };

  // COMPILE ONLY (Alt + F9)
  const handleCompile = () => {
    const filesMap = toFilesRecord(projectFiles);

    if (engineMode === 'gcc') {
      setIsRunning(true);
      setMobileTab('output');
      void (async () => {
        const res = await executeWithGccBackend({
          files: filesMap,
          entryFile: entryFile.name,
          stdin: '',
          compileOnly: true,
        });
        setExecutionResult(res);
        setIsRunning(false);
        if (res.success) {
          showToast('Strict GCC/G++ compiled cleanly!', 'success');
        } else {
          showToast('Strict GCC/G++ compile errors detected.', 'error');
        }
      })();
      return;
    }

    const errors = CInterpreter.compileCheck(entryFile.content, filesMap, entryFile.name);
    const fatal = errors.filter((e) => e.severity === 'error');

    if (fatal.length === 0) {
      showToast(`Compilation successful! 0 Errors, ${errors.length} Warnings`, 'success');
      setExecutionResult({
        success: true,
        logs: [
          { type: 'system', text: `Compiling ${entryFile.name}...`, timestamp: Date.now() },
          {
            type: 'stdout',
            text: `Linking ${projectFiles.length > 1 ? `${projectFiles.length} project files + ` : ''}TURBOC.LIB ... done.\nCompilation successful: 0 Errors.`,
            timestamp: Date.now(),
          },
        ],
        graphicsCommands: [],
        errors,
        executionTimeMs: 45,
        hasGraphics: entryFile.content.includes('initgraph'),
      });
    } else {
      showToast(`Compile failed: ${fatal.length} Errors detected`, 'error');
      setMobileTab('output');
      setExecutionResult({
        success: false,
        logs: [
          { type: 'stderr', text: `Compiling ${entryFile.name}...`, timestamp: Date.now() },
          ...fatal.map((err) => ({
            type: 'stderr' as const,
            text: `Error on line ${err.line}: ${err.message}`,
            timestamp: Date.now(),
          })),
        ],
        graphicsCommands: [],
        errors,
        executionTimeMs: 30,
        hasGraphics: false,
      });
    }
  };

  // SAVE CODE (F2)
  const handleSave = () => {
    if (activeProgramId) {
      storageService.saveProgram({
        id: activeProgramId,
        filename: entryFile.name,
        title: entryFile.name,
        code: entryFile.content,
        extraFiles: projectFiles.slice(1),
      });
      setSavedPrograms(storageService.getSavedPrograms());
      setIsModified(false);
      showToast(`Saved "${entryFile.name}" (F2)`, 'success');
    } else {
      setIsSavedDrawerOpen(true);
    }
  };

  // Save As new program
  const handleSaveCurrentAs = (newFilename: string, title: string, desc: string, tags: string[]) => {
    const newProg = storageService.saveProgram({
      filename: newFilename,
      title,
      code: entryFile.content,
      description: desc,
      tags,
      extraFiles: projectFiles.slice(1),
    });

    setProjectFiles((prev) => [{ name: newProg.filename, content: prev[0]?.content ?? '' }, ...prev.slice(1)]);
    setActiveFileName(newProg.filename);
    setActiveProgramId(newProg.id);
    setSavedPrograms(storageService.getSavedPrograms());
    setIsModified(false);
    showToast(`Saved "${newProg.filename}" to program library`, 'success');
  };

  // Load a program from saved library
  const handleLoadProgram = (program: SavedProgram) => {
    const files: ProjectFile[] = [
      { name: program.filename, content: program.code },
      ...(program.extraFiles ?? []),
    ];
    setProjectFiles(files);
    setActiveFileName(program.filename);
    setActiveProgramId(program.id);
    setIsModified(false);
    setExecutionResult(null);
    setDebugTrace(null);
    setLabGradingReport(null);
    setInputBuffer([]);
    setMobileTab('editor');
    showToast(`Loaded "${program.filename}" into editor`, 'info');
  };

  // Delete program
  const handleDeleteProgram = (id: string) => {
    storageService.deleteProgram(id);
    setSavedPrograms(storageService.getSavedPrograms());
    if (activeProgramId === id) {
      setActiveProgramId(null);
    }
    showToast('Program deleted from storage', 'info');
  };

  // Duplicate program
  const handleDuplicateProgram = (id: string) => {
    const copy = storageService.duplicateProgram(id);
    if (copy) {
      setSavedPrograms(storageService.getSavedPrograms());
      showToast(`Created duplicate "${copy.filename}"`, 'success');
    }
  };

  // Download active file
  const handleDownloadFile = () => {
    storageService.downloadFile(filename, code);
    showToast(`Downloaded ${filename}`, 'success');
  };

  // Download specific program from list
  const handleDownloadProgram = (prog: SavedProgram) => {
    storageService.downloadFile(prog.filename, prog.code);
    showToast(`Downloaded ${prog.filename}`, 'success');
  };

  // Export JSON backup
  const handleExportBackup = () => {
    storageService.exportAllBackup();
    showToast('Exported backup of all saved programs', 'success');
  };

  // Import JSON backup
  const handleImportBackup = (jsonStr: string) => {
    const res = storageService.importBackup(jsonStr);
    if (res.success) {
      setSavedPrograms(storageService.getSavedPrograms());
      showToast(`Restored ${res.count} programs from backup!`, 'success');
    } else {
      showToast(res.error || 'Failed to restore backup', 'error');
    }
  };

  // Insert pasted code
  const handleInsertPastedCode = (pasted: string, targetName: string, autoRun = false) => {
    const nextFiles: ProjectFile[] = [{ name: targetName, content: pasted }, ...projectFiles.slice(1)];
    setProjectFiles(nextFiles);
    setActiveFileName(targetName);
    setActiveProgramId(null);
    setIsModified(true);
    setExecutionResult(null);
    setDebugTrace(null);
    setLabGradingReport(null);
    setInputBuffer([]);
    if (autoRun) {
      executeCode(nextFiles, customStdin.trim() ? [customStdin] : []);
    } else {
      showToast(`Inserted code into ${targetName}`, 'success');
    }
  };

  // New File / Reset to Default Hello World in C
  const handleNewFile = () => {
    setProjectFiles([{ name: DEFAULT_PROGRAM.filename, content: DEFAULT_PROGRAM.code }]);
    setActiveFileName(DEFAULT_PROGRAM.filename);
    setActiveProgramId(null);
    setIsModified(false);
    setExecutionResult(null);
    setDebugTrace(null);
    setLabGradingReport(null);
    setInputBuffer([]);
    showToast('Loaded fresh Hello World in C (main.c)', 'info');
  };

  // Select sample program
  const handleSelectSample = (sample: SampleProgram) => {
    const files: ProjectFile[] = [
      { name: sample.filename, content: sample.code },
      ...(sample.extraFiles ?? []),
    ];
    setProjectFiles(files);
    setActiveFileName(sample.filename);
    setActiveProgramId(null);
    setIsModified(false);
    setExecutionResult(null);
    setDebugTrace(null);
    setLabGradingReport(null);
    setInputBuffer([]);
    setMobileTab('editor');
    showToast(`Loaded sample: ${sample.title}`, 'info');
  };

  // Load or run a starter program from Code Bank (C / C++)
  const handleSelectCodeBankProgram = (program: CodeBankProgram, autoRun = false) => {
    const files: ProjectFile[] = [{ name: program.filename, content: program.code }];
    const sampleStdin = program.sampleInput || '';
    setProjectFiles(files);
    setActiveFileName(program.filename);
    setActiveProgramId(null);
    setIsModified(false);
    setExecutionResult(null);
    setDebugTrace(null);
    setLabGradingReport(null);
    setInputBuffer([]);
    setCustomStdin(sampleStdin);
    setCurrentView('compiler');
    setMobileTab(autoRun ? 'output' : 'editor');
    if (autoRun) {
      executeCode(files, sampleStdin.trim() ? [sampleStdin] : []);
    } else {
      showToast(`Loaded ${program.title} (${program.filename})`, 'info');
    }
  };

  // Handle uploaded / dropped file (imports .h headers as a new project tab, or replaces entry for .c/.cpp)
  const handleFileImport = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (text !== undefined) {
        if (/\.(h|hpp)$/i.test(file.name)) {
          setProjectFiles((prev) => {
            const exists = prev.some((f) => f.name.toLowerCase() === file.name.toLowerCase());
            if (exists) {
              return prev.map((f) =>
                f.name.toLowerCase() === file.name.toLowerCase() ? { ...f, content: text } : f
              );
            }
            return [...prev, { name: file.name, content: text }];
          });
          setActiveFileName(file.name);
          setIsModified(true);
          setLabGradingReport(null);
          showToast(`Added header tab "${file.name}"`, 'success');
        } else {
          setProjectFiles([{ name: file.name, content: text }, ...projectFiles.slice(1)]);
          setActiveFileName(file.name);
          setActiveProgramId(null);
          setIsModified(true);
          setExecutionResult(null);
          setDebugTrace(null);
          setLabGradingReport(null);
          showToast(`Imported ${file.name}`, 'success');
        }
      }
    };
    reader.readAsText(file);
  };

  // Clear Screen (clrscr)
  const handleClearScreen = () => {
    setExecutionResult({
      success: true,
      logs: [{ type: 'system', text: '[Screen Cleared - clrscr()]', timestamp: Date.now() }],
      graphicsCommands: [],
      errors: [],
      executionTimeMs: 0,
      hasGraphics: false,
    });
    setInputBuffer([]);
    showToast('Cleared console screen (clrscr)', 'info');
  };

  // Interactive user input for scanf / cin
  const handleSendInput = (inputVal: string) => {
    const newBuf = customStdin.trim()
      ? [customStdin, inputVal]
      : [...inputBuffer, inputVal];
    if (customStdin.trim()) {
      setCustomStdin((prev) => `${prev}\n${inputVal}`);
    } else {
      setInputBuffer(newBuf);
    }

    executeCode(projectFiles, newBuf);
  };

  // Activate a Lab Assignment
  const handleActivateAssignment = (assignment: LabAssignment, loadStarter: boolean) => {
    setActiveLabAssignment(assignment);
    setLabGradingReport(null);
    if (loadStarter) {
      const entryName = assignment.language === 'cpp' ? 'main.cpp' : 'main.c';
      const files: ProjectFile[] = [
        { name: entryName, content: assignment.starterCode },
        ...(assignment.extraFiles ?? []),
      ];
      setProjectFiles(files);
      setActiveFileName(entryName);
      setActiveProgramId(null);
      setIsModified(false);
      setExecutionResult(null);
      setDebugTrace(null);
      setInputBuffer([]);
      setCustomStdin('');
    }
    showToast(`Active Practical ${assignment.practicalNo}: ${assignment.title}`, 'info');
  };

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSavedDrawerOpen(false);
        setIsExamplesOpen(false);
        setIsCodeBankOpen(false);
        setIsPasteModalOpen(false);
        setIsShortcutsOpen(false);
        setIsLabReportOpen(false);
        setIsShareModalOpen(false);
        setIsLabModeOpen(false);
        return;
      }

      if (currentView === 'portal') {
        if (e.key === 'F9' && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          setCurrentView('compiler');
        } else if (e.key === 'F3') {
          e.preventDefault();
          setIsSavedDrawerOpen((prev) => !prev);
        }
        return;
      }

      if (e.ctrlKey && e.key === 'F9') {
        e.preventDefault();
        handleRun();
      } else if (e.altKey && e.key === 'F9') {
        e.preventDefault();
        handleCompile();
      } else if (e.altKey && e.key === 'F5') {
        e.preventDefault();
        setMobileTab((prev) => (prev === 'editor' ? 'output' : 'editor'));
      } else if (e.key === 'F2') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'F3') {
        e.preventDefault();
        setIsSavedDrawerOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentView, projectFiles, activeFileName, activeProgramId, inputBuffer, customStdin, engineMode]);

  const hasGraphics =
    entryFile.content.includes('initgraph') ||
    entryFile.content.includes('circle(') ||
    entryFile.content.includes('line(');

  const activeDebugLine =
    debugTrace &&
    debugTrace.steps.length > 0 &&
    activeFile.name === entryFile.name
      ? debugTrace.steps[Math.min(debugStepIndex, debugTrace.steps.length - 1)]?.line ?? null
      : null;

  const activeLabBadge = activeLabAssignment
    ? labGradingReport && labGradingReport.assignmentId === activeLabAssignment.id
      ? `${labGradingReport.passedCount}/${labGradingReport.totalCount}`
      : `#${activeLabAssignment.practicalNo}`
    : null;

  // Combine code for PDF export (includes header tabs cleanly if multi-file)
  const combinedCodeForPdf = useMemo(() => {
    if (projectFiles.length <= 1) return entryFile.content;
    return projectFiles
      .map((f, idx) =>
        idx === 0
          ? `/* === ${f.name} (Entry File) === */\n${f.content}`
          : `\n/* === ${f.name} === */\n${f.content}`
      )
      .join('\n');
  }, [projectFiles, entryFile.content]);

  return (
    <div
      className={`min-h-screen bg-[#07090e] text-neutral-100 flex flex-col font-sans select-none ${
        currentView === 'compiler' ? 'pb-16 md:h-screen md:overflow-hidden' : ''
      }`}
    >
      {/* Hidden file input for file imports */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".c,.cpp,.h,.hpp,.txt"
        onChange={(e) => {
          if (e.target.files && e.target.files[0]) {
            handleFileImport(e.target.files[0]);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* Main View Router: Portal Landing Page vs Full Compiler IDE */}
      {currentView === 'portal' ? (
        <CompilerPortalPage
          compilerName={compilerName}
          compilerSubtitle={compilerSubtitle}
          onLaunchCompiler={(sample) => {
            if (sample) {
              handleSelectSample(sample);
            }
            setCurrentView('compiler');
          }}
          onOpenLabReport={() => setIsLabReportOpen(true)}
          onOpenSavedCodes={() => setIsSavedDrawerOpen(true)}
          onOpenCodeBank={() => setIsCodeBankOpen(true)}
        />
      ) : (
        <>
          {/* Top Header */}
          <CompilerHeader
            filename={filename}
            isModified={isModified}
            savedCount={savedPrograms.length}
            theme={theme}
            compilerName={compilerName}
            compilerSubtitle={compilerSubtitle}
            engineMode={engineMode}
            gccAvailable={gccAvailable}
            activeLabBadge={activeLabBadge}
            onEngineModeChange={(mode) => void handleEngineModeChange(mode)}
            onThemeChange={setTheme}
            onRun={handleRun}
            onCompile={handleCompile}
            onSave={handleSave}
            onNewFile={handleNewFile}
            onStartDebug={handleStartDebugTrace}
            onOpenShare={() => setIsShareModalOpen(true)}
            onOpenLabMode={() => setIsLabModeOpen(true)}
            onOpenSavedDrawer={() => setIsSavedDrawerOpen(true)}
            onOpenCodeBank={() => setIsCodeBankOpen(true)}
            onOpenExamples={() => setIsExamplesOpen(true)}
            onOpenPasteModal={() => setIsPasteModalOpen(true)}
            onOpenShortcuts={() => setIsShortcutsOpen(true)}
            onOpenLabReport={() => setIsLabReportOpen(true)}
            onDownload={handleDownloadFile}
            onImportClick={() => fileInputRef.current?.click()}
            onBackToPortal={() => setCurrentView('portal')}
          />

          {/* Mobile Tab Switcher */}
          <div className="md:hidden flex border-b border-neutral-800 bg-neutral-900 text-xs">
            <button
              onClick={() => setMobileTab('editor')}
              className={`flex-1 py-2 text-center font-semibold border-b-2 cursor-pointer transition-colors ${
                mobileTab === 'editor'
                  ? 'border-blue-500 text-white bg-neutral-800/80 shadow-xs'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200'
              }`}
            >
              Source Editor ({filename})
            </button>
            <button
              onClick={() => setMobileTab('output')}
              className={`flex-1 py-2 text-center font-semibold border-b-2 cursor-pointer transition-colors ${
                mobileTab === 'output'
                  ? 'border-emerald-500 text-white bg-neutral-800/80 shadow-xs'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200'
              }`}
            >
              Output / Dry-Run
            </button>
          </div>

          {/* Main Workspace */}
          <main className="flex-1 min-h-0 max-w-[1580px] w-full mx-auto p-2 sm:p-4 grid grid-cols-1 md:grid-cols-12 gap-3 h-[calc(100vh-196px)] min-h-[420px] md:h-auto md:min-h-0">
            {/* Left Column: Code Editor with Multi-File Tabs & Debug Highlight */}
            <div className={`md:col-span-7 h-full min-h-0 ${mobileTab === 'editor' ? 'block' : 'hidden md:block'}`}>
              <CodeEditor
                code={code}
                filename={filename}
                theme={theme}
                onChange={handleCodeChange}
                onRun={handleRun}
                onSave={handleSave}
                onCompile={handleCompile}
                onFileDrop={handleFileImport}
                onThemeChange={setTheme}
                projectFiles={projectFiles}
                activeFileName={activeFile.name}
                onSelectFile={setActiveFileName}
                onCreateFile={handleCreateProjectFile}
                onDeleteFile={handleDeleteProjectFile}
                activeDebugLine={activeDebugLine}
              />
            </div>

            {/* Right Column: Output Console, Graphics, Dry-Run Debugger & Diagnostics */}
            <div className={`md:col-span-5 h-full min-h-0 ${mobileTab === 'output' ? 'block' : 'hidden md:block'}`}>
              <OutputConsole
                result={executionResult}
                isRunning={isRunning}
                theme={theme}
                customStdin={customStdin}
                onCustomStdinChange={setCustomStdin}
                onRunWithCustomStdin={handleRunWithCustomStdin}
                onClear={handleClearScreen}
                onReRun={handleRun}
                onSendInput={handleSendInput}
                debugTrace={debugTrace}
                debugStepIndex={debugStepIndex}
                onDebugStepChange={setDebugStepIndex}
                onStartDebugTrace={handleStartDebugTrace}
                onClearDebugTrace={() => setDebugTrace(null)}
                engineMode={engineMode}
              />
            </div>
          </main>

          {/* Mobile & Quick Touch Bar */}
          <TouchBar
            onRun={handleRun}
            onToggleOutput={() => setMobileTab((prev) => (prev === 'editor' ? 'output' : 'editor'))}
            onSave={handleSave}
            onOpenSavedDrawer={() => setIsSavedDrawerOpen(true)}
            onOpenLabReport={() => setIsLabReportOpen(true)}
            onPasteCode={() => setIsPasteModalOpen(true)}
            onImportClick={() => fileInputRef.current?.click()}
            onClearScreen={handleClearScreen}
            onToggleGraphics={() => setMobileTab('output')}
            hasGraphics={hasGraphics}
            isConsoleActive={mobileTab === 'output'}
          />
        </>
      )}

      {/* Slide-over Saved Codes Drawer */}
      <SavedCodesDrawer
        isOpen={isSavedDrawerOpen}
        currentCode={entryFile.content}
        currentFilename={entryFile.name}
        savedPrograms={savedPrograms}
        onClose={() => setIsSavedDrawerOpen(false)}
        onSaveCurrentAs={handleSaveCurrentAs}
        onLoadProgram={handleLoadProgram}
        onDeleteProgram={handleDeleteProgram}
        onDuplicateProgram={handleDuplicateProgram}
        onDownloadProgram={handleDownloadProgram}
        onExportAllBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
      />

      {/* Paste / Insert Code Modal */}
      <PasteCodeModal
        isOpen={isPasteModalOpen}
        onClose={() => setIsPasteModalOpen(false)}
        onInsertCode={handleInsertPastedCode}
      />

      {/* Syllabus Programs / Examples Modal */}
      <ExamplesModal
        isOpen={isExamplesOpen}
        onClose={() => setIsExamplesOpen(false)}
        onSelectProgram={handleSelectSample}
      />

      {/* Code Bank (15 C & 15 C++ Starter Programs) Modal */}
      <CodeBankModal
        isOpen={isCodeBankOpen}
        onClose={() => setIsCodeBankOpen(false)}
        onLoadProgram={handleSelectCodeBankProgram}
      />

      {/* Keyboard Shortcuts & Help Modal */}
      <ShortcutsGuideModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* Shareable Code Link Modal */}
      <ShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        files={projectFiles}
        activeFile={activeFile.name}
        stdin={customStdin}
      />

      {/* Lab Assignment / Faculty Auto-Grader Modal */}
      <LabAssignmentModal
        isOpen={isLabModeOpen}
        onClose={() => setIsLabModeOpen(false)}
        activeAssignment={activeLabAssignment}
        gradingReport={labGradingReport}
        projectFiles={projectFiles}
        entryFile={entryFile.name}
        engineMode={engineMode}
        onActivateAssignment={handleActivateAssignment}
        onClearAssignment={() => {
          setActiveLabAssignment(null);
          setLabGradingReport(null);
        }}
        onGradingComplete={(report) => {
          setLabGradingReport(report);
          showToast(
            `Graded: ${report.passedCount}/${report.totalCount} test cases passed (${report.verificationCode})`,
            report.passedCount === report.totalCount ? 'success' : 'info'
          );
        }}
        onExportVerifiedPdf={() => setIsLabReportOpen(true)}
      />

      {/* Lab Practical Report Generator (Native Vector PDF / Print) */}
      <LabReportModal
        isOpen={isLabReportOpen}
        onClose={() => setIsLabReportOpen(false)}
        code={combinedCodeForPdf}
        filename={entryFile.name}
        outputLogs={
          executionResult
            ? executionResult.logs
                .filter((l) => l.type === 'stdout' || l.type === 'input')
                .map((l) => l.text)
            : []
        }
        graphicsCommands={executionResult?.graphicsCommands || []}
        labGradingReport={labGradingReport}
      />

      {/* Offline PWA Status Indicator */}
      <OfflineIndicator />

      {/* Floating Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-16 right-4 z-50 bg-neutral-900 border border-neutral-700 text-white px-4 py-2.5 rounded-xl shadow-2xl text-xs flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2">
          {toastMsg.type === 'success' && <Check size={14} className="text-emerald-400" />}
          {toastMsg.type === 'info' && <Info size={14} className="text-blue-400" />}
          {toastMsg.type === 'error' && <AlertCircle size={14} className="text-rose-400" />}
          <span className="font-medium">{toastMsg.text}</span>
        </div>
      )}
    </div>
  );
}
