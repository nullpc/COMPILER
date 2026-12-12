/**
 * CForge Advanced C & C++ Execution Engine
 * Orchestrates Preprocessing -> Static Verification -> Transpilation -> Sandboxed Execution
 */

import { ExecutionResult, ExecutionLog, GraphicsCommand, CompilerError } from '../types/compiler';
import { preprocessCSource } from './preprocessor';
import { CTranspiler, runStaticCheck } from './transpiler';
import { createRuntimeEnvironment } from './stdlib';

export class CInterpreter {
  /**
   * Performs accurate lexer-based static analysis to catch syntax and linker errors
   * without false positives on heavy C/C++ code.
   */
  static compileCheck(source: string): CompilerError[] {
    const prep = preprocessCSource(source);
    return runStaticCheck(source, prep);
  }

  /**
   * Infers sensible default input only if the user hasn't provided stdin yet.
   */
  private static getDefaultInputs(source: string): string[] {
    if (source.includes('SUM.C') || source.includes('Enter first integer') || source.includes('ADD TWO NUMBERS')) {
      return ['15', '25'];
    }
    if (source.includes('PALIN.C') || /palindrome/i.test(source)) {
      return ['121'];
    }
    if (source.includes('ARMSTR.C') || /armstrong/i.test(source)) {
      return ['153'];
    }
    if (source.includes('EVENODD.C') || source.includes('Enter an integer:')) {
      return ['8'];
    }
    if (source.includes('FIBO.C') || /number of terms/i.test(source)) {
      return ['8'];
    }
    if (source.includes('FACTREC.C') || /positive integer/i.test(source)) {
      return ['5'];
    }
    if (source.includes('STUDENT.CPP') || source.includes('Student s1')) {
      return ['Maaz', '101', '89.5'];
    }
    // Generic safe defaults so pasted programs expecting a few numbers still produce immediate output
    return ['5', '10', '20', '30', '40', '50', '1', '2', '3', '4'];
  }

  /**
   * Compiles and executes C or C++ code in a protected sandbox with loop/recursion guards,
   * full standard library emulation, and Borland BGI graphics support.
   */
  static run(source: string, customInputBuffer: string[] = []): ExecutionResult {
    const startTime = performance.now();
    const logs: ExecutionLog[] = [];
    const graphicsCommands: GraphicsCommand[] = [];

    const prep = preprocessCSource(source);
    const errors = runStaticCheck(source, prep);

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

    const effectiveInputs =
      customInputBuffer.length > 0 ? [...customInputBuffer] : this.getDefaultInputs(source);

    logs.push({
      type: 'system',
      text: `CForge Engine (${prep.isCpp ? 'C++ / STL / Turbo C++' : 'C / Turbo C'}) — Compiled cleanly (${prep.rawLineCount} lines)`,
      timestamp: Date.now()
    });

    const runtime = createRuntimeEnvironment({
      logs,
      graphicsCommands,
      inputBuffer: effectiveInputs,
      maxTicks: 300000
    });

    let compiledJs = '';
    try {
      const transpiler = new CTranspiler(prep.code);
      compiledJs = transpiler.compile();

      const paramNames = Object.keys(runtime.api);
      const paramValues = Object.values(runtime.api);

      const runner = new Function(...paramNames, `"use strict";\n${compiledJs}`);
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
      // Handle normal exit(0)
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

      const rawMsg = err?.message || 'Execution error in CForge runtime';
      const friendlyMsg =
        err instanceof SyntaxError
          ? `Compiler Syntax Error: ${rawMsg}. Check semicolons, brackets, or unsupported C++ syntax near the modified lines.`
          : `Runtime Error: ${rawMsg}`;

      logs.push({
        type: 'stderr',
        text: friendlyMsg,
        timestamp: Date.now()
      });

      return {
        success: false,
        logs,
        graphicsCommands,
        errors: [
          ...errors,
          {
            line: 1,
            message: friendlyMsg,
            severity: 'error'
          }
        ],
        executionTimeMs: Math.round(performance.now() - startTime),
        hasGraphics: prep.hasGraphics || graphicsCommands.length > 0
      };
    }
  }
}
