/**
 * CForge Step-by-Step Debugger / Dry-Run Trace Engine
 * Instruments transpiled C/C++ JavaScript at each source line marker (`/*@L:N*\/ __ln(N);`)
 * to capture live local/global variable snapshots, array contents, pointer targets/offsets,
 * structs, and incremental console stdout on every step.
 */

import {
  DebugStep,
  DebugTraceResult,
  DebugVarSnapshot,
  ExecutionLog,
  GraphicsCommand,
} from '../types/compiler';
import { preprocessCSource } from './preprocessor';
import { CTranspiler } from './transpiler';
import { CInterpreter } from './cInterpreter';
import { createRuntimeEnvironment } from './stdlib';

const MAX_DEBUG_STEPS = 400;

function unescapeDisplayIdent(name: string): string {
  if (name === '__tc_main') return 'main';
  return name.startsWith('__c_') ? name.slice(4) : name;
}

function formatScalarValue(v: unknown): string {
  if (v === null) return 'NULL';
  if (v === undefined) return 'uninit';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return 'NaN';
    if (!Number.isFinite(v)) return String(v);
    if (Number.isInteger(v)) return String(v);
    return Number(v.toFixed(6)).toString();
  }
  if (typeof v === 'string') {
    if (v.length === 1) return `'${v}' (${v.charCodeAt(0)})`;
    return `"${v.length > 48 ? v.slice(0, 48) + '…' : v}"`;
  }
  return String(v);
}

function snapshotValue(val: unknown): DebugVarSnapshot | null {
  if (val === undefined) return null;
  if (typeof val === 'function') return null;

  if (val === null) {
    return { kind: 'pointer', offset: 0, derefValue: 'NULL', isNull: true };
  }

  if (typeof val === 'number') {
    return {
      kind: 'scalar',
      value: formatScalarValue(val),
      typeHint: Number.isInteger(val) ? 'int' : 'float',
    };
  }

  if (typeof val === 'boolean') {
    return { kind: 'scalar', value: val ? 'true' : 'false', typeHint: 'bool' };
  }

  if (typeof val === 'string') {
    return {
      kind: 'scalar',
      value: formatScalarValue(val),
      typeHint: val.length === 1 ? 'char' : 'string',
    };
  }

  if (typeof val === 'object') {
    const obj = val as Record<string, any>;

    // Pointer wrapper from stdlib (__arrPtr or __ref)
    if (obj.__isPtr) {
      if (obj.__arr !== undefined) {
        const arr = obj.__arr;
        const offset = Number(obj.__offset ?? 0);
        const targetElements: string[] = [];
        if (arr && typeof arr.length === 'number') {
          const cap = Math.min(arr.length, 24);
          for (let i = 0; i < cap; i++) {
            const el = arr[i];
            if (arr.__isCCharArray && typeof el === 'number') {
              targetElements.push(el === 0 ? '\\0' : String.fromCharCode(el));
            } else {
              targetElements.push(formatScalarValue(el));
            }
          }
        }
        let derefVal = 'out-of-bounds';
        try {
          const rawDeref = typeof obj.get === 'function' ? obj.get() : arr?.[offset];
          if (arr?.__isCCharArray && typeof rawDeref === 'number') {
            derefVal = rawDeref === 0 ? "'\\0'" : `'${String.fromCharCode(rawDeref)}'`;
          } else {
            derefVal = formatScalarValue(rawDeref);
          }
        } catch {
          derefVal = 'invalid';
        }
        return {
          kind: 'pointer',
          offset,
          derefValue: derefVal,
          targetElements,
          isNull: false,
        };
      }

      // Scalar reference pointer (&x)
      let derefVal = '?';
      try {
        derefVal = formatScalarValue(typeof obj.get === 'function' ? obj.get() : undefined);
      } catch {
        derefVal = 'invalid';
      }
      return {
        kind: 'pointer',
        offset: 0,
        derefValue: derefVal,
        isNull: false,
      };
    }

    // C Char Array (char buf[...])
    if (obj.__isCCharArray && typeof obj.__toString === 'function') {
      const str = String(obj.__toString());
      const elems: string[] = [];
      const cap = Math.min(str.length + 1, 24);
      for (let i = 0; i < cap; i++) {
        elems.push(i < str.length ? `'${str[i]}'` : `'\\0'`);
      }
      return {
        kind: 'array',
        elements: elems,
        length: str.length,
      };
    }

    // Regular Array / C++ vector
    if (Array.isArray(val)) {
      const cap = Math.min(val.length, 24);
      const elements: string[] = [];
      for (let i = 0; i < cap; i++) {
        const el = val[i];
        if (Array.isArray(el)) {
          elements.push(`[${el.slice(0, 6).map(formatScalarValue).join(', ')}${el.length > 6 ? ', …' : ''}]`);
        } else {
          elements.push(formatScalarValue(el));
        }
      }
      return {
        kind: 'array',
        elements,
        length: val.length,
      };
    }

    // Plain struct / class instance
    const fields: Record<string, string> = {};
    const keys = Object.keys(obj).filter((k) => !k.startsWith('__') && typeof obj[k] !== 'function');
    if (keys.length > 0) {
      for (const k of keys.slice(0, 12)) {
        const fv = obj[k];
        if (fv && typeof fv === 'object' && fv.__isCCharArray && typeof fv.__toString === 'function') {
          fields[k] = `"${fv.__toString()}"`;
        } else if (Array.isArray(fv)) {
          fields[k] = `[${fv.slice(0, 6).map(formatScalarValue).join(', ')}]`;
        } else {
          fields[k] = formatScalarValue(fv);
        }
      }
      return { kind: 'struct', fields };
    }
  }

  return null;
}

