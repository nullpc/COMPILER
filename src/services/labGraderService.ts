import {
  ExecutionEngineMode,
  LabAssignment,
  LabGradingReport,
  LabTestRunResult,
  ProjectFile,
} from '../types/compiler';
import { CInterpreter } from '../engine/cInterpreter';
import { executeWithGccBackend } from './gccBackendService';

export const PRESET_LAB_ASSIGNMENTS: LabAssignment[] = [
  {
    id: 'lab-sum-two',
    title: 'Addition of Two Integers',
    practicalNo: '01',
    aim: 'Write a C program to read two integers from standard input and print their sum on a single line.',
    language: 'c',
    author: 'DYPCET Lab Faculty',
    starterCode: `#include <stdio.h>

int main() {
    int a, b;
    scanf("%d %d", &a, &b);
    // Print only the sum followed by a newline
    printf("%d\\n", a + b);
    return 0;
}
`,
    testCases: [
      { id: 'tc-1', label: 'Basic positive numbers', input: '12 8', expectedOutput: '20', isHidden: false },
      { id: 'tc-2', label: 'Zero & positive', input: '0 45', expectedOutput: '45', isHidden: false },
      { id: 'tc-3', label: 'Negative integers', input: '-15 7', expectedOutput: '-8', isHidden: true },
      { id: 'tc-4', label: 'Large values', input: '100000 250000', expectedOutput: '350000', isHidden: true },
    ],
  },
  {
    id: 'lab-prime-check',
    title: 'Prime Number Verification',
    practicalNo: '04',
    aim: 'Write a C program that reads an integer N and prints PRIME if N is a prime number, otherwise prints NOT PRIME.',
    language: 'c',
    author: 'DYPCET Lab Faculty',
    starterCode: `#include <stdio.h>

int main() {
    int n, i, isPrime = 1;
    scanf("%d", &n);
    if (n <= 1) isPrime = 0;
    for (i = 2; i * i <= n; i++) {
        if (n % i == 0) {
            isPrime = 0;
            break;
        }
    }
    if (isPrime) printf("PRIME\\n");
    else printf("NOT PRIME\\n");
    return 0;
}
`,
    testCases: [
      { id: 'tc-p1', label: 'Small prime (7)', input: '7', expectedOutput: 'PRIME', isHidden: false },
      { id: 'tc-p2', label: 'Composite number (12)', input: '12', expectedOutput: 'NOT PRIME', isHidden: false },
      { id: 'tc-p3', label: 'Edge case 1', input: '1', expectedOutput: 'NOT PRIME', isHidden: true },
      { id: 'tc-p4', label: 'Prime 97', input: '97', expectedOutput: 'PRIME', isHidden: true },
    ],
  },
  {
    id: 'lab-array-max',
    title: 'Maximum Element in an Array',
    practicalNo: '07',
    aim: 'Read an integer N followed by N space-separated integers, and output the largest integer in the array.',
    language: 'c',
    author: 'DYPCET Lab Faculty',
    starterCode: `#include <stdio.h>

int main() {
    int n, i, arr[100];
    scanf("%d", &n);
    for (i = 0; i < n; i++) {
        scanf("%d", &arr[i]);
    }
    int mx = arr[0];
    for (i = 1; i < n; i++) {
        if (arr[i] > mx) mx = arr[i];
    }
    printf("%d\\n", mx);
    return 0;
}
`,
    testCases: [
      { id: 'tc-a1', label: '5 positive elements', input: '5\n10 42 7 99 23', expectedOutput: '99', isHidden: false },
      { id: 'tc-a2', label: 'Single element', input: '1\n55', expectedOutput: '55', isHidden: false },
      { id: 'tc-a3', label: 'All negative numbers', input: '4\n-20 -5 -100 -8', expectedOutput: '-5', isHidden: true },
    ],
  },
];

function normalizeOutput(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

function computeVerificationCode(
  assignmentId: string,
  filesMap: Record<string, string>,
  passed: number,
  total: number
): string {
  const combinedSource = Object.keys(filesMap)
    .sort()
    .map((name) => `${name}:${(filesMap[name] ?? '').trim()}`)
    .join('\n---\n');
  const seed = `${assignmentId}|${combinedSource}|${passed}/${total}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = ((hash >>> 0) % 0xffff).toString(16).toUpperCase().padStart(4, '0');
  return `CF-${hex}-${passed}/${total}`;
}

export async function gradeLabAssignment(options: {
  assignment: LabAssignment;
  projectFiles: ProjectFile[];
  entryFile: string;
  engineMode: ExecutionEngineMode;
}): Promise<LabGradingReport> {
  const { assignment, projectFiles, entryFile, engineMode } = options;
  const filesMap: Record<string, string> = {};
  for (const f of projectFiles) {
    filesMap[f.name] = f.content;
  }
  const entryCode = filesMap[entryFile] ?? projectFiles[0]?.content ?? '';

  const results: LabTestRunResult[] = [];

  for (const tc of assignment.testCases) {
    const start = performance.now();
    const safeInput = typeof tc.input === 'string' ? tc.input : '';
    const safeExpected = typeof tc.expectedOutput === 'string' ? tc.expectedOutput : '';
    let actualOutput = '';
    let error: string | undefined;

    if (engineMode === 'gcc') {
      const res = await executeWithGccBackend({
        files: filesMap,
        entryFile,
        stdin: safeInput,
        compileOnly: false,
      });
      actualOutput = res.logs
        .filter((l) => l.type === 'stdout')
        .map((l) => l.text)
        .join('');
      if (!res.success) {
        const stderrText = res.logs
          .filter((l) => l.type === 'stderr')
          .map((l) => l.text)
          .join('\n')
          .trim();
        error = stderrText || 'Execution failed';
      }
    } else {
      const stdinLines = safeInput.trim().length > 0 ? [safeInput] : [];
      const res = CInterpreter.run(entryCode, stdinLines, filesMap, entryFile);
      actualOutput = res.logs
        .filter((l) => l.type === 'stdout')
        .map((l) => l.text)
        .join('');
      if (res.pendingInputPrompt) {
        error = `Program requested more input than test case provided (${res.pendingInputPrompt})`;
      } else if (!res.success) {
        const stderrText = res.logs
          .filter((l) => l.type === 'stderr')
          .map((l) => l.text)
          .join('\n')
          .trim();
        error = stderrText || 'Compilation or runtime error';
      }
    }

    const normExpected = normalizeOutput(safeExpected);
    const normActual = normalizeOutput(actualOutput);
    const passed = !error && normActual === normExpected;

    results.push({
      testCaseId: tc.id,
      label: tc.label || `Test Case`,
      isHidden: Boolean(tc.isHidden),
      passed,
      input: safeInput,
      expectedOutput: safeExpected,
      actualOutput: normActual,
      error,
      executionTimeMs: Math.round(performance.now() - start),
    });
  }

  const passedCount = results.filter((r) => r.passed).length;
  const visible = results.filter((r) => !r.isHidden);
  const hidden = results.filter((r) => r.isHidden);

  return {
    assignmentId: assignment.id,
    title: assignment.title,
    practicalNo: assignment.practicalNo,
    aim: assignment.aim,
    passedCount,
    totalCount: results.length,
    visiblePassed: visible.filter((r) => r.passed).length,
    visibleTotal: visible.length,
    hiddenPassed: hidden.filter((r) => r.passed).length,
    hiddenTotal: hidden.length,
    engineUsed: engineMode,
    gradedAt: new Date().toLocaleString(),
    verificationCode: computeVerificationCode(assignment.id, filesMap, passedCount, results.length),
    results,
  };
}
