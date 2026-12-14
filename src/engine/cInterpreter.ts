/**
 * CForge Advanced C & C++ Execution Engine
 * Orchestrates Preprocessing -> Static & Semantic Verification -> Transpilation -> Sandboxed Execution
 */

import { ExecutionResult, ExecutionLog, GraphicsCommand, CompilerError } from '../types/compiler';
import { preprocessCSource } from './preprocessor';
import { CTranspiler, runStaticCheck } from './transpiler';
import { createRuntimeEnvironment, getRuntimeApiKeys } from './stdlib';

const JS_KEYWORDS_AND_BUILTINS = new Set([
  // JS Keywords
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
  'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if',
  'import', 'in', 'instanceof', 'let', 'new', 'null', 'of', 'return', 'static', 'super',
  'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined', 'var', 'void', 'while',
  'with', 'yield', 'async', 'await', 'get', 'set', 'from', 'as',
  // Standard JS Globals used by transpiled code
  'Array', 'Object', 'Number', 'String', 'Boolean', 'Math', 'Map', 'Set', 'WeakMap', 'WeakSet',
  'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'JSON', 'Date', 'RegExp',
  'Infinity', 'NaN', 'isNaN', 'isFinite', 'parseInt', 'parseFloat', 'Symbol', 'BigInt',
  'Int32Array', 'Uint8Array', 'Float64Array', 'Promise', 'console', 'arguments', 'globalThis'
]);

interface JsTok {
  type: 'ident' | 'punct' | 'string' | 'number';
  value: string;
  line: number; // Mapped C source line from /*@L:N*/
}

/**
 * Tokenizes transpiled JS while tracking C source line numbers from `/*@L:N* /` markers.
 */
function tokenizeTranspiledJs(js: string): JsTok[] {
  const toks: JsTok[] = [];
  let i = 0;
  const len = js.length;
  let curLine = 1;

  while (i < len) {
    const ch = js[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    // Line comment
    if (ch === '/' && js[i + 1] === '/') {
      while (i < len && js[i] !== '\n') i++;
      continue;
    }

    // Block comment (inspect for /*@L:N*/ line markers)
    if (ch === '/' && js[i + 1] === '*') {
      const end = js.indexOf('*/', i + 2);
      const commentBody = end === -1 ? js.slice(i + 2) : js.slice(i + 2, end);
      const lineMatch = commentBody.match(/^@L:(\d+)$/);
      if (lineMatch) {
        curLine = parseInt(lineMatch[1], 10);
      }
      i = end === -1 ? len : end + 2;
      continue;
    }

    // Strings & template literals
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch;
      let val = ch;
      i++;
      while (i < len) {
        val += js[i];
        if (js[i] === '\\' && i + 1 < len) {
          val += js[i + 1];
          i += 2;
          continue;
        }
        if (js[i] === q) {
          i++;
          break;
        }
        i++;
      }
      toks.push({ type: 'string', value: val, line: curLine });
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < len && /[0-9a-fA-FxXeE._]/.test(js[j])) {
        if ((js[j] === 'e' || js[j] === 'E') && (js[j + 1] === '+' || js[j + 1] === '-')) {
          j += 2;
        } else {
          j++;
        }
      }
      toks.push({ type: 'number', value: js.slice(i, j), line: curLine });
      i = j;
      continue;
    }

    // Identifiers
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_$]/.test(js[j])) j++;
      toks.push({ type: 'ident', value: js.slice(i, j), line: curLine });
      i = j;
      continue;
    }

    // Two-char punctuators needed for arrow functions `=>`
    if (ch === '=' && js[i + 1] === '>') {
      toks.push({ type: 'punct', value: '=>', line: curLine });
      i += 2;
      continue;
    }

    toks.push({ type: 'punct', value: ch, line: curLine });
    i++;
  }

  return toks;
}

/**
 * Extracts parameter names from a parenthesized parameter list `(a, b = 1, c)` starting at `openParenIdx`.
 * Returns `{ names, closeIdx }`.
 */
function extractJsParams(toks: JsTok[], openParenIdx: number): { names: string[]; closeIdx: number } {
  const names: string[] = [];
  let depth = 0;
  let i = openParenIdx;
  let expectName = true;

  while (i < toks.length) {
    const v = toks[i].value;
    if (v === '(' || v === '[' || v === '{') {
      depth++;
      i++;
      continue;
    }
    if (v === ')' || v === ']' || v === '}') {
      depth--;
      if (depth === 0 && v === ')') {
        return { names, closeIdx: i };
      }
      i++;
      continue;
    }
    if (depth === 1) {
      if (v === ',') {
        expectName = true;
      } else if (v === '=') {
        expectName = false;
      } else if (expectName && toks[i].type === 'ident') {
        names.push(toks[i].value);
        expectName = false;
      }
    }
    i++;
  }
  return { names, closeIdx: toks.length - 1 };
}