function serializeSnap(s: DebugVarSnapshot): string {
  return JSON.stringify(s);
}

/**
 * Instruments transpiled JS by scanning lexical scopes (functions, params, let/var/const)
 * and replacing each `__ln(N)` call with a step snapshot call `__dbg_ln(N, fnName, () => ...)`.
 */
function instrumentTranspiledJs(compiledJs: string): string {
  interface ScopeFrame {
    vars: Set<string>;
    fnName: string | null;
  }

  const scopes: ScopeFrame[] = [{ vars: new Set<string>(), fnName: 'global' }];
  let out = '';
  let i = 0;
  const len = compiledJs.length;

  let pendingFnName: string | null = null;
  let pendingParams: string[] = [];
  let inVarDecl = false;
  let varDeclParenDepth = 0;
  let expectVarIdent = false;

  const getCurrentFnName = (): string => {
    for (let s = scopes.length - 1; s >= 0; s--) {
      if (scopes[s].fnName) return scopes[s].fnName!;
    }
    return 'main';
  };

  const getVisibleVars = (): string[] => {
    const names = new Set<string>();
    for (const frame of scopes) {
      for (const v of frame.vars) {
        if (!v.startsWith('__') || v.startsWith('__c_')) {
          names.add(v);
        }
      }
    }
    return Array.from(names);
  };

  const buildCaptureCallback = (vars: string[]): string => {
    if (vars.length === 0) return '() => ({})';
    const assigns = vars
      .map((v) => {
        const display = unescapeDisplayIdent(v);
        return `try{__s[${JSON.stringify(display)}]=${v};}catch(_){}`;
      })
      .join('');
    return `()=>{const __s={};${assigns}return __s;}`;
  };

  while (i < len) {
    const ch = compiledJs[i];

    // String / template literals
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch;
      out += ch;
      i++;
      while (i < len) {
        out += compiledJs[i];
        if (compiledJs[i] === '\\' && i + 1 < len) {
          out += compiledJs[i + 1];
          i += 2;
          continue;
        }
        if (compiledJs[i] === q) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Comments
    if (ch === '/' && compiledJs[i + 1] === '/') {
      while (i < len && compiledJs[i] !== '\n') {
        out += compiledJs[i++];
      }
      continue;
    }
    if (ch === '/' && compiledJs[i + 1] === '*') {
      const end = compiledJs.indexOf('*/', i + 2);
      if (end === -1) {
        out += compiledJs.slice(i);
        break;
      }
      out += compiledJs.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    // Track braces for lexical scopes
    if (ch === '{') {
      const newFrame: ScopeFrame = {
        vars: new Set<string>(pendingParams),
        fnName: pendingFnName,
      };
      pendingFnName = null;
      pendingParams = [];
      scopes.push(newFrame);
      inVarDecl = false;
      expectVarIdent = false;
      out += ch;
      i++;
      continue;
    }

    if (ch === '}') {
      // Before closing a function body, emit one final capture so the last assignment is visible!
      const top = scopes[scopes.length - 1];
      if (top && top.fnName) {
        const vars = getVisibleVars();
        out += ` __dbg_exit(${JSON.stringify(top.fnName)}, ${buildCaptureCallback(vars)}); `;
      }
      if (scopes.length > 1) scopes.pop();
      inVarDecl = false;
      expectVarIdent = false;
      out += ch;
      i++;
      continue;
    }

    // Track parentheses inside variable declarations so `let x = foo(a, b), y = 2;` captures x & y, not a & b
    if (inVarDecl) {
      if (ch === '(' || ch === '[') {
        varDeclParenDepth++;
      } else if (ch === ')' || ch === ']') {
        varDeclParenDepth = Math.max(0, varDeclParenDepth - 1);
      } else if (ch === ',' && varDeclParenDepth === 0) {
        expectVarIdent = true;
      } else if (ch === '=' && varDeclParenDepth === 0) {
        expectVarIdent = false;
      } else if (ch === ';') {
        inVarDecl = false;
        expectVarIdent = false;
        varDeclParenDepth = 0;
      }
    }

    // Identifiers & keywords
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_$]/.test(compiledJs[j])) j++;
      const ident = compiledJs.slice(i, j);

      // Rewrite `__ln(N)` into `__dbg_ln(N, fnName, captureFn)`
      if (ident === '__ln') {
        let k = j;
        while (k < len && (compiledJs[k] === ' ' || compiledJs[k] === '\t')) k++;
        if (compiledJs[k] === '(') {
          const closeParen = compiledJs.indexOf(')', k + 1);
          if (closeParen !== -1) {
            const lineArg = compiledJs.slice(k + 1, closeParen).trim();
            const fnName = getCurrentFnName();
            const vars = getVisibleVars();
            out += `__dbg_ln(${lineArg}, ${JSON.stringify(fnName)}, ${buildCaptureCallback(vars)})`;
            i = closeParen + 1;
            continue;
          }
        }
      }

      // Detect `function name(p1, p2)`
      if (ident === 'function') {
        out += ident;
        i = j;
        // Peek function name and params
        let k = j;
        while (k < len && /\s/.test(compiledJs[k])) k++;
        let fnName = 'anonymous';
        if (k < len && /[a-zA-Z_$]/.test(compiledJs[k])) {
          let m = k + 1;
          while (m < len && /[a-zA-Z0-9_$]/.test(compiledJs[m])) m++;
          fnName = unescapeDisplayIdent(compiledJs.slice(k, m));
          k = m;
        }
        while (k < len && /\s/.test(compiledJs[k])) k++;
        const params: string[] = [];
        if (compiledJs[k] === '(') {
          let depth = 1;
          let p = k + 1;
          let cur = '';
          while (p < len && depth > 0) {
            const pc = compiledJs[p];
            if (pc === '(') depth++;
            else if (pc === ')') depth--;
            if (depth === 1 && pc === ',') {
              const pName = cur.split('=')[0].trim();
              if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(pName)) params.push(pName);
              cur = '';
            } else if (depth > 0) {
              cur += pc;
            }
            p++;
          }
          const lastName = cur.split('=')[0].trim();
          if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(lastName)) params.push(lastName);
        }
        pendingFnName = fnName;
        pendingParams = params;
        continue;
      }

      // Detect `let` / `var` / `const` declarations
      if (ident === 'let' || ident === 'var' || ident === 'const') {
        inVarDecl = true;
        expectVarIdent = true;
        varDeclParenDepth = 0;
        out += ident;
        i = j;
        continue;
      }

      // Detect `return` — capture final snapshot right before returning from function
      if (ident === 'return') {
        const fnName = getCurrentFnName();
        const vars = getVisibleVars();
        out += `(__dbg_exit(${JSON.stringify(fnName)}, ${buildCaptureCallback(vars)}), void 0); return`;
        i = j;
        continue;
      }

      if (inVarDecl && expectVarIdent && varDeclParenDepth === 0) {
        if (!ident.startsWith('__') || ident.startsWith('__c_')) {
          scopes[scopes.length - 1].vars.add(ident);
        }
        expectVarIdent = false;
      }

      out += ident;
      i = j;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

