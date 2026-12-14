/**
 * CForge Advanced C & C++ Compiler / Transpiler
 * Token-aware static checker + C/C++ to JavaScript compiler supporting:
 * - Full primitive types, const/static/unsigned/long long/bool/auto/string
 * - typedef, enum, struct, union, C++ class (per-instance fields, constructors, inheritance, Class::method)
 * - 1D / 2D / 3D arrays, VLAs, mutable null-terminated char[] C-strings
 * - Pointers (&x, *p, ptr->field, malloc/calloc/free, new/delete) & C++ references (int &x)
 * - Function prototypes, recursion, default parameters, C++ templates
 * - Accurate C integer division & type casts, C char arithmetic, sizeof()
 * - scanf / sscanf / cin / cout / getline (including inside while/if conditions)
 * - C++ STL (vector, stack, queue, priority_queue, map, set, pair, sort, reverse, range-for)
 * - Automatic __tick() infinite-loop & recursion-depth safety guards
 */

import { CompilerError } from '../types/compiler';
import { PreprocessedResult } from './preprocessor';

export interface Token {
  type: 'ident' | 'number' | 'string' | 'char' | 'op' | 'punct';
  value: string;
  line: number;
}

const MULTI_OPS = [
  '<<=', '>>=', '...',
  '->', '::', '++', '--', '<=', '>=', '==', '!=',
  '&&', '||', '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='
];

const PRIMITIVE_TYPES = new Set([
  'void', 'int', 'short', 'long', 'float', 'double', 'char', 'bool',
  'signed', 'unsigned', 'size_t', 'ssize_t', 'int8_t', 'int16_t', 'int32_t', 'int64_t',
  'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t', 'auto', 'string', 'FILE'
]);

const TYPE_QUALIFIERS = new Set([
  'const', 'static', 'extern', 'register', 'volatile', 'inline', 'virtual',
  'explicit', 'mutable', 'constexpr', 'restrict', 'friend'
]);

const STL_CONTAINERS = new Set([
  'vector', 'stack', 'queue', 'priority_queue', 'map', 'unordered_map',
  'set', 'unordered_set', 'multiset', 'deque', 'list', 'pair'
]);

const CONTROL_KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default',
  'break', 'continue', 'return', 'goto', 'sizeof', 'new', 'delete',
  'try', 'catch', 'throw', 'true', 'false', 'nullptr', 'NULL', 'this',
  'struct', 'union', 'class', 'enum', 'typedef', 'template', 'typename', 'namespace', 'using'
]);

const JS_RESERVED_IDENTS = new Set([
  'new', 'delete', 'function', 'var', 'let', 'in', 'instanceof', 'typeof',
  'with', 'yield', 'await', 'debugger', 'export', 'import', 'package',
  'implements', 'interface', 'super', 'extends', 'finally', 'arguments', 'eval'
]);

/**
 * Tokenize preprocessed C/C++ source into structured tokens with line numbers.
 */
export function tokenize(code: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const len = code.length;

  while (i < len) {
    const ch = code[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }

    // String literal
    if (ch === '"') {
      const startLine = line;
      let val = '"';
      i++;
      while (i < len) {
        const c = code[i];
        if (c === '\n') line++;
        val += c;
        if (c === '\\' && i + 1 < len) {
          val += code[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === '"') break;
      }
      // Adjacent string literal concatenation in C: "a" "b" -> "ab"
      const prev = tokens[tokens.length - 1];
      if (prev && prev.type === 'string') {
        prev.value = prev.value.slice(0, -1) + val.slice(1);
      } else {
        tokens.push({ type: 'string', value: val, line: startLine });
      }
      continue;
    }

    // Character literal
    if (ch === "'") {
      const startLine = line;
      let val = "'";
      i++;
      while (i < len) {
        const c = code[i];
        if (c === '\n') line++;
        val += c;
        if (c === '\\' && i + 1 < len) {
          val += code[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === "'") break;
      }
      tokens.push({ type: 'char', value: val, line: startLine });
      continue;
    }

    // Numeric literal (hex, binary, float, scientific, with C suffixes like LL, ULL, f)
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < len && /[0-9]/.test(code[i + 1]))) {
      let j = i;
      if (code[j] === '0' && (code[j + 1] === 'x' || code[j + 1] === 'X')) {
        j += 2;
        while (j < len && /[0-9a-fA-F]/.test(code[j])) j++;
      } else if (code[j] === '0' && (code[j + 1] === 'b' || code[j + 1] === 'B')) {
        j += 2;
        while (j < len && /[01]/.test(code[j])) j++;
      } else {
        while (j < len && /[0-9]/.test(code[j])) j++;
        if (code[j] === '.') {
          j++;
          while (j < len && /[0-9]/.test(code[j])) j++;
        }
        if (code[j] === 'e' || code[j] === 'E') {
          j++;
          if (code[j] === '+' || code[j] === '-') j++;
          while (j < len && /[0-9]/.test(code[j])) j++;
        }
      }
      let rawNum = code.slice(i, j);
      // Skip C numeric suffixes (u, U, l, L, ll, LL, f, F)
      while (j < len && /[uUlLfF]/.test(code[j])) j++;
      // Handle leading zeros octal edge case safely (keep 0, 0x..., 0b..., 0.5)
      if (/^0[0-7]+$/.test(rawNum)) {
        rawNum = String(parseInt(rawNum, 8));
      }
      tokens.push({ type: 'number', value: rawNum, line });
      i = j;
      continue;
    }

    // Identifier / keyword
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_]/.test(code[j])) j++;
      tokens.push({ type: 'ident', value: code.slice(i, j), line });
      i = j;
      continue;
    }

    // Multi-char operators
    let matchedMulti = false;
    for (const op of MULTI_OPS) {
      if (code.startsWith(op, i)) {
        tokens.push({ type: 'op', value: op, line });
        i += op.length;
        matchedMulti = true;
        break;
      }
    }
    if (matchedMulti) continue;

    // Punctuation vs single-char operator
    if ('{}()[];,:?~'.includes(ch)) {
      tokens.push({ type: 'punct', value: ch, line });
    } else {
      tokens.push({ type: 'op', value: ch, line });
    }
    i++;
  }

  return tokens;
}

/**
 * Accurate static syntax & structure check using the real lexer (no false positives!).
 */
export function runStaticCheck(source: string, prep: PreprocessedResult): CompilerError[] {
  const errors: CompilerError[] = [];
  const tokens = tokenize(prep.code);

  // 1. Check for unclosed multi-line comments
  let inStr = false;
  let inChar = false;
  let inBlockComment = false;
  let blockStartLine = 1;
  let lineNo = 1;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    const next = source[i + 1];
    if (c === '\n') lineNo++;
    if (inBlockComment) {
      if (c === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inStr) {
      if (c === '\\') { i++; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (inChar) {
      if (c === '\\') { i++; continue; }
      if (c === "'") inChar = false;
      continue;
    }
    if (c === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && next === '*') {
      inBlockComment = true;
      blockStartLine = lineNo;
      i++;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "'") inChar = true;
  }

  if (inBlockComment) {
    errors.push({
      line: blockStartLine,
      message: 'Syntax error: Unterminated block comment /* ... */',
      severity: 'error'
    });
  }

  // 2. Check unclosed string literals
  for (const tok of tokens) {
    if (tok.type === 'string' && (!tok.value.endsWith('"') || tok.value.length < 2)) {
      errors.push({
        line: tok.line,
        message: 'Syntax error: Unterminated string literal',
        severity: 'error',
        codeSnippet: tok.value.slice(0, 60)
      });
    }
  }

  // 3. Check balanced braces, parentheses, and brackets (100% immune to strings/comments)
  const stack: Array<{ ch: string; line: number }> = [];
  const pairs: Record<string, string> = { '}': '{', ')': '(', ']': '[' };
  for (const tok of tokens) {
    if (tok.type !== 'punct') continue;
    if (tok.value === '{' || tok.value === '(' || tok.value === '[') {
      stack.push({ ch: tok.value, line: tok.line });
    } else if (tok.value === '}' || tok.value === ')' || tok.value === ']') {
      const top = stack[stack.length - 1];
      if (!top || top.ch !== pairs[tok.value]) {
        errors.push({
          line: tok.line,
          message: `Syntax error: Unexpected closing '${tok.value}' without matching '${pairs[tok.value]}'`,
          severity: 'error'
        });
      } else {
        stack.pop();
      }
    }
  }

  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    errors.push({
      line: unclosed.line,
      message: `Compound statement error: Unclosed '${unclosed.ch}' opened on line ${unclosed.line}`,
      severity: 'error'
    });
  }

  // 4. Verify `main` entry point exists
  let hasMain = false;
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i].type === 'ident' && tokens[i].value === 'main' && tokens[i + 1].value === '(') {
      hasMain = true;
      break;
    }
  }
  if (!hasMain) {
    errors.push({
      line: 1,
      message: "Linker error: Undefined symbol 'main' (Every C/C++ program must define main())",
      severity: 'error'
    });
  }

  // 5. Gentle Turbo C compatibility warnings (non-fatal)
  if (!prep.hasConio && tokens.some((t) => t.type === 'ident' && (t.value === 'clrscr' || t.value === 'getch'))) {
    const tok = tokens.find((t) => t.type === 'ident' && (t.value === 'clrscr' || t.value === 'getch'))!;
    errors.push({
      line: tok.line,
      message: "Warning: 'clrscr()' or 'getch()' used without #include <conio.h> (auto-linked by CForge)",
      severity: 'warning'
    });
  }
  if (!prep.hasGraphics && tokens.some((t) => t.type === 'ident' && t.value === 'initgraph')) {
    const tok = tokens.find((t) => t.type === 'ident' && t.value === 'initgraph')!;
    errors.push({
      line: tok.line,
      message: "Warning: 'initgraph()' used without #include <graphics.h> (auto-linked by CForge)",
      severity: 'warning'
    });
  }

  return errors;
}

interface StructFieldInfo {
  name: string;
  defaultExpr: string;
  isFloat: boolean;
  isCharArr: boolean;
  isStatic?: boolean;
}

interface StructDef {
  name: string;
  baseClass?: string;
  baseClasses: string[];
  fields: StructFieldInfo[];
  staticFields: Set<string>;
  staticMethods: Set<string>;
  methods: Set<string>;
  hasCopyCtor: boolean;
}

const OP_METHOD_MAP: Record<string, string> = {
  '+': '__op_add',
  '-': '__op_sub',
  '*': '__op_mul',
  '/': '__op_div',
  '==': '__op_eq',
  '!=': '__op_ne',
  '<': '__op_lt',
  '>': '__op_gt',
  '<=': '__op_le',
  '>=': '__op_ge'
};

const OP_HELPER_MAP: Record<string, string> = {
  '+': '__add',
  '-': '__sub',
  '*': '__mul',
  '==': '__eq',
  '!=': '__ne',
  '<': '__lt',
  '>': '__gt',
  '<=': '__le',
  '>=': '__ge'
};

interface FunctionSig {
  name: string;
  params: Array<{
    name: string;
    rawName?: string;
    mode: 'val' | 'ptr' | 'ref' | 'structPtr' | 'arr';
    isFloat: boolean;
    isChar?: boolean;
    isInt32?: boolean;
    isFuncPtr?: boolean;
  }>;
}

/**
 * Decode C character literal (e.g. 'A' -> 65, '\n' -> 10, '\0' -> 0)
 */
function charLiteralToCode(lit: string): number {
  const inner = lit.slice(1, -1);
  if (inner === '\\n') return 10;
  if (inner === '\\t') return 9;
  if (inner === '\\r') return 13;
  if (inner === '\\0') return 0;
  if (inner === '\\\\') return 92;
  if (inner === "\\'") return 39;
  if (inner === '\\"') return 34;
  return inner.charCodeAt(0) || 0;
}

/**
 * Main C/C++ -> JS Transpiler class
 */
export class CTranspiler {
  private tokens: Token[];
  private pos = 0;
  private userTypes = new Set<string>();
  private typeAliases = new Map<string, string>();
  private structs = new Map<string, StructDef>();
  private functions = new Map<string, FunctionSig>();
  private floatVars = new Set<string>();
  private charVars = new Set<string>();
  private int32Vars = new Set<string>();
  private charArrVars = new Set<string>();
  private arrayVars = new Set<string>();
  private ptrVars = new Set<string>();
  private scalarPtrVars = new Set<string>();
  private refVars = new Set<string>();
  private structInstanceVars = new Set<string>();
  private structPtrVars = new Set<string>();
  private overloadedOps = new Set<string>();
  private outOfClassMethods: Array<{ className: string; code: string }> = [];
  private hoistedStatics: string[] = [];
  private staticRenameMap = new Map<string, string>();
  private staticCounter = 0;
  private currentFnName = 'global';
  private renamedReservedVars = new Map<string, string>();
  private inConditionExpr = false;
  private gotoLabels: Map<string, number> | null = null;
  private gotoHoistedDecls: string[] | null = null;
  private suppressLineMarker = false;

  constructor(code: string) {
    this.tokens = tokenize(code);
  }

