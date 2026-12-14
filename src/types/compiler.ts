export interface ProjectFile {
  name: string;
  content: string;
}

export type ExecutionEngineMode = 'browser' | 'gcc';

export interface SavedProgram {
  id: string;
  filename: string;
  title: string;
  code: string;
  language: 'c' | 'cpp';
  createdAt: number;
  updatedAt: number;
  description?: string;
  tags?: string[];
  extraFiles?: ProjectFile[];
}

export type CompilerTheme = 'retro-dos' | 'modern-dark' | 'amber-crt';

export interface ExecutionLog {
  type: 'stdout' | 'stderr' | 'system' | 'input';
  text: string;
  timestamp: number;
  color?: string;
}

export interface GraphicsCommand {
  type:
    | 'init'
    | 'circle'
    | 'line'
    | 'rectangle'
    | 'ellipse'
    | 'fillellipse'
    | 'arc'
    | 'pieslice'
    | 'bar'
    | 'bar3d'
    | 'putpixel'
    | 'poly'
    | 'text'
    | 'clear'
    | 'color'
    | 'bkcolor';
  params: any;
}

export interface ExecutionResult {
  success: boolean;
  logs: ExecutionLog[];
  graphicsCommands: GraphicsCommand[];
  errors: CompilerError[];
  executionTimeMs: number;
  hasGraphics: boolean;
  pendingInputPrompt?: string;
}

export interface CompilerError {
  line: number;
  message: string;
  severity: 'error' | 'warning';
  codeSnippet?: string;
}

export interface SampleProgram {
  id: string;
  title: string;
  filename: string;
  category: 'Basics' | 'Control Flow' | 'Arrays & Strings' | 'Functions & Pointers' | 'Graphics.h' | 'C++ OOP';
  description: string;
  code: string;
  extraFiles?: ProjectFile[];
}

export type DebugVarSnapshot =
  | { kind: 'scalar'; value: string; typeHint: string }
  | { kind: 'array'; elements: string[]; length: number; changedIndices?: number[] }
  | {
      kind: 'pointer';
      offset: number;
      derefValue: string;
      targetElements?: string[];
      isNull?: boolean;
    }
  | { kind: 'struct'; fields: Record<string, string> };

export interface DebugStep {
  stepIndex: number;
  line: number;
  codeLine: string;
  fnName: string;
  stdoutSoFar: string;
  variables: Record<string, DebugVarSnapshot>;
  changedVars: string[];
}

export interface DebugTraceResult {
  success: boolean;
  steps: DebugStep[];
  truncated: boolean;
  error?: string;
  totalStepsExecuted: number;
}

export interface LabTestCase {
  id: string;
  label: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
}

export interface LabAssignment {
  id: string;
  title: string;
  practicalNo: string;
  aim: string;
  language: 'c' | 'cpp';
  starterCode: string;
  extraFiles?: ProjectFile[];
  testCases: LabTestCase[];
  author?: string;
}

export interface LabTestRunResult {
  testCaseId: string;
  label: string;
  isHidden: boolean;
  passed: boolean;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  error?: string;
  executionTimeMs: number;
}

export interface LabGradingReport {
  assignmentId: string;
  title: string;
  practicalNo: string;
  aim: string;
  passedCount: number;
  totalCount: number;
  visiblePassed: number;
  visibleTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  engineUsed: ExecutionEngineMode;
  gradedAt: string;
  verificationCode: string;
  results: LabTestRunResult[];
}
