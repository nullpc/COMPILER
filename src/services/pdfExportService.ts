/**
 * CForge Native Vector PDF & Self-Contained HTML Lab Report Generator
 *
 * Uses jsPDF vector drawing directly (NO html2canvas screenshots):
 * - 100% sharp, selectable, searchable vector text
 * - Zero canvas size limits (handles 10 to 5,000+ lines of heavy code cleanly)
 * - Smart line-by-line pagination (never slices text or code lines across pages)
 * - Proper A4 margins, repeating page headers, and "Page X of Y" footers
 * - Supports DYPCET, Outside College, and Without College templates
 * - Supports Syntax Highlighting or Ink-Saver B&W, Dark/Light output box,
 *   optional Practical No./Subject/Date/Aim/Conclusion/Signature block,
 *   and automatic BGI <graphics.h> output embedding.
 */

import jsPDF from 'jspdf';
import { GraphicsCommand, LabGradingReport } from '../types/compiler';
import { renderBgiToDataUrl } from '../engine/bgiRenderer';

export type CollegeTemplate = 'dypcet' | 'other' | 'none';
export type PdfCodeFontSize = 8 | 9 | 10;
export type PdfCodeStyle = 'syntax' | 'bw';
export type PdfOutputTheme = 'dark' | 'light';

export interface LabReportExportConfig {
  template: CollegeTemplate;
  otherCollegeName: string;
  studentName: string;
  rollNo: string;
  department: string;
  yearClass: string;
  academicYear: string;
  filename: string;
  code: string;
  outputText: string;
  graphicsCommands?: GraphicsCommand[];
  includeOutput: boolean;
  includeGraphics: boolean;
  // Optional academic lab details
  includeAcademicSections: boolean;
  practicalNo: string;
  subjectName: string;
  dateStr: string;
  aimText: string;
  conclusionText: string;
  includeSignatureBlock: boolean;
  // Formatting controls
  codeFontSize: PdfCodeFontSize;
  codeStyle: PdfCodeStyle;
  outputTheme: PdfOutputTheme;
  // Optional letterhead header image (official DYPCET banner or custom uploaded college letterhead)
  headerImageDataUrl?: string | null;
  headerImageAspect?: number;
  // Optional embedded TrueType fonts (JetBrains Mono + Liberation Sans) for crisp modern PDF typography
  pdfFonts?: LoadedPdfFonts | null;
  // Optional verified auto-grader result from Lab Assignment / Faculty Mode
  labGradingReport?: LabGradingReport | null;
}

export interface LoadedHeaderImage {
  dataUrl: string;
  aspect: number;
}

export interface LoadedPdfFonts {
  monoRegular: string;
  monoBold: string;
  monoItalic: string;
  sansRegular: string;
  sansBold: string;
}

const headerImageCache = new Map<string, LoadedHeaderImage>();
let cachedPdfFonts: LoadedPdfFonts | null = null;
let pdfFontsPromise: Promise<LoadedPdfFonts | null> | null = null;

/**
 * Returns the deployment-safe base URL prefix (supports GitHub Pages subpath e.g. /COMPILER/).
 */
function getBasePrefix(): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

/**
 * Returns the deployment-safe URL for the built-in ultra-high-resolution (4047x1024) official DYPCET full letterhead banner.
 */
export function getDypcetHeaderUrl(): string {
  return `${getBasePrefix()}assets/aistudio/Gemini_Generated_Image_4p5jqo4p5jqo4p5j_c02c728b.jpg`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode(...sub));
  }
  return btoa(parts.join(''));
}