  private resolveIdent(name: string): string {
    return this.staticRenameMap.get(name) || this.renamedReservedVars.get(name) || name;
  }

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.pos + offset];
  }

  private next(): Token {
    return this.tokens[this.pos++];
  }

  private eof(): boolean {
    return this.pos >= this.tokens.length;
  }

  private match(val: string): boolean {
    if (this.peek()?.value === val) {
      this.pos++;
      return true;
    }
    return false;
  }

  private findMatching(startIdx: number, open: string, close: string): number {
    let depth = 0;
    for (let i = startIdx; i < this.tokens.length; i++) {
      if (this.tokens[i].value === open) depth++;
      else if (this.tokens[i].value === close) {
        depth--;
        if (depth === 0) return i;
      }
    }
    return this.tokens.length - 1;
  }

  private isTypeKeyword(word: string): boolean {
    return (
      PRIMITIVE_TYPES.has(word) ||
      TYPE_QUALIFIERS.has(word) ||
      STL_CONTAINERS.has(word) ||
      this.userTypes.has(word) ||
      this.typeAliases.has(word) ||
      word === 'struct' ||
      word === 'union' ||
      word === 'enum' ||
      word === 'class' ||
      word === 'typename'
    );
  }

  /**
   * Pass 1: Pre-scan all struct/class/enum/typedef names and function signatures
   * so forward references and call-by-reference/pointer calls work anywhere.
   */
  private prescan(): void {
    let i = 0;
    const toks = this.tokens;
    while (i < toks.length) {
      const t = toks[i];

      // typedef ... Alias;
      if (t.value === 'typedef') {
        if (toks[i + 1]?.value === 'struct' || toks[i + 1]?.value === 'union' || toks[i + 1]?.value === 'enum') {
          let j = i + 2;
          if (toks[j]?.type === 'ident') {
            this.userTypes.add(toks[j].value);
            j++;
          }
          if (toks[j]?.value === '{') {
            j = this.findMatching(j, '{', '}') + 1;
          }
          if (toks[j]?.type === 'ident') {
            this.userTypes.add(toks[j].value);
          }
          i = j + 1;
          continue;
        } else {
          // Simple typedef e.g. typedef long long ll; or typedef int (*BinOp)(int, int);
          let j = i + 1;
          const parts: string[] = [];
          while (j < toks.length && toks[j].value !== ';') {
            parts.push(toks[j].value);
            j++;
          }
          const fpStarIdx = parts.findIndex((p, idx) => p === '(' && parts[idx + 1] === '*');
          if (fpStarIdx !== -1 && parts[fpStarIdx + 2] && /^[a-zA-Z_]/.test(parts[fpStarIdx + 2])) {
            const alias = parts[fpStarIdx + 2];
            this.typeAliases.set(alias, 'funcptr');
            this.userTypes.add(alias);
          } else if (parts.length >= 2) {
            const alias = parts[parts.length - 1];
            const target = parts.slice(0, -1).join(' ');
            this.typeAliases.set(alias, target);
            this.userTypes.add(alias);
          }
          i = j + 1;
          continue;
        }
      }

      // struct/class/union/enum Name
      if (t.value === 'struct' || t.value === 'class' || t.value === 'union' || t.value === 'enum') {
        if (toks[i + 1]?.type === 'ident' && (toks[i + 2]?.value === '{' || toks[i + 2]?.value === ':' || toks[i + 2]?.value === ';')) {
          this.userTypes.add(toks[i + 1].value);
        }
      }

      // Pre-scan C++ operator overloads (`operator+`, `operator==`, etc.)
      if (t.value === 'operator' && i + 1 < toks.length) {
        const opVal = toks[i + 1].value;
        if (OP_METHOD_MAP[opVal]) {
          this.overloadedOps.add(opVal);
        }
      }

      i++;
    }

    // Prescan function signatures at top level for pointer/reference parameter awareness
    i = 0;
    let braceDepth = 0;
    while (i < toks.length) {
      if (toks[i].value === '{') {
        braceDepth++;
        i++;
        continue;
      }
      if (toks[i].value === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        i++;
        continue;
      }
      if (braceDepth === 0 && toks[i].type === 'ident' && this.isTypeKeyword(toks[i].value)) {
        // Look ahead for `ident (` before `;` or `{`
        let j = i;
        while (j < toks.length && ![';', '{', '(', '}'].includes(toks[j].value)) {
          if (toks[j].value === '<') {
            j = this.skipTemplateArgs(j);
            continue;
          }
          j++;
        }
        if (toks[j]?.value === '(' && j > i && toks[j - 1]?.type === 'ident') {
          const fnName = toks[j - 1].value;
          const closeParen = this.findMatching(j, '(', ')');
          const afterParen = toks[closeParen + 1]?.value;
          if ((afterParen === '{' || afterParen === ';') && !CONTROL_KEYWORDS.has(fnName)) {
            const params = this.parseParamList(toks.slice(j + 1, closeParen));
            this.functions.set(fnName, { name: fnName, params });
          }
        }
      }
      i++;
    }
  }

  private skipTemplateArgs(startIdx: number): number {
    let depth = 0;
    let i = startIdx;
    while (i < this.tokens.length) {
      if (this.tokens[i].value === '<') depth++;
      else if (this.tokens[i].value === '>') {
        depth--;
        if (depth === 0) return i + 1;
      } else if (this.tokens[i].value === '>>') {
        depth -= 2;
        if (depth <= 0) return i + 1;
      } else if (this.tokens[i].value === ';' || this.tokens[i].value === '{') {
        return startIdx + 1;
      }
      i++;
    }
    return startIdx + 1;
  }

  private parseParamList(paramToks: Token[]): FunctionSig['params'] {
    if (paramToks.length === 0) return [];
    if (paramToks.length === 1 && paramToks[0].value === 'void') return [];

    // Split by top-level commas
    const groups: Token[][] = [];
    let cur: Token[] = [];
    let depth = 0;
    for (const t of paramToks) {
      if (t.value === '(' || t.value === '[' || t.value === '<') depth++;
      else if (t.value === ')' || t.value === ']' || t.value === '>') depth = Math.max(0, depth - 1);
      if (t.value === ',' && depth === 0) {
        groups.push(cur);
        cur = [];
      } else {
        cur.push(t);
      }
    }
    if (cur.length > 0) groups.push(cur);

    const params: FunctionSig['params'] = [];
    for (const g of groups) {
      // Remove default value `= expr` for signature analysis
      const eqIdx = g.findIndex((t) => t.value === '=');
      const declPart = eqIdx >= 0 ? g.slice(0, eqIdx) : g;
      if (declPart.length === 0) continue;

      // Function pointer parameter: `int (*f)(int, int)`
      const fpIdx = declPart.findIndex((t, idx) => t.value === '(' && declPart[idx + 1]?.value === '*');
      if (fpIdx !== -1) {
        let rawName = `__p${params.length}`;
        for (let k = fpIdx + 2; k < declPart.length && declPart[k].value !== ')'; k++) {
          if (declPart[k].type === 'ident') {
            rawName = declPart[k].value;
            break;
          }
        }
        const safeName = JS_RESERVED_IDENTS.has(rawName) ? `__c_${rawName}` : rawName;
        params.push({ name: safeName, rawName, mode: 'val', isFloat: false, isChar: false, isInt32: false, isFuncPtr: true });
        continue;
      }

      const isArr = declPart.some((t) => t.value === '[');
      const hasAmp = declPart.some((t) => t.value === '&');
      const starCount = declPart.filter((t) => t.value === '*').length;
      const isFloat = declPart.some((t) => t.value === 'float' || t.value === 'double');
      const isChar = declPart.some((t) => t.value === 'char');
      const hasLong = declPart.some((t) => t.value === 'long' || t.value === 'int64_t' || t.value === 'uint64_t' || t.value === 'size_t');
      const hasUnsigned = declPart.some((t) => t.value === 'unsigned' || t.value === 'uint32_t');
      const isBool = declPart.some((t) => t.value === 'bool');
      const isString = declPart.some((t) => t.value === 'string');
      const hasUserStruct = declPart.some(
        (t) => t.value === 'struct' || (this.userTypes.has(t.value) && !this.typeAliases.has(t.value))
      );
      const hasSTL = declPart.some((t) => STL_CONTAINERS.has(t.value));

      // Parameter name is the last ident before any `[`
      let nameIdx = declPart.length - 1;
      while (nameIdx >= 0 && (declPart[nameIdx].value === ']' || declPart[nameIdx].value === '[' || declPart[nameIdx].type === 'number')) {
        nameIdx--;
      }
      let rawName = '';
      if (nameIdx >= 0 && declPart[nameIdx].type === 'ident' && !this.isTypeKeyword(declPart[nameIdx].value)) {
        rawName = declPart[nameIdx].value;
      } else {
        rawName = `__p${params.length}`;
      }
      const name = JS_RESERVED_IDENTS.has(rawName) ? `__c_${rawName}` : rawName;

      let mode: 'val' | 'ptr' | 'ref' | 'structPtr' | 'arr' = 'val';
      if (isArr) mode = 'arr';
      else if (hasAmp && !hasSTL && !hasUserStruct) mode = 'ref';
      else if (hasAmp && (hasSTL || hasUserStruct)) mode = 'val'; // JS objects/vectors already pass by reference
      else if (starCount >= 2) mode = 'ptr'; // e.g. Node **headRef
      else if (starCount === 1 && hasUserStruct) mode = 'structPtr'; // e.g. Node *head
      else if (starCount === 1 && isChar) mode = 'arr'; // char *str
      else if (starCount === 1) mode = 'ptr'; // int *a

      const isScalarChar = isChar && mode === 'val';
      const isInt32 =
        mode === 'val' &&
        !isFloat &&
        !isChar &&
        !isBool &&
        !isString &&
        !hasLong &&
        !hasUnsigned &&
        !hasUserStruct &&
        !hasSTL;

      params.push({ name, rawName, mode, isFloat, isChar: isScalarChar, isInt32 });
    }
    return params;
  }

  /**
   * Compile entire C/C++ token stream to executable JS.
   */
  public compile(): string {
    this.prescan();
    const out: string[] = [];

    while (!this.eof()) {
      const piece = this.parseTopLevelItem();
      if (piece) out.push(piece);
    }

    if (this.outOfClassMethods.length > 0) {
      out.push(this.outOfClassMethods.map((m) => m.code).join('\n'));
    }

    out.push('\nif (typeof __tc_main === "function") { __tc_main(); }');
    return out.join('\n');
  }

  private parseTopLevelItem(): string {
    const t = this.peek();
    if (!t) return '';

    // Stray semicolons
    if (t.value === ';') {
      this.next();
      return '';
    }

    // template <typename T, ...> — skip template header
    if (t.value === 'template') {
      this.next();
      if (this.peek()?.value === '<') {
        this.pos = this.skipTemplateArgs(this.pos);
      }
      return this.parseTopLevelItem();
    }

    // enum definition (only when `{` follows; `enum C c = B;` falls through to variable declaration)
    if (t.value === 'enum' && this.isEnumDefinition(this.pos)) {
      return this.parseEnum();
    }

    // typedef
    if (t.value === 'typedef') {
      return this.parseTypedef();
    }

    // struct / union / class definition (only when followed by `{` or `Name {` or `Name :`)
    if (
      (t.value === 'struct' || t.value === 'union' || t.value === 'class') &&
      this.isCompositeTypeDefinition(this.pos)
    ) {
      return this.parseCompositeType();
    }

    // Check if this is a function definition or prototype (or out-of-class method `Type Class::method(...)`)
    if (this.isFunctionAt(this.pos)) {
      return this.parseFunction();
    }

    // Check for out-of-class static member initialization: `int Account::totalAccounts = 0;`
    if (this.isStaticMemberInitAt(this.pos)) {
      return this.parseStaticMemberInit();
    }

    // Otherwise global variable declaration or statement
    return this.parseStatement();
  }

  private isStaticMemberInitAt(idx: number): boolean {
    let i = idx;
    if (!this.tokens[i] || !this.isTypeKeyword(this.tokens[i].value)) return false;
    while (i < this.tokens.length) {
      const v = this.tokens[i].value;
      if (v === ';' || v === '{' || v === '}' || v === '(') return false;
      if (v === '<') {
        i = this.skipTemplateArgs(i);
        continue;
      }
      if (v === '::' && i > idx && i + 1 < this.tokens.length) {
        const cls = this.tokens[i - 1];
        const mem = this.tokens[i + 1];
        if (cls.type === 'ident' && mem.type === 'ident' && this.userTypes.has(cls.value)) {
          const afterMem = this.tokens[i + 2]?.value;
          if (afterMem === '=' || afterMem === ';' || afterMem === '[') return true;
        }
      }
      i++;
    }
    return false;
  }

  private parseStaticMemberInit(): string {
    const start = this.pos;
    const toks = this.consumeUntilSemicolon();
    const scopeIdx = toks.findIndex((t) => t.value === '::');
    if (scopeIdx <= 0 || scopeIdx + 1 >= toks.length) return '';
    const className = toks[scopeIdx - 1].value;
    const fieldName = toks[scopeIdx + 1].value;
    const eqIdx = toks.findIndex((t, idx) => idx > scopeIdx + 1 && t.value === '=');
    if (eqIdx !== -1) {
      const rhs = this.compileExprTokens(toks.slice(eqIdx + 1));
      return `${className}.${fieldName} = ${rhs};`;
    }
    void start;
    return `${className}.${fieldName} = ${className}.${fieldName} ?? 0;`;
  }

  private isCompositeTypeDefinition(idx: number): boolean {
    let j = idx + 1;
    if (this.tokens[j]?.type === 'ident') j++;
    return this.tokens[j]?.value === '{' || this.tokens[j]?.value === ':';
  }

  private isEnumDefinition(idx: number): boolean {
    let j = idx + 1;
    if (this.tokens[j]?.value === 'class' || this.tokens[j]?.value === 'struct') j++;
    if (this.tokens[j]?.type === 'ident') j++;
    return this.tokens[j]?.value === '{';
  }

  private parseEnum(): string {
    this.next(); // 'enum'
    const isEnumClass = this.peek()?.value === 'class' || this.peek()?.value === 'struct';
    if (isEnumClass) this.next();
    let enumName = '';
    if (this.peek()?.type === 'ident') {
      enumName = this.next().value;
      this.userTypes.add(enumName);
    }
    if (!this.match('{')) {
      while (!this.eof() && this.peek()?.value !== ';') this.next();
      this.match(';');
      return '';
    }

    const lines: string[] = [];
    const enumEntries: string[] = [];
    let counter = 0;
    while (!this.eof() && this.peek()?.value !== '}') {
      const nameTok = this.next();
      if (nameTok.type !== 'ident') continue;
      if (this.match('=')) {
        const valToks: Token[] = [];
        while (!this.eof() && this.peek()?.value !== ',' && this.peek()?.value !== '}') {
          valToks.push(this.next());
        }
        const expr = this.compileExprTokens(valToks);
        const asNum = Number(expr);
        if (!Number.isNaN(asNum)) {
          counter = asNum;
          lines.push(`const ${nameTok.value} = ${counter};`);
          enumEntries.push(`${nameTok.value}: ${counter}`);
          counter++;
        } else {
          lines.push(`const ${nameTok.value} = ${expr};`);
          enumEntries.push(`${nameTok.value}: ${expr}`);
          counter++;
        }
      } else {
        const val = counter++;
        lines.push(`const ${nameTok.value} = ${val};`);
        enumEntries.push(`${nameTok.value}: ${val}`);
      }
      this.match(',');
    }
    this.match('}');
    if (isEnumClass && enumName) {
      lines.push(`const ${enumName} = { ${enumEntries.join(', ')} };`);
    }
    // Optional variable declared immediately after enum: enum Color { ... } c;
    const trailingVars: string[] = [];
    while (!this.eof() && this.peek()?.value !== ';') {
      const vt = this.next();
      if (vt.type === 'ident') trailingVars.push(`let ${vt.value} = 0;`);
    }
    this.match(';');
    return [...lines, ...trailingVars].join('\n');
  }

  private parseTypedef(): string {
    this.next(); // 'typedef'
    const nextTok = this.peek();
    if (!nextTok) return '';

    if (nextTok.value === 'enum') {
      const enumCode = this.parseEnum();
      return enumCode;
    }

    if ((nextTok.value === 'struct' || nextTok.value === 'union') && this.isCompositeTypeDefinition(this.pos)) {
      return this.parseCompositeType(true);
    }

    // Simple typedef: skip to `;` (alias already recorded in prescan)
    while (!this.eof() && this.peek()?.value !== ';') this.next();
    this.match(';');
    return '';
  }

  /**
   * Parses `struct`, `union`, or `class` into a clean ES6 class with per-instance properties,
   * positional initializer support, constructors, inheritance, and method `this.` binding.
   */
  private parseCompositeType(fromTypedef = false): string {
    const kind = this.next().value; // struct | union | class
    let typeName = '';
    if (this.peek()?.type === 'ident') {
      typeName = this.next().value;
    }

    // Inheritance: `class Derived : public Base1, public Base2`
    const baseClasses: string[] = [];
    if (this.match(':')) {
      while (!this.eof() && this.peek()?.value !== '{') {
        if (this.peek()?.value === '<') {
          this.pos = this.skipTemplateArgs(this.pos);
          continue;
        }
        const tok = this.next();
        if (!['public', 'private', 'protected', 'virtual', ','].includes(tok.value) && tok.type === 'ident') {
          baseClasses.push(tok.value);
        }
      }
    }
    const baseClass = baseClasses[0] || '';
    const extraBases = baseClasses.slice(1);

    if (!this.match('{')) {
      while (!this.eof() && this.peek()?.value !== ';') this.next();
      this.match(';');
      return '';
    }

    const bodyStart = this.pos;
    let depth = 1;
    while (!this.eof() && depth > 0) {
      const v = this.next().value;
      if (v === '{') depth++;
      else if (v === '}') depth--;
    }
    const bodyEnd = this.pos - 1;
    const bodyTokens = this.tokens.slice(bodyStart, bodyEnd);

    // Check for typedef alias or immediate variable instances after `}`
    let aliasName = '';
    const immediateVars: string[] = [];
    if (fromTypedef) {
      if (this.peek()?.type === 'ident') {
        aliasName = this.next().value;
      }
      while (!this.eof() && this.peek()?.value !== ';') this.next();
      this.match(';');
    } else {
      while (!this.eof() && this.peek()?.value !== ';') {
        const tok = this.next();
        if (tok.type === 'ident') immediateVars.push(tok.value);
      }
      this.match(';');
    }

    const finalName = typeName || aliasName || `__AnonStruct_${this.pos}`;
    this.userTypes.add(finalName);
    if (aliasName) this.userTypes.add(aliasName);

    // Parse body tokens into fields, constructors, and methods
    const fields: StructFieldInfo[] = [];
    const methodNames = new Set<string>();
    const staticMethodNames = new Set<string>();
    const rawMethods: Array<{
      name: string;
      isCtor: boolean;
      isCopyCtor: boolean;
      params: Token[];
      initList: Array<{ field: string; expr: Token[] }>;
      body: Token[];
      isStatic: boolean;
    }> = [];

    let bi = 0;
    while (bi < bodyTokens.length) {
      const bt = bodyTokens[bi];
      if (bt.value === ';') {
        bi++;
        continue;
      }
      // Access specifiers: public:, private:, protected:
      if ((bt.value === 'public' || bt.value === 'private' || bt.value === 'protected') && bodyTokens[bi + 1]?.value === ':') {
        bi += 2;
        continue;
      }
      // Friend declarations: `friend void auditAccount(const Account& acc);` or `friend class X;`
      if (bt.value === 'friend') {
        let fd = 0;
        while (bi < bodyTokens.length) {
          const fv = bodyTokens[bi].value;
          if (fv === '{') fd++;
          else if (fv === '}') {
            fd--;
            if (fd === 0) { bi++; break; }
          } else if (fv === ';' && fd === 0) {
            bi++;
            break;
          }
          bi++;
        }
        continue;
      }
      // Destructor ~ClassName() { ... }
      if (bt.value === '~') {
        bi++;
        while (bi < bodyTokens.length && bodyTokens[bi].value !== '{' && bodyTokens[bi].value !== ';') bi++;
        if (bodyTokens[bi]?.value === '{') {
          let d = 1;
          bi++;
          while (bi < bodyTokens.length && d > 0) {
            if (bodyTokens[bi].value === '{') d++;
            else if (bodyTokens[bi].value === '}') d--;
            bi++;
          }
        } else {
          bi++;
        }
        continue;
      }

      // Scan ahead to see if this member is a constructor, method, or field
      let scan = bi;
      let parenPos = -1;
      let semiPos = -1;
      let bracePos = -1;
      let d = 0;
      while (scan < bodyTokens.length) {
        const v = bodyTokens[scan].value;
        if (v === '(' && d === 0 && parenPos === -1) parenPos = scan;
        if (v === '{' && d === 0 && bracePos === -1) {
          bracePos = scan;
          break;
        }
        if (v === ';' && d === 0) {
          semiPos = scan;
          break;
        }
        if (v === '(' || v === '[' || v === '{') d++;
        else if (v === ')' || v === ']' || v === '}') d = Math.max(0, d - 1);
        scan++;
      }

      // Constructor, Destructor, Operator, or Method
      if (parenPos !== -1 && (bracePos !== -1 || (semiPos !== -1 && parenPos < semiPos))) {
        // Find matching ')' for parenPos
        let closeP = parenPos;
        let pd = 0;
        for (let k = parenPos; k < bodyTokens.length; k++) {
          if (bodyTokens[k].value === '(') pd++;
          else if (bodyTokens[k].value === ')') {
            pd--;
            if (pd === 0) {
              closeP = k;
              break;
            }
          }
        }

        const beforeParen = bodyTokens.slice(bi, parenPos);

        // Skip virtual or overridden destructors (`virtual ~BankService() {}`, `~Account() override { ... }`)
        if (beforeParen.some((x) => x.value === '~')) {
          let afterD = closeP + 1;
          while (afterD < bodyTokens.length && bodyTokens[afterD].value !== '{' && bodyTokens[afterD].value !== ';') {
            afterD++;
          }
          if (bodyTokens[afterD]?.value === '{') {
            let bd = 1;
            afterD++;
            while (afterD < bodyTokens.length && bd > 0) {
              if (bodyTokens[afterD].value === '{') bd++;
              else if (bodyTokens[afterD].value === '}') bd--;
              afterD++;
            }
            bi = afterD;
          } else {
            bi = afterD + 1;
          }
          continue;
        }

        const isStatic = beforeParen.some((x) => x.value === 'static');
        let mName = beforeParen[beforeParen.length - 1]?.value || '';

        // Operator overloading: `Account operator+(const Account& other) const`
        const opKwIdx = beforeParen.findIndex((x) => x.value === 'operator');
        if (opKwIdx !== -1 && opKwIdx + 1 < beforeParen.length) {
          const opSym = beforeParen.slice(opKwIdx + 1).map((x) => x.value).join('');
          if (OP_METHOD_MAP[opSym]) {
            mName = OP_METHOD_MAP[opSym];
            this.overloadedOps.add(opSym);
          } else {
            mName = `__op_custom_${bi}`;
          }
        }

        const isCtor = opKwIdx === -1 && (mName === finalName || (aliasName !== '' && mName === aliasName));
        const paramSlice = bodyTokens.slice(parenPos + 1, closeP);
        const paramGroups = this.splitTopLevelCommas(paramSlice);
        const isCopyCtor =
          isCtor &&
          paramGroups.length === 1 &&
          paramGroups[0].some((x) => x.value === finalName || (aliasName !== '' && x.value === aliasName));

        // Skip trailing qualifiers (`const`, `override`, `final`, `noexcept`)
        let afterP = closeP + 1;
        while (afterP < bodyTokens.length && ['const', 'override', 'final', 'noexcept'].includes(bodyTokens[afterP].value)) {
          afterP++;
        }

        // Pure virtual `= 0;`, `= default;`, `= delete;`
        if (bodyTokens[afterP]?.value === '=') {
          if (!isCtor && mName) {
            methodNames.add(mName);
            if (isStatic) staticMethodNames.add(mName);
          }
          while (afterP < bodyTokens.length && bodyTokens[afterP].value !== ';') afterP++;
          bi = afterP + 1;
          continue;
        }

        // Member initializer list `: Base(a, b), x(c), y(d)`
        const initList: Array<{ field: string; expr: Token[] }> = [];
        if (isCtor && bodyTokens[afterP]?.value === ':') {
          afterP++;
          while (afterP < bodyTokens.length && bodyTokens[afterP].value !== '{') {
            const fName = bodyTokens[afterP]?.value;
            if (bodyTokens[afterP + 1]?.value === '(' || bodyTokens[afterP + 1]?.value === '{') {
              const openCh = bodyTokens[afterP + 1].value;
              const closeCh = openCh === '(' ? ')' : '}';
              let cp = afterP + 1;
              let cpd = 0;
              for (let k = cp; k < bodyTokens.length; k++) {
                if (bodyTokens[k].value === openCh) cpd++;
                else if (bodyTokens[k].value === closeCh) {
                  cpd--;
                  if (cpd === 0) { cp = k; break; }
                }
              }
              initList.push({ field: fName, expr: bodyTokens.slice(afterP + 2, cp) });
              afterP = cp + 1;
              if (bodyTokens[afterP]?.value === ',') afterP++;
            } else {
              afterP++;
            }
          }
        }

        if (bodyTokens[afterP]?.value === '{') {
          let closeB = afterP;
          let bd = 0;
          for (let k = afterP; k < bodyTokens.length; k++) {
            if (bodyTokens[k].value === '{') bd++;
            else if (bodyTokens[k].value === '}') {
              bd--;
              if (bd === 0) {
                closeB = k;
                break;
              }
            }
          }
          if (!isCtor && mName) {
            methodNames.add(mName);
            if (isStatic) staticMethodNames.add(mName);
          }
          rawMethods.push({
            name: mName,
            isCtor,
            isCopyCtor,
            params: paramSlice,
            initList,
            body: bodyTokens.slice(afterP + 1, closeB),
            isStatic
          });
          bi = closeB + 1;
          continue;
        } else {
          // Prototype inside class — record method name and advance past `;`
          if (!isCtor && mName) {
            methodNames.add(mName);
            if (isStatic) staticMethodNames.add(mName);
          }
          while (bi < bodyTokens.length && bodyTokens[bi].value !== ';') bi++;
          bi++;
          continue;
        }
      }

      // Field declaration up to `;`
      const endSemi = semiPos !== -1 ? semiPos : bodyTokens.length;
      const fieldDeclToks = bodyTokens.slice(bi, endSemi);
      this.extractStructFields(fieldDeclToks, fields);
      bi = endSemi + 1;
    }

    const instanceFields = fields.filter((f) => !f.isStatic);
    const staticFieldsList = fields.filter((f) => f.isStatic);
    const staticFieldSet = new Set(staticFieldsList.map((f) => f.name));
    const ctors = rawMethods.filter((m) => m.isCtor);
    const methods = rawMethods.filter((m) => !m.isCtor);
    const hasCopyCtor = ctors.some((c) => c.isCopyCtor);

    const structDef: StructDef = {
      name: finalName,
      baseClass: baseClass || undefined,
      baseClasses,
      fields,
      staticFields: staticFieldSet,
      staticMethods: staticMethodNames,
      methods: methodNames,
      hasCopyCtor
    };
    this.structs.set(finalName, structDef);
    if (aliasName && aliasName !== finalName) {
      this.structs.set(aliasName, structDef);
    }

    const memberSet = this.getAllClassMembers(finalName);
    const staticMemberMap = this.getStaticMemberMap(finalName);
    const classFloatFields = this.getClassFloatFields(finalName);

    // Extra mixin base class instance fields (for multiple inheritance)
    const mixinFieldInits: string[] = [];
    for (const eb of extraBases) {
      const ebDef = this.structs.get(eb);
      if (ebDef) {
        for (const f of ebDef.fields) {
          if (!f.isStatic) mixinFieldInits.push(`    this.${f.name} = ${f.defaultExpr};`);
        }
      }
    }

    // Build ES6 class output
    const staticFieldDecls = staticFieldsList.map((f) => `  static ${f.name} = ${f.defaultExpr};`);
    const fieldInits = [...mixinFieldInits, ...instanceFields.map((f) => `    this.${f.name} = ${f.defaultExpr};`)].join('\n');
    const fieldOrderArray = `[${instanceFields.map((f) => JSON.stringify(f.name)).join(', ')}]`;

    const buildCtorBlock = (c: typeof ctors[number], bindFromArgs: boolean) => {
      const parsedParams = this.parseParamList(c.params);
      const paramNames = parsedParams.map((p) => p.name);
      const defaults = this.extractParamDefaults(c.params);
      const paramBinds = bindFromArgs
        ? paramNames
            .map((n, idx) =>
              defaults[idx]
                ? `      let ${n} = __args[${idx}] !== undefined ? __args[${idx}] : ${defaults[idx]};`
                : `      let ${n} = __args[${idx}];`
            )
            .join('\n')
        : '';

      const superInit = baseClass ? c.initList.find((it) => it.field === baseClass) : undefined;
      const superCall = baseClass
        ? superInit
          ? `      super(${this.splitTopLevelCommas(superInit.expr).map((a) => this.compileExprTokens(a)).join(', ')});`
          : '      super();'
        : '';

      const initLines = c.initList
        .filter((it) => !baseClasses.includes(it.field))
        .map((it) => `      this.${it.field} = ${this.compileExprTokens(it.expr)};`)
        .join('\n');

      const compiledBody = this.compileMethodBody(
        c.body,
        memberSet,
        new Set(paramNames),
        staticMemberMap,
        classFloatFields
      );

      return [paramBinds, superCall, fieldInits, initLines, compiledBody].filter(Boolean).join('\n');
    };

    let ctorCode = '';
    if (ctors.length === 0) {
      ctorCode = `  constructor(__init) {\n${baseClass ? '    super();\n' : ''}${fieldInits}\n    if (Array.isArray(__init)) {\n      const __fields = ${fieldOrderArray};\n      for (let __i = 0; __i < Math.min(__init.length, __fields.length); __i++) {\n        const __k = __fields[__i];\n        if (this[__k] && this[__k].__isCCharArray) this[__k].__setString(String(__init[__i]));\n        else this[__k] = __init[__i];\n      }\n    }\n  }`;
    } else if (ctors.length === 1 && !ctors[0].isCopyCtor) {
      const only = ctors[0];
      const parsedParams = this.parseParamList(only.params);
      const paramNames = parsedParams.map((p) => p.name);
      const defaults = this.extractParamDefaults(only.params);
      const paramSig = paramNames.map((n, idx) => (defaults[idx] ? `${n} = ${defaults[idx]}` : n)).join(', ');
      const minArgs = defaults.filter((d) => d === undefined).length;
      const superInit = baseClass ? only.initList.find((it) => it.field === baseClass) : undefined;
      const superCall = baseClass
        ? superInit
          ? `    super(${this.splitTopLevelCommas(superInit.expr).map((a) => this.compileExprTokens(a)).join(', ')});`
          : '    super();'
        : '';
      const initLines = only.initList
        .filter((it) => !baseClasses.includes(it.field))
        .map((it) => `    this.${it.field} = ${this.compileExprTokens(it.expr)};`)
        .join('\n');
      const compiledBody = this.compileMethodBody(
        only.body,
        memberSet,
        new Set(paramNames),
        staticMemberMap,
        classFloatFields
      );
      if (minArgs > 0) {
        ctorCode = `  constructor(${paramSig}) {\n    if (arguments.length === 0) {\n${baseClass ? '      super();\n' : ''}${fieldInits}\n      return;\n    }\n${superCall}\n${fieldInits}\n${initLines}\n${compiledBody}\n  }`;
      } else {
        ctorCode = `  constructor(${paramSig}) {\n${superCall}\n${fieldInits}\n${initLines}\n${compiledBody}\n  }`;
      }
    } else {
      // Multi-constructor dispatcher: Copy Constructor -> Exact Arity -> Default-Param Range -> Fallback
      const branches: string[] = [];
      const copyCtor = ctors.find((c) => c.isCopyCtor);
      if (copyCtor) {
        branches.push(
          `    if (__args.length === 1 && __args[0] instanceof ${finalName}) {\n${buildCtorBlock(copyCtor, true)}\n    }`
        );
      }

      const regularCtors = ctors.filter((c) => !c.isCopyCtor);
      for (const rc of regularCtors) {
        const parsedParams = this.parseParamList(rc.params);
        const defaults = this.extractParamDefaults(rc.params);
        const maxArgs = parsedParams.length;
        const minArgs = defaults.filter((d) => d === undefined).length;
        const cond =
          minArgs === maxArgs
            ? `__args.length === ${maxArgs}`
            : `__args.length >= ${minArgs} && __args.length <= ${maxArgs}`;
        const kw = branches.length === 0 ? 'if' : 'else if';
        branches.push(`    ${kw} (${cond}) {\n${buildCtorBlock(rc, true)}\n    }`);
      }

      branches.push(`    else {\n${baseClass ? '      super();\n' : ''}${fieldInits}\n    }`);
      ctorCode = `  constructor(...__args) {\n${branches.join('\n')}\n  }`;
    }

    // Group methods by name + staticness to support C++ Method Overloading
    const methodGroups = new Map<string, typeof methods>();
    for (const m of methods) {
      const key = `${m.isStatic ? 'static:' : 'inst:'}${m.name}`;
      if (!methodGroups.has(key)) methodGroups.set(key, []);
      methodGroups.get(key)!.push(m);
    }

    const methodCodes: string[] = [];
    for (const [, group] of methodGroups) {
      if (group.length === 1) {
        const m = group[0];
        const parsedParams = this.parseParamList(m.params);
        const paramNames = parsedParams.map((p) => p.name);
        const defaults = this.extractParamDefaults(m.params);
        const paramSig = paramNames.map((n, idx) => (defaults[idx] ? `${n} = ${defaults[idx]}` : n)).join(', ');
        const compiledBody = this.compileMethodBody(
          m.body,
          memberSet,
          new Set(paramNames),
          staticMemberMap,
          classFloatFields
        );
        methodCodes.push(`  ${m.isStatic ? 'static ' : ''}${m.name}(${paramSig}) {\n    __tick();\n${compiledBody}\n  }`);
      } else {
        const isStatic = group[0].isStatic;
        const baseName = group[0].name;
        const dispatchChecks: string[] = [];
        const recv = isStatic ? finalName : 'this';

        group.forEach((m, idx) => {
          const parsedParams = this.parseParamList(m.params);
          const paramNames = parsedParams.map((p) => p.name);
          const defaults = this.extractParamDefaults(m.params);
          const paramSig = paramNames.map((n, pi) => (defaults[pi] ? `${n} = ${defaults[pi]}` : n)).join(', ');
          const compiledBody = this.compileMethodBody(
            m.body,
            memberSet,
            new Set(paramNames),
            staticMemberMap,
            classFloatFields
          );
          const ovName = `__ov_${baseName}_${idx}`;
          methodCodes.push(`  ${isStatic ? 'static ' : ''}${ovName}(${paramSig}) {\n    __tick();\n${compiledBody}\n  }`);

          const maxArgs = parsedParams.length;
          const minArgs = defaults.filter((d) => d === undefined).length;
          const cond =
            minArgs === maxArgs
              ? `__args.length === ${maxArgs}`
              : `__args.length >= ${minArgs} && __args.length <= ${maxArgs}`;
          dispatchChecks.push(`    if (${cond}) return ${recv}.${ovName}(...__args);`);
        });

        methodCodes.push(
          `  ${isStatic ? 'static ' : ''}${baseName}(...__args) {\n${dispatchChecks.join('\n')}\n    return ${recv}.__ov_${baseName}_0(...__args);\n  }`
        );
      }
    }

    const classLines = [
      `class ${finalName}${baseClass ? ` extends ${baseClass}` : ''} {`,
      ...staticFieldDecls,
      ctorCode,
      ...methodCodes,
      `}`
    ];

    if (extraBases.length > 0) {
      classLines.push(`__applyMixins(${finalName}, [${extraBases.join(', ')}]);`);
    }

    if (aliasName && aliasName !== finalName) {
      classLines.push(`const ${aliasName} = ${finalName};`);
    }

    for (const iv of immediateVars) {
      classLines.push(`let ${iv} = new ${finalName}();`);
    }

    return classLines.join('\n');
  }

  private extractStructFields(toks: Token[], fields: StructFieldInfo[]): void {
    if (toks.length < 2) return;
    let i = 0;
    let isChar = false;
    let isFloat = false;
    let isString = false;
    let isStatic = false;
    let stlType = '';
    let structType = '';

    // Consume leading type tokens
    while (i < toks.length) {
      const v = toks[i].value;
      if (v === 'static') { isStatic = true; i++; }
      else if (v === 'char') { isChar = true; i++; }
      else if (v === 'float' || v === 'double') { isFloat = true; i++; }
      else if (v === 'string') { isString = true; i++; }
      else if (STL_CONTAINERS.has(v)) {
        stlType = v;
        i++;
        if (toks[i]?.value === '<') {
          let d = 0;
          while (i < toks.length) {
            if (toks[i].value === '<') d++;
            else if (toks[i].value === '>') { d--; if (d === 0) { i++; break; } }
            else if (toks[i].value === '>>') { d -= 2; if (d <= 0) { i++; break; } }
            i++;
          }
        }
      } else if (v === 'struct' || v === 'union' || v === 'class' || v === 'enum') {
        i++;
        if (toks[i]?.type === 'ident') {
          structType = toks[i].value;
          i++;
        }
      } else if (PRIMITIVE_TYPES.has(v) || TYPE_QUALIFIERS.has(v)) {
        i++;
      } else if (this.userTypes.has(v) && !structType) {
        structType = v;
        i++;
      } else {
        break;
      }
    }

    // Parse comma-separated declarators
    const declToks = toks.slice(i);
    const groups = this.splitTopLevelCommas(declToks);

    for (const g of groups) {
      if (g.length === 0) continue;
      let gi = 0;
      let isPtr = false;
      while (gi < g.length && (g[gi].value === '*' || g[gi].value === '&')) {
        if (g[gi].value === '*') isPtr = true;
        gi++;
      }
      const nameTok = g[gi];
      if (!nameTok || nameTok.type !== 'ident') continue;
      gi++;

      // Check array dimensions
      const dims: string[] = [];
      while (gi < g.length && g[gi].value === '[') {
        const closeB = this.findMatchingInSlice(g, gi, '[', ']');
        const dimExpr = this.compileExprTokens(g.slice(gi + 1, closeB));
        dims.push(dimExpr || '32');
        gi = closeB + 1;
      }

      // Check inline default initializer `= expr`
      let initExpr = '';
      if (g[gi]?.value === '=') {
        initExpr = this.compileExprTokens(g.slice(gi + 1));
      }

      let defaultExpr = '0';
      let isCharArr = false;

      if (initExpr) {
        defaultExpr = isChar && dims.length === 1 ? `__cstr(${dims[0]}, ${initExpr})` : initExpr;
      } else if (isPtr) {
        defaultExpr = 'null';
      } else if (stlType) {
        defaultExpr = this.stlConstructorExpr(stlType);
      } else if (isChar && dims.length === 1) {
        defaultExpr = `__cstr(${dims[0]})`;
        isCharArr = true;
      } else if (dims.length === 1) {
        defaultExpr = structType && this.structs.has(structType)
          ? `Array.from({ length: Number(${dims[0]}) || 16 }, () => new ${structType}())`
          : `new Array(Number(${dims[0]}) || 16).fill(0)`;
      } else if (dims.length === 2) {
        defaultExpr = `Array.from({ length: Number(${dims[0]}) || 8 }, () => new Array(Number(${dims[1]}) || 8).fill(0))`;
      } else if (isString) {
        defaultExpr = '""';
      } else if (isChar) {
        defaultExpr = '0';
      } else if (isFloat) {
        defaultExpr = '0.0';
      } else if (structType && this.structs.has(structType)) {
        defaultExpr = `new ${structType}()`;
      }

      fields.push({ name: nameTok.value, defaultExpr, isFloat, isCharArr, isStatic });
    }
  }

  private stlConstructorExpr(stlType: string, argsExpr = ''): string {
    switch (stlType) {
      case 'vector':
      case 'deque':
      case 'list':
        return `__vec(${argsExpr})`;
      case 'stack':
        return `__stack()`;
      case 'queue':
        return `__queue()`;
      case 'priority_queue':
        return `__pq()`;
      case 'map':
      case 'unordered_map':
        return `__map()`;
      case 'set':
      case 'unordered_set':
      case 'multiset':
        return `__set()`;
      case 'pair':
        return `__pair(${argsExpr || '0, 0'})`;
      default:
        return `__vec(${argsExpr})`;
    }
  }

  private compileMethodBody(
    bodyToks: Token[],
    members: Set<string>,
    paramNames: Set<string>,
    staticMembers: Map<string, string> = new Map(),
    extraFloatVars: Set<string> = new Set()
  ): string {
    // Sub-compile body tokens using a child transpiler sharing type metadata
    const sub = new CTranspiler('');
    sub.tokens = bodyToks;
    sub.userTypes = new Set(this.userTypes);
    sub.typeAliases = new Map(this.typeAliases);
    sub.structs = new Map(this.structs);
    sub.functions = new Map(this.functions);
    sub.floatVars = new Set([...this.floatVars, ...extraFloatVars]);
    sub.charVars = new Set(this.charVars);
    sub.int32Vars = new Set(this.int32Vars);
    sub.charArrVars = new Set(this.charArrVars);
    sub.arrayVars = new Set(this.arrayVars);
    sub.ptrVars = new Set(this.ptrVars);
    sub.renamedReservedVars = new Map(this.renamedReservedVars);
    sub.overloadedOps = this.overloadedOps;

    // Collect locally declared names so we don't rewrite them to `this.x`
    const locals = new Set<string>(paramNames);
    const statements: string[] = [];
    while (!sub.eof()) {
      const stmt = sub.parseStatement(locals);
      if (stmt) statements.push(stmt);
    }

    let code = statements.join('\n');
    // Rewrite unqualified member identifiers to `this.member` or `ClassName.staticMember`
    code = this.prefixClassMembers(code, members, locals, staticMembers);
    return code;
  }

  private prefixClassMembers(
    jsCode: string,
    members: Set<string>,
    locals: Set<string>,
    staticMembers: Map<string, string> = new Map()
  ): string {
    if (members.size === 0 && staticMembers.size === 0) return jsCode;
    let out = '';
    let i = 0;
    const len = jsCode.length;

    while (i < len) {
      const ch = jsCode[i];
      if (ch === '"' || ch === "'" || ch === '`') {
        const q = ch;
        out += ch;
        i++;
        while (i < len) {
          out += jsCode[i];
          if (jsCode[i] === '\\' && i + 1 < len) {
            out += jsCode[i + 1];
            i += 2;
            continue;
          }
          if (jsCode[i] === q) { i++; break; }
          i++;
        }
        continue;
      }

      if (/[a-zA-Z_]/.test(ch)) {
        let j = i + 1;
        while (j < len && /[a-zA-Z0-9_]/.test(jsCode[j])) j++;
        const ident = jsCode.slice(i, j);

        // Look behind for '.' or object key ':'
        let prevIdx = i - 1;
        while (prevIdx >= 0 && (jsCode[prevIdx] === ' ' || jsCode[prevIdx] === '\t')) prevIdx--;
        const prevCh = prevIdx >= 0 ? jsCode[prevIdx] : '';

        let nextIdx = j;
        while (nextIdx < len && (jsCode[nextIdx] === ' ' || jsCode[nextIdx] === '\t')) nextIdx++;
        const nextCh = nextIdx < len ? jsCode[nextIdx] : '';

        if (
          !locals.has(ident) &&
          prevCh !== '.' &&
          !(nextCh === ':' && (prevCh === '{' || prevCh === ','))
        ) {
          if (staticMembers.has(ident)) {
            out += `${staticMembers.get(ident)}.${ident}`;
          } else if (members.has(ident)) {
            out += `this.${ident}`;
          } else {
            out += ident;
          }
        } else {
          out += ident;
        }
        i = j;
        continue;
      }

      out += ch;
      i++;
    }
    return out;
  }

  /**
   * Determines whether the tokens starting at `idx` form a function definition or prototype.
   */
  private isFunctionAt(idx: number): boolean {
    let i = idx;
    if (!this.tokens[i]) return false;

    // Allow classic K&R `main() {` without return type
    if (this.tokens[i].value === 'main' && this.tokens[i + 1]?.value === '(') {
      return true;
    }

    if (!this.isTypeKeyword(this.tokens[i].value)) return false;

    // Walk return type, pointers, template args, optional `ClassName::`
    let seenIdent = false;
    while (i < this.tokens.length) {
      const v = this.tokens[i].value;
      if (v === ';' || v === '{' || v === '}' || v === '=') return false;
      if (v === '<') {
        i = this.skipTemplateArgs(i);
        continue;
      }
      if (v === '(') {
        if (!seenIdent) return false;
        const closeP = this.findMatching(i, '(', ')');
        const after = this.tokens[closeP + 1]?.value;
        // Function definition `{` or forward prototype `;`
        // Note: distinguish `vector<int> v(10, 0);` (variable construction) from `int foo(int a);` (prototype)
        if (after === '{') return true;
        if (after === ';') {
          const inner = this.tokens.slice(i + 1, closeP);
          if (inner.length === 0) return true;
          if (inner.length === 1 && inner[0].value === 'void') return true;
          // If first token in parens is a type keyword, it's a prototype (e.g. `int fact(int n);`)
          return this.isTypeKeyword(inner[0].value);
        }
        return false;
      }
      if (this.tokens[i].type === 'ident') seenIdent = true;
      i++;
    }
    return false;
  }

  private parseFunction(): string {
    const start = this.pos;
    // Scan until `(`
    let parenIdx = start;
    while (parenIdx < this.tokens.length && this.tokens[parenIdx].value !== '(') {
      if (this.tokens[parenIdx].value === '<') {
        parenIdx = this.skipTemplateArgs(parenIdx);
        continue;
      }
      parenIdx++;
    }

    const headerToks = this.tokens.slice(start, parenIdx);
    const closeP = this.findMatching(parenIdx, '(', ')');
    const paramToks = this.tokens.slice(parenIdx + 1, closeP);
    this.pos = closeP + 1;

    // Optional trailing const
    if (this.peek()?.value === 'const') this.next();

    // Forward declaration / prototype -> skip cleanly
    if (this.match(';')) {
      return '';
    }

    // Extract function name (and optional `ClassName::methodName` or `ClassName::operator+`)
    let className = '';
    let fnName = headerToks[headerToks.length - 1]?.value || 'anonymous';
    const scopeIdx = headerToks.findIndex((t) => t.value === '::');
    if (scopeIdx > 0 && scopeIdx < headerToks.length - 1) {
      className = headerToks[scopeIdx - 1].value;
      const afterScope = headerToks.slice(scopeIdx + 1);
      if (afterScope[0]?.value === 'operator' && afterScope.length >= 2) {
        const opSym = afterScope.slice(1).map((x) => x.value).join('');
        fnName = OP_METHOD_MAP[opSym] || afterScope[1].value;
        if (OP_METHOD_MAP[opSym]) this.overloadedOps.add(opSym);
      } else {
        fnName = headerToks[scopeIdx + 1].value;
      }
    }

    // Parse body `{ ... }`
    if (!this.match('{')) return '';
    const bodyStart = this.pos;
    let d = 1;
    while (!this.eof() && d > 0) {
      const v = this.next().value;
      if (v === '{') d++;
      else if (v === '}') d--;
    }
    const bodyToks = this.tokens.slice(bodyStart, this.pos - 1);

    const parsedParams = this.parseParamList(paramToks);
    const defaults = this.extractParamDefaults(paramToks);
    const paramSig = parsedParams
      .map((p, idx) => (defaults[idx] ? `${p.name} = ${defaults[idx]}` : p.name))
      .join(', ');

    // Sub-transpiler for function body with parameter scope metadata
    const sub = new CTranspiler('');
    sub.tokens = bodyToks;
    sub.userTypes = new Set(this.userTypes);
    sub.typeAliases = new Map(this.typeAliases);
    sub.structs = new Map(this.structs);
    sub.functions = new Map(this.functions);
    sub.floatVars = new Set(this.floatVars);
    sub.charVars = new Set(this.charVars);
    sub.int32Vars = new Set(this.int32Vars);
    sub.charArrVars = new Set(this.charArrVars);
    sub.arrayVars = new Set(this.arrayVars);
    sub.ptrVars = new Set(this.ptrVars);
    sub.renamedReservedVars = new Map(this.renamedReservedVars);
    sub.overloadedOps = this.overloadedOps;
    sub.currentFnName = fnName;

    const ptrParamWraps: string[] = [];
    for (const p of parsedParams) {
      if (p.rawName && p.rawName !== p.name) {
        sub.renamedReservedVars.set(p.rawName, p.name);
      }
      if (p.isFloat) sub.floatVars.add(p.name);
      if (p.isChar) sub.charVars.add(p.name);
      if (p.isInt32) sub.int32Vars.add(p.name);
      if (p.mode === 'ptr') {
        sub.scalarPtrVars.add(p.name);
        sub.ptrVars.add(p.name);
        ptrParamWraps.push(`${p.name} = __ptrWrap(${p.name});`);
      } else if (p.mode === 'arr') {
        sub.arrayVars.add(p.name);
        sub.ptrVars.add(p.name);
        ptrParamWraps.push(`${p.name} = __ptrWrap(${p.name});`);
      }
      if (p.mode === 'ref') sub.refVars.add(p.name);
    }

    // Detect if this function uses `goto` -> compile with switch state-machine
    const hasGoto = bodyToks.some((t) => t.type === 'ident' && t.value === 'goto');
    if (hasGoto) {
      const labelMap = new Map<string, number>();
      let nextLabelId = 1;
      for (let k = 0; k < bodyToks.length - 1; k++) {
        const cur = bodyToks[k];
        const nxt = bodyToks[k + 1];
        const prev = bodyToks[k - 1];
        if (
          cur.type === 'ident' &&
          nxt.value === ':' &&
          !['default', 'public', 'private', 'protected'].includes(cur.value) &&
          prev?.value !== 'case' &&
          prev?.value !== '?'
        ) {
          if (!labelMap.has(cur.value)) {
            labelMap.set(cur.value, nextLabelId++);
          }
        }
      }
      sub.gotoLabels = labelMap;
      sub.gotoHoistedDecls = [];
    }

    const bodyStmts: string[] = [];
    const locals = new Set<string>(parsedParams.map((p) => p.name));
    while (!sub.eof()) {
      const s = sub.parseStatement(locals);
      if (s) bodyStmts.push(s);
    }

    let bodyCode = [...ptrParamWraps, ...bodyStmts].join('\n');
    if (hasGoto && sub.gotoHoistedDecls) {
      const hoistedJs = sub.gotoHoistedDecls.length > 0 ? `${sub.gotoHoistedDecls.join('\n')}\n` : '';
      bodyCode = `${ptrParamWraps.join('\n')}\n${hoistedJs}let __pc = 0;\n__goto_loop: while (__pc !== -1) {\n  __tick();\n  switch (__pc) {\n    case 0:\n${bodyStmts.join('\n')}\n    default:\n      __pc = -1;\n      break;\n  }\n}`;
    }

    const staticPrefix = sub.hoistedStatics.length > 0 ? `${sub.hoistedStatics.join('\n')}\n` : '';

    // Out-of-class C++ method definition `void Student::display() { ... }`
    if (className && this.structs.has(className)) {
      const memberSet = this.getAllClassMembers(className);
      const staticMap = this.getStaticMemberMap(className);
      bodyCode = this.prefixClassMembers(bodyCode, memberSet, locals, staticMap);
      this.outOfClassMethods.push({
        className,
        code: `${staticPrefix}${className}.prototype.${fnName} = function(${paramSig}) {\n  __enter(); __tick();\n  try {\n${bodyCode}\n  } finally { __leave(); }\n};`
      });
      return '';
    }

    const jsName = fnName === 'main' ? '__tc_main' : fnName;
    return `${staticPrefix}function ${jsName}(${paramSig}) {\n  __enter(); __tick();\n  try {\n${bodyCode}\n  } finally { __leave(); }\n}`;
  }

  private getAllClassMembers(className: string): Set<string> {
    const members = new Set<string>();
    const visited = new Set<string>();
    const queue: string[] = [className];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      const def = this.structs.get(cur);
      if (!def) continue;
      for (const f of def.fields) {
        if (!f.isStatic) members.add(f.name);
      }
      for (const m of def.methods) {
        if (!def.staticMethods.has(m)) members.add(m);
      }
      for (const b of def.baseClasses) queue.push(b);
    }
    return members;
  }

  private getStaticMemberMap(className: string): Map<string, string> {
    const map = new Map<string, string>();
    const visited = new Set<string>();
    const queue: string[] = [className];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      const def = this.structs.get(cur);
      if (!def) continue;
      for (const sf of def.staticFields) {
        if (!map.has(sf)) map.set(sf, cur);
      }
      for (const sm of def.staticMethods) {
        if (!map.has(sm)) map.set(sm, cur);
      }
      for (const b of def.baseClasses) queue.push(b);
    }
    return map;
  }

  private getClassFloatFields(className: string): Set<string> {
    const floats = new Set<string>();
    const visited = new Set<string>();
    const queue: string[] = [className];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      const def = this.structs.get(cur);
      if (!def) continue;
      for (const f of def.fields) {
        if (f.isFloat) floats.add(f.name);
      }
      for (const b of def.baseClasses) queue.push(b);
    }
    return floats;
  }

  private extractParamDefaults(paramToks: Token[]): Array<string | undefined> {
    if (paramToks.length === 0) return [];
    const groups = this.splitTopLevelCommas(paramToks);
    return groups.map((g) => {
      const eqIdx = g.findIndex((t) => t.value === '=');
      if (eqIdx === -1) return undefined;
      return this.compileExprTokens(g.slice(eqIdx + 1));
    });
  }

  /**
   * Parse a single C/C++ statement (block, if, for, while, do-while, switch, decl, or expr).
   */
  public parseStatement(locals?: Set<string>): string {
    const t = this.peek();
    if (!t) return '';

    if (t.value === ';') {
      this.next();
      return '';
    }

    // Block `{ ... }`
    if (t.value === '{') {
      return this.parseBlock(locals);
    }

    // Label `lbl:` inside a function containing `goto`
    if (
      t.type === 'ident' &&
      this.peek(1)?.value === ':' &&
      !['default', 'public', 'private', 'protected'].includes(t.value)
    ) {
      const labelName = this.next().value;
      this.next(); // ':'
      if (this.gotoLabels && this.gotoLabels.has(labelName)) {
        return `case ${this.gotoLabels.get(labelName)}: /* label ${labelName} */`;
      }
      return `/* label ${labelName} */`;
    }

    // `goto label;`
    if (t.value === 'goto') {
      const line = t.line;
      this.next(); // 'goto'
      const targetTok = this.next();
      this.match(';');
      const labelId = this.gotoLabels?.get(targetTok?.value || '');
      if (labelId !== undefined) {
        return `/*@L:${line}*/ { __ln(${line}); __pc = ${labelId}; continue __goto_loop; }`;
      }
      return '';
    }

    // Control flow
    if (t.value === 'if') return this.parseIf(locals);
    if (t.value === 'for') return this.parseFor(locals);
    if (t.value === 'while') return this.parseWhile(locals);
    if (t.value === 'do') return this.parseDoWhile(locals);
    if (t.value === 'switch') return this.parseSwitch(locals);
    if (t.value === 'case') {
      this.next();
      const exprToks: Token[] = [];
      while (!this.eof() && this.peek()?.value !== ':') exprToks.push(this.next());
      this.match(':');
      return `case ${this.compileExprTokens(exprToks)}:`;
    }
    if (t.value === 'default' && this.peek(1)?.value === ':') {
      this.next();
      this.next();
      return 'default:';
    }
    if (t.value === 'break' || t.value === 'continue') {
      const kw = this.next().value;
      this.match(';');
      return `${kw};`;
    }
    if (t.value === 'return') {
      const line = t.line;
      this.next();
      if (this.match(';')) return this.suppressLineMarker ? 'return;' : `/*@L:${line}*/ __ln(${line}); return;`;
      const exprToks = this.consumeUntilSemicolon();
      return this.suppressLineMarker
        ? `return ${this.compileExprTokens(exprToks)};`
        : `/*@L:${line}*/ __ln(${line}); return ${this.compileExprTokens(exprToks)};`;
    }

    // Local struct/enum/typedef inside function
    if (t.value === 'enum' && this.isEnumDefinition(this.pos)) return this.parseEnum();
    if (t.value === 'typedef') return this.parseTypedef();
    if ((t.value === 'struct' || t.value === 'union' || t.value === 'class') && this.isCompositeTypeDefinition(this.pos)) {
      return this.parseCompositeType();
    }

    // delete / delete[] (only when `delete` isn't a renamed C variable)
    if (t.value === 'delete' && !this.renamedReservedVars.has('delete')) {
      this.consumeUntilSemicolon();
      return '';
    }

    const stmtLine = t.line;

    // Variable declaration check
    if (this.isDeclarationAt(this.pos)) {
      const declJs = this.parseVariableDeclaration(locals);
      if (!declJs) return '';
      if (this.suppressLineMarker || !locals) return declJs;
      return `/*@L:${stmtLine}*/ __ln(${stmtLine});\n${declJs}`;
    }

    // Expression statement up to `;`
    const exprToks = this.consumeUntilSemicolon();
    if (exprToks.length === 0) return '';
    const compiled = `${this.compileExprTokens(exprToks)};`;
    if (this.suppressLineMarker || !locals) return compiled;
    return `/*@L:${stmtLine}*/ __ln(${stmtLine}); ${compiled}`;
  }

  private compileConditionExpr(condToks: Token[]): string {
    const prev = this.inConditionExpr;
    this.inConditionExpr = true;
    try {
      return this.compileExprTokens(condToks);
    } finally {
      this.inConditionExpr = prev;
    }
  }

  private parseBlock(locals?: Set<string>): string {
    this.match('{');
    const stmts: string[] = [];
    while (!this.eof() && this.peek()?.value !== '}') {
      const s = this.parseStatement(locals);
      if (s) stmts.push(s);
    }
    this.match('}');
    return `{\n${stmts.join('\n')}\n}`;
  }

  private parseIf(locals?: Set<string>): string {
    const line = this.next().line; // 'if'
    this.match('(');
    const condClose = this.findMatching(this.pos - 1, '(', ')');
    const condToks = this.tokens.slice(this.pos, condClose);
    this.pos = condClose + 1;

    const condJs = this.compileConditionExpr(condToks);
    const rawThen = this.parseStatement(locals);
    const thenStmt = rawThen.startsWith('{') ? rawThen : `{ ${rawThen} }`;
    let elsePart = '';
    if (this.match('else')) {
      const rawElse = this.parseStatement(locals);
      elsePart = rawElse.startsWith('{') ? ` else ${rawElse}` : ` else { ${rawElse} }`;
    }
    const prefix = this.suppressLineMarker || !locals ? '' : `/*@L:${line}*/ __ln(${line}); `;
    return `${prefix}if (${condJs}) ${thenStmt}${elsePart}`;
  }

  private parseFor(locals?: Set<string>): string {
    const line = this.next().line; // 'for'
    this.match('(');
    const closeP = this.findMatching(this.pos - 1, '(', ')');
    const headerToks = this.tokens.slice(this.pos, closeP);
    this.pos = closeP + 1;

    // Check for C++ range-based for loop: `for (auto x : vec)` or `for (int &x : arr)`
    let colonIdx = -1;
    let depth = 0;
    let hasSemi = false;
    for (let i = 0; i < headerToks.length; i++) {
      const v = headerToks[i].value;
      if (v === '(' || v === '[' || v === '<') depth++;
      else if (v === ')' || v === ']' || v === '>') depth = Math.max(0, depth - 1);
      if (v === ';' && depth === 0) hasSemi = true;
      if (v === ':' && depth === 0) {
        colonIdx = i;
        break;
      }
    }

    if (!hasSemi && colonIdx !== -1) {
      const leftToks = headerToks.slice(0, colonIdx);
      const rightToks = headerToks.slice(colonIdx + 1);
      const varName = leftToks[leftToks.length - 1]?.value || '__item';
      if (locals) locals.add(varName);
      const body = this.parseStatement(locals);
      const guardedBody = body.startsWith('{') ? `{\n__tick();\n${body.slice(1)}` : `{ __tick(); ${body} }`;
      return `/*@L:${line}*/ for (let ${varName} of ${this.compileExprTokens(rightToks)}) ${guardedBody}`;
    }

    // Standard 3-clause C for loop: split on top-level ';'
    const parts: Token[][] = [[], [], []];
    let pIdx = 0;
    depth = 0;
    for (const tok of headerToks) {
      if (tok.value === '(' || tok.value === '[') depth++;
      else if (tok.value === ')' || tok.value === ']') depth = Math.max(0, depth - 1);
      if (tok.value === ';' && depth === 0 && pIdx < 2) {
        pIdx++;
      } else {
        parts[pIdx].push(tok);
      }
    }

    // Compile init clause FIRST so declared loop vars (e.g. `int i = 0`) are known in cond/step/body!
    let initJs = '';
    if (parts[0].length > 0) {
      const sub = new CTranspiler('');
      sub.tokens = [...parts[0], { type: 'punct', value: ';', line: parts[0][0].line }];
      sub.userTypes = this.userTypes;
      sub.typeAliases = this.typeAliases;
      sub.structs = this.structs;
      sub.functions = this.functions;
      sub.floatVars = this.floatVars;
      sub.charVars = this.charVars;
      sub.int32Vars = this.int32Vars;
      sub.charArrVars = this.charArrVars;
      sub.arrayVars = this.arrayVars;
      sub.ptrVars = this.ptrVars;
      sub.scalarPtrVars = this.scalarPtrVars;
      sub.refVars = this.refVars;
      sub.structInstanceVars = this.structInstanceVars;
      sub.structPtrVars = this.structPtrVars;
      sub.staticRenameMap = this.staticRenameMap;
      sub.renamedReservedVars = this.renamedReservedVars;
      sub.overloadedOps = this.overloadedOps;
      sub.suppressLineMarker = true;
      initJs = sub.parseStatement(locals).replace(/;\s*$/, '');
    }

    const condJs = parts[1].length > 0 ? this.compileConditionExpr(parts[1]) : '';
    const stepJs = parts[2].length > 0 ? this.compileExprTokens(parts[2]) : '';
    const body = this.parseStatement(locals);
    const guardedBody = body.startsWith('{') ? `{\n__tick();\n${body.slice(1)}` : `{ __tick(); ${body} }`;

    const prefix = this.suppressLineMarker || !locals ? '' : `/*@L:${line}*/ __ln(${line}); `;
    return `${prefix}for (${initJs}; ${condJs}; ${stepJs}) ${guardedBody}`;
  }

  private parseWhile(locals?: Set<string>): string {
    const line = this.next().line; // 'while'
    this.match('(');
    const closeP = this.findMatching(this.pos - 1, '(', ')');
    const condToks = this.tokens.slice(this.pos, closeP);
    this.pos = closeP + 1;

    const condJs = this.compileConditionExpr(condToks);
    const body = this.parseStatement(locals);
    const guardedBody = body.startsWith('{') ? `{\n__tick();\n${body.slice(1)}` : `{ __tick(); ${body} }`;
    const prefix = this.suppressLineMarker || !locals ? '' : `/*@L:${line}*/ __ln(${line}); `;
    return `${prefix}while (${condJs}) ${guardedBody}`;
  }

  private parseDoWhile(locals?: Set<string>): string {
    const line = this.next().line; // 'do'
    const body = this.parseStatement(locals);
    const guardedBody = body.startsWith('{') ? `{\n__tick();\n${body.slice(1)}` : `{ __tick(); ${body} }`;
    this.match('while');
    this.match('(');
    const closeP = this.findMatching(this.pos - 1, '(', ')');
    const condToks = this.tokens.slice(this.pos, closeP);
    this.pos = closeP + 1;
    this.match(';');
    const prefix = this.suppressLineMarker || !locals ? '' : `/*@L:${line}*/ __ln(${line}); `;
    return `${prefix}do ${guardedBody} while (${this.compileConditionExpr(condToks)});`;
  }

  private parseSwitch(locals?: Set<string>): string {
    const line = this.next().line; // 'switch'
    this.match('(');
    const closeP = this.findMatching(this.pos - 1, '(', ')');
    const exprToks = this.tokens.slice(this.pos, closeP);
    this.pos = closeP + 1;
    const body = this.parseBlock(locals);
    const prefix = this.suppressLineMarker || !locals ? '' : `/*@L:${line}*/ __ln(${line}); `;
    return `${prefix}switch (${this.compileExprTokens(exprToks)}) ${body}`;
  }

  /**
   * Detect if current position starts a variable declaration (e.g. `int a = 5;`, `struct Node *p = NULL;`,
   * `vector<int> v(n, 0);`, `Student s1;`, `char str[50] = "hi";`).
   */
  private isDeclarationAt(idx: number): boolean {
    const t = this.tokens[idx];
    if (!t || t.type !== 'ident') return false;
    if (CONTROL_KEYWORDS.has(t.value) && t.value !== 'struct' && t.value !== 'union' && t.value !== 'enum' && t.value !== 'class') {
      return false;
    }

    if (PRIMITIVE_TYPES.has(t.value) || TYPE_QUALIFIERS.has(t.value) || STL_CONTAINERS.has(t.value)) {
      // Allow function pointer declarations `int (*f)(int, int)` while rejecting functional casts `int(x)`
      if (this.tokens[idx + 1]?.value === '(') {
        return this.tokens[idx + 2]?.value === '*';
      }
      return true;
    }

    if (t.value === 'struct' || t.value === 'union' || t.value === 'enum' || t.value === 'class') {
      return true;
    }

    if (this.userTypes.has(t.value) || this.typeAliases.has(t.value)) {
      const next = this.tokens[idx + 1];
      if (!next) return false;
      // e.g. `Node *p`, `Student s1`, `ll x = 5`, `MyType (*fn)(int)`
      if (next.type === 'ident' || next.value === '*' || next.value === '&' || (next.value === '(' && this.tokens[idx + 2]?.value === '*')) {
        return true;
      }
    }

    return false;
  }

  private parseVariableDeclaration(locals?: Set<string>): string {
    let isChar = false;
    let isFloat = false;
    let isString = false;
    let isBool = false;
    let isStatic = false;
    let hasLong = false;
    let hasUnsigned = false;
    let isEnumType = false;
    let isFuncPtrType = false;
    let stlType = '';
    let stlInner = '';
    let structType = '';

    // Consume type specifiers
    while (!this.eof()) {
      const tok = this.peek()!;
      const v = tok.value;

      if (v === 'static') { isStatic = true; this.next(); }
      else if (v === 'char') { isChar = true; this.next(); }
      else if (v === 'float' || v === 'double') { isFloat = true; this.next(); }
      else if (v === 'string') { isString = true; this.next(); }
      else if (v === 'bool') { isBool = true; this.next(); }
      else if (v === 'long' || v === 'int64_t' || v === 'uint64_t' || v === 'size_t') { hasLong = true; this.next(); }
      else if (v === 'unsigned' || v === 'uint32_t') { hasUnsigned = true; this.next(); }
      else if (STL_CONTAINERS.has(v)) {
        stlType = v;
        this.next();
        if (this.peek()?.value === '<') {
          const tStart = this.pos + 1;
          const after = this.skipTemplateArgs(this.pos);
          stlInner = this.tokens.slice(tStart, after - 1).map((x) => x.value).join(' ');
          this.pos = after;
        }
      } else if (v === 'enum') {
        isEnumType = true;
        this.next();
        if (this.peek()?.type === 'ident') {
          this.next(); // consume enum tag name e.g. `enum C c = B;`
        }
      } else if (v === 'struct' || v === 'union' || v === 'class') {
        this.next();
        if (this.peek()?.type === 'ident') {
          structType = this.next().value;
        }
      } else if (v === 'auto') {
        isFuncPtrType = true;
        this.next();
      } else if (PRIMITIVE_TYPES.has(v) || TYPE_QUALIFIERS.has(v)) {
        this.next();
      } else if (this.typeAliases.has(v) && !structType) {
        const target = this.typeAliases.get(v)!;
        if (target === 'funcptr') isFuncPtrType = true;
        if (target.includes('float') || target.includes('double')) isFloat = true;
        if (target.includes('char')) isChar = true;
        if (target.includes('long')) hasLong = true;
        if (target.includes('unsigned')) hasUnsigned = true;
        this.next();
      } else if (this.userTypes.has(v) && !structType) {
        if (this.structs.has(v)) {
          structType = v;
        } else {
          isEnumType = true;
        }
        this.next();
      } else {
        break;
      }
    }

    // Consume rest of declaration up to `;`
    const restToks = this.consumeUntilSemicolon();
    const declarators = this.splitTopLevelCommas(restToks);
    const outputs: string[] = [];

    const emitDecl = (emittedName: string, initExprJs: string) => {
      if (isStatic && locals !== undefined) {
        this.hoistedStatics.push(`let ${emittedName} = ${initExprJs};`);
        return;
      }
      if (this.gotoHoistedDecls !== null && locals !== undefined) {
        this.gotoHoistedDecls.push(`let ${emittedName};`);
        outputs.push(`${emittedName} = ${initExprJs};`);
        return;
      }
      outputs.push(`let ${emittedName} = ${initExprJs};`);
    };

    for (const decl of declarators) {
      if (decl.length === 0) continue;

      // 0. Function pointer declarator: `(*f)(int, int) = add` or `(*f)(int, int)`
      if (decl[0]?.value === '(' && decl[1]?.value === '*') {
        const closeP1 = this.findMatchingInSlice(decl, 0, '(', ')');
        let rawFpName = '';
        let hasFpArr = false;
        for (let k = 2; k < closeP1; k++) {
          if (decl[k].value === '[') hasFpArr = true;
          if (!rawFpName && decl[k].type === 'ident') {
            rawFpName = decl[k].value;
          }
        }
        if (!rawFpName) continue;
        let di = closeP1 + 1;
        if (decl[di]?.value === '(') {
          di = this.findMatchingInSlice(decl, di, '(', ')') + 1;
        }
        let initToks: Token[] | null = null;
        if (decl[di]?.value === '=') {
          initToks = decl.slice(di + 1);
        }
        let emittedName = rawFpName;
        if (JS_RESERVED_IDENTS.has(rawFpName)) {
          emittedName = `__c_${rawFpName}`;
          this.renamedReservedVars.set(rawFpName, emittedName);
        }
        if (isStatic && locals !== undefined) {
          emittedName = `__static_${this.currentFnName}_${emittedName}_${++this.staticCounter}`;
          this.staticRenameMap.set(rawFpName, emittedName);
        }
        if (locals) locals.add(emittedName);
        if (hasFpArr) {
          this.arrayVars.add(rawFpName);
          this.arrayVars.add(emittedName);
        }
        const initJs =
          initToks && initToks[0]?.value === '{'
            ? this.compileBraceInit(initToks)
            : initToks
            ? this.compileExprTokens(initToks)
            : hasFpArr
            ? '[]'
            : 'null';
        emitDecl(emittedName, initJs);
        continue;
      }

      let di = 0;
      let starCount = 0;
      let isRef = false;
      while (di < decl.length && (decl[di].value === '*' || decl[di].value === '&' || decl[di].value === 'const')) {
        if (decl[di].value === '*') starCount++;
        if (decl[di].value === '&') isRef = true;
        di++;
      }

      const nameTok = decl[di];
      if (!nameTok || nameTok.type !== 'ident') continue;
      const rawVarName = nameTok.value;
      di++;

      let varName = rawVarName;
      if (JS_RESERVED_IDENTS.has(rawVarName)) {
        varName = `__c_${rawVarName}`;
        this.renamedReservedVars.set(rawVarName, varName);
      }
      if (isStatic && locals !== undefined) {
        varName = `__static_${this.currentFnName}_${varName}_${++this.staticCounter}`;
        this.staticRenameMap.set(rawVarName, varName);
      }

      if (locals) locals.add(varName);
      if (isFloat) {
        this.floatVars.add(rawVarName);
        this.floatVars.add(varName);
      }

      // Array dimensions `[d1][d2]...`
      const dims: string[] = [];
      while (di < decl.length && decl[di].value === '[') {
        const closeB = this.findMatchingInSlice(decl, di, '[', ']');
        const inner = decl.slice(di + 1, closeB);
        dims.push(inner.length > 0 ? this.compileExprTokens(inner) : '');
        di = closeB + 1;
      }

      // Constructor call syntax: `Student s1("Maaz", 101)` or `vector<int> v(n, 0)`
      let ctorArgs: Token[] | null = null;
      if (decl[di]?.value === '(') {
        const closeP = this.findMatchingInSlice(decl, di, '(', ')');
        ctorArgs = decl.slice(di + 1, closeP);
        di = closeP + 1;
      }

      // Initializer `= ...`
      let initToks: Token[] | null = null;
      if (decl[di]?.value === '=') {
        initToks = decl.slice(di + 1);
      }

      // Track scalar pointers (`int *p = &x;` / `int *p = a;`) & char scalars & int32 scalars
      const isPlainPtr = starCount > 0 && !structType && dims.length === 0;
      if (isPlainPtr) {
        this.ptrVars.add(rawVarName);
        this.ptrVars.add(varName);
        if (!isChar) {
          this.scalarPtrVars.add(rawVarName);
          this.scalarPtrVars.add(varName);
        }
      }
      if (isChar && starCount === 0 && dims.length === 0 && !stlType && !structType) {
        this.charVars.add(rawVarName);
        this.charVars.add(varName);
      }
      const isInt32 =
        !isFloat &&
        !isChar &&
        !isString &&
        !isBool &&
        !isEnumType &&
        !isFuncPtrType &&
        !stlType &&
        !structType &&
        !hasLong &&
        !hasUnsigned &&
        starCount === 0 &&
        dims.length === 0 &&
        !isRef;
      if (isInt32) {
        this.int32Vars.add(rawVarName);
        this.int32Vars.add(varName);
      }
      if (dims.length >= 1) {
        this.arrayVars.add(rawVarName);
        this.arrayVars.add(varName);
      }
      if (isRef && !stlType && !structType) {
        this.refVars.add(rawVarName);
        this.refVars.add(varName);
      }

      // 1. STL container variable
      if (stlType) {
        if (stlType === 'vector' && stlInner.startsWith('vector') && ctorArgs) {
          const argGroups = this.splitTopLevelCommas(ctorArgs);
          const rows = this.compileExprTokens(argGroups[0] || []);
          const secondArg = argGroups[1] ? this.compileExprTokens(argGroups[1]) : '__vec()';
          emitDecl(varName, `__vec(Array.from({ length: Number(${rows}) || 0 }, () => __clone(${secondArg})))`);
        } else if (initToks && initToks[0]?.value === '{') {
          const arrJs = this.compileBraceInit(initToks);
          emitDecl(varName, this.stlConstructorExpr(stlType, arrJs));
        } else if (ctorArgs) {
          const argGroups = this.splitTopLevelCommas(ctorArgs).map((g) => this.compileExprTokens(g));
          emitDecl(varName, this.stlConstructorExpr(stlType, argGroups.join(', ')));
        } else if (initToks) {
          emitDecl(varName, `__clone(${this.compileExprTokens(initToks)})`);
        } else {
          emitDecl(varName, this.stlConstructorExpr(stlType));
        }
        continue;
      }

      // 2. Mutable C-string: `char str[50]` or `char str[] = "hello"`
      if (isChar && dims.length === 1) {
        this.charArrVars.add(rawVarName);
        this.charArrVars.add(varName);
        const cap = dims[0] || '256';
        if (initToks) {
          if (initToks[0]?.value === '{') {
            emitDecl(varName, `__cstr(${cap}, ${this.compileBraceInit(initToks)})`);
          } else {
            emitDecl(varName, `__cstr(${cap}, ${this.compileExprTokens(initToks)})`);
          }
        } else {
          emitDecl(varName, `__cstr(${cap})`);
        }
        continue;
      }

      // 3. Array of strings: `char names[10][50]`
      if (isChar && dims.length === 2) {
        const rows = dims[0] || '16';
        const cols = dims[1] || '64';
        if (initToks && initToks[0]?.value === '{') {
          const arrJs = this.compileBraceInit(initToks);
          emitDecl(varName, `(${arrJs}).map(__s => __cstr(${cols}, __s))`);
        } else {
          emitDecl(varName, `Array.from({ length: Number(${rows}) || 16 }, () => __cstr(${cols}))`);
        }
        continue;
      }

      // 4. 1D / 2D / 3D Numeric or Struct Arrays
      if (dims.length >= 1) {
        if (initToks && initToks[0]?.value === '{') {
          const arrJs = this.compileBraceInit(initToks);
          if (dims.length === 1 && dims[0]) {
            emitDecl(
              varName,
              `(() => { const __a = ${arrJs}; const __n = Number(${dims[0]}) || __a.length; while (__a.length < __n) __a.push(0); return __a; })()`
            );
          } else if (dims.length === 2 && dims[0] && dims[1]) {
            emitDecl(
              varName,
              `(() => { const __raw = ${arrJs}; const __r = Number(${dims[0]}) || __raw.length; const __c = Number(${dims[1]}) || 1; return Array.from({ length: __r }, (_, __i) => { const __row = Array.isArray(__raw[__i]) ? [...__raw[__i]] : []; while (__row.length < __c) __row.push(0); return __row; }); })()`
            );
          } else {
            emitDecl(varName, arrJs);
          }
        } else if (dims.length === 1) {
          const d0 = dims[0] || '16';
          if (structType && this.structs.has(structType) && starCount === 0) {
            emitDecl(varName, `Array.from({ length: Number(${d0}) || 16 }, () => new ${structType}())`);
          } else {
            emitDecl(varName, `new Array(Number(${d0}) || 16).fill(${starCount > 0 ? 'null' : '0'})`);
          }
        } else if (dims.length === 2) {
          const d0 = dims[0] || '10';
          const d1 = dims[1] || '10';
          emitDecl(varName, `Array.from({ length: Number(${d0}) || 10 }, () => new Array(Number(${d1}) || 10).fill(0))`);
        } else {
          const d0 = dims[0] || '4';
          const d1 = dims[1] || '4';
          const d2 = dims[2] || '4';
          emitDecl(
            varName,
            `Array.from({ length: Number(${d0}) || 4 }, () => Array.from({ length: Number(${d1}) || 4 }, () => new Array(Number(${d2}) || 4).fill(0)))`
          );
        }
        continue;
      }

      // 5. Struct / Class instance (value vs pointer)
      if (structType && this.structs.has(structType)) {
        const sDef = this.structs.get(structType)!;
        if (starCount > 0) {
          this.structPtrVars.add(rawVarName);
          this.structPtrVars.add(varName);
          if (initToks) {
            const cleanInit = starCount === 1 && initToks[0]?.value === '&' ? initToks.slice(1) : initToks;
            emitDecl(varName, this.compileExprTokens(cleanInit));
          } else {
            emitDecl(varName, 'null');
          }
        } else {
          this.structInstanceVars.add(rawVarName);
          this.structInstanceVars.add(varName);
          if (ctorArgs) {
            const argJs = this.splitTopLevelCommas(ctorArgs).map((g) => this.compileExprTokens(g)).join(', ');
            emitDecl(varName, `new ${structType}(${argJs})`);
          } else if (initToks) {
            if (initToks[0]?.value === '{') {
              emitDecl(varName, `new ${structType}(${this.compileBraceInit(initToks)})`);
            } else if (sDef.hasCopyCtor) {
              const isSimpleLvalue = initToks.length === 1 && initToks[0].type === 'ident';
              const rhs = this.compileExprTokens(initToks);
              emitDecl(varName, isSimpleLvalue ? `new ${structType}(${rhs})` : rhs);
            } else {
              emitDecl(varName, `__clone(${this.compileExprTokens(initToks)})`);
            }
          } else {
            emitDecl(varName, `new ${structType}()`);
          }
        }
        continue;
      }

      // 6. Standard scalar / pointer / string
      if (initToks) {
        const rhs = this.compileExprTokens(initToks);
        if (isRef && !stlType && !structType) {
          emitDecl(varName, `__ref(() => (${rhs}), __v => (${rhs} = __v))`);
        } else if (isPlainPtr) {
          emitDecl(varName, `__ptrWrap(${rhs})`);
        } else if (isInt32) {
          emitDecl(varName, `((${rhs}) | 0)`);
        } else {
          emitDecl(varName, rhs);
        }
      } else {
        const def = starCount > 0 ? 'null' : isString ? '""' : isBool ? 'false' : isFloat ? '0.0' : '0';
        emitDecl(varName, def);
      }
    }

    return outputs.join('\n');
  }

  private compileBraceInit(toks: Token[]): string {
    if (toks.length === 0) return '[]';
    // Strip outer `{` and `}`
    const inner = toks[0]?.value === '{' && toks[toks.length - 1]?.value === '}' ? toks.slice(1, -1) : toks;
    const parts = this.splitTopLevelCommas(inner);
    const mapped = parts
      .filter((p) => p.length > 0)
      .map((p) => (p[0]?.value === '{' ? this.compileBraceInit(p) : this.compileExprTokens(p)));
    return `[${mapped.join(', ')}]`;
  }

  private consumeUntilSemicolon(): Token[] {
    const out: Token[] = [];
    let depth = 0;
    while (!this.eof()) {
      const t = this.peek()!;
      if (t.value === ';' && depth === 0) {
        this.next();
        break;
      }
      if (t.value === '(' || t.value === '{' || t.value === '[') depth++;
      else if (t.value === ')' || t.value === '}' || t.value === ']') {
        if (depth === 0) break;
        depth--;
      }
      out.push(this.next());
    }
    return out;
  }

  private splitTopLevelCommas(toks: Token[]): Token[][] {
    const groups: Token[][] = [];
    let cur: Token[] = [];
    let depth = 0;
    for (const t of toks) {
      if (t.value === '(' || t.value === '[' || t.value === '{' || t.value === '<') depth++;
      else if (t.value === ')' || t.value === ']' || t.value === '}' || t.value === '>') depth = Math.max(0, depth - 1);
      if (t.value === ',' && depth === 0) {
        groups.push(cur);
        cur = [];
      } else {
        cur.push(t);
      }
    }
    if (cur.length > 0) groups.push(cur);
    return groups;
  }

  private findMatchingInSlice(toks: Token[], startIdx: number, open: string, close: string): number {
    let depth = 0;
    for (let i = startIdx; i < toks.length; i++) {
      if (toks[i].value === open) depth++;
      else if (toks[i].value === close) {
        depth--;
        if (depth === 0) return i;
      }
    }
    return toks.length - 1;
  }

  /**
   * Compile any C/C++ expression token list to valid, C-accurate JS!
   */
  public compileExprTokens(toks: Token[]): string {
    if (toks.length === 0) return '';

    // 1. Handle C++ `cout << ...` expression (preserving character display for char literals & char vars)
    if (toks[0]?.value === 'cout' && toks[1]?.value === '<<') {
      const parts = this.splitTopLevelOp(toks.slice(2), '<<');
      const compiled = parts.map((p) => {
        if (p.length === 1 && p[0].type === 'char') {
          return JSON.stringify(String.fromCharCode(charLiteralToCode(p[0].value)));
        }
        if (p.length === 1 && p[0].type === 'ident' && this.charVars.has(p[0].value)) {
          return `__toChar(${this.resolveIdent(p[0].value)})`;
        }
        if (
          p.length >= 4 &&
          p[0].type === 'ident' &&
          this.charArrVars.has(p[0].value) &&
          p[1].value === '[' &&
          p[p.length - 1].value === ']'
        ) {
          return `__toChar(${this.compileExprTokens(p)})`;
        }
        if (p[0]?.value === '(' && p[1]?.value === 'char' && p[2]?.value === ')') {
          return `__toChar(${this.compileExprTokens(p)})`;
        }
        return this.compileExprTokens(p);
      });
      return `__cout(${compiled.join(', ')})`;
    }

    // 2. Handle C++ `cin >> ...` expression
    if (toks[0]?.value === 'cin' && toks[1]?.value === '>>') {
      const parts = this.splitTopLevelOp(toks.slice(2), '>>');
      const targets = parts.map((p) => {
        const targetExpr = this.compileExprTokens(p);
        const rawName = p.map((x) => x.value).join('');
        const hint = this.charVars.has(rawName)
          ? 'char'
          : this.floatVars.has(rawName)
          ? 'float'
          : this.charArrVars.has(rawName)
          ? 'string'
          : '';
        return `{ name: ${JSON.stringify(rawName)}, hintType: ${JSON.stringify(hint)}, get: () => (${targetExpr}), set: (__v) => { ${targetExpr} = __v; } }`;
      });
      return `__cin([${targets.join(', ')}], ${this.inConditionExpr})`;
    }

    // 3. Handle `x /= y` (C integer division assignment)
    const divEqIdx = this.findTopLevelOp(toks, '/=');
    if (divEqIdx !== -1) {
      const lhsToks = toks.slice(0, divEqIdx);
      const rhsToks = toks.slice(divEqIdx + 1);
      const lhs = this.compileExprTokens(lhsToks);
      const rhs = this.compileExprTokens(rhsToks);
      const isFloat = this.exprLooksFloat(lhsToks) || this.exprLooksFloat(rhsToks);
      if (isFloat) return `(${lhs} /= (${rhs}))`;
      const isInt32Lhs = lhsToks.length === 1 && lhsToks[0].type === 'ident' && this.int32Vars.has(lhsToks[0].value);
      return isInt32Lhs ? `(${lhs} = (__cdiv(${lhs}, (${rhs}), true) | 0))` : `(${lhs} = __cdiv(${lhs}, (${rhs}), true))`;
    }

    // 4. Handle dereference assignment `*ptr = expr` or `*ptr += expr`
    if (toks[0]?.value === '*' && toks.length >= 3) {
      const assignOps = ['=', '+=', '-=', '*=', '/=', '%='];
      for (const aop of assignOps) {
        const aIdx = this.findTopLevelOp(toks, aop);
        if (aIdx !== -1) {
          const ptrExpr = this.compileExprTokens(toks.slice(1, aIdx));
          const rhsExpr = this.compileExprTokens(toks.slice(aIdx + 1));
          if (aop === '=') {
            return `__setDeref(${ptrExpr}, ${rhsExpr})`;
          }
          const baseOp = aop[0];
          if (baseOp === '/') {
            return `__setDeref(${ptrExpr}, __cdiv(__deref(${ptrExpr}), ${rhsExpr}, true))`;
          }
          return `__setDeref(${ptrExpr}, __deref(${ptrExpr}) ${baseOp} (${rhsExpr}))`;
        }
      }
    }

    // 4b. Handle pointer assignments (`p = a`, `p += k`, `p -= k`) and 32-bit int assignments (`x = x + 1`, `x += k`)
    if (this.findTopLevelOp(toks, ',') === -1) {
      const assignOps = ['=', '+=', '-=', '*=', '%='];
      for (const aop of assignOps) {
        const aIdx = this.findTopLevelOp(toks, aop);
        if (aIdx === 1 && toks[0].type === 'ident') {
          const rawLhs = toks[0].value;
          const resolvedLhs = this.resolveIdent(rawLhs);
          const rhsToks = toks.slice(2);
          if (this.ptrVars.has(rawLhs) && !this.refVars.has(rawLhs)) {
            const rhsJs = this.compileExprTokens(rhsToks);
            if (aop === '=') return `(${resolvedLhs} = __ptrWrap(${rhsJs}))`;
            if (aop === '+=') return `(${resolvedLhs} = __ptrAdd(${resolvedLhs}, ${rhsJs}))`;
            if (aop === '-=') return `(${resolvedLhs} = __ptrSub(${resolvedLhs}, ${rhsJs}))`;
          }
          if (this.int32Vars.has(rawLhs) && !this.refVars.has(rawLhs)) {
            const rhsJs = this.compileExprTokens(rhsToks);
            if (aop === '=') return `(${resolvedLhs} = ((${rhsJs}) | 0))`;
            const baseOp = aop[0];
            return `(${resolvedLhs} = ((${resolvedLhs} ${baseOp} (${rhsJs})) | 0))`;
          }
        }
      }
    }

    // 4c. Handle pointer arithmetic (`p + 1`, `a + i`, `p - 1`, `p2 - p1`) with full C precedence
    if (this.ptrVars.size > 0 || this.arrayVars.size > 0) {
      const ptrArithJs = this.tryCompilePointerArith(toks);
      if (ptrArithJs !== null) return ptrArithJs;
    }

    // 5. Handle C++ Overloaded Binary Operators with full C++ precedence preservation
    if (this.overloadedOps.size > 0) {
      const overloadedJs = this.tryCompileOverloadedBinary(toks);
      if (overloadedJs !== null) return overloadedJs;
    }

    // 6. Standard expression stream compiler (handles `/`, casts, calls, pointers, etc.)
    return this.renderExprStream(toks);
  }

  private isPtrExprTokens(toks: Token[]): boolean {
    if (toks.length === 0) return false;
    // Strip wrapping parentheses
    if (toks[0].value === '(' && this.findMatchingInSlice(toks, 0, '(', ')') === toks.length - 1) {
      return this.isPtrExprTokens(toks.slice(1, -1));
    }
    if (toks.length === 1 && toks[0].type === 'ident') {
      return this.ptrVars.has(toks[0].value) || this.arrayVars.has(toks[0].value);
    }
    // Check if top-level + or - has a pointer/array operand (e.g., `(p + 1) + 2`)
    let depth = 0;
    for (let i = 0; i < toks.length; i++) {
      const v = toks[i].value;
      if (v === '(' || v === '[' || v === '{') depth++;
      else if (v === ')' || v === ']' || v === '}') depth = Math.max(0, depth - 1);
      else if (depth === 0 && (v === '+' || v === '-') && !this.isUnaryContext(toks, i)) {
        const left = toks.slice(0, i);
        const right = toks.slice(i + 1);
        if (v === '+') return this.isPtrExprTokens(left) || this.isPtrExprTokens(right);
        return this.isPtrExprTokens(left) && !this.isPtrExprTokens(right);
      }
    }
    return false;
  }

  private tryCompilePointerArith(toks: Token[]): string | null {
    // Only engage if a top-level binary + or - exists AND no lower-precedence top-level operator exists
    let hasTopAddSub = false;
    let depth = 0;
    const lowerOps = new Set([',', '=', '+=', '-=', '*=', '/=', '%=', '?', '||', '&&', '|', '^', '&', '==', '!=', '<', '>', '<=', '>=', '<<', '>>']);
    for (let i = 0; i < toks.length; i++) {
      const v = toks[i].value;
      if (v === '(' || v === '[' || v === '{') depth++;
      else if (v === ')' || v === ']' || v === '}') depth = Math.max(0, depth - 1);
      else if (depth === 0) {
        if (lowerOps.has(v)) {
          if (v === '&' && this.isUnaryContext(toks, i)) continue;
          if ((v === '<' || v === '>') && this.isTemplateAngleContext(toks, i)) continue;
          return null;
        }
        if ((v === '+' || v === '-') && !this.isUnaryContext(toks, i)) {
          hasTopAddSub = true;
        }
      }
    }
    if (!hasTopAddSub) return null;

    // Find rightmost top-level binary + or - (left-associative)
    let splitIdx = -1;
    depth = 0;
    for (let i = 0; i < toks.length; i++) {
      const v = toks[i].value;
      if (v === '(' || v === '[' || v === '{') depth++;
      else if (v === ')' || v === ']' || v === '}') depth = Math.max(0, depth - 1);
      else if (depth === 0 && (v === '+' || v === '-') && !this.isUnaryContext(toks, i)) {
        splitIdx = i;
      }
    }
    if (splitIdx <= 0 || splitIdx >= toks.length - 1) return null;

    const lhsToks = toks.slice(0, splitIdx);
    const rhsToks = toks.slice(splitIdx + 1);
    const op = toks[splitIdx].value;
    const lhsIsPtr = this.isPtrExprTokens(lhsToks);
    const rhsIsPtr = this.isPtrExprTokens(rhsToks);
    if (!lhsIsPtr && !rhsIsPtr) return null;

    const lhsJs = this.compileExprTokens(lhsToks);
    const rhsJs = this.compileExprTokens(rhsToks);
    if (op === '+') {
      return lhsIsPtr ? `__ptrAdd(${lhsJs}, ${rhsJs})` : `__ptrAdd(${rhsJs}, ${lhsJs})`;
    }
    return `__ptrSub(${lhsJs}, ${rhsJs})`;
  }

  /**
   * Precedence-aware splitter for expressions containing C++ overloaded binary operators
   * (`+`, `-`, `*`, `/`, `==`, `!=`, `<`, `>`, `<=`, `>=`).
   * Preserves exact C++ operator precedence, associativity, unary ops, and char arithmetic.
   */
  private tryCompileOverloadedBinary(toks: Token[]): string | null {
    // Only engage if at least one top-level binary token in `toks` is in `this.overloadedOps`
    let hasOverloadedAtTop = false;
    let depth = 0;
    for (let i = 0; i < toks.length; i++) {
      const v = toks[i].value;
      if (v === '(' || v === '[' || v === '{') depth++;
      else if (v === ')' || v === ']' || v === '}') depth = Math.max(0, depth - 1);
      else if (depth === 0 && this.overloadedOps.has(v)) {
        if ((v === '+' || v === '-' || v === '*') && this.isUnaryContext(toks, i)) continue;
        if ((v === '<' || v === '>') && this.isTemplateAngleContext(toks, i)) continue;
        if (toks[i - 1]?.type === 'char' || toks[i + 1]?.type === 'char') continue;
        hasOverloadedAtTop = true;
        break;
      }
    }
    if (!hasOverloadedAtTop) return null;

    // Helper: find top-level operator from a set (left-to-right or right-to-left)
    const findOp = (ops: Set<string>, rightToLeft: boolean, checkBinary = false): number => {
      let d = 0;
      let found = -1;
      for (let i = 0; i < toks.length; i++) {
        const v = toks[i].value;
        if (v === '(' || v === '[' || v === '{') d++;
        else if (v === ')' || v === ']' || v === '}') d = Math.max(0, d - 1);
        else if (d === 0 && ops.has(v)) {
          if (checkBinary && (v === '+' || v === '-' || v === '*') && this.isUnaryContext(toks, i)) continue;
          if ((v === '<' || v === '>') && this.isTemplateAngleContext(toks, i)) continue;
          if (checkBinary && (toks[i - 1]?.type === 'char' || toks[i + 1]?.type === 'char')) continue;
          found = i;
          if (!rightToLeft) return found;
        }
      }
      return found;
    };

    // Tier 0: Comma operator (e.g. `i = 0, j = n - 1`)
    const commaIdx = findOp(new Set([',']), false);
    if (commaIdx !== -1) {
      const parts = this.splitTopLevelCommas(toks);
      return parts.map((p) => this.compileExprTokens(p)).join(', ');
    }

    // Tier 1: Assignment operators (right-associative, split on leftmost)
    const assignIdx = findOp(new Set(['=', '+=', '-=', '*=', '/=', '%=']), false);
    if (assignIdx > 0) {
      const op = toks[assignIdx].value;
      const lhsToks = toks.slice(0, assignIdx);
      const rhsToks = toks.slice(assignIdx + 1);
      // Let refVars handle their own assignment in renderExprStream
      if (lhsToks.length === 1 && this.refVars.has(lhsToks[0].value)) return null;
      const lhs = this.compileExprTokens(lhsToks);
      const rhs = this.compileExprTokens(rhsToks);
      return `${lhs} ${op} ${rhs}`;
    }

    // Tier 2: Ternary `cond ? a : b`
    const qIdx = findOp(new Set(['?']), false);
    if (qIdx !== -1) {
      let d = 0;
      let qDepth = 0;
      let colonIdx = -1;
      for (let i = qIdx + 1; i < toks.length; i++) {
        const v = toks[i].value;
        if (v === '(' || v === '[' || v === '{') d++;
        else if (v === ')' || v === ']' || v === '}') d = Math.max(0, d - 1);
        else if (d === 0) {
          if (v === '?') qDepth++;
          else if (v === ':') {
            if (qDepth === 0) { colonIdx = i; break; }
            qDepth--;
          }
        }
      }
      if (colonIdx !== -1) {
        const c = this.compileExprTokens(toks.slice(0, qIdx));
        const t = this.compileExprTokens(toks.slice(qIdx + 1, colonIdx));
        const f = this.compileExprTokens(toks.slice(colonIdx + 1));
        return `(${c} ? ${t} : ${f})`;
      }
    }

    // Tier 3..7: Standard left-associative binary tiers from lowest to highest precedence
    const tiers: Array<{ ops: Set<string>; checkBinary?: boolean }> = [
      { ops: new Set(['||']) },
      { ops: new Set(['&&']) },
      { ops: new Set(['==', '!=']), checkBinary: true },
      { ops: new Set(['<', '>', '<=', '>=']), checkBinary: true },
      { ops: new Set(['+', '-']), checkBinary: true },
      { ops: new Set(['*', '/', '%']), checkBinary: true }
    ];

    for (const tier of tiers) {
      const idx = findOp(tier.ops, true, tier.checkBinary);
      if (idx > 0 && idx < toks.length - 1) {
        const op = toks[idx].value;
        const lhsToks = toks.slice(0, idx);
        const rhsToks = toks.slice(idx + 1);
        const lhs = this.compileExprTokens(lhsToks);
        const rhs = this.compileExprTokens(rhsToks);
        if (this.overloadedOps.has(op)) {
          if (op === '/') {
            const isFloat = this.exprLooksFloat(lhsToks) || this.exprLooksFloat(rhsToks);
            return `__opDiv(${lhs}, ${rhs}, ${!isFloat})`;
          }
          const helper = OP_HELPER_MAP[op];
          if (helper) return `${helper}(${lhs}, ${rhs})`;
        }
        if (op === '/') {
          const isFloat = this.exprLooksFloat(lhsToks) || this.exprLooksFloat(rhsToks);
          return isFloat ? `(${lhs} / ${rhs})` : `__cdiv(${lhs}, ${rhs}, true)`;
        }
        return `(${lhs} ${op} ${rhs})`;
      }
    }

    return null;
  }

  private isTemplateAngleContext(toks: Token[], idx: number): boolean {
    const prev = toks[idx - 1]?.value || '';
    if (
      STL_CONTAINERS.has(prev) ||
      prev === 'static_cast' ||
      prev === 'dynamic_cast' ||
      prev === 'const_cast' ||
      prev === 'reinterpret_cast'
    ) {
      return true;
    }
    return false;
  }

  private findTopLevelOp(toks: Token[], op: string): number {
    let depth = 0;
    for (let i = 0; i < toks.length; i++) {
      const v = toks[i].value;
      if (v === '(' || v === '[' || v === '{') depth++;
      else if (v === ')' || v === ']' || v === '}') depth = Math.max(0, depth - 1);
      else if (v === op && depth === 0) return i;
    }
    return -1;
  }

  private splitTopLevelOp(toks: Token[], op: string): Token[][] {
    const parts: Token[][] = [];
    let cur: Token[] = [];
    let depth = 0;
    for (const t of toks) {
      if (t.value === '(' || t.value === '[' || t.value === '{') depth++;
      else if (t.value === ')' || t.value === ']' || t.value === '}') depth = Math.max(0, depth - 1);
      if (t.value === op && depth === 0) {
        parts.push(cur);
        cur = [];
      } else {
        cur.push(t);
      }
    }
    if (cur.length > 0) parts.push(cur);
    return parts;
  }

  private exprLooksFloat(toks: Token[]): boolean {
    for (const t of toks) {
      if (t.type === 'number' && (t.value.includes('.') || t.value.includes('e') || t.value.includes('E'))) {
        return true;
      }
      if (t.type === 'ident') {
        if (t.value === 'float' || t.value === 'double' || this.floatVars.has(t.value)) return true;
        if (['sqrt', 'pow', 'sin', 'cos', 'tan', 'log', 'log10', 'exp', 'fabs', 'atof', 'stod', 'M_PI', 'M_E'].includes(t.value)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Core expression stream compiler with full handling of:
   * - `scanf`, `sscanf`, `getline`, `swap`, `sizeof`, `malloc`, `new`
   * - C casts `(float)x`, `(int)x`, `(struct Node*)malloc(...)`, `static_cast<double>(x)`
   * - Arrow `->` to `.`, char literals & char arithmetic, integer division `/`
   * - Address-of `&x`, dereference `*p`, C++ reference params
   */
  private renderExprStream(toks: Token[]): string {
    // First pass: transform token stream into JS segments
    const out: string[] = [];
    let i = 0;

    while (i < toks.length) {
      const t = toks[i];
      const next = toks[i + 1];

      // 1. Arrow operator `->` => `.` (glue property access when not followed by `(`)
      if (t.value === '->') {
        if (next?.type === 'ident' && toks[i + 2]?.value !== '(') {
          const prevPiece = out.pop() || '';
          out.push(`${prevPiece}.${next.value}`);
          i += 2;
        } else {
          out.push('.');
          i++;
        }
        continue;
      }

      // 1b. Scope resolution `ClassName::member` => `ClassName.member`
      if (t.value === '::') {
        if (next?.type === 'ident' && toks[i + 2]?.value !== '(') {
          const prevPiece = out.pop() || '';
          out.push(`${prevPiece}.${next.value}`);
          i += 2;
        } else {
          out.push('.');
          i++;
        }
        continue;
      }

      // 2. `scanf(...)` or `sscanf(...)`
      if ((t.value === 'scanf' || t.value === 'sscanf') && next?.value === '(') {
        const closeP = this.findMatchingInSlice(toks, i + 1, '(', ')');
        const args = this.splitTopLevelCommas(toks.slice(i + 2, closeP));
        if (t.value === 'scanf' && args.length >= 1) {
          const fmt = this.compileExprTokens(args[0]);
          const targets = args.slice(1).map((arg) => {
            const clean = arg[0]?.value === '&' ? arg.slice(1) : arg;
            const targetExpr = this.compileExprTokens(clean);
            const rawName = clean.map((x) => x.value).join('');
            return `{ name: ${JSON.stringify(rawName)}, get: () => (${targetExpr}), set: (__v) => { ${targetExpr} = __v; } }`;
          });
          out.push(`__scanf(${fmt}, [${targets.join(', ')}], ${this.inConditionExpr})`);
        } else if (t.value === 'sscanf' && args.length >= 2) {
          const src = this.compileExprTokens(args[0]);
          const fmt = this.compileExprTokens(args[1]);
          const targets = args.slice(2).map((arg) => {
            const clean = arg[0]?.value === '&' ? arg.slice(1) : arg;
            const targetExpr = this.compileExprTokens(clean);
            const rawName = clean.map((x) => x.value).join('');
            return `{ name: ${JSON.stringify(rawName)}, get: () => (${targetExpr}), set: (__v) => { ${targetExpr} = __v; } }`;
          });
          out.push(`__sscanf(${src}, ${fmt}, [${targets.join(', ')}])`);
        }
        i = closeP + 1;
        continue;
      }

      // 3. `getline(cin, s)`
      if (t.value === 'getline' && next?.value === '(') {
        const closeP = this.findMatchingInSlice(toks, i + 1, '(', ')');
        const args = this.splitTopLevelCommas(toks.slice(i + 2, closeP));
        if (args.length >= 2) {
          const targetExpr = this.compileExprTokens(args[1]);
          const rawName = args[1].map((x) => x.value).join('');
          out.push(
            `__getline(null, { name: ${JSON.stringify(rawName)}, get: () => (${targetExpr}), set: (__v) => { ${targetExpr} = __v; } }, ${this.inConditionExpr})`
          );
          i = closeP + 1;
          continue;
        }
      }

      // 3b. `getchar()`, `gets(s)`, `fgets(s, n, stdin)` with condition EOF flag
      if ((t.value === 'getchar' || t.value === 'gets' || t.value === 'fgets') && next?.value === '(' && this.inConditionExpr) {
        const closeP = this.findMatchingInSlice(toks, i + 1, '(', ')');
        const args = this.splitTopLevelCommas(toks.slice(i + 2, closeP)).map((g) => this.compileExprTokens(g));
        if (t.value === 'getchar') {
          out.push('getchar(true)');
        } else if (t.value === 'gets') {
          out.push(`gets(${args[0] || 'null'}, true)`);
        } else {
          out.push(`fgets(${args[0] || 'null'}, ${args[1] || '256'}, ${args[2] || 'stdin'}, true)`);
        }
        i = closeP + 1;
        continue;
      }

      // 4. Built-in C++ `swap(a, b)` (only when user hasn't defined custom swap() and args aren't &ptr)
      if (t.value === 'swap' && next?.value === '(' && !this.functions.has('swap')) {
        const closeP = this.findMatchingInSlice(toks, i + 1, '(', ')');
        const args = this.splitTopLevelCommas(toks.slice(i + 2, closeP));
        if (args.length === 2 && args[0][0]?.value !== '&' && args[1][0]?.value !== '&') {
          const a = this.compileExprTokens(args[0]);
          const b = this.compileExprTokens(args[1]);
          out.push(`swap(__ref(() => (${a}), __v => (${a} = __v)), __ref(() => (${b}), __v => (${b} = __v)))`);
          i = closeP + 1;
          continue;
        }
      }

      // 5. `sizeof(...)`
      if (t.value === 'sizeof' && next?.value === '(') {
        const closeP = this.findMatchingInSlice(toks, i + 1, '(', ')');
        const inner = toks.slice(i + 2, closeP);
        const looksLikeType = inner.length > 0 && this.isTypeKeyword(inner[0].value);
        if (looksLikeType) {
          const typeStr = inner.map((x) => x.value).join(' ');
          out.push(`__sizeof(${JSON.stringify(typeStr)})`);
        } else {
          out.push(`__sizeof(${this.compileExprTokens(inner)})`);
        }
        i = closeP + 1;
        continue;
      }

      // 6. C++ `new Type(...)` or `new Type[n]` (only when `new` is NOT a declared C variable!)
      if (t.value === 'new' && !this.renamedReservedVars.has('new') && next?.type === 'ident' && this.isTypeKeyword(next.value)) {
        const typeName = next.value;
        const afterType = toks[i + 2];
        if (afterType?.value === '[') {
          const closeB = this.findMatchingInSlice(toks, i + 2, '[', ']');
          const sizeExpr = this.compileExprTokens(toks.slice(i + 3, closeB));
          if (typeName === 'char') {
            out.push(`__cstr(${sizeExpr})`);
          } else if (this.structs.has(typeName)) {
            out.push(`Array.from({ length: Number(${sizeExpr}) || 0 }, () => new ${typeName}())`);
          } else {
            out.push(`new Array(Number(${sizeExpr}) || 0).fill(0)`);
          }
          i = closeB + 1;
          continue;
        } else if (afterType?.value === '(') {
          const closeP = this.findMatchingInSlice(toks, i + 2, '(', ')');
          const args = this.splitTopLevelCommas(toks.slice(i + 3, closeP)).map((g) => this.compileExprTokens(g));
          if (this.structs.has(typeName)) {
            out.push(`new ${typeName}(${args.join(', ')})`);
          } else {
            out.push(`(${args[0] || '0'})`);
          }
          i = closeP + 1;
          continue;
        } else {
          if (this.structs.has(typeName)) {
            out.push(`new ${typeName}()`);
          } else {
            out.push(`0`);
          }
          i += 2;
          continue;
        }
      }

      // 7. C++ `static_cast<Type>(expr)` / `reinterpret_cast` / `const_cast`
      if ((t.value === 'static_cast' || t.value === 'dynamic_cast' || t.value === 'const_cast' || t.value === 'reinterpret_cast') && next?.value === '<') {
        let j = i + 2;
        let d = 1;
        const typeToks: Token[] = [];
        while (j < toks.length && d > 0) {
          if (toks[j].value === '<') d++;
          else if (toks[j].value === '>') { d--; if (d === 0) break; }
          typeToks.push(toks[j]);
          j++;
        }
        if (toks[j + 1]?.value === '(') {
          const closeP = this.findMatchingInSlice(toks, j + 1, '(', ')');
          const inner = this.compileExprTokens(toks.slice(j + 2, closeP));
          out.push(this.wrapCast(typeToks, inner));
          i = closeP + 1;
          continue;
        }
      }

      // 8. C-style cast `(int)expr`, `(float)x`, `(double)(a + b)`, `(struct Node*)malloc(...)`
      if (t.value === '(') {
        const closeP = this.findMatchingInSlice(toks, i, '(', ')');
        const inside = toks.slice(i + 1, closeP);
        if (this.isTypeCastSpec(inside) && closeP + 1 < toks.length) {
          const afterCast = toks[closeP + 1];
          // Ensure what follows can be a cast operand (not `;`, `)`, `,`, binary op)
          if (
            afterCast.type === 'ident' ||
            afterCast.type === 'number' ||
            afterCast.type === 'char' ||
            afterCast.value === '(' ||
            afterCast.value === '*' ||
            afterCast.value === '-' ||
            afterCast.value === '!'
          ) {
            const { operandToks, endIdx } = this.extractUnaryOperand(toks, closeP + 1);
            const operandJs = this.compileExprTokens(operandToks);
            out.push(this.wrapCast(inside, operandJs));
            i = endIdx;
            continue;
          }
        }
        // Regular parenthesized expression
        out.push(`(${this.compileExprTokens(inside)})`);
        i = closeP + 1;
        continue;
      }

      // 9. STL temporary constructor inside expression, e.g. `vector<int>(m, 0)`
      if (STL_CONTAINERS.has(t.value) && next?.value === '<') {
        let j = i + 2;
        let d = 1;
        while (j < toks.length && d > 0) {
          if (toks[j].value === '<') d++;
          else if (toks[j].value === '>') d--;
          else if (toks[j].value === '>>') d -= 2;
          j++;
        }
        if (toks[j]?.value === '(') {
          const closeP = this.findMatchingInSlice(toks, j, '(', ')');
          const args = this.splitTopLevelCommas(toks.slice(j + 1, closeP)).map((g) => this.compileExprTokens(g));
          out.push(this.stlConstructorExpr(t.value, args.join(', ')));
          i = closeP + 1;
          continue;
        }
      }

      // 10. Function call, method call, or temporary class/struct construction `Account(...)`
      if (t.type === 'ident' && next?.value === '(' && !CONTROL_KEYWORDS.has(t.value)) {
        const closeP = this.findMatchingInSlice(toks, i + 1, '(', ')');
        const argGroups = this.splitTopLevelCommas(toks.slice(i + 2, closeP));
        const isMemberCall = out.length >= 1 && out[out.length - 1] === '.';
        const isStructCtor = !isMemberCall && this.structs.has(t.value);
        const sig = !isMemberCall ? this.functions.get(t.value) : undefined;
        const compiledArgs = argGroups.map((arg, idx) => {
          const pInfo = sig?.params[idx];
          if (pInfo?.mode === 'ref') {
            const expr = this.compileExprTokens(arg);
            return `__ref(() => (${expr}), __v => (${expr} = __v))`;
          }
          // Handle `&var` passed to pointer param or initgraph
          if (arg[0]?.value === '&' && arg.length >= 2) {
            const innerArg = arg.slice(1);
            if (innerArg.length === 1 && innerArg[0].type === 'ident' && this.structInstanceVars.has(innerArg[0].value)) {
              return innerArg[0].value;
            }
            const target = this.compileExprTokens(innerArg);
            return `__ref(() => (${target}), __v => (${target} = __v))`;
          }
          return this.compileExprTokens(arg);
        });
        const callJs = isStructCtor
          ? `new ${t.value}(${compiledArgs.join(', ')})`
          : `${t.value}(${compiledArgs.join(', ')})`;
        if (isMemberCall && out.length >= 2) {
          out.pop(); // remove '.'
          const recv = out.pop()!;
          if (t.value === 'length' && compiledArgs.length === 0) {
            out.push(`__mLen(${recv})`);
          } else if (t.value === 'size' && compiledArgs.length === 0) {
            out.push(`__mSize(${recv})`);
          } else if (t.value === 'empty' && compiledArgs.length === 0) {
            out.push(`__mEmpty(${recv})`);
          } else if (t.value === 'find' && compiledArgs.length >= 1) {
            out.push(`__mFind(${recv}, ${compiledArgs.join(', ')})`);
          } else if (t.value === 'c_str' && compiledArgs.length === 0) {
            out.push(`__mCStr(${recv})`);
          } else {
            out.push(`${recv}.${callJs}`);
          }
        } else {
          out.push(callJs);
        }
        i = closeP + 1;
        continue;
      }

      // 11. Unary address-of `&x` (when not bitwise AND)
      if (t.value === '&' && this.isUnaryContext(toks, i)) {
        const { operandToks, endIdx } = this.extractUnaryOperand(toks, i + 1);
        // Struct/Class objects in JS are already heap references: `&sav` -> `sav`
        if (operandToks.length === 1 && operandToks[0].type === 'ident' && this.structInstanceVars.has(operandToks[0].value)) {
          out.push(operandToks[0].value);
        } else {
          const target = this.compileExprTokens(operandToks);
          out.push(`__ref(() => (${target}), __v => (${target} = __v))`);
        }
        i = endIdx;
        continue;
      }

      // 12. Unary dereference `*p` (when not multiplication)
      if (t.value === '*' && this.isUnaryContext(toks, i)) {
        const { operandToks, endIdx } = this.extractUnaryOperand(toks, i + 1);
        const ptr = this.compileExprTokens(operandToks);
        out.push(`__deref(${ptr})`);
        i = endIdx;
        continue;
      }

      // 13. C++ reference variable read/write inside function body
      if (t.type === 'ident' && this.refVars.has(t.value)) {
        // Check if followed by assignment `r = expr`
        const afterTok = toks[i + 1];
        if (afterTok && ['=', '+=', '-=', '*=', '/=', '%='].includes(afterTok.value)) {
          // Handled naturally if we rewrite `r = ...`
          const rhsToks = toks.slice(i + 2);
          const rhs = this.compileExprTokens(rhsToks);
          if (afterTok.value === '=') {
            out.push(`${t.value}.set(${rhs})`);
          } else {
            const op = afterTok.value[0];
            out.push(`${t.value}.set(${t.value}.get() ${op} (${rhs}))`);
          }
          break;
        }
        if (afterTok?.value === '++') {
          out.push(`((() => { const __o = ${t.value}.get(); ${t.value}.set(__o + 1); return __o; })())`);
          i += 2;
          continue;
        }
        if (afterTok?.value === '--') {
          out.push(`((() => { const __o = ${t.value}.get(); ${t.value}.set(__o - 1); return __o; })())`);
          i += 2;
          continue;
        }
        out.push(`${t.value}.get()`);
        i++;
        continue;
      }

      // 13b. Prefix `++p`/`--p` on pointer vars & `++x`/`--x` on int32 vars
      if ((t.value === '++' || t.value === '--') && next?.type === 'ident') {
        const rawName = next.value;
        const resolved = this.resolveIdent(rawName);
        if (this.ptrVars.has(rawName) && !this.refVars.has(rawName)) {
          out.push(t.value === '++' ? `__ptrInc(${resolved}, false)` : `__ptrDec(${resolved}, false)`);
          i += 2;
          continue;
        }
        if (this.int32Vars.has(rawName) && !this.refVars.has(rawName)) {
          out.push(t.value === '++' ? `(${resolved} = (${resolved} + 1) | 0)` : `(${resolved} = (${resolved} - 1) | 0)`);
          i += 2;
          continue;
        }
      }

      // 13c. Postfix `p++`/`p--` on pointer vars & `x++`/`x--` on int32 vars
      if (t.type === 'ident' && (next?.value === '++' || next?.value === '--') && out[out.length - 1] !== '.') {
        const rawName = t.value;
        const resolved = this.resolveIdent(rawName);
        if (this.ptrVars.has(rawName) && !this.refVars.has(rawName)) {
          out.push(next.value === '++' ? `__ptrInc(${resolved}, true)` : `__ptrDec(${resolved}, true)`);
          i += 2;
          continue;
        }
        if (this.int32Vars.has(rawName) && !this.refVars.has(rawName)) {
          out.push(
            next.value === '++'
              ? `(${resolved} = (${resolved} + 1) | 0, (${resolved} - 1) | 0)`
              : `(${resolved} = (${resolved} - 1) | 0, (${resolved} + 1) | 0)`
          );
          i += 2;
          continue;
        }
      }

      // 14. Character literal -> always numeric ASCII code (C/C++ char is an integer type!)
      if (t.type === 'char') {
        out.push(String(charLiteralToCode(t.value)));
        i++;
        continue;
      }

      // 15. Integer division `/` between two operands when neither looks float
      if (t.value === '/' && out.length > 0 && i + 1 < toks.length) {
        const { operandToks: rhsToks, endIdx } = this.extractUnaryOperand(toks, i + 1);
        const lhsJs = out.pop()!;
        const rhsJs = this.compileExprTokens(rhsToks);
        const lhsLooksFloat =
          /\d+\.\d+/.test(lhsJs) ||
          lhsJs.startsWith('Number(') ||
          Array.from(this.floatVars).some((fv) => new RegExp(`\\b${fv}\\b`).test(lhsJs));
        const rhsLooksFloat = this.exprLooksFloat(rhsToks);
        if (lhsLooksFloat || rhsLooksFloat) {
          out.push(`(${lhsJs} / ${rhsJs})`);
        } else {
          out.push(`__cdiv(${lhsJs}, ${rhsJs}, true)`);
        }
        i = endIdx;
        continue;
      }

      // 15b. Integer modulo `%` with zero-divisor check
      if (t.value === '%' && out.length > 0 && i + 1 < toks.length) {
        const { operandToks: rhsToks, endIdx } = this.extractUnaryOperand(toks, i + 1);
        const lhsJs = out.pop()!;
        const rhsJs = this.compileExprTokens(rhsToks);
        out.push(`__cmod(${lhsJs}, ${rhsJs})`);
        i = endIdx;
        continue;
      }

      // 16. Bracket index `[expr]`
      if (t.value === '[') {
        const closeB = this.findMatchingInSlice(toks, i, '[', ']');
        const inner = this.compileExprTokens(toks.slice(i + 1, closeB));
        const prevPiece = out.pop() || '';
        out.push(`${prevPiece}[${inner}]`);
        i = closeB + 1;
        continue;
      }

      // 17. Dot property access `.field` — glue to previous operand when not a method call so `/` and step 10 work seamlessly
      if (t.value === '.' && next?.type === 'ident') {
        if (toks[i + 2]?.value !== '(') {
          const prevPiece = out.pop() || '';
          out.push(`${prevPiece}.${next.value}`);
          i += 2;
        } else {
          out.push('.');
          i++;
        }
        continue;
      }

      // Default token passthrough (resolving hoisted statics & escaped C reserved identifiers)
      if (t.type === 'ident' && out[out.length - 1] !== '.') {
        out.push(this.resolveIdent(t.value));
      } else {
        out.push(t.value);
      }
      i++;
    }

    return out.join(' ');
  }

  private isUnaryContext(toks: Token[], idx: number): boolean {
    if (idx === 0) return true;
    const prev = toks[idx - 1];
    if (!prev) return true;
    if (prev.type === 'op' && prev.value !== '++' && prev.value !== '--') return true;
    if (prev.type === 'punct' && ['(', '[', '{', ',', ';', ':', '?'].includes(prev.value)) return true;
    if (prev.type === 'ident' && ['return', 'case', 'throw'].includes(prev.value)) return true;
    return false;
  }

  private isTypeCastSpec(toks: Token[]): boolean {
    if (toks.length === 0) return false;
    for (const t of toks) {
      if (t.value === '*' || t.value === '&') continue;
      if (!this.isTypeKeyword(t.value)) return false;
    }
    return true;
  }

  private wrapCast(typeToks: Token[], operandJs: string): string {
    const joined = typeToks.map((t) => t.value).join(' ');
    if (joined.includes('*')) {
      // Pointer cast like `(struct Node*)malloc(...)` or `(int*)calloc(...)` -> pass through!
      return `(${operandJs})`;
    }
    if (joined.includes('float') || joined.includes('double')) {
      return `Number(${operandJs})`;
    }
    if (joined.includes('char')) {
      return `((__charCode(${operandJs}) << 24) >> 24)`;
    }
    if (joined.includes('bool')) {
      return `Boolean(${operandJs})`;
    }
    if (joined.includes('int') || joined.includes('long') || joined.includes('short') || joined.includes('unsigned') || joined.includes('size_t')) {
      return `Math.trunc(__charCode(${operandJs}))`;
    }
    return `(${operandJs})`;
  }

  private extractUnaryOperand(toks: Token[], startIdx: number): { operandToks: Token[]; endIdx: number } {
    let i = startIdx;
    // Leading unary prefix ops
    while (i < toks.length && ['+', '-', '!', '~', '*', '&', '++', '--'].includes(toks[i].value)) {
      i++;
    }

    if (i >= toks.length) return { operandToks: toks.slice(startIdx), endIdx: toks.length };

    if (toks[i].value === '(') {
      const closeP = this.findMatchingInSlice(toks, i, '(', ')');
      i = closeP + 1;
    } else {
      i++;
    }

    // Trailing postfix chains: `a[i]`, `a.b`, `a->b`, `fn(x)`, `a++`
    while (i < toks.length) {
      const v = toks[i].value;
      if (v === '(') {
        i = this.findMatchingInSlice(toks, i, '(', ')') + 1;
      } else if (v === '[') {
        i = this.findMatchingInSlice(toks, i, '[', ']') + 1;
      } else if ((v === '.' || v === '->') && toks[i + 1]?.type === 'ident') {
        i += 2;
      } else if (v === '++' || v === '--') {
        i++;
      } else {
        break;
      }
    }

    return { operandToks: toks.slice(startIdx, i), endIdx: i };
  }
}
