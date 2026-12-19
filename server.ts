import express from 'express';
import type { Request, Response } from 'express';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

const GCC_BIN = '/usr/bin/gcc';
const GPP_BIN = '/usr/bin/g++';
const PRLIMIT_BIN = '/usr/bin/prlimit';

const MAX_FILES = 20;
const MAX_TOTAL_CODE_BYTES = 200 * 1024;
const MAX_STDIN_BYTES = 64 * 1024;
const MAX_OUTPUT_BYTES = 256 * 1024;
const COMPILE_TIMEOUT_MS = 6000;
const RUN_TIMEOUT_MS = 3500;
const MAX_CONCURRENT_JOBS = 4;

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;
const rateBuckets = new Map<string, number[]>();
let activeJobs = 0;

const SAFE_FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const ALLOWED_EXT_RE = /\.(c|cpp|cc|cxx|h|hpp)$/i;
const DISALLOWED_INCLUDE_RE = /#\s*include\s*[<"]\s*(\/|\.\.|~|\\)/;

const SANITIZED_ENV: NodeJS.ProcessEnv = {
  PATH: '/usr/bin:/bin',
  LANG: 'C',
  LC_ALL: 'C',
};

interface RunRequestBody {
  files?: Record<string, string>;
  entryFile?: string;
  language?: 'c' | 'cpp';
  stdin?: string;
  compileOnly?: boolean;
}

interface ParsedDiagnostic {
  line: number;
  message: string;
  severity: 'error' | 'warning';
  file?: string;
}

interface ExecOutput {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
  durationMs: number;
}

function runProcess(
  command: string,
  args: string[],
  options: { cwd: string; timeoutMs: number; stdin?: string }
): Promise<ExecOutput> {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = execFile(
      command,
      args,
      {
        cwd: options.cwd,
        env: SANITIZED_ENV,
        timeout: options.timeoutMs,
        maxBuffer: MAX_OUTPUT_BYTES,
        killSignal: 'SIGKILL',
        shell: false,
      },
      (err, stdout, stderr) => {
        const durationMs = Date.now() - start;
        const timedOut = Boolean(err && (err as NodeJS.ErrnoException & { killed?: boolean }).killed);
        let exitCode: number | null = 0;
        let signal: NodeJS.Signals | null = null;
        if (err) {
          const code = (err as { code?: unknown }).code;
          exitCode = typeof code === 'number' ? code : 1;
          signal = ((err as { signal?: NodeJS.Signals | null }).signal ?? null);
        }
        resolve({
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
          exitCode,
          signal,
          timedOut,
          durationMs,
        });
      }
    );

    if (child.stdin) {
      if (options.stdin && options.stdin.length > 0) {
        child.stdin.write(options.stdin);
      }
      child.stdin.end();
    }
  });
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(ip) ?? [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  return true;
}

function sanitizeCompilerText(text: string, tmpDir: string): string {
  return text.split(tmpDir + path.sep).join('').split(tmpDir).join('');
}

function parseGccDiagnostics(stderr: string, tmpDir: string): ParsedDiagnostic[] {
  const clean = sanitizeCompilerText(stderr, tmpDir);
  const lines = clean.split('\n');
  const diagnostics: ParsedDiagnostic[] = [];
  const re = /^([^:\s]+):(\d+):(?:\d+:)?\s*(fatal error|error|warning):\s*(.+)$/i;

  for (const rawLine of lines) {
    const m = rawLine.match(re);
    if (m) {
      const file = path.basename(m[1]);
      const line = parseInt(m[2], 10) || 1;
      const sev = m[3].toLowerCase().includes('warning') ? 'warning' : 'error';
      const msg = m[4].trim();
      diagnostics.push({
        file,
        line,
        severity: sev,
        message: file && file !== 'main.c' && file !== 'main.cpp' ? `[${file}] ${msg}` : msg,
      });
    }
  }
  return diagnostics;
}

