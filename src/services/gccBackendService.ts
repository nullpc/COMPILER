import { CompilerError, ExecutionLog, ExecutionResult } from '../types/compiler';

export interface GccStatus {
  available: boolean;
  gccVersion: string | null;
  gppVersion: string | null;
  sandboxed?: boolean;
}

interface GccRunApiResponse {
  success: boolean;
  compileSuccess?: boolean;
  compiler?: 'gcc' | 'g++';
  exitCode?: number | null;
  signal?: string | null;
  stdout?: string;
  stderr?: string;
  compilerWarnings?: string;
  diagnostics?: CompilerError[];
  executionTimeMs?: number;
  error?: string;
}

export async function checkGccBackendStatus(): Promise<GccStatus> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch('/api/gcc/status', {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { available: false, gccVersion: null, gppVersion: null };
    }
    const data = (await res.json()) as GccStatus;
    return {
      available: Boolean(data.available),
      gccVersion: data.gccVersion ?? null,
      gppVersion: data.gppVersion ?? null,
      sandboxed: Boolean(data.sandboxed),
    };
  } catch {
    return { available: false, gccVersion: null, gppVersion: null };
  }
}

export async function executeWithGccBackend(options: {
  files: Record<string, string>;
  entryFile: string;
  stdin: string;
  compileOnly?: boolean;
}): Promise<ExecutionResult> {
  const start = performance.now();
  const isCpp =
    /\.(cpp|cc|cxx|hpp)$/i.test(options.entryFile) ||
    Object.keys(options.files).some((f) => /\.(cpp|cc|cxx)$/i.test(f));

  try {
    const res = await fetch('/api/gcc/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: options.files,
        entryFile: options.entryFile,
        language: isCpp ? 'cpp' : 'c',
        stdin: options.stdin,
        compileOnly: Boolean(options.compileOnly),
      }),
    });

    const elapsed = Math.round(performance.now() - start);

    if (!res.ok) {
      let msg = `GCC backend unavailable (HTTP ${res.status}). Switch to Browser Engine for offline/static execution.`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson.error) msg = errJson.error;
      } catch {
        // Non-JSON response (e.g. GitHub Pages 404)
      }
      return {
        success: false,
        logs: [{ type: 'stderr', text: msg, timestamp: Date.now() }],
        graphicsCommands: [],
        errors: [{ line: 1, severity: 'error', message: msg }],
        executionTimeMs: elapsed,
        hasGraphics: false,
      };
    }

    const data = (await res.json()) as GccRunApiResponse;
    const logs: ExecutionLog[] = [];
    const diagnostics: CompilerError[] = Array.isArray(data.diagnostics) ? data.diagnostics : [];
    const compilerLabel = data.compiler === 'g++' ? 'GNU G++ (C++17)' : 'GNU GCC (C11)';

    if (!data.compileSuccess) {
      logs.push({
        type: 'system',
        text: `${compilerLabel} Compilation Failed`,
        timestamp: Date.now(),
      });
      if (data.stderr) {
        logs.push({ type: 'stderr', text: data.stderr, timestamp: Date.now() });
      }
      return {
        success: false,
        logs,
        graphicsCommands: [],
        errors: diagnostics.length > 0 ? diagnostics : [{ line: 1, severity: 'error', message: data.stderr || 'Compilation failed.' }],
        executionTimeMs: data.executionTimeMs ?? elapsed,
        hasGraphics: false,
      };
    }

    if (options.compileOnly) {
      const warnCount = diagnostics.filter((d) => d.severity === 'warning').length;
      logs.push({
        type: 'system',
        text: `${compilerLabel} Compiled Successfully — 0 Errors, ${warnCount} Warning${warnCount === 1 ? '' : 's'} (${data.executionTimeMs ?? elapsed}ms)`,
        timestamp: Date.now(),
      });
      if (data.stderr) {
        logs.push({ type: 'stderr', text: data.stderr, timestamp: Date.now() });
      }
      return {
        success: true,
        logs,
        graphicsCommands: [],
        errors: diagnostics,
        executionTimeMs: data.executionTimeMs ?? elapsed,
        hasGraphics: false,
      };
    }

    if (data.stdout) {
      logs.push({ type: 'stdout', text: data.stdout, timestamp: Date.now() });
    }
    if (data.stderr) {
      logs.push({ type: 'stderr', text: data.stderr, timestamp: Date.now() });
    }

    logs.push({
      type: 'system',
      text: data.success
        ? `\n[Strict ${compilerLabel} — Exit Code: ${data.exitCode ?? 0} | ${data.executionTimeMs ?? elapsed}ms]`
        : `\n[Strict ${compilerLabel} — Failed${data.signal ? ` (${data.signal})` : ` (Exit Code: ${data.exitCode ?? 1})`} | ${data.executionTimeMs ?? elapsed}ms]`,
      timestamp: Date.now(),
    });

    return {
      success: Boolean(data.success),
      logs,
      graphicsCommands: [],
      errors: diagnostics,
      executionTimeMs: data.executionTimeMs ?? elapsed,
      hasGraphics: false,
    };
  } catch {
    const msg = 'Cannot reach Strict GCC/G++ server (offline or static hosting). Switch to Browser Engine to compile locally.';
    return {
      success: false,
      logs: [{ type: 'stderr', text: msg, timestamp: Date.now() }],
      graphicsCommands: [],
      errors: [{ line: 1, severity: 'error', message: msg }],
      executionTimeMs: Math.round(performance.now() - start),
      hasGraphics: false,
    };
  }
}
