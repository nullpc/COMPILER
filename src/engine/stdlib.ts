/**
 * CForge Advanced C & C++ Standard Library + Virtual Runtime
 * Provides:
 * - Full printf / sprintf / snprintf formatting engine
 * - Tokenized & line-based StdinReader (scanf, sscanf, cin, getline, fgets, gets, getchar)
 * - Mutable null-terminated C-Strings (CCharArray Proxy) so str[i] != '\0' and str[i] = 'X' work natively
 * - Pointer & Reference cells (__ref, __arrPtr, malloc, calloc, realloc, free)
 * - C standard headers: stdio.h, conio.h, string.h, math.h, ctype.h, stdlib.h, time.h, limits.h, dos.h
 * - Full Borland BGI graphics.h (20+ primitives)
 * - C++ STL containers & algorithms: vector, stack, queue, priority_queue, map, set, pair, sort, reverse, max, min, swap
 */

import { ExecutionLog, GraphicsCommand } from '../types/compiler';

export const BGI_COLORS: Record<number, string> = {
  0: '#000000',
  1: '#0000AA',
  2: '#00AA00',
  3: '#00AAAA',
  4: '#AA0000',
  5: '#AA00AA',
  6: '#AA5500',
  7: '#AAAAAA',
  8: '#555555',
  9: '#5555FF',
  10: '#55FF55',
  11: '#55FFFF',
  12: '#FF5555',
  13: '#FF55FF',
  14: '#FFFF55',
  15: '#FFFFFF'
};

/**
 * Mutable null-terminated C character array (char s[N]).
 * - Reading s[i] returns single-char string ('A') for characters, or 0 for null terminator '\0'
 *   so `while (s[i])`, `while (s[i] != '\0')`, and `while (s[i] != 0)` all terminate cleanly!
 * - Writing s[i] = 'X' or s[i] = 65 or s[i] = 0 mutates the buffer in-place.
 * - Converting to string (printf "%s", cout, strlen, strcpy, etc.) stops cleanly at first 0.
 */
export function createCCharArray(size: number, initial?: string | number[]): any {
  const cap = Math.max(1, Math.min(Number(size) || 256, 100000));
  const buf: number[] = new Array(cap).fill(0);

  const loadFromString = (str: string) => {
    const s = String(str ?? '');
    const limit = Math.min(s.length, cap - 1);
    for (let i = 0; i < limit; i++) {
      buf[i] = s.charCodeAt(i) & 0xff;
    }
    buf[limit] = 0;
    for (let i = limit + 1; i < cap; i++) buf[i] = 0;
  };

  if (typeof initial === 'string') {
    loadFromString(initial);
  } else if (Array.isArray(initial)) {
    for (let i = 0; i < Math.min(initial.length, cap); i++) {
      const v: any = initial[i];
      if (v === 0 || v === '\0' || v === '' || v === null || v === undefined) {
        buf[i] = 0;
      } else if (typeof v === 'number') {
        buf[i] = v & 0xff;
      } else {
        buf[i] = String(v).charCodeAt(0) & 0xff;
      }
    }
  }

  const toJSString = (): string => {
    let out = '';
    for (let i = 0; i < buf.length; i++) {
      const c = buf[i];
      if (c === 0 || c === undefined || c === null) break;
      out += String.fromCharCode(c);
    }
    return out;
  };

  const target: any = {
    __isCCharArray: true,
    __buf: buf,
    __capacity: cap,
    __setString: loadFromString,
    __toString: toJSString,
    toString: toJSString,
    valueOf: toJSString,
    [Symbol.toPrimitive]() {
      return toJSString();
    },
    // C++ std::string compatibility methods
    size() {
      return toJSString().length;
    },
    empty() {
      return toJSString().length === 0;
    },
    c_str() {
      return toJSString();
    },
    substr(pos: number, len?: number) {
      const s = toJSString();
      return len === undefined ? s.slice(pos) : s.slice(pos, pos + len);
    },
    find(needle: string, pos = 0) {
      const idx = toJSString().indexOf(String(needle), pos);
      return idx === -1 ? -1 : idx;
    },
    push_back(ch: string | number) {
      const cur = toJSString();
      const c = typeof ch === 'number' ? String.fromCharCode(ch & 0xff) : String(ch)[0] || '';
      loadFromString(cur + c);
    },
    append(str: any) {
      loadFromString(toJSString() + cstrToString(str));
      return proxy;
    },
    clear() {
      buf.fill(0);
    }
  };

  const proxy = new Proxy(target, {
    get(obj, prop) {
      if (prop === 'length') {
        return toJSString().length;
      }
      if (typeof prop === 'string' && /^\d+$/.test(prop)) {
        const idx = Number(prop);
        if (idx < 0 || idx >= buf.length) return 0;
        return buf[idx] ?? 0;
      }
      return obj[prop as any];
    },
    set(obj, prop, value) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) {
        const idx = Number(prop);
        if (idx >= 0) {
          if (idx >= buf.length && idx < 100000) {
            while (buf.length <= idx) buf.push(0);
          }
          if (value === 0 || value === '\0' || value === '' || value === null || value === undefined) {
            buf[idx] = 0;
          } else if (typeof value === 'number') {
            buf[idx] = value & 0xff;
          } else {
            buf[idx] = String(value).charCodeAt(0) & 0xff;
          }
        }
        return true;
      }
      obj[prop as any] = value;
      return true;
    }
  });

  return proxy;
}

export function cstrToString(val: any): string {
  if (val === null || val === undefined) return '';
  if (val.__isCCharArray) return val.__toString();
  if (val.__isPtr && val.__arr && val.__arr.__isCCharArray) {
    return val.__arr.__toString().slice(val.__offset || 0);
  }
  if (Array.isArray(val)) {
    let s = '';
    for (const c of val) {
      if (c === 0 || c === '\0' || c === undefined) break;
      s += typeof c === 'number' ? String.fromCharCode(c) : String(c);
    }
    return s;
  }
  return String(val);
}

/**
 * Scalar reference pointer wrapper (`&x` -> `__ref(() => x, v => { x = v; })`)
 * Supports `*p` via `p.$val` and `p[0]`.
 */
export interface CPointer {
  __isPtr: true;
  get(): any;
  set(v: any): any;
  offset?(delta: number): CPointer;
}

export function createRef(getter: () => any, setter: (v: any) => any): any {
  const ptr: any = {
    __isPtr: true,
    get: getter,
    set: setter
  };
  return new Proxy(ptr, {
    get(target, prop) {
      if (prop === '__isPtr' || prop === 'get' || prop === 'set') return target[prop];
      if (prop === '0') return getter();
      if (prop === 'valueOf' || prop === Symbol.toPrimitive) return () => getter();
      const current = getter();
      if (current && typeof current === 'object') {
        const val = current[prop];
        return typeof val === 'function' ? val.bind(current) : val;
      }
      return undefined;
    },
    set(_target, prop, value) {
      if (prop === '0') {
        setter(value);
        return true;
      }
      const current = getter();
      if (current && typeof current === 'object') {
        current[prop] = value;
        return true;
      }
      return false;
    }
  });
}

export function createArrPtr(arr: any, baseOffset = 0): any {
  let off = baseOffset;
  const ptr: any = {
    __isPtr: true,
    __arr: arr,
    __offset: off,
    get: () => arr[off],
    set: (v: any) => {
      arr[off] = v;
      return v;
    },
    add: (d: number) => createArrPtr(arr, off + d),
    inc: () => {
      off++;
      ptr.__offset = off;
      return ptr;
    },
    dec: () => {
      off--;
      ptr.__offset = off;
      return ptr;
    },
    valueOf: () => off
  };
  return new Proxy(ptr, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'string' && /^-?\d+$/.test(prop)) {
        return arr[off + Number(prop)];
      }
      if (prop === 'toString') {
        return () => (arr.__isCCharArray ? arr.__toString().slice(off) : String(arr));
      }
      return arr[prop];
    },
    set(target, prop, value) {
      if (prop === '__offset') {
        off = value;
        target.__offset = value;
        return true;
      }
      if (typeof prop === 'string' && /^-?\d+$/.test(prop)) {
        arr[off + Number(prop)] = value;
        return true;
      }
      arr[prop] = value;
      return true;
    }
  });
}