async function detectCompilerVersion(binPath: string): Promise<string | null> {
  if (!fs.existsSync(binPath)) return null;
  const res = await runProcess(binPath, ['--version'], { cwd: os.tmpdir(), timeoutMs: 2000 });
  if (res.exitCode !== 0 && !res.stdout) return null;
  return res.stdout.split('\n')[0]?.trim() || null;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  const gccVersion = await detectCompilerVersion(GCC_BIN);
  const gppVersion = await detectCompilerVersion(GPP_BIN);
  const hasPrlimit = fs.existsSync(PRLIMIT_BIN);

  app.get('/api/gcc/status', (_req: Request, res: Response) => {
    res.json({
      available: Boolean(gccVersion || gppVersion),
      gccVersion,
      gppVersion,
      sandboxed: hasPrlimit,
    });
  });

  app.post('/api/gcc/run', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'local';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        success: false,
        error: 'Rate limit exceeded. Please wait a few seconds before running again.',
      });
      return;
    }

    if (activeJobs >= MAX_CONCURRENT_JOBS) {
      res.status(503).json({
        success: false,
        error: 'GCC runner is busy. Please retry in a moment.',
      });
      return;
    }

    const body = (req.body ?? {}) as RunRequestBody;
    const rawFiles = body.files;
    if (!rawFiles || typeof rawFiles !== 'object' || Array.isArray(rawFiles)) {
      res.status(400).json({ success: false, error: 'Missing source files payload.' });
      return;
    }

    const entries = Object.entries(rawFiles);
    if (entries.length === 0 || entries.length > MAX_FILES) {
      res.status(400).json({
        success: false,
        error: `Project must contain between 1 and ${MAX_FILES} files.`,
      });
      return;
    }

    const stdin = typeof body.stdin === 'string' ? body.stdin : '';
    if (Buffer.byteLength(stdin, 'utf8') > MAX_STDIN_BYTES) {
      res.status(400).json({ success: false, error: 'Standard input exceeds 64 KB limit.' });
      return;
    }

    let totalCodeBytes = 0;
    const validatedFiles: Array<{ name: string; content: string }> = [];

    for (const [rawName, content] of entries) {
      if (typeof rawName !== 'string' || typeof content !== 'string') {
        res.status(400).json({ success: false, error: 'Invalid file entry.' });
        return;
      }
      const trimmedName = rawName.trim();
      if (
        !SAFE_FILENAME_RE.test(trimmedName) ||
        !ALLOWED_EXT_RE.test(trimmedName) ||
        trimmedName.includes('..')
      ) {
        res.status(400).json({
          success: false,
          error: `Unsafe or unsupported filename: "${trimmedName}". Use alphanumeric .c, .cpp, .h, or .hpp filenames.`,
        });
        return;
      }

      if (DISALLOWED_INCLUDE_RE.test(content)) {
        res.status(400).json({
          success: false,
          error: `File "${trimmedName}" contains a disallowed relative/absolute #include path.`,
        });
        return;
      }

      totalCodeBytes += Buffer.byteLength(content, 'utf8');
      if (totalCodeBytes > MAX_TOTAL_CODE_BYTES) {
        res.status(400).json({ success: false, error: 'Total source code exceeds 200 KB limit.' });
        return;
      }

      validatedFiles.push({ name: trimmedName, content });
    }

    const entryFile =
      typeof body.entryFile === 'string' && validatedFiles.some((f) => f.name === body.entryFile)
        ? body.entryFile
        : validatedFiles[0].name;

    const isCpp =
      body.language === 'cpp' ||
      /\.(cpp|cc|cxx|hpp)$/i.test(entryFile) ||
      validatedFiles.some((f) => /\.(cpp|cc|cxx)$/i.test(f.name));

    const compilerBin = isCpp ? GPP_BIN : GCC_BIN;
    if (!fs.existsSync(compilerBin)) {
      res.status(503).json({
        success: false,
        error: `${isCpp ? 'g++' : 'gcc'} is not installed on this server.`,
      });
      return;
    }

    const compileOnly = Boolean(body.compileOnly);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cforge-gcc-'));
    activeJobs++;

    try {
      const sourceFilesToCompile: string[] = [];

      for (const file of validatedFiles) {
        const destPath = path.resolve(tmpDir, file.name);
        if (!destPath.startsWith(tmpDir + path.sep)) {
          res.status(400).json({ success: false, error: 'Invalid file destination.' });
          return;
        }
        fs.writeFileSync(destPath, file.content, { encoding: 'utf8', mode: 0o600 });
        if (/\.(c|cpp|cc|cxx)$/i.test(file.name)) {
          sourceFilesToCompile.push(file.name);
        }
      }

      if (sourceFilesToCompile.length === 0) {
        res.status(400).json({
          success: false,
          error: 'At least one .c or .cpp source file is required to compile.',
        });
        return;
      }

      const outBinary = path.resolve(tmpDir, 'a.out');
      const compileArgs = [
        isCpp ? '-std=c++17' : '-std=c11',
        '-O1',
        '-Wall',
        '-Wextra',
        '-I.',
        ...sourceFilesToCompile,
        '-o',
        outBinary,
        ...(isCpp ? [] : ['-lm']),
      ];

      const compileRes = await runProcess(compilerBin, compileArgs, {
        cwd: tmpDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });

      const diagnostics = parseGccDiagnostics(compileRes.stderr, tmpDir);
      const cleanCompileStderr = sanitizeCompilerText(compileRes.stderr, tmpDir).trim();

      if (compileRes.timedOut) {
        res.json({
          success: false,
          compileSuccess: false,
          compiler: isCpp ? 'g++' : 'gcc',
          stdout: '',
          stderr: 'Compilation timed out.',
          diagnostics: [{ line: 1, severity: 'error', message: 'Compilation timed out (6s limit).' }],
          executionTimeMs: compileRes.durationMs,
        });
        return;
      }

      if (compileRes.exitCode !== 0) {
        res.json({
          success: false,
          compileSuccess: false,
          compiler: isCpp ? 'g++' : 'gcc',
          stdout: '',
          stderr: cleanCompileStderr || 'Compilation failed.',
          diagnostics:
            diagnostics.length > 0
              ? diagnostics
              : [{ line: 1, severity: 'error', message: cleanCompileStderr || 'Compilation failed.' }],
          executionTimeMs: compileRes.durationMs,
        });
        return;
      }

      if (compileOnly) {
        res.json({
          success: true,
          compileSuccess: true,
          compiler: isCpp ? 'g++' : 'gcc',
          stdout: '',
          stderr: cleanCompileStderr,
          diagnostics,
          executionTimeMs: compileRes.durationMs,
        });
        return;
      }

      // Run compiled binary inside resource limits
      const execCmd = hasPrlimit ? PRLIMIT_BIN : outBinary;
      const execArgs = hasPrlimit
        ? ['--cpu=3', '--as=268435456', '--fsize=1048576', '--nofile=32', '--', outBinary]
        : [];

      const runRes = await runProcess(execCmd, execArgs, {
        cwd: tmpDir,
        timeoutMs: RUN_TIMEOUT_MS,
        stdin,
      });

      let runtimeErr = sanitizeCompilerText(runRes.stderr, tmpDir);
      if (runRes.timedOut) {
        runtimeErr = `${runtimeErr ? runtimeErr + '\n' : ''}Time Limit Exceeded (3.5s CPU limit). Check for infinite loops or missing stdin.`;
      } else if (runRes.signal === 'SIGSEGV') {
        runtimeErr = `${runtimeErr ? runtimeErr + '\n' : ''}Segmentation Fault (SIGSEGV): Invalid memory or NULL pointer dereference.`;
      } else if (runRes.signal === 'SIGFPE') {
        runtimeErr = `${runtimeErr ? runtimeErr + '\n' : ''}Floating Point Exception (SIGFPE): Division or modulo by zero.`;
      } else if (runRes.signal === 'SIGABRT') {
        runtimeErr = `${runtimeErr ? runtimeErr + '\n' : ''}Program Aborted (SIGABRT).`;
      } else if (runRes.signal === 'SIGKILL') {
        runtimeErr = `${runtimeErr ? runtimeErr + '\n' : ''}Process terminated (resource or memory limit exceeded).`;
      }

      const runOk = !runRes.timedOut && runRes.exitCode === 0 && !runRes.signal;

      res.json({
        success: runOk,
        compileSuccess: true,
        compiler: isCpp ? 'g++' : 'gcc',
        exitCode: runRes.exitCode,
        signal: runRes.signal,
        stdout: runRes.stdout,
        stderr: runtimeErr.trim(),
        compilerWarnings: cleanCompileStderr,
        diagnostics,
        executionTimeMs: compileRes.durationMs + runRes.durationMs,
      });
    } catch {
      res.status(500).json({
        success: false,
        error: 'Internal GCC execution error.',
      });
    } finally {
      activeJobs = Math.max(0, activeJobs - 1);
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup race
      }
    }
  });

  const httpServer = createHttpServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : true,
        ws: { server: httpServer },
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(
      `CForge server running at http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'development'}) | GCC: ${gccVersion ? 'ready' : 'unavailable'}`
    );
  });
}

void startServer();
