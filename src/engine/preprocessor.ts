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
  missingHeaders: Array<{ header: string; line: number }>;
  resolvedProjectFiles: string[];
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

const STANDARD_HEADERS = new Set([
  'stdio.h', 'stdlib.h', 'string.h', 'math.h', 'ctype.h', 'time.h', 'stdbool.h',
  'stdint.h', 'limits.h', 'float.h', 'assert.h', 'errno.h', 'stdarg.h', 'stddef.h',
  'conio.h', 'graphics.h', 'dos.h', 'malloc.h', 'process.h', 'io.h', 'fcntl.h',
  'iostream', 'iostream.h', 'iomanip', 'vector', 'string', 'algorithm', 'stack',
  'queue', 'deque', 'map', 'set', 'unordered_map', 'unordered_set', 'list',
  'cmath', 'cstdio', 'cstdlib', 'cstring', 'cctype', 'climits', 'ctime',
  'sstream', 'fstream', 'utility', 'numeric', 'functional', 'iterator',
  'memory', 'bitset', 'array', 'tuple', 'bits/stdc++.h'
]);

function findProjectFile(
  projectFiles: Record<string, string> | undefined,
  headerName: string
): { key: string; content: string } | null {
  if (!projectFiles) return null;
  if (Object.prototype.hasOwnProperty.call(projectFiles, headerName)) {
    return { key: headerName, content: projectFiles[headerName] };
  }
  const cleanTarget = headerName.replace(/^\.\//, '').toLowerCase();
  for (const [k, v] of Object.entries(projectFiles)) {
    if (k.replace(/^\.\//, '').toLowerCase() === cleanTarget) {
      return { key: k, content: v };
    }
  }
  return null;
}

/**
 * Preprocess C / C++ source code:
 * - Joins backslash-continued preprocessor lines
 * - Strips comments safely
 * - Evaluates #define, #undef, #ifdef, #ifndef, #else, #endif, #pragma once
 * - Resolves multi-file `#include "header.h"` from projectFiles without shifting entry line numbers
 * - Links sibling `.c`/`.cpp` project files
 * - Tracks #include headers & normalizes C++ std:: usage
 */
export function preprocessCSource(
  source: string,
  projectFiles?: Record<string, string>,
  entryFile?: string
): PreprocessedResult {
  const normalized = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLineCount = normalized.split('\n').length;

  const includes: string[] = [];
  const macros = new Map<string, MacroDef>();
  const pragmaOnceFiles = new Set<string>();
  const missingHeaders: Array<{ header: string; line: number }> = [];
  const resolvedProjectFiles: string[] = [];

  const processFileText = (
    fileText: string,
    currentKey: string | null,
    depth: number
  ): string[] => {
    if (depth > 8) return [];
    const norm = fileText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const noComments = stripCommentsPreserveLines(norm);
    const rawLines = noComments.split('\n');
    const activeStack: boolean[] = [];
    const isActive = () => activeStack.every(Boolean);
    const outLines: string[] = [];

    let i = 0;
    while (i < rawLines.length) {
      const line = rawLines[i];
      const trimmed = line.trim();

      if (trimmed.startsWith('#')) {
        let fullDirective = trimmed;
        let joinedLines = 0;
        const directiveStartLine = i + 1;
        while (fullDirective.endsWith('\\') && i + 1 < rawLines.length) {
          fullDirective = fullDirective.slice(0, -1).trimEnd() + ' ' + rawLines[++i].trim();
          joinedLines++;
        }

        let emittedOnLine = '';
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
            if (dir === 'pragma') {
              if (/\bonce\b/.test(rest) && currentKey) {
                pragmaOnceFiles.add(currentKey.toLowerCase());
              }
            } else if (dir === 'include') {
              const quotedMatch = rest.match(/^"([^"]+)"/);
              const angleMatch = rest.match(/^<([^>]+)>/);
              if (quotedMatch) {
                const rawHeader = quotedMatch[1].trim();
                const lowerHeader = rawHeader.toLowerCase();
                includes.push(lowerHeader);

                const found = findProjectFile(projectFiles, rawHeader);
                if (found) {
                  const foundKeyLower = found.key.toLowerCase();
                  if (!pragmaOnceFiles.has(foundKeyLower)) {
                    if (!resolvedProjectFiles.includes(found.key)) {
                      resolvedProjectFiles.push(found.key);
                    }
                    const headerLines = processFileText(found.content, found.key, depth + 1);
                    // Collapse onto the #include line so entry file line numbers stay 100% exact
                    emittedOnLine = headerLines
                      .map((l) => l.trim())
                      .filter(Boolean)
                      .join(' ');
                  }
                } else if (!STANDARD_HEADERS.has(lowerHeader)) {
                  missingHeaders.push({ header: rawHeader, line: directiveStartLine });
                }
              } else if (angleMatch) {
                includes.push(angleMatch[1].trim().toLowerCase());
              }
            } else if (dir === 'define') {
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

        outLines.push(emittedOnLine);
        for (let j = 0; j < joinedLines; j++) outLines.push('');
        i++;
        continue;
      }

      if (!isActive()) {
        outLines.push('');
        i++;
        continue;
      }

      const expanded = expandMacrosInLine(line, macros);
      outLines.push(expanded);
      i++;
    }

    return outLines;
  };

  const outLines = processFileText(normalized, entryFile ?? null, 0);

  // Link any sibling .c / .cpp files in the project that were not directly #included
  if (projectFiles) {
    const entryLower = entryFile?.toLowerCase();
    const alreadyResolved = new Set(resolvedProjectFiles.map((f) => f.toLowerCase()));
    for (const [fileName, fileContent] of Object.entries(projectFiles)) {
      const lower = fileName.toLowerCase();
      if (lower === entryLower || alreadyResolved.has(lower)) continue;
      if (!/\.(c|cpp|cc|cxx)$/i.test(fileName)) continue;
      // Only link helper translation units that don't redefine main()
      if (/\b(?:int|void)\s+main\s*\(/.test(stripCommentsPreserveLines(fileContent))) continue;
      resolvedProjectFiles.push(fileName);
      const siblingLines = processFileText(fileContent, fileName, 1);
      const collapsed = siblingLines.map((l) => l.trim()).filter(Boolean).join('\n');
      if (collapsed) {
        outLines.push('', collapsed);
      }
    }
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
    rawLineCount,
    missingHeaders,
    resolvedProjectFiles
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