/**
 * C++ STL Vector implementation with Proxy so `v[i]` works just like C++!
 */
export function createCVector<T = any>(sizeOrInit?: number | T[], fillVal?: T): any {
  const data: T[] = Array.isArray(sizeOrInit)
    ? [...sizeOrInit]
    : typeof sizeOrInit === 'number'
    ? new Array(Math.max(0, Math.floor(sizeOrInit))).fill(fillVal !== undefined ? fillVal : (0 as any))
    : [];

  const api: any = {
    __isVector: true,
    __data: data,
    push_back(v: T) {
      data.push(v);
    },
    emplace_back(v: T) {
      data.push(v);
    },
    pop_back() {
      data.pop();
    },
    size() {
      return data.length;
    },
    empty() {
      return data.length === 0;
    },
    clear() {
      data.length = 0;
    },
    front() {
      return data[0];
    },
    back() {
      return data[data.length - 1];
    },
    at(i: number) {
      return data[i];
    },
    resize(n: number, val: any = 0) {
      const target = Math.max(0, Math.floor(n));
      while (data.length < target) data.push(val);
      if (data.length > target) data.length = target;
    },
    assign(n: number, val: any = 0) {
      data.length = 0;
      for (let i = 0; i < n; i++) data.push(val);
    },
    begin() {
      return { __iter: data, __idx: 0 };
    },
    end() {
      return { __iter: data, __idx: data.length };
    },
    [Symbol.iterator]() {
      return data[Symbol.iterator]();
    }
  };

  return new Proxy(api, {
    get(target, prop) {
      if (prop === 'length') return data.length;
      if (typeof prop === 'string' && /^\d+$/.test(prop)) {
        return data[Number(prop)];
      }
      return target[prop as any];
    },
    set(target, prop, value) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) {
        data[Number(prop)] = value;
        return true;
      }
      target[prop as any] = value;
      return true;
    }
  });
}

export function createCStack<T = any>() {
  const data: T[] = [];
  return {
    push(v: T) {
      data.push(v);
    },
    emplace(v: T) {
      data.push(v);
    },
    pop() {
      data.pop();
    },
    top() {
      return data[data.length - 1];
    },
    size() {
      return data.length;
    },
    empty() {
      return data.length === 0;
    }
  };
}

export function createCQueue<T = any>() {
  const data: T[] = [];
  return {
    push(v: T) {
      data.push(v);
    },
    emplace(v: T) {
      data.push(v);
    },
    pop() {
      data.shift();
    },
    front() {
      return data[0];
    },
    back() {
      return data[data.length - 1];
    },
    size() {
      return data.length;
    },
    empty() {
      return data.length === 0;
    }
  };
}

export function createCPriorityQueue<T = number>() {
  const data: T[] = [];
  return {
    push(v: T) {
      data.push(v);
      data.sort((a: any, b: any) => (a < b ? 1 : a > b ? -1 : 0));
    },
    pop() {
      data.shift();
    },
    top() {
      return data[0];
    },
    size() {
      return data.length;
    },
    empty() {
      return data.length === 0;
    }
  };
}

export function createCMap() {
  const store = new Map<any, any>();
  const api: any = {
    __map: store,
    size() {
      return store.size;
    },
    empty() {
      return store.size === 0;
    },
    clear() {
      store.clear();
    },
    count(k: any) {
      return store.has(k) ? 1 : 0;
    },
    erase(k: any) {
      store.delete(k);
    },
    [Symbol.iterator]() {
      return Array.from(store.entries())
        .map(([first, second]) => ({ first, second }))
        [Symbol.iterator]();
    }
  };
  return new Proxy(api, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol') return target[prop];
      const key = /^-?\d+(\.\d+)?$/.test(String(prop)) ? Number(prop) : prop;
      return store.has(key) ? store.get(key) : 0;
    },
    set(target, prop, value) {
      const key = /^-?\d+(\.\d+)?$/.test(String(prop)) ? Number(prop) : prop;
      store.set(key, value);
      return true;
    }
  });
}

export function createCSet() {
  const store = new Set<any>();
  return {
    insert(v: any) {
      store.add(v);
    },
    erase(v: any) {
      store.delete(v);
    },
    count(v: any) {
      return store.has(v) ? 1 : 0;
    },
    size() {
      return store.size;
    },
    empty() {
      return store.size === 0;
    },
    clear() {
      store.clear();
    },
    [Symbol.iterator]() {
      return Array.from(store)
        .sort((a: any, b: any) => (a < b ? -1 : a > b ? 1 : 0))
        [Symbol.iterator]();
    }
  };
}

/**
 * Full C printf formatter supporting flags (-, +, 0, space), width, precision,
 * length modifiers (h, hh, l, ll, z), and all standard conversion specifiers.
 */
export function formatPrintf(fmt: string, args: any[]): string {
  const unescaped = String(fmt)
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\r/g, '\r')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');

  let argIdx = 0;
  let out = '';
  let i = 0;

  while (i < unescaped.length) {
    if (unescaped[i] !== '%') {
      out += unescaped[i++];
      continue;
    }

    if (unescaped[i + 1] === '%') {
      out += '%';
      i += 2;
      continue;
    }

    const match = unescaped
      .slice(i)
      .match(/^%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+))?(?:hh|ll|[hlLzjt])?([diuoxXfFeEgGcspn])/);

    if (!match) {
      out += unescaped[i++];
      continue;
    }

    const [full, flags, widthRaw, precRaw, spec] = match;
    i += full.length;

    let width = 0;
    if (widthRaw === '*') {
      width = Number(args[argIdx++]) || 0;
    } else if (widthRaw) {
      width = parseInt(widthRaw, 10);
    }

    let prec: number | null = null;
    if (precRaw === '*') {
      prec = Number(args[argIdx++]) || 0;
    } else if (precRaw !== undefined) {
      prec = parseInt(precRaw, 10);
    }

    const rawVal = args[argIdx++];
    const leftAlign = flags.includes('-');
    const zeroPad = flags.includes('0') && !leftAlign;
    const forceSign = flags.includes('+');
    const spaceSign = flags.includes(' ');

    let formatted = '';

    const toNum = (v: any): number => {
      if (typeof v === 'number') return v;
      if (typeof v === 'boolean') return v ? 1 : 0;
      if (typeof v === 'string' && v.length === 1) return v.charCodeAt(0);
      return Number(v) || 0;
    };

    switch (spec) {
      case 'd':
      case 'i': {
        const n = Math.trunc(toNum(rawVal));
        const sign = n < 0 ? '-' : forceSign ? '+' : spaceSign ? ' ' : '';
        let digits = String(Math.abs(n));
        if (prec !== null && digits.length < prec) {
          digits = digits.padStart(prec, '0');
        }
        if (zeroPad && width > sign.length + digits.length) {
          digits = digits.padStart(width - sign.length, '0');
        }
        formatted = sign + digits;
        break;
      }
      case 'u': {
        const n = Math.trunc(toNum(rawVal)) >>> 0;
        let digits = String(n);
        if (prec !== null && digits.length < prec) digits = digits.padStart(prec, '0');
        if (zeroPad && width > digits.length) digits = digits.padStart(width, '0');
        formatted = digits;
        break;
      }
      case 'x':
      case 'X': {
        const n = Math.trunc(toNum(rawVal)) >>> 0;
        let hex = n.toString(16);
        if (spec === 'X') hex = hex.toUpperCase();
        if (zeroPad && width > hex.length) hex = hex.padStart(width, '0');
        formatted = (flags.includes('#') && n !== 0 ? (spec === 'X' ? '0X' : '0x') : '') + hex;
        break;
      }
      case 'o': {
        const n = Math.trunc(toNum(rawVal)) >>> 0;
        let oct = n.toString(8);
        if (zeroPad && width > oct.length) oct = oct.padStart(width, '0');
        formatted = oct;
        break;
      }
      case 'f':
      case 'F': {
        const n = Number(rawVal);
        const safe = Number.isFinite(n) ? n : 0;
        const p = prec !== null ? prec : 6;
        const sign = safe < 0 ? '-' : forceSign ? '+' : spaceSign ? ' ' : '';
        let body = Math.abs(safe).toFixed(p);
        if (zeroPad && width > sign.length + body.length) {
          body = body.padStart(width - sign.length, '0');
        }
        formatted = sign + body;
        break;
      }
      case 'e':
      case 'E': {
        const n = Number(rawVal) || 0;
        const p = prec !== null ? prec : 6;
        formatted = n.toExponential(p);
        if (spec === 'E') formatted = formatted.toUpperCase();
        break;
      }
      case 'g':
      case 'G': {
        const n = Number(rawVal) || 0;
        const p = prec !== null ? Math.max(1, prec) : 6;
        formatted = Number(n.toPrecision(p)).toString();
        if (spec === 'G') formatted = formatted.toUpperCase();
        break;
      }
      case 'c': {
        if (typeof rawVal === 'number') {
          formatted = rawVal === 0 ? '' : String.fromCharCode(rawVal);
        } else {
          const s = cstrToString(rawVal);
          formatted = s.length > 0 ? s[0] : '';
        }
        break;
      }
      case 's': {
        let s = cstrToString(rawVal);
        if (prec !== null) s = s.slice(0, prec);
        formatted = s;
        break;
      }
      case 'p': {
        formatted = rawVal === null || rawVal === undefined ? '0x0' : '0x7ffd' + Math.abs(hashCode(String(rawVal))).toString(16).slice(0, 8);
        break;
      }
      default:
        formatted = String(rawVal ?? '');
    }

    if (width > formatted.length) {
      const pad = ' '.repeat(width - formatted.length);
      formatted = leftAlign ? formatted + pad : pad + formatted;
    }

    out += formatted;
  }

  return out;
}