/**
 * Formats an escaped C identifier (e.g. `__c_new`) back to the user's C name (`new`).
 */
function unescapeCIdent(name: string): string {
  return name.startsWith('__c_') ? name.slice(4) : name;
}

/**
 * Performs post-transpilation JS syntax validation AND lexical scope analysis on compiled JS
 * to catch undeclared variables and syntax errors during Compile (Alt+F9) as well as Run.
 */
function analyzeCompiledJs(
  compiledJs: string,
  runtimeKeys: string[],
  rawLines: string[]
): CompilerError[] {
  const errors: CompilerError[] = [];

  // 1. Validate JS syntax first (block-wrapped so user enums/globals like RED/BLUE can shadow BGI constants)
  try {
    // eslint-disable-next-line no-new-func
    new Function(...runtimeKeys, `"use strict";\n{\n${compiledJs}\n}`);
  } catch (err: any) {
    const rawMsg = String(err?.message || 'Invalid syntax');
    // Try to locate the last /*@L:N*/ marker near the failure or default to line 1
    let estLine = 1;
    const markers = [...compiledJs.matchAll(/\/\*@L:(\d+)\*\//g)];
    if (markers.length > 0) {
      estLine = parseInt(markers[markers.length - 1][1], 10) || 1;
    }
    const cleanMsg = rawMsg
      .replace(/^Unexpected token\b/i, 'Syntax error: unexpected token')
      .replace(/^Unexpected identifier\b/i, 'Syntax error: unexpected identifier')
      .replace(/^Unexpected end of input$/i, 'Syntax error: unexpected end of program (check missing semicolon or brace)');
    errors.push({
      line: estLine,
      message: cleanMsg,
      severity: 'error',
      codeSnippet: rawLines[estLine - 1]?.trim()
    });
    return errors;
  }

  // 2. Lexical scope analysis for undeclared identifiers
  const toks = tokenizeTranspiledJs(compiledJs);
  const rootScope = new Set<string>([...JS_KEYWORDS_AND_BUILTINS, ...runtimeKeys]);

  // Pre-hoist all top-level function, class, and top-level let/var/const declarations
  let braceDepth = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.value === '{') {
      braceDepth++;
      continue;
    }
    if (t.value === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      continue;
    }
    if (braceDepth === 0) {
      if ((t.value === 'function' || t.value === 'class') && toks[i + 1]?.type === 'ident') {
        rootScope.add(toks[i + 1].value);
      }
    }
  }

  const scopes: Array<{ names: Set<string>; isClassBody?: boolean; isForHeader?: boolean }> = [
    { names: rootScope }
  ];

  // Track pending params for the next `{` (from function/class method/catch/arrow/for)
  let pendingBlockScope: Set<string> | null = null;
  let pendingIsClassBody = false;
  let forParenDepth = -1;
  let currentParenDepth = 0;
  const seenErrors = new Set<string>();

  const isDeclared = (ident: string): boolean => {
    for (let s = scopes.length - 1; s >= 0; s--) {
      if (scopes[s].names.has(ident)) return true;
    }
    return false;
  };

  const addToCurrentScope = (ident: string) => {
    scopes[scopes.length - 1].names.add(ident);
  };

  let i = 0;
  while (i < toks.length) {
    const t = toks[i];
    const prev = toks[i - 1];
    const next = toks[i + 1];

    // Track `for (...)` so `let i = 0` inside for-init lives for the for-header + body
    if (t.type === 'ident' && t.value === 'for' && next?.value === '(') {
      const forScope = new Set<string>();
      scopes.push({ names: forScope, isForHeader: true });
      forParenDepth = currentParenDepth;
      i++;
      continue;
    }

    if (t.value === '(') {
      // Check for arrow function parameter list `(a, b) =>`
      const { names: arrowParams, closeIdx } = extractJsParams(toks, i);
      if (toks[closeIdx + 1]?.value === '=>') {
        if (toks[closeIdx + 2]?.value === '{') {
          pendingBlockScope = new Set(arrowParams);
        } else {
          // Expression-body arrow function: register params in current scope safely
          // (only used for short generated callbacks like `.sort((a, b) => a - b)`)
          arrowParams.forEach((p) => addToCurrentScope(p));
        }
        i = closeIdx + 2;
        continue;
      }
      currentParenDepth++;
      i++;
      continue;
    }

    if (t.value === ')') {
      currentParenDepth = Math.max(0, currentParenDepth - 1);
      if (forParenDepth !== -1 && currentParenDepth === forParenDepth) {
        // End of `for (...)` header: move for-header bindings into pendingBlockScope for loop body
        const top = scopes[scopes.length - 1];
        if (top?.isForHeader) {
          scopes.pop();
          pendingBlockScope = new Set(top.names);
        }
        forParenDepth = -1;
      }
      i++;
      continue;
    }

    if (t.value === '{') {
      const names = pendingBlockScope ? new Set(pendingBlockScope) : new Set<string>();
      scopes.push({ names, isClassBody: pendingIsClassBody });
      pendingBlockScope = null;
      pendingIsClassBody = false;
      i++;
      continue;
    }

    if (t.value === '}') {
      if (scopes.length > 1) scopes.pop();
      i++;
      continue;
    }

    // `function name(params) { ... }` or anonymous `function(params) { ... }`
    if (t.type === 'ident' && t.value === 'function') {
      let idx = i + 1;
      if (toks[idx]?.type === 'ident') {
        addToCurrentScope(toks[idx].value);
        idx++;
      }
      if (toks[idx]?.value === '(') {
        const { names, closeIdx } = extractJsParams(toks, idx);
        pendingBlockScope = new Set(names);
        i = closeIdx + 1;
        continue;
      }
      i++;
      continue;
    }

    // `class Name [extends Base] { ... }`
    if (t.type === 'ident' && t.value === 'class') {
      let idx = i + 1;
      if (toks[idx]?.type === 'ident') {
        addToCurrentScope(toks[idx].value);
        idx++;
      }
      if (toks[idx]?.value === 'extends') {
        idx++;
        if (toks[idx]?.type === 'ident') idx++;
      }
      pendingIsClassBody = true;
      i = idx;
      continue;
    }

    // `catch (err) { ... }`
    if (t.type === 'ident' && t.value === 'catch' && next?.value === '(') {
      const { names, closeIdx } = extractJsParams(toks, i + 1);
      pendingBlockScope = new Set(names);
      i = closeIdx + 1;
      continue;
    }

    // Class method or field definition inside class body:
    // `methodName(params) { ... }`, `static methodName(params) { ... }`, `static count = 0;`, `field = 0;`
    if (scopes[scopes.length - 1]?.isClassBody && t.type === 'ident') {
      if (t.value === 'static' && next?.type === 'ident') {
        i++;
        continue;
      }
      if (next?.value === '(') {
        const { names, closeIdx } = extractJsParams(toks, i + 1);
        pendingBlockScope = new Set(names);
        i = closeIdx + 1;
        continue;
      }
      if (next?.value === '=' || next?.value === ';') {
        // Class field name (static or instance) — do not treat as free identifier reference
        i++;
        continue;
      }
    }

    // Variable declaration: `let a = ..., b = ...;` / `const` / `var`
    if (t.type === 'ident' && (t.value === 'let' || t.value === 'const' || t.value === 'var')) {
      // Collect declared binding names at declaration depth 0 up to `;` or `of`/`in`
      let j = i + 1;
      let d = 0;
      let expectDeclName = true;
      while (j < toks.length) {
        const v = toks[j].value;
        if (d === 0 && (v === ';' || v === ')' || v === 'of' || v === 'in')) break;
        if (v === '(' || v === '[' || v === '{') d++;
        else if (v === ')' || v === ']' || v === '}') d = Math.max(0, d - 1);
        else if (d === 0) {
          if (v === ',') {
            expectDeclName = true;
          } else if (v === '=') {
            expectDeclName = false;
          } else if (expectDeclName && toks[j].type === 'ident') {
            addToCurrentScope(toks[j].value);
            expectDeclName = false;
          }
        }
        j++;
      }
      i++;
      continue;
    }

    // Skip single-param arrow function `x => ...`
    if (t.type === 'ident' && next?.value === '=>') {
      if (toks[i + 2]?.value === '{') {
        pendingBlockScope = new Set([t.value]);
      } else {
        addToCurrentScope(t.value);
      }
      i += 2;
      continue;
    }

    // Check identifier reference
    if (t.type === 'ident') {
      const name = t.value;

      // Skip property accesses (`obj.prop`)
      if (prev?.value === '.') {
        i++;
        continue;
      }

      // Skip object literal keys (`{ key: val, key2: val2 }`)
      if (next?.value === ':' && (prev?.value === '{' || prev?.value === ',')) {
        i++;
        continue;
      }

      // Skip loop/switch labels (`__goto_loop:`, `continue __goto_loop`, `break __goto_loop`)
      if (next?.value === ':' && (!prev || prev.value === ';' || prev.value === '{' || prev.value === '}')) {
        i++;
        continue;
      }
      if (prev?.value === 'continue' || prev?.value === 'break') {
        i++;
        continue;
      }

      // Skip internal compiler helpers (e.g. `__tc_main`, `__pc`)
      if (name.startsWith('__') && !name.startsWith('__c_')) {
        i++;
        continue;
      }

      if (!isDeclared(name)) {
        const displayName = unescapeCIdent(name);
        const key = `${displayName}@${t.line}`;
        if (!seenErrors.has(key)) {
          seenErrors.add(key);
          errors.push({
            line: t.line,
            message: `'${displayName}' was not declared in this scope`,
            severity: 'error',
            codeSnippet: rawLines[t.line - 1]?.trim()
          });
        }
      }
    }

    i++;
  }

  return errors;
}