async function fetchFontBase64(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font fetch failed (${res.status}): ${url}`);
  const buf = await res.arrayBuffer();
  return arrayBufferToBase64(buf);
}

/**
 * Lazily loads & caches the embedded TrueType fonts (JetBrains Mono + Liberation Sans)
 * for publication-grade vector PDF typography. Works 100% locally / on GitHub Pages.
 */
export function loadPdfFonts(): Promise<LoadedPdfFonts | null> {
  if (cachedPdfFonts) return Promise.resolve(cachedPdfFonts);
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }
  if (!pdfFontsPromise) {
    const prefix = `${getBasePrefix()}fonts/`;
    pdfFontsPromise = Promise.all([
      fetchFontBase64(`${prefix}JetBrainsMono-Regular.ttf`),
      fetchFontBase64(`${prefix}JetBrainsMono-SemiBold.ttf`),
      fetchFontBase64(`${prefix}JetBrainsMono-Italic.ttf`),
      fetchFontBase64(`${prefix}LiberationSans-Regular.ttf`),
      fetchFontBase64(`${prefix}LiberationSans-Bold.ttf`)
    ])
      .then(([monoRegular, monoBold, monoItalic, sansRegular, sansBold]) => {
        cachedPdfFonts = { monoRegular, monoBold, monoItalic, sansRegular, sansBold };
        return cachedPdfFonts;
      })
      .catch(() => {
        pdfFontsPromise = null;
        return null;
      });
  }
  return pdfFontsPromise;
}

/**
 * Loads an image URL (or object URL) into a high-quality data URL + natural aspect ratio for jsPDF & HTML export.
 * Preserves JPEG encoding for .jpg/.jpeg sources to keep 4K banners razor-sharp and fast to download.
 */
export function loadImageAsDataUrl(url: string): Promise<LoadedHeaderImage | null> {
  const cached = headerImageCache.get(url);
  if (cached) return Promise.resolve(cached);

  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  const isJpegSource = /\.jpe?g(\?.*)?$/i.test(url) || url.startsWith('data:image/jpeg');

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 4047;
        const h = img.naturalHeight || 1024;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = isJpegSource
          ? canvas.toDataURL('image/jpeg', 0.96)
          : canvas.toDataURL('image/png');
        const result: LoadedHeaderImage = {
          dataUrl,
          aspect: w / h
        };
        headerImageCache.set(url, result);
        resolve(result);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Sanitize text for PDF rendering. When embedded TrueType Unicode fonts are loaded,
 * clean typographic bullets and symbols (•, ·, ×, –, —) are preserved.
 */
function sanitizePdfText(raw: string, unicodeFonts = false): string {
  const normalized = String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/\u00A0/g, ' ');

  if (unicodeFonts) {
    return normalized
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2026/g, '...')
      .replace(/\u2192/g, '->')
      .replace(/\u2190/g, '<-')
      .replace(/\u2264/g, '<=')
      .replace(/\u2265/g, '>=')
      .replace(/\u2260/g, '!=')
      .replace(/[^\x09\x0A\x20-\x7E\xA1-\xFF\u2013\u2014\u2022]/g, '?');
  }

  return normalized
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7|\u2022/g, '|')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2260/g, '!=')
    .replace(/\u00D7/g, 'x')
    .replace(/[^\x09\x0A\x20-\x7E\xA1-\xFF]/g, '?');
}

interface SyntaxSpan {
  text: string;
  rgb: [number, number, number];
  bold?: boolean;
  italic?: boolean;
}

const CODE_TOKEN_REGEX =
  /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(^[ \t]*#[^\n]*)|(\b(?:int|char|float|double|void|long|short|signed|unsigned|struct|union|enum|typedef|auto|register|static|extern|const|volatile|return|if|else|switch|case|default|while|do|for|break|continue|goto|sizeof|inline|bool|true|false|NULL|nullptr|class|public|private|protected|virtual|override|template|typename|namespace|using|new|delete|this|friend|operator|vector|string|stack|queue|map|set|pair|printf|scanf|clrscr|getch|puts|gets|fgets|malloc|calloc|free|cin|cout|endl|std)\b)|(\b\d+(?:\.\d+)?\b|0x[0-9a-fA-F]+\b)/gm;

function tokenizeLineForPdf(line: string, syntaxColor: boolean): SyntaxSpan[] {
  if (!syntaxColor || !line) {
    return [{ text: line, rgb: [15, 23, 42] }];
  }

  const spans: SyntaxSpan[] = [];
  CODE_TOKEN_REGEX.lastIndex = 0;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = CODE_TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIdx) {
      spans.push({ text: line.slice(lastIdx, match.index), rgb: [15, 23, 42] });
    }
    if (match[1]) {
      spans.push({ text: match[1], rgb: [100, 116, 139], italic: true }); // comment slate italic
    } else if (match[2]) {
      spans.push({ text: match[2], rgb: [21, 128, 61] }); // string emerald
    } else if (match[3]) {
      spans.push({ text: match[3], rgb: [126, 34, 206], bold: true }); // preprocessor royal purple
    } else if (match[4]) {
      spans.push({ text: match[4], rgb: [29, 78, 216], bold: true }); // keyword cobalt blue
    } else if (match[5]) {
      spans.push({ text: match[5], rgb: [180, 83, 9] }); // number burnt amber
    }
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < line.length) {
    spans.push({ text: line.slice(lastIdx), rgb: [15, 23, 42] });
  }
  return spans;
}

/**
 * Wrap a plain text line (e.g. console output) into segments fitting within `maxChars` columns,
 * preferring clean word boundaries when available.
 */
function wrapCodeLine(line: string, maxChars: number): string[] {
  if (line.length <= maxChars) return [line];
  const chunks: string[] = [];
  let remaining = line;
  while (remaining.length > maxChars) {
    let splitAt = maxChars;
    const lookback = Math.min(18, Math.floor(maxChars * 0.25));
    for (let i = maxChars; i > maxChars - lookback; i--) {
      if (remaining[i] === ' ') {
        splitAt = i;
        break;
      }
    }
    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).replace(/^ /, '');
  }
  if (remaining.length > 0) chunks.push(remaining);
  return chunks;
}

/**
 * Slice a full tokenized line into clean visual wrapped rows while preserving
 * syntax highlighting across line breaks and adding neat hanging indentation.
 */
function wrapSyntaxSpans(
  rawLine: string,
  fullSpans: SyntaxSpan[],
  maxChars: number
): SyntaxSpan[][] {
  if (rawLine.length <= maxChars) {
    return [fullSpans];
  }

  const leadingSpaces = rawLine.match(/^[ ]*/)?.[0].length ?? 0;
  const contIndentLen = Math.min(leadingSpaces + 4, Math.floor(maxChars * 0.35));
  const contIndentStr = ' '.repeat(contIndentLen);

  // Slice spans across character offsets [start, end)
  const sliceSpans = (start: number, end: number): SyntaxSpan[] => {
    const out: SyntaxSpan[] = [];
    let pos = 0;
    for (const sp of fullSpans) {
      const spStart = pos;
      const spEnd = pos + sp.text.length;
      pos = spEnd;
      if (spEnd <= start || spStart >= end) continue;
      const from = Math.max(0, start - spStart);
      const to = Math.min(sp.text.length, end - spStart);
      if (to > from) {
        out.push({
          text: sp.text.slice(from, to),
          rgb: sp.rgb,
          bold: sp.bold,
          italic: sp.italic
        });
      }
    }
    return out;
  };

  const rows: SyntaxSpan[][] = [];
  let cursor = 0;
  let isFirst = true;

  while (cursor < rawLine.length) {
    const budget = isFirst ? maxChars : Math.max(20, maxChars - contIndentLen);
    if (rawLine.length - cursor <= budget) {
      const seg = sliceSpans(cursor, rawLine.length);
      rows.push(isFirst ? seg : [{ text: contIndentStr, rgb: [15, 23, 42] }, ...seg]);
      break;
    }

    let splitAt = cursor + budget;
    const minBreak = Math.max(cursor + Math.floor(budget * 0.65), cursor + 12);
    for (let i = splitAt; i >= minBreak; i--) {
      const ch = rawLine[i - 1];
      if (ch === ' ' || ch === ',' || ch === '(' || ch === ';' || ch === '+' || ch === '-') {
        splitAt = i;
        break;
      }
    }

    const seg = sliceSpans(cursor, splitAt);
    rows.push(isFirst ? seg : [{ text: contIndentStr, rgb: [15, 23, 42] }, ...seg]);
    cursor = splitAt;
    while (cursor < rawLine.length && rawLine[cursor] === ' ') {
      cursor++;
    }
    isFirst = false;
  }

  return rows;
}

/**
 * Build a clean filename for download.
 */
export function buildReportFileName(config: LabReportExportConfig, ext: 'pdf' | 'html'): string {
  const collegePrefix =
    config.template === 'dypcet'
      ? 'DYPCET'
      : config.template === 'other'
      ? (config.otherCollegeName || 'COLLEGE').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 18) || 'COLLEGE'
      : 'CForge';
  const studentSlug =
    (config.studentName || 'Student').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 20) || 'Student';
  const fileBase = (config.filename || 'program').replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const pracSlug =
    config.includeAcademicSections && config.practicalNo.trim()
      ? `_${config.practicalNo.trim().replace(/[^a-zA-Z0-9]+/g, '_')}`
      : '';
  return `${collegePrefix}${pracSlug}_${fileBase}_${studentSlug}.${ext}`;
}

/**
 * Generate a 100% Native Vector A4 PDF document using jsPDF with embedded JetBrains Mono & Liberation Sans.
 */
export function generateNativeLabReportPdf(config: LabReportExportConfig): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  // Register crisp embedded TrueType fonts when provided (fallback gracefully to standard PDF fonts)
  let hasCustomFonts = false;
  if (config.pdfFonts) {
    try {
      const f = config.pdfFonts;
      doc.addFileToVFS('JetBrainsMono-Regular.ttf', f.monoRegular);
      doc.addFont('JetBrainsMono-Regular.ttf', 'JetBrainsMono', 'normal');
      doc.addFileToVFS('JetBrainsMono-SemiBold.ttf', f.monoBold);
      doc.addFont('JetBrainsMono-SemiBold.ttf', 'JetBrainsMono', 'bold');
      doc.addFileToVFS('JetBrainsMono-Italic.ttf', f.monoItalic);
      doc.addFont('JetBrainsMono-Italic.ttf', 'JetBrainsMono', 'italic');
      doc.addFileToVFS('LiberationSans-Regular.ttf', f.sansRegular);
      doc.addFont('LiberationSans-Regular.ttf', 'LiberationSans', 'normal');
      doc.addFileToVFS('LiberationSans-Bold.ttf', f.sansBold);
      doc.addFont('LiberationSans-Bold.ttf', 'LiberationSans', 'bold');
      hasCustomFonts = true;
    } catch {
      hasCustomFonts = false;
    }
  }

  const SANS = hasCustomFonts ? 'LiberationSans' : 'helvetica';
  const MONO = hasCustomFonts ? 'JetBrainsMono' : 'courier';
  const BULLET = hasCustomFonts ? '•' : '|';
  const cleanText = (raw: string) => sanitizePdfText(raw, hasCustomFonts);

  const PAGE_W = 210;
  const PAGE_H = 297;
  const MARGIN_X = 12.5;
  const MARGIN_TOP = 13.5;
  const MARGIN_BOTTOM = 15.5;
  const CONTENT_W = PAGE_W - MARGIN_X * 2; // 185mm
  const MAX_Y = PAGE_H - MARGIN_BOTTOM;

  let y = MARGIN_TOP;

  const drawRunningHeader = () => {
    doc.setFont(SANS, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const leftLabel = cleanText(
      config.template === 'dypcet'
        ? `DYPCET  ${BULLET}  ${config.filename}`
        : config.template === 'other'
        ? `${config.otherCollegeName || 'Lab Report'}  ${BULLET}  ${config.filename}`
        : `CForge  ${BULLET}  ${config.filename}`
    );
    const trimmedName = config.studentName.trim();
    const trimmedRoll = config.rollNo.trim();
    const rightLabel = cleanText(
      config.template === 'none'
        ? trimmedName
        : trimmedName && trimmedRoll
        ? `${trimmedName} (${trimmedRoll})`
        : trimmedName || trimmedRoll
    );
    doc.text(leftLabel, MARGIN_X, 9.2);
    if (rightLabel) {
      doc.text(rightLabel, PAGE_W - MARGIN_X, 9.2, { align: 'right' });
    }
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, 11.0, PAGE_W - MARGIN_X, 11.0);
    y = MARGIN_TOP + 2;
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > MAX_Y) {
      doc.addPage();
      drawRunningHeader();
    }
  };

  // =========================================================================
  // 1. COLLEGE / DOCUMENT HEADER (Page 1) — Crisp Official Letterhead + Vector Typography
  // =========================================================================
  let usedOfficialBannerWithRule = false;

  if (config.template === 'dypcet') {
    const headerStartY = y - 2.5;
    const rightEdge = PAGE_W - MARGIN_X;
    const DYP_NAVY: [number, number, number] = [11, 44, 95]; // #0B2C5F

    if (config.headerImageDataUrl) {
      // Complete ultra-HD (4047x1024) official DYPCET letterhead banner (includes logo, contact lines & bottom navy rule)
      const aspect = config.headerImageAspect && config.headerImageAspect > 0 ? config.headerImageAspect : 4047 / 1024;
      const bannerW = CONTENT_W;
      const bannerH = bannerW / aspect;
      const imgFormat = config.headerImageDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(config.headerImageDataUrl, imgFormat, MARGIN_X, headerStartY, bannerW, bannerH, undefined, 'FAST');
      y = headerStartY + bannerH + 3.2;
      usedOfficialBannerWithRule = true;
    } else {
      // Clean vector fallback if ever invoked headless without banner image
      const drawRightSegments = (
        segments: Array<{ text: string; bold?: boolean }>,
        yPos: number,
        sizePt: number,
        color: [number, number, number]
      ) => {
        doc.setFontSize(sizePt);
        doc.setTextColor(color[0], color[1], color[2]);
        let totalW = 0;
        const widths = segments.map((seg) => {
          doc.setFont(SANS, seg.bold ? 'bold' : 'normal');
          const w = doc.getTextWidth(seg.text);
          totalW += w;
          return w;
        });
        let cx = rightEdge - totalW;
        segments.forEach((seg, idx) => {
          doc.setFont(SANS, seg.bold ? 'bold' : 'normal');
          doc.text(seg.text, cx, yPos);
          cx += widths[idx];
        });
      };

      const dividerX = 112.0;
      doc.setFont(SANS, 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(23, 23, 23);
      doc.text('Accredited by NAAC', dividerX - 3, headerStartY + 9.2, { align: 'right' });
      doc.text('NBA Accredited Programs', dividerX - 3, headerStartY + 13.0, { align: 'right' });
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.line(dividerX, headerStartY + 6.4, dividerX, headerStartY + 14.8);
      const tx = dividerX + 24;
      doc.setFont(SANS, 'bold');
      doc.setFontSize(18.5);
      doc.setTextColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
      doc.text('D Y PATIL', tx, headerStartY + 6.2, { charSpace: 0.7 });
      doc.setFont('times', 'normal');
      doc.setFontSize(11.6);
      doc.text('COLLEGE Of', tx, headerStartY + 11.1);
      doc.setFontSize(11.2);
      doc.text('ENGINEERING & TECHNOLOGY', tx, headerStartY + 15.5);
      doc.setFont(SANS, 'normal');
      doc.setFontSize(7.8);
      doc.text('(AN EMPOWERED AUTONOMOUS INSTITUTE)', tx, headerStartY + 19.0);
      doc.setFontSize(6.9);
      doc.text('KASABA BAWADA, KOLHAPUR', tx, headerStartY + 23.1);
      const lockupBottomY = headerStartY + 24.5;

      doc.setFont(SANS, 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(30, 41, 59);
      doc.text(
        'Approved by AICTE, New Delhi, Recognized by Govt. of Maharashtra & Affiliated to Shivaji University Kolhapur.',
        rightEdge,
        lockupBottomY + 3.6,
        { align: 'right' }
      );
      drawRightSegments(
        [
          { text: 'Address: ' },
          { text: 'Kasaba Bawada, Kolhapur-416006', bold: true },
          { text: '  |  Phone: ' },
          { text: '0231-2601431/33', bold: true }
        ],
        lockupBottomY + 7.5,
        7.9,
        [23, 23, 23]
      );
      drawRightSegments(
        [
          { text: 'Email: ' },
          { text: 'info.dypcet@dypgroup.edu.in', bold: false },
          { text: '  |  Website: ' },
          { text: 'coek.dypgroup.edu.in', bold: false }
        ],
        lockupBottomY + 11.3,
        7.9,
        [23, 23, 23]
      );
      doc.setDrawColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
      doc.setLineWidth(0.75);
      doc.line(MARGIN_X, lockupBottomY + 14.3, rightEdge, lockupBottomY + 14.3);
      y = lockupBottomY + 17.6;
      usedOfficialBannerWithRule = true;
    }
  } else if (config.template === 'other') {
    if (config.headerImageDataUrl) {
      const aspect = config.headerImageAspect && config.headerImageAspect > 0 ? config.headerImageAspect : 4;
      let imgW = CONTENT_W;
      let imgH = imgW / aspect;
      if (imgH > 48) {
        imgH = 48;
        imgW = imgH * aspect;
      }
      const imgX = MARGIN_X + (CONTENT_W - imgW) / 2;
      const imgFormat = config.headerImageDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(config.headerImageDataUrl, imgFormat, imgX, y - 1.5, imgW, imgH, undefined, 'FAST');
      y += imgH + 1.5;
    } else {
      const collegeTitle = cleanText((config.otherCollegeName || 'COLLEGE NAME').toUpperCase());
      doc.setFont(SANS, 'bold');
      doc.setFontSize(14);
      doc.setTextColor(0, 0, 0);
      const wrappedTitle = doc.splitTextToSize(collegeTitle, CONTENT_W - 8);
      wrappedTitle.forEach((line: string) => {
        doc.text(line, PAGE_W / 2, y + 4.5, { align: 'center' });
        y += 5.8;
      });
      y += 2;
    }
  } else {
    doc.setFont(SANS, 'bold');
    doc.setFontSize(13);
    doc.setTextColor(0, 0, 0);
    doc.text('STUDENT CODE SUBMISSION RECORD', PAGE_W / 2, y + 4.5, { align: 'center' });
    y += 7.5;
    doc.setFont(SANS, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('CForge Developed by Maaz Patwekar', PAGE_W / 2, y + 1, { align: 'center' });
    y += 3.5;
  }

  // Crisp double-rule under header (skipped for DYPCET which draws its own official navy rule)
  if (!usedOfficialBannerWithRule) {
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.6);
    doc.line(MARGIN_X, y, PAGE_W - MARGIN_X, y);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_X, y + 1.1, PAGE_W - MARGIN_X, y + 1.1);
    y += 4.5;
  }

  // =========================================================================
  // 2. STUDENT INFORMATION BOX
  // =========================================================================
  if (config.template === 'none') {
    const boxH = 9.5;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.35);
    doc.roundedRect(MARGIN_X, y, CONTENT_W, boxH, 0.8, 0.8, 'FD');

    doc.setFont(SANS, 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    doc.text('Student Name:', MARGIN_X + 3.2, y + 6.0);
    doc.setTextColor(15, 23, 42);
    doc.text(cleanText(config.studentName.trim() ? config.studentName.trim().toUpperCase() : '-'), MARGIN_X + 28, y + 6.0);

    doc.setFont(SANS, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Code Record', PAGE_W - MARGIN_X - 3.2, y + 6.0, { align: 'right' });

    y += boxH + 4.5;
  } else {
    const showExtraRow =
      config.includeAcademicSections &&
      (config.practicalNo.trim() || config.subjectName.trim() || config.dateStr.trim());
    const boxH = showExtraRow ? 22 : 15.8;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.35);
    doc.roundedRect(MARGIN_X, y, CONTENT_W, boxH, 0.8, 0.8, 'FD');

    const col1 = MARGIN_X + 3.2;
    const col2 = MARGIN_X + 77;
    const col3 = MARGIN_X + 132;

    const drawField = (label: string, value: string, xPos: number, yPos: number, maxW: number, mono = false) => {
      doc.setFont(SANS, 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      doc.text(label, xPos, yPos);
      const labelW = doc.getTextWidth(label) + 1.5;

      doc.setFont(mono ? MONO : SANS, 'bold');
      doc.setFontSize(mono ? 8.1 : 8.3);
      doc.setTextColor(15, 23, 42);
      const cleanVal = cleanText(value || '-');
      const truncated = doc.splitTextToSize(cleanVal, Math.max(15, maxW - labelW))[0] || '';
      doc.text(truncated, xPos + labelW, yPos);
    };

    // Row 1
    drawField('Student Name:', config.studentName.trim() ? config.studentName.trim().toUpperCase() : '-', col1, y + 5.4, 72);
    drawField('Roll No. / PRN:', config.rollNo.trim() || '-', col2, y + 5.4, 53, true);
    drawField('Class:', config.yearClass, col3, y + 5.4, 50);

    // Row 2
    drawField('Academic Year:', config.academicYear, col1, y + 11.4, 72);
    drawField('Branch:', config.department, col2, y + 11.4, 105);

    // Optional Row 3 (Practical No, Subject, Date)
    if (showExtraRow) {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.line(MARGIN_X + 2.5, y + 14.5, PAGE_W - MARGIN_X - 2.5, y + 14.5);
      drawField('Practical No.:', config.practicalNo || '-', col1, y + 19.2, 72);
      drawField('Subject:', config.subjectName || '-', col2, y + 19.2, 53);
      drawField('Date:', config.dateStr || '-', col3, y + 19.2, 50, true);
    }

    y += boxH + 4.5;
  }

  // =========================================================================
  // 3. OPTIONAL AIM / PROBLEM STATEMENT
  // =========================================================================
  if (config.includeAcademicSections && config.aimText.trim()) {
    ensureSpace(16);
    doc.setFont(SANS, 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text('AIM / PROBLEM STATEMENT:', MARGIN_X, y + 3);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, y + 4.5, PAGE_W - MARGIN_X, y + 4.5);
    y += 7;

    doc.setFont(SANS, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const aimLines = doc.splitTextToSize(cleanText(config.aimText.trim()), CONTENT_W);
    for (const line of aimLines) {
      ensureSpace(5);
      doc.text(line, MARGIN_X, y + 2.5);
      y += 4.5;
    }
    y += 3;
  }

  // =========================================================================
  // 4. SOURCE CODE SECTION (JetBrains Mono + Smart Wrapping + Line-by-Line Pagination)
  // =========================================================================
  const cleanCode = cleanText(config.code);
  const rawCodeLines = cleanCode.split('\n');
  const langLabel = config.filename.toLowerCase().endsWith('.cpp') ? 'C++' : 'C';

  ensureSpace(18);
  doc.setFont(SANS, 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(`SOURCE CODE:  ${cleanText(config.filename)}`, MARGIN_X, y + 3);

  doc.setFont(MONO, 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(`${rawCodeLines.length} lines  ${BULLET}  ${langLabel}`, PAGE_W - MARGIN_X, y + 3, { align: 'right' });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(MARGIN_X, y + 4.6, PAGE_W - MARGIN_X, y + 4.6);
  y += 6.4;

  // Code box geometry & exact monospace metrics
  const fontSize = config.codeFontSize; // 8 | 9 | 10 pt
  const lineH = fontSize === 8 ? 3.8 : fontSize === 9 ? 4.3 : 4.8;
  doc.setFont(MONO, 'normal');
  doc.setFontSize(fontSize);
  const charW = doc.getTextWidth('M'); // exact mm width per monospace glyph
  const gutterDigits = Math.max(3, String(rawCodeLines.length).length);
  const gutterW = gutterDigits * charW + 3.8;
  const codeStartX = MARGIN_X + gutterW + 2.2;
  const availCodeW = CONTENT_W - gutterW - 4.0;
  const maxCharsPerLine = Math.max(44, Math.floor(availCodeW / charW));
  const useSyntaxColor = config.codeStyle === 'syntax';

  // Tokenize full lines first so strings/comments keep accurate colors even when wrapped!
  interface VisualCodeRow {
    lineNum: number | null;
    spans: SyntaxSpan[];
  }

  const visualRows: VisualCodeRow[] = [];
  let inBlockComment = false;

  rawCodeLines.forEach((rawLine, idx) => {
    let fullSpans: SyntaxSpan[];
    if (useSyntaxColor) {
      if (inBlockComment) {
        const endIdx = rawLine.indexOf('*/');
        if (endIdx === -1) {
          fullSpans = [{ text: rawLine, rgb: [100, 116, 139], italic: true }];
        } else {
          inBlockComment = false;
          fullSpans = [
            { text: rawLine.slice(0, endIdx + 2), rgb: [100, 116, 139], italic: true },
            ...tokenizeLineForPdf(rawLine.slice(endIdx + 2), true)
          ];
        }
      } else {
        fullSpans = tokenizeLineForPdf(rawLine, true);
        const stripped = rawLine.replace(/"(?:\\.|[^"\\])*"/g, '').replace(/\/\/.*$/, '');
        const lastOpen = stripped.lastIndexOf('/*');
        const lastClose = stripped.lastIndexOf('*/');
        if (lastOpen !== -1 && lastOpen > lastClose) {
          inBlockComment = true;
        }
      }
    } else {
      fullSpans = [{ text: rawLine, rgb: [15, 23, 42] }];
    }

    const wrappedRows = wrapSyntaxSpans(rawLine, fullSpans, maxCharsPerLine);
    wrappedRows.forEach((spans, wIdx) => {
      visualRows.push({
        lineNum: wIdx === 0 ? idx + 1 : null,
        spans
      });
    });
  });

  // Render code rows across pages with clean bordered boxes & subtle gutter
  let boxTopY = y;
  const drawCodeBoxChrome = (topY: number, bottomY: number) => {
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.rect(MARGIN_X, topY, CONTENT_W, bottomY - topY, 'S');
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X + gutterW, topY, MARGIN_X + gutterW, bottomY);
  };

  y += 2; // top inner padding inside code box

  for (let r = 0; r < visualRows.length; r++) {
    const row = visualRows[r];

    if (y + lineH + 2 > MAX_Y) {
      drawCodeBoxChrome(boxTopY, y + 1.5);
      doc.addPage();
      drawRunningHeader();
      boxTopY = y;
      y += 2;
    }

    // Subtle gutter background strip
    doc.setFillColor(248, 250, 252);
    doc.rect(MARGIN_X + 0.15, y - 0.5, gutterW - 0.3, lineH, 'F');

    // Line number (or subtle continuation dot when wrapped)
    if (row.lineNum !== null) {
      doc.setFont(MONO, 'normal');
      doc.setFontSize(Math.max(7, fontSize - 0.8));
      doc.setTextColor(148, 163, 184);
      doc.text(String(row.lineNum), MARGIN_X + gutterW - 1.8, y + lineH * 0.72, { align: 'right' });
    } else {
      doc.setFont(MONO, 'normal');
      doc.setFontSize(Math.max(7, fontSize - 1));
      doc.setTextColor(203, 213, 225);
      doc.text(BULLET, MARGIN_X + gutterW - 2.0, y + lineH * 0.72, { align: 'right' });
    }

    // Syntax spans rendered in crisp JetBrains Mono
    let cx = codeStartX;
    doc.setFontSize(fontSize);
    for (const sp of row.spans) {
      if (!sp.text) continue;
      const style = sp.bold ? 'bold' : sp.italic ? 'italic' : 'normal';
      doc.setFont(MONO, style);
      doc.setTextColor(sp.rgb[0], sp.rgb[1], sp.rgb[2]);
      doc.text(sp.text, cx, y + lineH * 0.72);
      cx += sp.text.length * charW;
    }

    y += lineH;
  }

  // Close final code box
  y += 1.8;
  drawCodeBoxChrome(boxTopY, y);
  y += 5;

  // =========================================================================
  // 5. PROGRAM EXECUTION OUTPUT SECTION (Optional, Paginated, Dark or Ink-Saver Light)
  // =========================================================================
  if (config.includeOutput) {
    ensureSpace(20);
    doc.setFont(SANS, 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text('PROGRAM EXECUTION OUTPUT:', MARGIN_X, y + 3);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.line(MARGIN_X, y + 4.6, PAGE_W - MARGIN_X, y + 4.6);
    y += 6.4;

    const cleanOut = cleanText(
      config.outputText.trim() ||
        'CForge Runtime Engine\nProcess completed with Exit Code: 0 (Normal Termination)'
    );
    const outFontSize = 8.5;
    const outLineH = 4.1;
    doc.setFont(MONO, 'normal');
    doc.setFontSize(outFontSize);
    const outCharW = doc.getTextWidth('M');
    const outMaxChars = Math.max(48, Math.floor((CONTENT_W - 8) / outCharW));

    const wrappedOutLines: string[] = [];
    cleanOut.split('\n').forEach((line) => {
      wrappedOutLines.push(...wrapCodeLine(line, outMaxChars));
    });

    const isDark = config.outputTheme === 'dark';

    // Slice output lines cleanly across pages
    let idx = 0;
    while (idx < wrappedOutLines.length) {
      const availH = MAX_Y - y - 4;
      const linesFit = Math.max(1, Math.floor((availH - 4) / outLineH));
      if (availH < 10) {
        doc.addPage();
        drawRunningHeader();
        continue;
      }

      const slice = wrappedOutLines.slice(idx, idx + linesFit);
      const boxH = slice.length * outLineH + 5;

      if (isDark) {
        doc.setFillColor(15, 23, 42);
        doc.setDrawColor(15, 23, 42);
      } else {
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(100, 116, 139);
      }
      doc.setLineWidth(0.35);
      doc.roundedRect(MARGIN_X, y, CONTENT_W, boxH, 0.8, 0.8, 'FD');

      doc.setFont(MONO, 'normal');
      doc.setFontSize(outFontSize);
      if (isDark) doc.setTextColor(74, 222, 128);
      else doc.setTextColor(15, 23, 42);

      let oy = y + 2.5;
      for (const line of slice) {
        doc.text(line, MARGIN_X + 3.5, oy + outLineH * 0.72);
        oy += outLineH;
      }

      y += boxH + 4;
      idx += slice.length;

      if (idx < wrappedOutLines.length) {
        doc.addPage();
        drawRunningHeader();
      }
    }
  }

  // =========================================================================
  // 6. BGI GRAPHICS CANVAS SNAPSHOT (Automatic when graphics.h drew shapes)
  // =========================================================================
  if (config.includeGraphics && config.graphicsCommands && config.graphicsCommands.length > 0) {
    const dataUrl = renderBgiToDataUrl(config.graphicsCommands);
    if (dataUrl) {
      const imgW = 136; // mm (4:3 aspect ratio -> 102mm tall)
      const imgH = 102;
      ensureSpace(imgH + 14);

      doc.setFont(SANS, 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(`BGI GRAPHICS OUTPUT (640 ${hasCustomFonts ? '×' : 'x'} 480 VGA):`, MARGIN_X, y + 3);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.35);
      doc.line(MARGIN_X, y + 4.6, PAGE_W - MARGIN_X, y + 4.6);
      y += 7;

      const imgX = (PAGE_W - imgW) / 2;
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.4);
      doc.rect(imgX - 0.5, y - 0.5, imgW + 1, imgH + 1, 'S');
      doc.addImage(dataUrl, 'PNG', imgX, y, imgW, imgH, undefined, 'FAST');
      y += imgH + 6;
    }
  }

  // =========================================================================
  // 6B. LAB ASSIGNMENT AUTO-GRADER VERIFIED RESULT (When graded in Lab Mode)
  // =========================================================================
  if (config.labGradingReport) {
    const gr = config.labGradingReport;
    const allPassed = gr.passedCount === gr.totalCount && gr.totalCount > 0;
    ensureSpace(26);

    doc.setFont(SANS, 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text('AUTO-GRADER VERIFICATION SUMMARY:', MARGIN_X, y + 3);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.line(MARGIN_X, y + 4.6, PAGE_W - MARGIN_X, y + 4.6);
    y += 6.6;

    const boxH = 16.5;
    if (allPassed) {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(16, 185, 129);
    } else {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(217, 119, 6);
    }
    doc.setLineWidth(0.4);
    doc.roundedRect(MARGIN_X, y, CONTENT_W, boxH, 1.2, 1.2, 'FD');

    doc.setFont(SANS, 'bold');
    doc.setFontSize(9.5);
    if (allPassed) doc.setTextColor(6, 95, 70);
    else doc.setTextColor(146, 64, 14);
    doc.text(
      cleanText(
        `Practical ${gr.practicalNo}: ${gr.title} — ${gr.passedCount}/${gr.totalCount} Test Cases Passed`
      ),
      MARGIN_X + 3.5,
      y + 5.8
    );

    doc.setFont(MONO, 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    doc.text(
      cleanText(
        `Visible: ${gr.visiblePassed}/${gr.visibleTotal}  |  Hidden: ${gr.hiddenPassed}/${gr.hiddenTotal}  |  Engine: ${
          gr.engineUsed === 'gcc' ? 'Strict GCC/G++' : 'Browser Engine'
        }`
      ),
      MARGIN_X + 3.5,
      y + 10.6
    );
    doc.text(
      cleanText(`Verification Code: ${gr.verificationCode}  |  Graded: ${gr.gradedAt}`),
      MARGIN_X + 3.5,
      y + 14.6
    );
    y += boxH + 5;
  }

  // =========================================================================
  // 7. OPTIONAL CONCLUSION & SIGNATURE BLOCK
  // =========================================================================
  if (config.includeAcademicSections && config.conclusionText.trim()) {
    ensureSpace(16);
    doc.setFont(SANS, 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text('CONCLUSION:', MARGIN_X, y + 3);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, y + 4.5, PAGE_W - MARGIN_X, y + 4.5);
    y += 7;

    doc.setFont(SANS, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const conclLines = doc.splitTextToSize(cleanText(config.conclusionText.trim()), CONTENT_W);
    for (const line of conclLines) {
      ensureSpace(5);
      doc.text(line, MARGIN_X, y + 2.5);
      y += 4.5;
    }
    y += 4;
  }

  if (config.includeSignatureBlock) {
    ensureSpace(22);
    y += 4;
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, y + 10, MARGIN_X + 55, y + 10);
    doc.line(PAGE_W - MARGIN_X - 55, y + 10, PAGE_W - MARGIN_X, y + 10);

    doc.setFont(SANS, 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(30, 41, 59);
    doc.text('Student Signature', MARGIN_X + 27.5, y + 14.2, { align: 'center' });
    doc.text('Faculty Signature & Grade', PAGE_W - MARGIN_X - 27.5, y + 14.2, { align: 'center' });
    y += 18;
  }

  // =========================================================================
  // 8. FOOTER WITH PAGE NUMBERS ON EVERY PAGE (Cohesive Sans Typography)
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  const collegeFooter = cleanText(
    config.template === 'dypcet'
      ? 'D. Y. Patil College of Engineering & Technology, Kolhapur'
      : config.template === 'other'
      ? config.otherCollegeName || 'College Name'
      : 'CForge Code Submission'
  );

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const fy = PAGE_H - 8.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, fy - 3.5, PAGE_W - MARGIN_X, fy - 3.5);

    doc.setFont(SANS, 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('CForge Developed by Maaz Patwekar', MARGIN_X, fy);

    doc.setFont(SANS, 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(100, 116, 139);
    doc.text(collegeFooter, PAGE_W / 2, fy, { align: 'center' });

    doc.setFont(SANS, 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Page ${p} of ${totalPages}`, PAGE_W - MARGIN_X, fy, { align: 'right' });
  }

  return doc;
}