export function runDebugTrace(
  source: string,
  customInputBuffer: string[] = [],
  projectFiles?: Record<string, string>,
  entryFile?: string
): DebugTraceResult {
  const prep = preprocessCSource(source, projectFiles, entryFile);
  const errors = CInterpreter.compileCheck(source, projectFiles, entryFile);
  const fatal = errors.filter((e) => e.severity === 'error');
  if (fatal.length > 0) {
    return {
      success: false,
      steps: [],
      truncated: false,
      totalStepsExecuted: 0,
      error: `Line ${fatal[0].line}: ${fatal[0].message}`,
    };
  }

  const rawLines = source.replace(/\r\n/g, '\n').split('\n');
  const logs: ExecutionLog[] = [];
  const graphicsCommands: GraphicsCommand[] = [];

  const runtime = createRuntimeEnvironment({
    logs,
    graphicsCommands,
    inputBuffer: [...customInputBuffer],
    maxTicks: 1000000,
  });

  const steps: DebugStep[] = [];
  let totalStepsExecuted = 0;
  let truncated = false;
  let lastLine = 1;

  const getStdoutSoFar = () =>
    logs
      .filter((l) => l.type === 'stdout' || l.type === 'input')
      .map((l) => l.text)
      .join('');

  const recordStep = (line: number, fnName: string, captureFn: () => Record<string, unknown>) => {
    totalStepsExecuted++;
    if (steps.length >= MAX_DEBUG_STEPS) {
      truncated = true;
      return;
    }

    const rawVars = captureFn();
    const variables: Record<string, DebugVarSnapshot> = {};
    const prevVars = steps.length > 0 ? steps[steps.length - 1].variables : {};
    const changedVars: string[] = [];

    for (const [k, v] of Object.entries(rawVars)) {
      const snap = snapshotValue(v);
      if (!snap) continue;

      const prevSnap = prevVars[k];
      if (!prevSnap || serializeSnap(prevSnap) !== serializeSnap(snap)) {
        changedVars.push(k);
        // Highlight changed elements in arrays
        if (snap.kind === 'array' && prevSnap?.kind === 'array') {
          const changedIndices: number[] = [];
          for (let idx = 0; idx < snap.elements.length; idx++) {
            if (prevSnap.elements[idx] !== snap.elements[idx]) {
              changedIndices.push(idx);
            }
          }
          if (changedIndices.length > 0) {
            snap.changedIndices = changedIndices;
          }
        }
      }
      variables[k] = snap;
    }

    const safeLine = Math.max(1, Math.min(rawLines.length, line || lastLine));
    lastLine = safeLine;

    steps.push({
      stepIndex: steps.length,
      line: safeLine,
      codeLine: (rawLines[safeLine - 1] ?? '').trim(),
      fnName,
      stdoutSoFar: getStdoutSoFar(),
      variables,
      changedVars,
    });
  };

  try {
    const transpiler = new CTranspiler(prep.code);
    const compiledJs = transpiler.compile();
    const instrumentedJs = instrumentTranspiledJs(compiledJs);

    const apiWithDebug: Record<string, unknown> = {
      ...runtime.api,
      __dbg_ln(line: number, fnName: string, captureFn: () => Record<string, unknown>) {
        runtime.api.__ln(line);
        recordStep(line, fnName, captureFn);
      },
      __dbg_exit(fnName: string, captureFn: () => Record<string, unknown>) {
        recordStep(lastLine, fnName, captureFn);
      },
    };

    const paramNames = Object.keys(apiWithDebug);
    const paramValues = Object.values(apiWithDebug);

    // eslint-disable-next-line no-new-func
    const runner = new Function(...paramNames, `"use strict";\n{\n${instrumentedJs}\n}`);
    runner(...paramValues);

    return {
      success: true,
      steps,
      truncated,
      totalStepsExecuted,
    };
  } catch (err: any) {
    if (err instanceof runtime.ProgramExitSignal) {
      return {
        success: true,
        steps,
        truncated,
        totalStepsExecuted,
      };
    }
    if (err instanceof runtime.NeedInputSignal) {
      return {
        success: steps.length > 0,
        steps,
        truncated,
        totalStepsExecuted,
        error: `Program requires stdin input ("${err.prompt}"). Enter input values in the stdin bar below and re-run Dry-Run.`,
      };
    }
    return {
      success: false,
      steps,
      truncated,
      totalStepsExecuted,
      error: `Runtime Error [Line ${runtime.getState().currentLine || lastLine}]: ${String(err?.message || err)}`,
    };
  }
}