/**
 * Formats a runtime exception into a clean C-style diagnostic without JS jargon or duplicate prefixes.
 */
function formatRuntimeError(err: any, line: number): { message: string; displayText: string } {
  let rawMsg = String(err?.message || 'Execution error in CForge runtime').trim();
  // Strip any duplicate "Runtime Error:" prefix from thrown errors
  rawMsg = rawMsg.replace(/^Runtime Error:\s*/i, '');

  // Translate JS ReferenceError / TypeError wording into clear C diagnostics
  if (err instanceof ReferenceError) {
    const refMatch = rawMsg.match(/^([A-Za-z_$][A-Za-z0-9_$]*) is not defined$/);
    if (refMatch) {
      const displayName = unescapeCIdent(refMatch[1]);
      const msg = `'${displayName}' was not declared in this scope`;
      return { message: msg, displayText: `Error [Line ${line}]: ${msg}` };
    }
  }

  if (err instanceof SyntaxError) {
    const cleanSyntax = rawMsg
      .replace(/^Unexpected token\b/i, 'Unexpected token')
      .replace(/^Unexpected identifier\b/i, 'Unexpected identifier');
    const msg = `Syntax error: ${cleanSyntax}`;
    return { message: msg, displayText: `Error [Line ${line}]: ${msg}` };
  }

  return {
    message: rawMsg,
    displayText: `Runtime Error [Line ${line}]: ${rawMsg}`
  };
}