function hashCode(s: string): number {
  let h = 0x123456;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return h;
}

/**
 * StdinReader: Supports both token-based (`scanf`, `cin`) and line-based (`fgets`, `gets`, `getline`)
 * input with proper cursor tracking across space/newline-separated bulk inputs.
 */
export class StdinReader {
  private rawText: string;
  private cursor = 0;
  private echoFn: (text: string) => void;
  public pendingPrompt?: string;
  public exhaustedCount = 0;

  constructor(inputs: string[], echoFn: (text: string) => void) {
    this.rawText = inputs.join('\n');
    this.echoFn = echoFn;
  }

  hasMoreTokens(): boolean {
    let p = this.cursor;
    while (p < this.rawText.length && /\s/.test(this.rawText[p])) p++;
    return p < this.rawText.length;
  }

  readToken(varName = 'input', fmt = '%s'): string | null {
    while (this.cursor < this.rawText.length && /\s/.test(this.rawText[this.cursor])) {
      this.cursor++;
    }
    if (this.cursor >= this.rawText.length) {
      this.exhaustedCount++;
      if (!this.pendingPrompt) {
        this.pendingPrompt = `Waiting for input: ${varName} (${fmt})`;
      }
      return null;
    }
    const start = this.cursor;
    while (this.cursor < this.rawText.length && !/\s/.test(this.rawText[this.cursor])) {
      this.cursor++;
    }
    const tok = this.rawText.slice(start, this.cursor);
    this.echoFn(tok + '\n');
    return tok;
  }

  readChar(skipWhitespace = false): string | null {
    if (skipWhitespace) {
      while (this.cursor < this.rawText.length && /\s/.test(this.rawText[this.cursor])) {
        this.cursor++;
      }
    }
    if (this.cursor >= this.rawText.length) {
      this.exhaustedCount++;
      if (!this.pendingPrompt) {
        this.pendingPrompt = 'Waiting for character input';
      }
      return null;
    }
    const ch = this.rawText[this.cursor++];
    this.echoFn(ch + (ch === '\n' ? '' : '\n'));
    return ch;
  }

  readLine(varName = 'line'): string | null {
    // Skip a single leading newline left over from previous token read
    if (this.cursor < this.rawText.length && this.rawText[this.cursor] === '\n') {
      this.cursor++;
    }
    if (this.cursor >= this.rawText.length) {
      this.exhaustedCount++;
      if (!this.pendingPrompt) {
        this.pendingPrompt = `Waiting for line input: ${varName}`;
      }
      return null;
    }
    const nl = this.rawText.indexOf('\n', this.cursor);
    let line: string;
    if (nl === -1) {
      line = this.rawText.slice(this.cursor);
      this.cursor = this.rawText.length;
    } else {
      line = this.rawText.slice(this.cursor, nl);
      this.cursor = nl + 1;
    }
    this.echoFn(line + '\n');
    return line;
  }
}

export interface RuntimeContextOptions {
  logs: ExecutionLog[];
  graphicsCommands: GraphicsCommand[];
  inputBuffer: string[];
  maxTicks?: number;
}

/**
 * Builds the complete sandbox runtime environment injected into compiled C/C++ code.
 */
