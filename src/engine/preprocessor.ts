/**
 * CForge Advanced C/C++ Preprocessor
 * Handles comments, #include tracking, object-like and function-like #define macros,
 * conditional directives (#ifdef / #ifndef / #endif), and C++ std:: normalization
 * while strictly preserving string and character literals and line mappings.
 */

export interface MacroDef {
  name: string;
  params: string[] | null;
  body: string;
}

export interface PreprocessedResult {
  code: string;
  includes: string[];
  macros: Map<string, MacroDef>;
  isCpp: boolean;
  hasGraphics: boolean;
  hasConio: boolean;
  rawLineCount: number;
}

/**
 * Strip C/C++ comments while preserving exact newlines (for accurate line numbers)
 * and never corrupting string literals ("...") or char literals ('...').
 */
export function stripCommentsPreserveLines(source: string): string {
  let out = '';
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // String literal
    if (ch === '"') {
      out += ch;
      i++;
      while (i < len) {
        const c = source[i];
        out += c;
        if (c === '\\' && i + 1 < len) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === '"') break;
      }
      continue;
    }

    // Char literal
    if (ch === "'") {
      out += ch;
      i++;
      while (i < len) {
        const c = source[i];
        out += c;
        if (c === '\\' && i + 1 < len) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === "'") break;
      }
      continue;
    }

    // Single-line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') {
        i++;
      }
      continue;
    }

    // Multi-line comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len) {
        if (source[i] === '*' && source[i + 1] === '/') {
          i += 2;
          break;
        }
        if (source[i] === '\n') {
          out += '\n';
        }
        i++;
      }
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Expand macros safely outside of string/char literals.
 */
function expandMacrosInLine(line: string, macros: Map<string, MacroDef>, depth = 0): string {
  if (macros.size === 0 || depth > 8) return line;

  let result = '';
  let i = 0;
  const len = line.length;
  let changed = false;

  while (i < len) {
    const ch = line[i];

    // Preserve string literals
    if (ch === '"' || ch === "'") {
      const quote = ch;
      result += ch;
      i++;
      while (i < len) {
        const c = line[i];
        result += c;
        if (c === '\\' && i + 1 < len) {
          result += line[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === quote) break;
      }
      continue;
    }

    // Identifier
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_]/.test(line[j])) j++;
      const ident = line.slice(i, j);
      const macro = macros.get(ident);

      if (macro) {
        if (macro.params === null) {
          // Object-like macro
          result += macro.body;
          i = j;
          changed = true;
          continue;
        } else {
          // Function-like macro: check for '('
          let k = j;
          while (k < len && (line[k] === ' ' || line[k] === '\t')) k++;
          if (line[k] === '(') {
            // Parse balanced arguments
            const args: string[] = [];
            let cur = '';
            let parenDepth = 1;
            let p = k + 1;
            while (p < len && parenDepth > 0) {
              const pc = line[p];
              if (pc === '"' || pc === "'") {
                const q = pc;
                cur += pc;
                p++;
                while (p < len) {
                  cur += line[p];
                  if (line[p] === '\\' && p + 1 < len) {
                    cur += line[p + 1];
                    p += 2;
                    continue;
                  }
                  if (line[p] === q) {
                    p++;
                    break;
                  }
                  p++;
                }
                continue;
              }
              if (pc === '(') {
                parenDepth++;
                cur += pc;
              } else if (pc === ')') {
                parenDepth--;
                if (parenDepth === 0) {
                  if (cur.trim().length > 0 || args.length > 0) {
                    args.push(cur.trim());
                  }
                } else {
                  cur += pc;
                }
              } else if (pc === ',' && parenDepth === 1) {
                args.push(cur.trim());
                cur = '';
              } else {
                cur += pc;
              }
              p++;
            }

            if (parenDepth === 0) {
              let expanded = macro.body;
              macro.params.forEach((paramName, idx) => {
                const argVal = args[idx] ?? '';
                // Replace whole-word parameter occurrences outside strings
                expanded = expanded.replace(new RegExp(`\\b${paramName}\\b`, 'g'), argVal);
              });
              result += expanded;
              i = p;
              changed = true;
              continue;
            }
          }
        }
      }

      result += ident;
      i = j;
      continue;
    }

    result += ch;
    i++;
  }

  return changed ? expandMacrosInLine(result, macros, depth + 1) : result;
}

/**
 * Preprocess C / C++ source code:
 * - Joins backslash-continued preprocessor lines
 * - Strips comments safely
 * - Evaluates #define, #undef, #ifdef, #ifndef, #else, #endif
 * - Tracks #include headers
 * - Normalizes C++ std:: usage
 */