export class CInterpreter {
  /**
   * Performs full static + post-transpilation syntax and undeclared-identifier verification
   * so Compile (Alt+F9) catches broken code before Run.
   */
  static compileCheck(
    source: string,
    projectFiles?: Record<string, string>,
    entryFile?: string
  ): CompilerError[] {
    const prep = preprocessCSource(source, projectFiles, entryFile);

    const headerErrors: CompilerError[] = prep.missingHeaders.map((mh) => ({
      line: mh.line,
      message: `fatal error: ${mh.header}: No such file or directory (create a "${mh.header}" tab in the editor)`,
      severity: 'error',
      codeSnippet: source.split('\n')[mh.line - 1]?.trim()
    }));
    if (headerErrors.length > 0) {
      return headerErrors;
    }

    const staticErrors = runStaticCheck(source, prep);
    if (staticErrors.some((e) => e.severity === 'error')) {
      return staticErrors;
    }

    try {
      const transpiler = new CTranspiler(prep.code);
      const compiledJs = transpiler.compile();
      const rawLines = source.split('\n');
      const semanticErrors = analyzeCompiledJs(compiledJs, getRuntimeApiKeys(), rawLines);
      return [...staticErrors, ...semanticErrors];
    } catch (err: any) {
      return [
        ...staticErrors,
        {
          line: 1,
          message: `Compiler error: ${String(err?.message || 'Unable to parse source code')}`,
          severity: 'error'
        }
      ];
    }
  }