/**
 * Generates a genuinely self-contained, styled, print-ready HTML file (zero external CSS needed).
 */
export function buildStandaloneHtmlReport(config: LabReportExportConfig): string {
  const esc = (s: string) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const lines = config.code.split('\n');
  const graphicsUrl =
    config.includeGraphics && config.graphicsCommands?.length
      ? renderBgiToDataUrl(config.graphicsCommands)
      : null;

  const headerHtml =
    config.template === 'dypcet'
      ? config.headerImageDataUrl
        ? `<div class="letterhead-wrap"><img src="${config.headerImageDataUrl}" alt="D Y Patil College of Engineering &amp; Technology, Kasaba Bawada, Kolhapur" class="dyp-full-banner" /></div>`
        : `<div class="dyp-official">
          <div class="dyp-top">
            <div class="dyp-accred">Accredited by NAAC<br/>NBA Accredited Programs</div>
            <div class="dyp-vbar"></div>
            <div class="dyp-shield">DYP</div>
            <div class="dyp-title">
              <div class="dyp-name">D Y PATIL</div>
              <div class="dyp-college">COLLEGE <span class="dyp-of">Of</span></div>
              <div class="dyp-eng">ENGINEERING &amp; TECHNOLOGY</div>
              <div class="dyp-auto">(AN EMPOWERED AUTONOMOUS INSTITUTE)</div>
              <div class="dyp-loc">KASABA BAWADA, KOLHAPUR</div>
            </div>
          </div>
          <div class="dyp-meta">
            <div>Approved by AICTE, New Delhi, Recognized by Govt. of Maharashtra &amp; Affiliated to Shivaji University Kolhapur.</div>
            <div>Address: <strong>Kasaba Bawada, Kolhapur-416006</strong> &nbsp;|&nbsp; Phone: <strong>0231-2601431/33</strong></div>
            <div>Email: info.dypcet@dypgroup.edu.in &nbsp;|&nbsp; Website: coek.dypgroup.edu.in</div>
          </div>
        </div>`
      : config.template === 'other'
      ? config.headerImageDataUrl
        ? `<div class="letterhead-wrap with-rule"><img src="${config.headerImageDataUrl}" alt="${esc(config.otherCollegeName || 'College Letterhead')}" class="letterhead-img" /></div>`
        : `<div class="header center">
          <div class="big">${esc((config.otherCollegeName || 'COLLEGE NAME').toUpperCase())}</div>
        </div>`
      : `<div class="header center">
          <div class="big" style="font-size:18px;letter-spacing:2px;">STUDENT CODE SUBMISSION RECORD</div>
          <div class="sub" style="font-family:monospace;">CForge Developed by Maaz Patwekar</div>
        </div>`;

  const metaHtml =
    config.template === 'none'
      ? `<div class="meta-box single">
          <div><strong>Student Name:</strong> <span class="u">${esc(config.studentName.toUpperCase())}</span></div>
          <div style="font-family:monospace;color:#64748b;">Code Record</div>
        </div>`
      : `<div class="meta-box grid">
          <div><strong>Student Name:</strong> <span class="u">${esc(config.studentName.toUpperCase())}</span></div>
          <div><strong>Roll No. / PRN:</strong> <code>${esc(config.rollNo)}</code></div>
          <div><strong>Class / Year:</strong> ${esc(config.yearClass)}</div>
          <div><strong>Academic Year:</strong> ${esc(config.academicYear)}</div>
          <div class="span2"><strong>Branch:</strong> ${esc(config.department)}</div>
          ${
            config.includeAcademicSections && (config.practicalNo || config.subjectName || config.dateStr)
              ? `<div><strong>Practical No.:</strong> ${esc(config.practicalNo || '-')}</div>
                 <div><strong>Subject:</strong> ${esc(config.subjectName || '-')}</div>
                 <div><strong>Date:</strong> ${esc(config.dateStr || '-')}</div>`
              : ''
          }
        </div>`;

  const codeRows = lines
    .map(
      (line, idx) =>
        `<div class="code-line"><span class="ln">${idx + 1}</span><span class="src">${esc(line) || ' '}</span></div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(config.studentName)} - ${esc(config.filename)} | CForge Lab Report</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,600;1,400&family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; background: #e2e8f0; color: #0f172a; font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; font-size: 12px; line-height: 1.45; }
    .sheet { max-width: 210mm; margin: 0 auto; background: #fff; padding: 14mm; box-shadow: 0 10px 30px rgba(0,0,0,0.18); }
    .letterhead-wrap { margin-bottom: 10px; text-align: center; }
    .letterhead-wrap.with-rule { border-bottom: 2px solid #0f172a; padding-bottom: 8px; }
    .letterhead-img { display: block; width: 100%; max-height: 170px; object-fit: contain; margin: 0 auto; }
    .dyp-full-banner { display: block; width: 100%; height: auto; margin: 0 auto; }
    .dyp-official { border-bottom: 2.5px solid #0B2C5F; padding-bottom: 10px; margin-bottom: 12px; }
    .dyp-top { display: flex; align-items: center; justify-content: flex-end; gap: 12px; }
    .dyp-lockup-img { display: block; width: 76%; max-width: 530px; height: auto; }
    .dyp-accred { font-size: 11px; font-weight: 700; color: #171717; text-align: right; line-height: 1.35; white-space: nowrap; }
    .dyp-vbar { width: 1px; height: 34px; background: #94a3b8; flex-shrink: 0; }
    .dyp-shield-img { width: 66px; height: auto; display: block; flex-shrink: 0; }
    .dyp-shield { width: 52px; height: 58px; border: 2px solid #0B2C5F; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 15px; color: #0B2C5F; flex-shrink: 0; }
    .dyp-title { color: #0B2C5F; text-align: left; }
    .dyp-name { font-size: 24px; font-weight: 900; letter-spacing: 1.6px; line-height: 1; }
    .dyp-college { font-family: Georgia, "Times New Roman", serif; font-size: 14.5px; letter-spacing: 0.6px; line-height: 1.25; margin-top: 2px; }
    .dyp-of { font-style: italic; font-weight: 700; font-size: 15px; }
    .dyp-eng { font-family: Georgia, "Times New Roman", serif; font-size: 14.2px; letter-spacing: 0.4px; line-height: 1.2; }
    .dyp-auto { font-size: 9.8px; font-weight: 600; letter-spacing: 0.35px; border-bottom: 1px solid #0B2C5F; padding-bottom: 3px; margin-top: 2px; }
    .dyp-loc { font-size: 8.8px; font-weight: 600; letter-spacing: 0.9px; margin-top: 3px; }
    .dyp-meta { text-align: right; margin-top: 9px; font-size: 10.2px; color: #1e293b; line-height: 1.48; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; }
    .header.center { text-align: center; }
    .big { font-size: 20px; font-weight: 900; letter-spacing: 0.5px; line-height: 1.1; }
    .sub { font-size: 10px; font-weight: 700; color: #475569; margin-top: 2px; }
    .meta-box { border: 1px solid #0f172a; background: #f8fafc; padding: 10px 12px; margin-bottom: 14px; font-size: 11px; border-radius: 3px; }
    .meta-box.single { display: flex; justify-content: space-between; align-items: center; }
    .meta-box.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 12px; }
    .meta-box .span2 { grid-column: span 2; }
    .u { text-decoration: underline; font-weight: 700; }
    .sec-title { font-weight: 800; font-size: 11px; text-transform: uppercase; letter-spacing: 0.6px; border-bottom: 1px solid #0f172a; padding-bottom: 3px; margin: 14px 0 8px; display: flex; justify-content: space-between; }
    .code-box { border: 1px solid #94a3b8; font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: ${config.codeFontSize + 1.5}px; line-height: 1.5; }
    .code-line { display: flex; border-bottom: 1px solid #f1f5f9; }
    .code-line .ln { width: 38px; padding: 1px 8px 1px 4px; text-align: right; color: #94a3b8; background: #f8fafc; border-right: 1px solid #e2e8f0; user-select: none; flex-shrink: 0; }
    .code-line .src { padding: 1px 8px; white-space: pre-wrap; word-break: break-word; flex: 1; }
    .out-box { border: 1px solid #0f172a; border-radius: 3px; padding: 10px 12px; font-family: "JetBrains Mono", ui-monospace, Consolas, monospace; font-size: 11px; white-space: pre-wrap; word-break: break-word; background: ${config.outputTheme === 'dark' ? '#0f172a' : '#f8fafc'}; color: ${config.outputTheme === 'dark' ? '#4ade80' : '#0f172a'}; }
    .gfx-wrap { text-align: center; margin: 10px 0; }
    .gfx-wrap img { max-width: 100%; width: 480px; border: 1px solid #0f172a; }
    .sigs { display: flex; justify-content: space-between; margin-top: 36px; padding-top: 10px; }
    .sig { width: 180px; border-top: 1px solid #334155; text-align: center; padding-top: 5px; font-weight: 700; font-size: 11px; }
    .footer { margin-top: 24px; padding-top: 8px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 9.5px; color: #475569; font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    @media print {
      @page { size: A4 portrait; margin: 12mm; }
      body { background: #fff; padding: 0; }
      .sheet { box-shadow: none; padding: 0; max-width: 100%; }
      .code-line { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    ${headerHtml}
    ${metaHtml}
    ${
      config.includeAcademicSections && config.aimText.trim()
        ? `<div class="sec-title"><span>Aim / Problem Statement</span></div><p style="margin:0 0 10px;">${esc(config.aimText)}</p>`
        : ''
    }
    <div class="sec-title">
      <span>Source Code: ${esc(config.filename)}</span>
      <span style="font-family:monospace;font-weight:500;">${lines.length} lines · ${config.filename.toLowerCase().endsWith('.cpp') ? 'C++' : 'C'}</span>
    </div>
    <div class="code-box">${codeRows}</div>
    ${
      config.includeOutput
        ? `<div class="sec-title"><span>Program Execution Output</span></div><div class="out-box">${esc(config.outputText)}</div>`
        : ''
    }
    ${
      graphicsUrl
        ? `<div class="sec-title"><span>BGI Graphics Output (640 × 480 VGA)</span></div><div class="gfx-wrap"><img src="${graphicsUrl}" alt="BGI Graphics Output" /></div>`
        : ''
    }
    ${
      config.includeAcademicSections && config.conclusionText.trim()
        ? `<div class="sec-title"><span>Conclusion</span></div><p style="margin:0 0 10px;">${esc(config.conclusionText)}</p>`
        : ''
    }
    ${
      config.includeSignatureBlock
        ? `<div class="sigs"><div class="sig">Student Signature</div><div class="sig">Faculty Signature &amp; Grade</div></div>`
        : ''
    }
    <div class="footer">
      <strong>CForge Developed by Maaz Patwekar</strong>
      <span>${esc(config.template === 'dypcet' ? 'D. Y. Patil College of Engineering & Technology, Kolhapur' : config.template === 'other' ? config.otherCollegeName || 'College Name' : 'CForge Code Submission')}</span>
    </div>
  </div>
</body>
</html>`;
}