export function preprocessCSource(source: string): PreprocessedResult {
  const normalized = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLineCount = normalized.split('\n').length;
  const noComments = stripCommentsPreserveLines(normalized);

  const rawLines = noComments.split('\n');
  const includes: string[] = [];
  const macros = new Map<string, MacroDef>();
  const activeStack: boolean[] = [];

  const isActive = () => activeStack.every(Boolean);
  const outLines: string[] = [];

  let i = 0;
  while (i < rawLines.length) {
    let line = rawLines[i];
    const trimmed = line.trim();

    // Handle preprocessor directives
    if (trimmed.startsWith('#')) {
      // Join multiline directives ending with '\'
      let fullDirective = trimmed;
      let joinedLines = 0;
      while (fullDirective.endsWith('\\') && i + 1 < rawLines.length) {
        fullDirective = fullDirective.slice(0, -1).trimEnd() + ' ' + rawLines[++i].trim();
        joinedLines++;
      }

      const dirMatch = fullDirective.match(/^#\s*([a-zA-Z_]+)\s*(.*)$/);
      if (dirMatch) {
        const dir = dirMatch[1];
        const rest = dirMatch[2].trim();

        if (dir === 'ifdef') {
          const sym = rest.split(/\s+/)[0];
          activeStack.push(macros.has(sym));
        } else if (dir === 'ifndef') {
          const sym = rest.split(/\s+/)[0];
          activeStack.push(!macros.has(sym));
        } else if (dir === 'if') {
          const expr = rest.trim();
          activeStack.push(expr !== '0' && expr !== 'false');
        } else if (dir === 'else') {
          if (activeStack.length > 0) {
            activeStack[activeStack.length - 1] = !activeStack[activeStack.length - 1];
          }
        } else if (dir === 'endif') {
          activeStack.pop();
        } else if (isActive()) {
          if (dir === 'include') {
            const incMatch = rest.match(/[<"]([^>"]+)[>"]/);
            if (incMatch) {
              includes.push(incMatch[1].toLowerCase());
            }
          } else if (dir === 'define') {
            // Function-like macro: #define NAME(a, b) body (NO space between NAME and '(')
            const fnMatch = rest.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\(([^)]*)\)\s*(.*)$/);
            if (fnMatch) {
              const name = fnMatch[1];
              const params = fnMatch[2]
                .split(',')
                .map((p) => p.trim())
                .filter(Boolean);
              const body = fnMatch[3].trim();
              macros.set(name, { name, params, body });
            } else {
              // Object-like macro: #define NAME value
              const objMatch = rest.match(/^([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+(.*))?$/);
              if (objMatch) {
                const name = objMatch[1];
                const body = (objMatch[2] ?? '1').trim();
                macros.set(name, { name, params: null, body });
              }
            }
          } else if (dir === 'undef') {
            const sym = rest.split(/\s+/)[0];
            macros.delete(sym);
          }
        }
      }

      // Preserve blank line count for accurate line numbers
      outLines.push('');
      for (let j = 0; j < joinedLines; j++) outLines.push('');
      i++;
      continue;
    }

    if (!isActive()) {
      outLines.push('');
      i++;
      continue;
    }

    // Expand macros on code line
    const expanded = expandMacrosInLine(line, macros);
    outLines.push(expanded);
    i++;
  }

  let code = outLines.join('\n');

  // Detect C++ usage
  const isCpp =
    includes.some((h) =>
      [
        'iostream',
        'iostream.h',
        'vector',
        'string',
        'algorithm',
        'stack',
        'queue',
        'map',
        'set',
        'iomanip',
        'bits/stdc++.h',
        'cmath',
        'cstdio',
        'cstdlib',
        'cstring',
        'sstream',
        'fstream'
      ].includes(h)
    ) ||
    /\b(using\s+namespace\s+std|class\s+[A-Za-z_]|cout\s*<<|cin\s*>>|std::|vector\s*<|nullptr)\b/.test(code);

  const hasGraphics =
    includes.includes('graphics.h') ||
    /\b(initgraph|circle|rectangle|bar|bar3d|ellipse|fillellipse|arc|pieslice|putpixel|drawpoly|fillpoly|outtextxy|setbkcolor)\s*\(/.test(
      code
    );

  const hasConio = includes.includes('conio.h');

  // Remove `using namespace std;` (and similar `using std::...;`)
  code = code.replace(/\busing\s+namespace\s+[a-zA-Z0-9_:]+\s*;/g, '');
  code = code.replace(/\busing\s+std::[a-zA-Z0-9_]+\s*;/g, '');

  // Strip `std::` prefix outside string literals
  code = stripStdPrefixSafely(code);

  return {
    code,
    includes,
    macros,
    isCpp,
    hasGraphics,
    hasConio,
    rawLineCount
  };
}

function stripStdPrefixSafely(code: string): string {
  let out = '';
  let i = 0;
  const len = code.length;
  while (i < len) {
    const ch = code[i];
    if (ch === '"' || ch === "'") {
      const q = ch;
      out += ch;
      i++;
      while (i < len) {
        out += code[i];
        if (code[i] === '\\' && i + 1 < len) {
          out += code[i + 1];
          i += 2;
          continue;
        }
        if (code[i] === q) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (
      code.startsWith('std::', i) &&
      (i === 0 || !/[a-zA-Z0-9_]/.test(code[i - 1]))
    ) {
      i += 5;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}