  /**
   * Compiles and executes C or C++ code in a protected sandbox with loop/recursion guards,
   * full standard library emulation, multi-file header support, and Borland BGI graphics support.
   */
  static run(
    source: string,
    customInputBuffer: string[] = [],
    projectFiles?: Record<string, string>,
    entryFile?: string
  ): ExecutionResult {
    const startTime = performance.now();
    const logs: ExecutionLog[] = [];
    const graphicsCommands: GraphicsCommand[] = [];

    const prep = preprocessCSource(source, projectFiles, entryFile);
    const errors = this.compileCheck(source, projectFiles, entryFile);

    const fatalErrors = errors.filter((e) => e.severity === 'error');
    if (fatalErrors.length > 0) {
      logs.push({
        type: 'stderr',
        text: `CForge Compiler (${prep.isCpp ? 'C++17 / Turbo C++' : 'C11 / Turbo C'}) — Build Failed`,
        timestamp: Date.now()
      });
      fatalErrors.forEach((err) => {
        logs.push({
          type: 'stderr',
          text: `Error [Line ${err.line}]: ${err.message}${err.codeSnippet ? ` -> ${err.codeSnippet}` : ''}`,
          timestamp: Date.now()
        });
      });
      logs.push({
        type: 'stderr',
        text: `\n*** ${fatalErrors.length} Error(s), ${errors.filter((e) => e.severity === 'warning').length} Warning(s) ***`,
        timestamp: Date.now()
      });

      return {
        success: false,
        logs,
        graphicsCommands,
        errors,
        executionTimeMs: Math.round(performance.now() - startTime),
        hasGraphics: false
      };
    }

    // Never invent fake inputs — pass only what the user provided!
    const effectiveInputs = [...customInputBuffer];

    const linkedSuffix =
      prep.resolvedProjectFiles.length > 0
        ? ` + ${prep.resolvedProjectFiles.join(', ')}`
        : '';

    logs.push({
      type: 'system',
      text: `CForge Engine (${prep.isCpp ? 'C++ / STL / Turbo C++' : 'C / Turbo C'}) — Compiled cleanly (${prep.rawLineCount} lines${linkedSuffix})`,
      timestamp: Date.now()
    });

    const runtime = createRuntimeEnvironment({
      logs,
      graphicsCommands,
      inputBuffer: effectiveInputs,
      maxTicks: 5000000
    });

    let compiledJs = '';
    try {
      const transpiler = new CTranspiler(prep.code);
      compiledJs = transpiler.compile();

      const paramNames = Object.keys(runtime.api);
      const paramValues = Object.values(runtime.api);

      // eslint-disable-next-line no-new-func
      const runner = new Function(...paramNames, `"use strict";\n{\n${compiledJs}\n}`);
      runner(...paramValues);

      const state = runtime.getState();
      logs.push({
        type: 'system',
        text: `\n--------------------------------\nProcess completed with Exit Code: ${state.exitCode} (${Math.round(performance.now() - startTime)} ms)`,
        timestamp: Date.now()
      });

      return {
        success: true,
        logs,
        graphicsCommands,
        errors,
        executionTimeMs: Math.round(performance.now() - startTime),
        hasGraphics: prep.hasGraphics || graphicsCommands.length > 0,
        pendingInputPrompt: state.pendingPrompt
      };
    } catch (err: any) {
      // Program paused waiting for user stdin input — do NOT print Exit Code: 0
      if (err instanceof runtime.NeedInputSignal) {
        return {
          success: true,
          logs,
          graphicsCommands,
          errors,
          executionTimeMs: Math.round(performance.now() - startTime),
          hasGraphics: prep.hasGraphics || graphicsCommands.length > 0,
          pendingInputPrompt: err.prompt
        };
      }

      // Handle explicit exit(code)
      if (err instanceof runtime.ProgramExitSignal) {
        logs.push({
          type: 'system',
          text: `\n--------------------------------\nProgram exited via exit(${err.code})`,
          timestamp: Date.now()
        });
        return {
          success: err.code === 0,
          logs,
          graphicsCommands,
          errors,
          executionTimeMs: Math.round(performance.now() - startTime),
          hasGraphics: prep.hasGraphics || graphicsCommands.length > 0,
          pendingInputPrompt: runtime.getState().pendingPrompt
        };
      }

      const errLine = runtime.getState().currentLine || 1;
      const { message, displayText } = formatRuntimeError(err, errLine);

      logs.push({
        type: 'stderr',
        text: displayText,
        timestamp: Date.now()
      });

      return {
        success: false,
        logs,
        graphicsCommands,
        errors: [
          ...errors,
          {
            line: errLine,
            message,
            severity: 'error',
            codeSnippet: source.split('\n')[errLine - 1]?.trim()
          }
        ],
        executionTimeMs: Math.round(performance.now() - startTime),
        hasGraphics: prep.hasGraphics || graphicsCommands.length > 0
      };
    }
  }
}