export function createRuntimeEnvironment(opts: RuntimeContextOptions) {
  const { logs, graphicsCommands, inputBuffer, maxTicks = 5000000 } = opts;

  let ticks = 0;
  let callDepth = 0;
  let currentLine = 1;
  const MAX_DEPTH = 4000;
  let currentColor = '#FFFFFF';
  let currentBkColor = '#000000';
  let currentFillColor = '#FFFFFF';
  let currentFillPattern = 1;
  let curX = 0;
  let curY = 0;
  let currentTextSize = 16;
  let exitTriggered = false;
  let exitCode = 0;
  let randSeed = 123456789;
  let coutPrecision: number | null = null;
  let coutFixed = false;
  let coutWidth = 0;

  const appendStdout = (msg: string) => {
    if (!msg) return;
    const last = logs[logs.length - 1];
    if (last && last.type === 'stdout') {
      // Prevent runaway output from freezing React DOM
      if (last.text.length > 200000) {
        throw new Error('Output limit exceeded (200 KB). Check for an infinite print loop.');
      }
      last.text += msg;
    } else {
      logs.push({
        type: 'stdout',
        text: msg,
        timestamp: Date.now()
      });
    }
  };

  const appendInputEcho = (msg: string) => {
    if (!msg) return;
    logs.push({
      type: 'input',
      text: msg,
      timestamp: Date.now()
    });
  };

  const stdin = new StdinReader(inputBuffer, (echo) => appendInputEcho(echo));

  class ProgramExitSignal extends Error {
    code: number;
    constructor(code: number) {
      super(`Program exited with code ${code}`);
      this.code = code;
    }
  }

  class NeedInputSignal extends Error {
    prompt: string;
    constructor(prompt: string) {
      super(prompt);
      this.prompt = prompt;
    }
  }

  const parseScanfValue = (spec: string, varName: string): { ok: boolean; value: any } => {
    if (spec.includes('[')) {
      const line = stdin.readLine(varName);
      if (line === null) return { ok: false, value: '' };
      return { ok: true, value: line };
    }
    if (spec.endsWith('c')) {
      const ch = stdin.readChar(spec.startsWith(' '));
      if (ch === null) return { ok: false, value: 0 };
      return { ok: true, value: ch.charCodeAt(0) };
    }
    const tok = stdin.readToken(varName, spec);
    if (tok === null) return { ok: false, value: 0 };

    if (/[diu]/.test(spec)) {
      const n = parseInt(tok, 10);
      return { ok: !Number.isNaN(n), value: Number.isNaN(n) ? 0 : n };
    }
    if (/[xX]/.test(spec)) {
      const n = parseInt(tok, 16);
      return { ok: !Number.isNaN(n), value: Number.isNaN(n) ? 0 : n };
    }
    if (/[o]/.test(spec)) {
      const n = parseInt(tok, 8);
      return { ok: !Number.isNaN(n), value: Number.isNaN(n) ? 0 : n };
    }
    if (/[fFeEgG]/.test(spec)) {
      const n = parseFloat(tok);
      return { ok: !Number.isNaN(n), value: Number.isNaN(n) ? 0.0 : n };
    }
    return { ok: true, value: tok };
  };

  const api: Record<string, any> = {
    // Safety guards & source line tracker
    __ln(line: number) {
      currentLine = line;
    },
    __tick() {
      if (++ticks > maxTicks) {
        throw new Error(
          `Execution limit exceeded (${maxTicks.toLocaleString()} steps). Possible infinite loop or missing input.`
        );
      }
    },
    __enter() {
      if (++callDepth > MAX_DEPTH) {
        throw new Error('Stack overflow: maximum recursion depth exceeded.');
      }
    },
    __leave() {
      callDepth = Math.max(0, callDepth - 1);
    },

    // Runtime helpers
    __cstr: createCCharArray,
    __cstrToString: cstrToString,
    __ref: createRef,
    __arrPtr: createArrPtr,
    __vec: createCVector,
    __stack: createCStack,
    __queue: createCQueue,
    __pq: createCPriorityQueue,
    __map: createCMap,
    __set: createCSet,
    __pair: (first: any, second: any) => ({ first, second }),
    make_pair: (first: any, second: any) => ({ first, second }),

    __toChar(v: any): string {
      if (typeof v === 'number') return v === 0 ? '' : String.fromCharCode(v & 0xff);
      const s = cstrToString(v);
      return s.length > 0 ? s[0] : '';
    },

    __ptrWrap(val: any): any {
      if (val && val.__isPtr) {
        if (val.__arr !== undefined) return createArrPtr(val.__arr, val.__offset);
        return val;
      }
      if (Array.isArray(val) || (val && val.__isCCharArray)) {
        return createArrPtr(val, 0);
      }
      if (typeof val === 'string') {
        return createArrPtr(createCCharArray(val.length + 1, val), 0);
      }
      return val;
    },
    __ptrAdd(p: any, d: any): any {
      const delta = Math.trunc(Number(d) || 0);
      if (p && p.__isPtr && typeof p.add === 'function') return p.add(delta);
      if (Array.isArray(p) || (p && p.__isCCharArray)) return createArrPtr(p, delta);
      if (typeof p === 'string') return p.slice(Math.max(0, delta));
      return p + delta;
    },
    __ptrSub(p: any, q: any): any {
      if (p && p.__isPtr && p.__arr !== undefined) {
        if (q && q.__isPtr && q.__arr !== undefined) return p.__offset - q.__offset;
        return p.add(-Math.trunc(Number(q) || 0));
      }
      if (Array.isArray(p) || (p && p.__isCCharArray)) {
        if (q && q.__isPtr && q.__arr !== undefined) return -(q.__offset || 0);
        return createArrPtr(p, -Math.trunc(Number(q) || 0));
      }
      return p - q;
    },
    __ptrInc(p: any, isPost: boolean): any {
      if (p && p.__isPtr && typeof p.inc === 'function') {
        if (isPost) {
          const old = createArrPtr(p.__arr, p.__offset);
          p.inc();
          return old;
        }
        return p.inc();
      }
      return p;
    },
    __ptrDec(p: any, isPost: boolean): any {
      if (p && p.__isPtr && typeof p.dec === 'function') {
        if (isPost) {
          const old = createArrPtr(p.__arr, p.__offset);
          p.dec();
          return old;
        }
        return p.dec();
      }
      return p;
    },

    __deref(p: any) {
      if (p === null || p === undefined || p === 0) {
        throw new Error('Segmentation fault: null pointer dereference');
      }
      if (typeof p === 'function') return p;
      if (p && p.__isPtr) return p.get();
      if (Array.isArray(p) || (p && p.__isCCharArray)) return p[0];
      if (typeof p === 'string') return p.length > 0 ? p.charCodeAt(0) : 0;
      return p;
    },
    __setDeref(p: any, val: any) {
      if (p === null || p === undefined || p === 0) {
        throw new Error('Segmentation fault: null pointer dereference');
      }
      if (p && p.__isPtr) return p.set(val);
      if (Array.isArray(p) || (p && p.__isCCharArray)) {
        p[0] = val;
        return val;
      }
      return val;
    },

    // C++ Operator Overloading dispatchers
    __add(a: any, b: any) {
      if (a && typeof a === 'object' && typeof a.__op_add === 'function') return a.__op_add(b);
      return a + b;
    },
    __sub(a: any, b: any) {
      if (a && typeof a === 'object' && typeof a.__op_sub === 'function') return a.__op_sub(b);
      return a - b;
    },
    __mul(a: any, b: any) {
      if (a && typeof a === 'object' && typeof a.__op_mul === 'function') return a.__op_mul(b);
      return a * b;
    },
    __opDiv(a: any, b: any, isInt: boolean) {
      if (a && typeof a === 'object' && typeof a.__op_div === 'function') return a.__op_div(b);
      return api.__cdiv(a, b, isInt);
    },
    __eq(a: any, b: any) {
      if (a && typeof a === 'object' && typeof a.__op_eq === 'function') return a.__op_eq(b);
      return a == b;
    },
    __ne(a: any, b: any) {
      if (a && typeof a === 'object' && typeof a.__op_ne === 'function') return a.__op_ne(b);
      if (a && typeof a === 'object' && typeof a.__op_eq === 'function') return !a.__op_eq(b);
      return a != b;
    },
    __lt(a: any, b: any) {
      if (a && typeof a === 'object' && typeof a.__op_lt === 'function') return a.__op_lt(b);
      return a < b;
    },
    __gt(a: any, b: any) {
      if (a && typeof a === 'object' && typeof a.__op_gt === 'function') return a.__op_gt(b);
      return a > b;
    },
    __le(a: any, b: any) {
      if (a && typeof a === 'object' && typeof a.__op_le === 'function') return a.__op_le(b);
      return a <= b;
    },
    __ge(a: any, b: any) {
      if (a && typeof a === 'object' && typeof a.__op_ge === 'function') return a.__op_ge(b);
      return a >= b;
    },

    // C++ Multiple Inheritance mixin helper
    __applyMixins(DerivedCtor: any, BaseCtors: any[]) {
      for (const BaseCtor of BaseCtors) {
        if (!BaseCtor || !BaseCtor.prototype) continue;
        let proto = BaseCtor.prototype;
        while (proto && proto !== Object.prototype) {
          for (const name of Object.getOwnPropertyNames(proto)) {
            if (name === 'constructor') continue;
            if (!(name in DerivedCtor.prototype)) {
              const desc = Object.getOwnPropertyDescriptor(proto, name);
              if (desc) Object.defineProperty(DerivedCtor.prototype, name, desc);
            }
          }
          proto = Object.getPrototypeOf(proto);
        }
      }
    },

    __clone(val: any): any {
      if (val === null || val === undefined || typeof val !== 'object') return val;
      if (val.__isCCharArray) return createCCharArray(val.__capacity, val.__toString());
      if (val.__isVector) return createCVector(val.__data.map((x: any) => api.__clone(x)));
      if (Array.isArray(val)) return val.map((x) => api.__clone(x));
      const copy: any = Object.create(Object.getPrototypeOf(val));
      for (const k of Object.keys(val)) {
        copy[k] = api.__clone(val[k]);
      }
      return copy;
    },

    __cdiv(a: any, b: any, isInt: boolean) {
      const na = typeof a === 'string' && a.length === 1 ? a.charCodeAt(0) : Number(a);
      const nb = typeof b === 'string' && b.length === 1 ? b.charCodeAt(0) : Number(b);
      if (nb === 0) {
        if (isInt) throw new Error('Division by zero');
        return na / nb;
      }
      return isInt ? Math.trunc(na / nb) : na / nb;
    },

    __cmod(a: any, b: any): number {
      const na = Number(a);
      const nb = Number(b);
      if (nb === 0) {
        throw new Error('Division by zero');
      }
      return Math.trunc(na) % Math.trunc(nb);
    },

    __mLen(obj: any): number {
      if (obj === null || obj === undefined) return 0;
      if (typeof obj.length === 'function') return obj.length();
      if (typeof obj.size === 'function') return obj.size();
      return typeof obj.length === 'number' ? obj.length : 0;
    },
    __mSize(obj: any): number {
      if (obj === null || obj === undefined) return 0;
      if (typeof obj.size === 'function') return obj.size();
      if (typeof obj.length === 'function') return obj.length();
      return typeof obj.length === 'number' ? obj.length : 0;
    },
    __mEmpty(obj: any): boolean {
      if (obj === null || obj === undefined) return true;
      if (typeof obj.empty === 'function') return Boolean(obj.empty());
      return api.__mSize(obj) === 0;
    },
    __mFind(obj: any, ...args: any[]): any {
      if (obj === null || obj === undefined) return -1;
      if (typeof obj.find === 'function') return obj.find(...args);
      if (typeof obj === 'string') return obj.indexOf(String(args[0] ?? ''), Number(args[1] ?? 0));
      return -1;
    },
    __mCStr(obj: any): string {
      return cstrToString(obj);
    },

    __charCode(v: any): number {
      if (typeof v === 'number') return v;
      if (typeof v === 'string') return v.length > 0 ? v.charCodeAt(0) : 0;
      return Number(v) || 0;
    },

    __sizeof(target: any): number {
      if (typeof target === 'string') {
        const t = target.trim();
        if (t === 'char' || t === 'bool' || t === 'unsigned char' || t === 'signed char') return 1;
        if (t === 'short' || t === 'short int' || t === 'unsigned short') return 2;
        if (t === 'int' || t === 'unsigned int' || t === 'float' || t === 'signed') return 4;
        if (t === 'long' || t === 'long int' || t === 'long long' || t === 'double' || t === 'size_t') return 8;
        if (t.includes('*')) return 8;
        return 8;
      }
      if (target && target.__isCCharArray) return target.__capacity;
      if (Array.isArray(target)) return target.length * 4;
      if (typeof target === 'string') return target.length + 1;
      if (typeof target === 'number') return 4;
      if (target && typeof target === 'object') return Math.max(4, Object.keys(target).length * 4);
      return 4;
    },

    // Dynamic memory allocation (struct/node/array friendly!)
    malloc(sizeOrCtor?: any): any {
      if (typeof sizeOrCtor === 'function') return new sizeOrCtor();
      const n = Number(sizeOrCtor) || 0;
      // Return a flexible object/array hybrid: if indexed with integers works as array, if accessed by field name (node->data, node->next) works as struct!
      const store: any = {};
      if (n > 0 && n <= 400000) {
        const arrLen = Math.max(1, Math.ceil(n / 4));
        for (let i = 0; i < arrLen && i < 2048; i++) store[i] = 0;
      }
      return store;
    },
    calloc(count: number, size: number): any {
      const n = Math.max(1, Math.min(Number(count) || 1, 100000));
      if (n === 1) return {};
      return new Array(n).fill(0);
    },
    realloc(ptr: any, newSize: number): any {
      if (!ptr) return api.malloc(newSize);
      return ptr;
    },
    free(_ptr: any) {
      // Managed by JS garbage collector
    },

    // Standard Constants
    NULL: null,
    nullptr: null,
    EOF: -1,
    INT_MAX: 2147483647,
    INT_MIN: -2147483648,
    LONG_MAX: 9007199254740991,
    LONG_MIN: -9007199254740991,
    LLONG_MAX: 9007199254740991,
    LLONG_MIN: -9007199254740991,
    UINT_MAX: 4294967295,
    FLT_MAX: 3.4028235e38,
    DBL_MAX: 1.7976931348623157e308,
    M_PI: Math.PI,
    M_E: Math.E,
    M_SQRT2: Math.SQRT2,
    RAND_MAX: 32767,
    EXIT_SUCCESS: 0,
    EXIT_FAILURE: 1,
    TRUE: 1,
    FALSE: 0,

    // stdio.h
    printf(fmt: string, ...args: any[]) {
      const text = formatPrintf(cstrToString(fmt), args);
      appendStdout(text);
      return text.length;
    },
    fprintf(_stream: any, fmt: string, ...args: any[]) {
      return api.printf(fmt, ...args);
    },
    sprintf(dest: any, fmt: string, ...args: any[]) {
      const text = formatPrintf(cstrToString(fmt), args);
      if (dest && dest.__isCCharArray) dest.__setString(text);
      return text.length;
    },
    snprintf(dest: any, maxLen: number, fmt: string, ...args: any[]) {
      const text = formatPrintf(cstrToString(fmt), args).slice(0, Math.max(0, maxLen - 1));
      if (dest && dest.__isCCharArray) dest.__setString(text);
      return text.length;
    },
    puts(str: any) {
      appendStdout(cstrToString(str) + '\n');
      return 1;
    },
    putchar(ch: any) {
      const c = typeof ch === 'number' ? String.fromCharCode(ch) : cstrToString(ch)[0] || '';
      appendStdout(c);
      return c.charCodeAt(0) || 0;
    },
    getchar(allowEof = false) {
      const ch = stdin.readChar(false);
      if (ch === null) {
        if (!allowEof) {
          throw new NeedInputSignal(stdin.pendingPrompt || 'Waiting for character input');
        }
        stdin.pendingPrompt = undefined;
        return -1;
      }
      return ch.charCodeAt(0);
    },
    gets(dest: any, allowEof = false) {
      const line = stdin.readLine('string');
      if (line === null) {
        if (!allowEof) {
          throw new NeedInputSignal(stdin.pendingPrompt || 'Waiting for line input');
        }
        stdin.pendingPrompt = undefined;
        return null;
      }
      if (dest && dest.__isCCharArray) dest.__setString(line);
      return dest;
    },
    fgets(dest: any, n: number, _stream?: any, allowEof = false) {
      const line = stdin.readLine('string');
      if (line === null) {
        if (!allowEof) {
          throw new NeedInputSignal(stdin.pendingPrompt || 'Waiting for line input');
        }
        stdin.pendingPrompt = undefined;
        return null;
      }
      const sliced = line.slice(0, Math.max(0, (Number(n) || 256) - 1));
      if (dest && dest.__isCCharArray) dest.__setString(sliced);
      return dest;
    },
    fflush(_stream?: any) {
      return 0;
    },
    stdin: 'stdin',
    stdout: 'stdout',
    stderr: 'stderr',

    // Internal scanf / cin hooks
    __scanf(
      fmt: string,
      targets: Array<{ name: string; isCstr?: boolean; get?: () => any; set: (v: any) => void }>,
      allowEof = false
    ) {
      const specs = fmt.match(/\s?%(?:\*|\d+)?(?:hh|ll|[hlL])?(?:\[[^\]]+\]|[diuoxXfFeEgGcsp])/g) || ['%d'];
      let matched = 0;
      for (let i = 0; i < targets.length; i++) {
        const spec = specs[i] || specs[specs.length - 1] || '%d';
        const res = parseScanfValue(spec, targets[i].name);
        if (!res.ok) {
          if (!allowEof) {
            throw new NeedInputSignal(
              stdin.pendingPrompt || `Waiting for input: ${targets[i].name} (${spec.trim()})`
            );
          }
          stdin.pendingPrompt = undefined;
          return matched === 0 ? -1 : matched;
        }
        const cur = targets[i].get ? targets[i].get!() : undefined;
        if (cur && cur.__isCCharArray) {
          cur.__setString(String(res.value));
        } else {
          targets[i].set(res.value);
        }
        matched++;
      }
      return matched;
    },

    __sscanf(sourceStr: any, fmt: string, targets: Array<{ name: string; get?: () => any; set: (v: any) => void }>) {
      const localReader = new StdinReader([cstrToString(sourceStr)], () => {});
      const specs = fmt.match(/\s?%(?:\*|\d+)?(?:hh|ll|[hlL])?(?:\[[^\]]+\]|[diuoxXfFeEgGcsp])/g) || ['%d'];
      let matched = 0;
      for (let i = 0; i < targets.length; i++) {
        const spec = specs[i] || specs[specs.length - 1] || '%d';
        const tok = spec.endsWith('c') ? localReader.readChar(spec.startsWith(' ')) : localReader.readToken(targets[i].name, spec);
        if (tok === null) break;
        let val: any = tok;
        if (spec.endsWith('c')) val = tok.charCodeAt(0);
        else if (/[diu]/.test(spec)) val = parseInt(tok, 10) || 0;
        else if (/[fFeEgG]/.test(spec)) val = parseFloat(tok) || 0;
        const cur = targets[i].get ? targets[i].get!() : undefined;
        if (cur && cur.__isCCharArray) cur.__setString(String(val));
        else targets[i].set(val);
        matched++;
      }
      return matched;
    },

    __cout(...items: any[]) {
      for (const item of items) {
        if (item && item.__coutManip) {
          if (item.__coutManip === 'endl') {
            appendStdout('\n');
          } else if (item.__coutManip === 'fixed') {
            coutFixed = true;
          } else if (item.__coutManip === 'setprecision') {
            coutPrecision = item.val;
          } else if (item.__coutManip === 'setw') {
            coutWidth = item.val;
          }
          continue;
        }
        let s: string;
        if (typeof item === 'boolean') {
          s = item ? '1' : '0';
        } else if (typeof item === 'number') {
          if (coutFixed && coutPrecision !== null && !Number.isInteger(item)) {
            s = item.toFixed(coutPrecision);
          } else if (coutPrecision !== null && !Number.isInteger(item)) {
            s = Number(item.toPrecision(coutPrecision)).toString();
          } else {
            s = String(item);
          }
        } else {
          s = cstrToString(item).replace(/\\n/g, '\n').replace(/\\t/g, '\t');
        }
        if (coutWidth > s.length) {
          s = ' '.repeat(coutWidth - s.length) + s;
        }
        coutWidth = 0;
        appendStdout(s);
      }
    },

    __cin(
      targets: Array<{ name: string; hintType?: string; get?: () => any; set: (v: any) => void }>,
      allowEof = false
    ) {
      let okAll = true;
      for (const t of targets) {
        const cur = t.get ? t.get() : undefined;
        const tok = stdin.readToken(t.name, 'cin');
        if (tok === null) {
          if (!allowEof) {
            throw new NeedInputSignal(stdin.pendingPrompt || `Waiting for input: ${t.name} (cin)`);
          }
          stdin.pendingPrompt = undefined;
          okAll = false;
          break;
        }
        if (cur && cur.__isCCharArray) {
          cur.__setString(tok);
        } else if (t.hintType === 'char') {
          t.set(tok.charCodeAt(0) || 0);
        } else if (typeof cur === 'number' || t.hintType === 'int' || t.hintType === 'float') {
          const n = Number(tok);
          t.set(Number.isNaN(n) ? tok : n);
        } else if (t.hintType === 'string') {
          t.set(tok);
        } else {
          // Smart numeric inference when type isn't known
          const n = Number(tok);
          t.set(tok !== '' && !Number.isNaN(n) && typeof cur !== 'string' ? n : tok);
        }
      }
      return okAll;
    },

    __getline(
      _stream: any,
      target: { name: string; get?: () => any; set: (v: any) => void },
      allowEof = false
    ) {
      const line = stdin.readLine(target.name);
      if (line === null) {
        if (!allowEof) {
          throw new NeedInputSignal(stdin.pendingPrompt || `Waiting for line input: ${target.name}`);
        }
        stdin.pendingPrompt = undefined;
        return false;
      }
      const cur = target.get ? target.get() : undefined;
      if (cur && cur.__isCCharArray) cur.__setString(line);
      else target.set(line);
      return true;
    },

    endl: { __coutManip: 'endl' },
    fixed: { __coutManip: 'fixed' },
    setprecision: (n: number) => ({ __coutManip: 'setprecision', val: Number(n) }),
    setw: (n: number) => ({ __coutManip: 'setw', val: Number(n) }),

    // conio.h & dos.h
    clrscr() {
      logs.length = 0;
      logs.push({
        type: 'system',
        text: '[Screen Cleared - clrscr()]',
        timestamp: Date.now()
      });
    },
    getch() {
      return '\n';
    },
    getche() {
      return '\n';
    },
    kbhit() {
      return 0;
    },
    gotoxy(_x: number, _y: number) {},
    textcolor(_c: number) {},
    textbackground(_c: number) {},
    cprintf(fmt: string, ...args: any[]) {
      return api.printf(fmt, ...args);
    },
    delay(_ms: number) {},
    sleep(_sec: number) {},
    sound(_freq: number) {},
    nosound() {},

    // string.h / cstring
    strlen(s: any) {
      return cstrToString(s).length;
    },
    strcpy(dest: any, src: any) {
      const val = cstrToString(src);
      if (dest && dest.__isCCharArray) {
        dest.__setString(val);
        return dest;
      }
      return val;
    },
    strncpy(dest: any, src: any, n: number) {
      const val = cstrToString(src).slice(0, Number(n) || 0);
      if (dest && dest.__isCCharArray) {
        dest.__setString(val);
        return dest;
      }
      return val;
    },
    strcat(dest: any, src: any) {
      const combined = cstrToString(dest) + cstrToString(src);
      if (dest && dest.__isCCharArray) {
        dest.__setString(combined);
        return dest;
      }
      return combined;
    },
    strncat(dest: any, src: any, n: number) {
      const combined = cstrToString(dest) + cstrToString(src).slice(0, Number(n) || 0);
      if (dest && dest.__isCCharArray) {
        dest.__setString(combined);
        return dest;
      }
      return combined;
    },
    strcmp(a: any, b: any) {
      const sa = cstrToString(a);
      const sb = cstrToString(b);
      if (sa === sb) return 0;
      return sa < sb ? -1 : 1;
    },
    strncmp(a: any, b: any, n: number) {
      const sa = cstrToString(a).slice(0, Number(n) || 0);
      const sb = cstrToString(b).slice(0, Number(n) || 0);
      if (sa === sb) return 0;
      return sa < sb ? -1 : 1;
    },
    stricmp(a: any, b: any) {
      return api.strcmp(cstrToString(a).toLowerCase(), cstrToString(b).toLowerCase());
    },
    strcasecmp(a: any, b: any) {
      return api.stricmp(a, b);
    },
    strrev(s: any) {
      const rev = cstrToString(s).split('').reverse().join('');
      if (s && s.__isCCharArray) {
        s.__setString(rev);
        return s;
      }
      return rev;
    },
    strlwr(s: any) {
      const low = cstrToString(s).toLowerCase();
      if (s && s.__isCCharArray) {
        s.__setString(low);
        return s;
      }
      return low;
    },
    strupr(s: any) {
      const up = cstrToString(s).toUpperCase();
      if (s && s.__isCCharArray) {
        s.__setString(up);
        return s;
      }
      return up;
    },
    strchr(s: any, c: any) {
      const str = cstrToString(s);
      const ch = typeof c === 'number' ? String.fromCharCode(c) : String(c)[0] || '';
      const idx = str.indexOf(ch);
      return idx === -1 ? null : str.slice(idx);
    },
    strstr(haystack: any, needle: any) {
      const h = cstrToString(haystack);
      const n = cstrToString(needle);
      const idx = h.indexOf(n);
      return idx === -1 ? null : h.slice(idx);
    },
    memset(dest: any, val: number, numBytes: number) {
      if (dest && dest.__isCCharArray) {
        const ch = val & 0xff;
        for (let i = 0; i < Math.min(numBytes, dest.__capacity); i++) dest.__buf[i] = ch;
        return dest;
      }
      if (Array.isArray(dest)) {
        const fillVal = val === 0 ? 0 : val === -1 || val === 255 ? -1 : val;
        for (let i = 0; i < dest.length; i++) {
          if (Array.isArray(dest[i])) {
            dest[i].fill(fillVal);
          } else {
            dest[i] = fillVal;
          }
        }
      }
      return dest;
    },
    memcpy(dest: any, src: any, numBytes: number) {
      if (dest && dest.__isCCharArray) {
        dest.__setString(cstrToString(src).slice(0, numBytes));
      } else if (Array.isArray(dest) && Array.isArray(src)) {
        for (let i = 0; i < Math.min(dest.length, src.length); i++) {
          dest[i] = api.__clone(src[i]);
        }
      }
      return dest;
    },

    // ctype.h
    isalpha: (c: any) => (/^[a-zA-Z]$/.test(typeof c === 'number' ? String.fromCharCode(c) : String(c)[0] || '') ? 1 : 0),
    isdigit: (c: any) => (/^[0-9]$/.test(typeof c === 'number' ? String.fromCharCode(c) : String(c)[0] || '') ? 1 : 0),
    isalnum: (c: any) => (/^[a-zA-Z0-9]$/.test(typeof c === 'number' ? String.fromCharCode(c) : String(c)[0] || '') ? 1 : 0),
    isspace: (c: any) => (/^\s$/.test(typeof c === 'number' ? String.fromCharCode(c) : String(c)[0] || '') ? 1 : 0),
    isupper: (c: any) => (/^[A-Z]$/.test(typeof c === 'number' ? String.fromCharCode(c) : String(c)[0] || '') ? 1 : 0),
    islower: (c: any) => (/^[a-z]$/.test(typeof c === 'number' ? String.fromCharCode(c) : String(c)[0] || '') ? 1 : 0),
    toupper: (c: any) => {
      if (typeof c === 'number') return String.fromCharCode(c).toUpperCase().charCodeAt(0);
      return String(c).toUpperCase();
    },
    tolower: (c: any) => {
      if (typeof c === 'number') return String.fromCharCode(c).toLowerCase().charCodeAt(0);
      return String(c).toLowerCase();
    },

    // math.h / cmath
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    pow: Math.pow,
    abs: Math.abs,
    labs: Math.abs,
    llabs: Math.abs,
    fabs: Math.abs,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    atan2: Math.atan2,
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    ceil: Math.ceil,
    floor: Math.floor,
    round: Math.round,
    trunc: Math.trunc,
    log: Math.log,
    log10: Math.log10,
    log2: Math.log2,
    exp: Math.exp,
    hypot: Math.hypot,
    fmod: (a: number, b: number) => a % b,

    // stdlib.h / time.h
    atoi: (s: any) => parseInt(cstrToString(s), 10) || 0,
    atol: (s: any) => parseInt(cstrToString(s), 10) || 0,
    atoll: (s: any) => parseInt(cstrToString(s), 10) || 0,
    atof: (s: any) => parseFloat(cstrToString(s)) || 0.0,
    stoi: (s: any) => parseInt(cstrToString(s), 10) || 0,
    stod: (s: any) => parseFloat(cstrToString(s)) || 0.0,
    to_string: (v: any) => String(v),
    srand: (seed: number) => {
      randSeed = (Number(seed) || 1) >>> 0;
    },
    rand: () => {
      randSeed = (Math.imul(randSeed, 1103515245) + 12345) & 0x7fffffff;
      return (randSeed >> 16) & 0x7fff;
    },
    time: (_t?: any) => Math.floor(Date.now() / 1000),
    clock: () => Math.round(performance.now()),
    CLOCKS_PER_SEC: 1000,
    exit: (code = 0) => {
      exitTriggered = true;
      exitCode = Number(code) || 0;
      throw new ProgramExitSignal(exitCode);
    },
    qsort: (arr: any[], n: number, _size: number, cmp: (a: any, b: any) => number) => {
      if (!Array.isArray(arr)) return;
      const sub = arr.slice(0, n);
      sub.sort((x, y) => cmp(createRef(() => x, () => {}), createRef(() => y, () => {})));
      for (let i = 0; i < sub.length; i++) arr[i] = sub[i];
    },

    // C++ <algorithm>
    max: (a: any, b: any) => (a > b ? a : b),
    min: (a: any, b: any) => (a < b ? a : b),
    gcd: (a: number, b: number) => {
      let x = Math.abs(Math.trunc(a));
      let y = Math.abs(Math.trunc(b));
      while (y !== 0) {
        const t = y;
        y = x % y;
        x = t;
      }
      return x;
    },
    __gcd: (a: number, b: number) => api.gcd(a, b),
    lcm: (a: number, b: number) => (a === 0 || b === 0 ? 0 : Math.abs(Math.trunc((a * b) / api.gcd(a, b)))),
    sort: (first: any, last: any, cmp?: (a: any, b: any) => boolean) => {
      let arr: any[] | null = null;
      let startIdx = 0;
      let endIdx = 0;
      if (first && Array.isArray(first.__iter)) {
        const iterArr: any[] = first.__iter;
        arr = iterArr;
        startIdx = first.__idx || 0;
        endIdx = last && last.__iter ? last.__idx : iterArr.length;
      } else if (Array.isArray(first)) {
        arr = first;
        startIdx = 0;
        endIdx = typeof last === 'number' ? last : first.length;
      } else if (first && first.__isVector && Array.isArray(first.__data)) {
        const vecArr: any[] = first.__data;
        arr = vecArr;
        startIdx = 0;
        endIdx = vecArr.length;
      }
      if (!arr) return;
      const sub = arr.slice(startIdx, endIdx);
      if (cmp) {
        sub.sort((a, b) => (cmp(a, b) ? -1 : cmp(b, a) ? 1 : 0));
      } else {
        sub.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      }
      for (let i = 0; i < sub.length; i++) arr[startIdx + i] = sub[i];
    },
    reverse: (first: any, last: any) => {
      let arr: any[] | null = null;
      let startIdx = 0;
      let endIdx = 0;
      if (first && Array.isArray(first.__iter)) {
        const iterArr: any[] = first.__iter;
        arr = iterArr;
        startIdx = first.__idx || 0;
        endIdx = last && last.__iter ? last.__idx : iterArr.length;
      } else if (Array.isArray(first)) {
        arr = first;
        startIdx = 0;
        endIdx = typeof last === 'number' ? last : first.length;
      }
      if (!arr) return;
      const sub = arr.slice(startIdx, endIdx).reverse();
      for (let i = 0; i < sub.length; i++) arr[startIdx + i] = sub[i];
    },
    swap: (aRef: any, bRef: any) => {
      if (aRef && aRef.__isPtr && bRef && bRef.__isPtr) {
        const tmp = aRef.get();
        aRef.set(bRef.get());
        bRef.set(tmp);
      }
    },

    // BGI Graphics constants & full graphics.h API
    DETECT: 0,
    CGA: 1,
    MCGA: 2,
    EGA: 3,
    EGA64: 4,
    EGAMONO: 5,
    IBM8514: 6,
    HERCMONO: 7,
    ATT400: 8,
    VGA: 9,
    PC3270: 10,
    BLACK: 0,
    BLUE: 1,
    GREEN: 2,
    CYAN: 3,
    RED: 4,
    MAGENTA: 5,
    BROWN: 6,
    LIGHTGRAY: 7,
    DARKGRAY: 8,
    LIGHTBLUE: 9,
    LIGHTGREEN: 10,
    LIGHTCYAN: 11,
    LIGHTRED: 12,
    LIGHTMAGENTA: 13,
    YELLOW: 14,
    WHITE: 15,
    EMPTY_FILL: 0,
    SOLID_FILL: 1,
    LINE_FILL: 2,
    LTSLASH_FILL: 3,
    SLASH_FILL: 4,
    BKSLASH_FILL: 5,
    LTBKSLASH_FILL: 6,
    HATCH_FILL: 7,
    XHATCH_FILL: 8,
    DEFAULT_FONT: 0,
    TRIPLEX_FONT: 1,
    SMALL_FONT: 2,
    SANS_SERIF_FONT: 3,
    GOTHIC_FONT: 4,
    HORIZ_DIR: 0,
    VERT_DIR: 1,
    SOLID_LINE: 0,
    DOTTED_LINE: 1,
    CENTER_LINE: 2,
    DASHED_LINE: 3,

    initgraph(_gd?: any, _gm?: any, _path?: any) {
      graphicsCommands.push({ type: 'init', params: {} });
      appendStdout('[Graphics Mode Initialized: 640x480 VGA 16-Color BGI]\n');
    },
    closegraph() {
      appendStdout('[Graphics Mode Closed]\n');
    },
    cleardevice() {
      graphicsCommands.push({ type: 'clear', params: { bkColor: currentBkColor } });
    },
    getmaxx: () => 639,
    getmaxy: () => 479,
    getx: () => curX,
    gety: () => curY,
    moveto(x: number, y: number) {
      curX = Number(x);
      curY = Number(y);
    },
    lineto(x: number, y: number) {
      const nx = Number(x);
      const ny = Number(y);
      graphicsCommands.push({
        type: 'line',
        params: { x1: curX, y1: curY, x2: nx, y2: ny, color: currentColor }
      });
      curX = nx;
      curY = ny;
    },
    putpixel(x: number, y: number, c?: number) {
      const col = c !== undefined ? BGI_COLORS[Math.abs(Math.floor(Number(c))) % 16] || currentColor : currentColor;
      graphicsCommands.push({
        type: 'putpixel',
        params: { x: Number(x), y: Number(y), color: col }
      });
    },
    circle(x: number, y: number, r: number) {
      graphicsCommands.push({
        type: 'circle',
        params: { x: Number(x), y: Number(y), r: Math.abs(Number(r)), color: currentColor }
      });
    },
    line(x1: number, y1: number, x2: number, y2: number) {
      graphicsCommands.push({
        type: 'line',
        params: { x1: Number(x1), y1: Number(y1), x2: Number(x2), y2: Number(y2), color: currentColor }
      });
    },
    rectangle(x1: number, y1: number, x2: number, y2: number) {
      graphicsCommands.push({
        type: 'rectangle',
        params: { x1: Number(x1), y1: Number(y1), x2: Number(x2), y2: Number(y2), color: currentColor }
      });
    },
    bar(x1: number, y1: number, x2: number, y2: number) {
      graphicsCommands.push({
        type: 'bar',
        params: { x1: Number(x1), y1: Number(y1), x2: Number(x2), y2: Number(y2), color: currentFillColor || currentColor }
      });
    },
    bar3d(x1: number, y1: number, x2: number, y2: number, depth: number, topflag: number) {
      graphicsCommands.push({
        type: 'bar3d',
        params: {
          x1: Number(x1),
          y1: Number(y1),
          x2: Number(x2),
          y2: Number(y2),
          depth: Number(depth),
          topflag: Boolean(topflag),
          color: currentColor,
          fillColor: currentFillColor
        }
      });
    },
    ellipse(x: number, y: number, st: number, end: number, xr: number, yr: number) {
      graphicsCommands.push({
        type: 'ellipse',
        params: {
          x: Number(x),
          y: Number(y),
          st: Number(st),
          end: Number(end),
          xr: Math.abs(Number(xr)),
          yr: Math.abs(Number(yr)),
          color: currentColor
        }
      });
    },
    fillellipse(x: number, y: number, xr: number, yr: number) {
      graphicsCommands.push({
        type: 'fillellipse',
        params: {
          x: Number(x),
          y: Number(y),
          xr: Math.abs(Number(xr)),
          yr: Math.abs(Number(yr)),
          color: currentColor,
          fillColor: currentFillColor
        }
      });
    },
    arc(x: number, y: number, st: number, end: number, r: number) {
      graphicsCommands.push({
        type: 'arc',
        params: {
          x: Number(x),
          y: Number(y),
          st: Number(st),
          end: Number(end),
          r: Math.abs(Number(r)),
          color: currentColor
        }
      });
    },
    pieslice(x: number, y: number, st: number, end: number, r: number) {
      graphicsCommands.push({
        type: 'pieslice',
        params: {
          x: Number(x),
          y: Number(y),
          st: Number(st),
          end: Number(end),
          r: Math.abs(Number(r)),
          color: currentColor,
          fillColor: currentFillColor
        }
      });
    },
    drawpoly(numPoints: number, points: number[]) {
      graphicsCommands.push({
        type: 'poly',
        params: { numPoints: Number(numPoints), points: Array.from(points || []), color: currentColor, fill: false }
      });
    },
    fillpoly(numPoints: number, points: number[]) {
      graphicsCommands.push({
        type: 'poly',
        params: {
          numPoints: Number(numPoints),
          points: Array.from(points || []),
          color: currentColor,
          fillColor: currentFillColor,
          fill: true
        }
      });
    },
    setcolor(c: number) {
      const colorCode = Math.abs(Math.floor(Number(c))) % 16;
      currentColor = BGI_COLORS[colorCode] || '#FFFFFF';
      graphicsCommands.push({ type: 'color', params: { color: currentColor } });
    },
    setbkcolor(c: number) {
      const colorCode = Math.abs(Math.floor(Number(c))) % 16;
      currentBkColor = BGI_COLORS[colorCode] || '#000000';
      graphicsCommands.push({ type: 'bkcolor', params: { color: currentBkColor } });
    },
    setfillstyle(pattern: number, color: number) {
      currentFillPattern = Number(pattern);
      const colorCode = Math.abs(Math.floor(Number(color))) % 16;
      currentFillColor = BGI_COLORS[colorCode] || '#FFFFFF';
    },
    floodfill(_x: number, _y: number, _border: number) {
      // No-op in vector command replay; bar/fillpoly/fillellipse handle fills directly
    },
    settextstyle(_font: number, _dir: number, charSize: number) {
      currentTextSize = Math.max(10, Math.min(48, (Number(charSize) || 2) * 8));
    },
    setlinestyle(_style: number, _upattern: number, _thickness: number) {},
    outtextxy(x: number, y: number, text: any) {
      graphicsCommands.push({
        type: 'text',
        params: { x: Number(x), y: Number(y), text: cstrToString(text), color: currentColor, size: currentTextSize }
      });
    },
    outtext(text: any) {
      api.outtextxy(curX, curY, text);
    }
  };

  return {
    api,
    stdin,
    ProgramExitSignal,
    NeedInputSignal,
    getState: () => ({
      ticks,
      currentLine,
      exitTriggered,
      exitCode,
      pendingPrompt: stdin.pendingPrompt
    })
  };
}

let cachedApiKeys: string[] | null = null;
export function getRuntimeApiKeys(): string[] {
  if (!cachedApiKeys) {
    const dummy = createRuntimeEnvironment({ logs: [], graphicsCommands: [], inputBuffer: [] });
    cachedApiKeys = Object.keys(dummy.api);
  }
  return cachedApiKeys;
}
