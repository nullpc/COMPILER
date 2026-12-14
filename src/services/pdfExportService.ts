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
import { GraphicsCommand } from '../types/compiler';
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
}

export interface LoadedHeaderImage {
  dataUrl: string;
  aspect: number;
}

const headerImageCache = new Map<string, LoadedHeaderImage>();

/**
 * Returns the deployment-safe URL for the built-in ultra-crisp official DYP shield emblem PNG.
 */
export function getDypcetHeaderUrl(): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}assets/dyp-shield.png`;
}

/**
 * Loads an image URL (or object URL) into a PNG data URL + natural aspect ratio for jsPDF & HTML export.
 */
export function loadImageAsDataUrl(url: string): Promise<LoadedHeaderImage | null> {
  const cached = headerImageCache.get(url);
  if (cached) return Promise.resolve(cached);

  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 1800;
        const h = img.naturalHeight || 449;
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
        const result: LoadedHeaderImage = {
          dataUrl: canvas.toDataURL('image/png'),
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
 * Sanitize text for standard PDF WinAnsi fonts (Helvetica / Courier) so
 * non-ASCII characters never render as garbled mojibake.
 */
function sanitizePdfText(raw: string): string {
  return String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7|\u2022/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2260/g, '!=')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x20-\x7E\xA1-\xFF]/g, '?');
}

interface SyntaxSpan {
  text: string;
  rgb: [number, number, number];
  bold?: boolean;
  italic?: boolean;
}

const CODE_TOKEN_REGEX =
  /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(^[ \t]*#[^\n]*)|(\b(?:int|char|float|double|void|long|short|signed|unsigned|struct|union|enum|typedef|auto|register|static|extern|const|volatile|return|if|else|switch|case|default|while|do|for|break|continue|goto|sizeof|inline|bool|true|false|NULL|nullptr|class|public|private|protected|virtual|override|template|typename|namespace|using|new|delete|this|vector|string|stack|queue|map|set|pair|printf|scanf|clrscr|getch|puts|gets|fgets|malloc|calloc|free|cin|cout|endl|std)\b)|(\b\d+(?:\.\d+)?\b|0x[0-9a-fA-F]+\b)/gm;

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
      spans.push({ text: match[1], rgb: [100, 116, 139], italic: true }); // comment gray
    } else if (match[2]) {
      spans.push({ text: match[2], rgb: [21, 128, 61] }); // string green
    } else if (match[3]) {
      spans.push({ text: match[3], rgb: [126, 34, 206], bold: true }); // preprocessor purple
    } else if (match[4]) {
      spans.push({ text: match[4], rgb: [29, 78, 216], bold: true }); // keyword blue
    } else if (match[5]) {
      spans.push({ text: match[5], rgb: [180, 83, 9] }); // number amber
    }
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < line.length) {
    spans.push({ text: line.slice(lastIdx), rgb: [15, 23, 42] });
  }
  return spans;
}

/**
 * Wrap a single code line into segments fitting within `maxChars` columns,
 * preserving syntax colors across wrapped chunks.
 */
function wrapCodeLine(line: string, maxChars: number): string[] {
  if (line.length <= maxChars) return [line];
  const chunks: string[] = [];
  let remaining = line;
  while (remaining.length > maxChars) {
    chunks.push(remaining.slice(0, maxChars));
    remaining = remaining.slice(maxChars);
  }
  if (remaining.length > 0) chunks.push(remaining);
  return chunks;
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
 * Generate a 100% Native Vector A4 PDF document using jsPDF.
 */
export function generateNativeLabReportPdf(config: LabReportExportConfig): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const PAGE_W = 210;
  const PAGE_H = 297;
  const MARGIN_X = 14;
  const MARGIN_TOP = 14;
  const MARGIN_BOTTOM = 16;
  const CONTENT_W = PAGE_W - MARGIN_X * 2; // 182mm
  const MAX_Y = PAGE_H - MARGIN_BOTTOM;

  let y = MARGIN_TOP;

  const drawRunningHeader = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const leftLabel = sanitizePdfText(
      config.template === 'dypcet'
        ? `DYPCET · ${config.filename}`
        : config.template === 'other'
        ? `${config.otherCollegeName || 'Lab Report'} · ${config.filename}`
        : `CForge · ${config.filename}`
    );
    const rightLabel = sanitizePdfText(
      config.template === 'none'
        ? config.studentName
        : `${config.studentName}${config.rollNo ? ` (${config.rollNo})` : ''}`
    );
    doc.text(leftLabel, MARGIN_X, 9.5);
    doc.text(rightLabel, PAGE_W - MARGIN_X, 9.5, { align: 'right' });
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, 11.2, PAGE_W - MARGIN_X, 11.2);
    y = MARGIN_TOP + 2;
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > MAX_Y) {
      doc.addPage();
      drawRunningHeader();
    }
  };

  // =========================================================================
  // 1. COLLEGE / DOCUMENT HEADER (Page 1) — Infinite-Sharpness Vector Typography
  // =========================================================================
  let usedOfficialBannerWithRule = false;

  if (config.template === 'dypcet') {
    const headerStartY = y - 1;
    const rightEdge = PAGE_W - MARGIN_X; // 198 mm
    const DYP_NAVY: [number, number, number] = [11, 44, 95]; // #0B2C5F

    // Helper for crisp right-aligned mixed normal/bold text lines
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
        doc.setFont('helvetica', seg.bold ? 'bold' : 'normal');
        const w = doc.getTextWidth(seg.text);
        totalW += w;
        return w;
      });
      let cx = rightEdge - totalW;
      segments.forEach((seg, idx) => {
        doc.setFont('helvetica', seg.bold ? 'bold' : 'normal');
        doc.text(seg.text, cx, yPos);
        cx += widths[idx];
      });
    };

    // 1a. Left Accreditation Block (right-aligned beside vertical divider, flush-aligned with official letterhead)
    const dividerX = 112.0;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(23, 23, 23);
    doc.text('Accredited by NAAC', dividerX - 3, headerStartY + 9.2, { align: 'right' });
    doc.text('NBA Accredited Programs', dividerX - 3, headerStartY + 13.0, { align: 'right' });

    // Thin crisp vertical separator
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.line(dividerX, headerStartY + 6.4, dividerX, headerStartY + 14.8);

    // 1b. Official High-DPI DYP Shield Emblem (or crisp vector fallback)
    const shieldX = dividerX + 3.2;
    const shieldY = headerStartY + 0.4;
    const shieldH = 22.0;
    const shieldAspect = config.headerImageAspect && config.headerImageAspect > 0 ? config.headerImageAspect : 508 / 610;
    const shieldW = Math.min(20.0, shieldH * shieldAspect);

    if (config.headerImageDataUrl) {
      doc.addImage(config.headerImageDataUrl, 'PNG', shieldX, shieldY, shieldW, shieldH, undefined, 'FAST');
    } else {
      doc.setDrawColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
      doc.setLineWidth(0.7);
      doc.roundedRect(shieldX + 0.5, shieldY + 1, shieldW - 1, shieldH - 2, 3, 3, 'S');
      doc.setLineWidth(0.25);
      doc.roundedRect(shieldX + 1.8, shieldY + 2.3, shieldW - 3.6, shieldH - 4.6, 2, 2, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
      doc.text('DYP', shieldX + shieldW / 2, shieldY + shieldH / 2 + 1.2, { align: 'center' });
    }

    // 1c. Official College Title Lockup (100% Infinite Vector Typography)
    const tx = shieldX + shieldW + 3.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18.5);
    doc.setTextColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
    doc.text('D Y PATIL', tx, headerStartY + 6.2, { charSpace: 0.7 });

    // "COLLEGE Of" (Serif + Italic Serif)
    doc.setFont('times', 'normal');
    doc.setFontSize(11.6);
    doc.setTextColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
    const collegeWord = 'COLLEGE ';
    doc.text(collegeWord, tx, headerStartY + 11.1);
    const collegeW = doc.getTextWidth(collegeWord);
    doc.setFont('times', 'bolditalic');
    doc.setFontSize(11.8);
    doc.text('Of', tx + collegeW, headerStartY + 11.1);

    // "ENGINEERING & TECHNOLOGY"
    doc.setFont('times', 'normal');
    doc.setFontSize(11.2);
    doc.setTextColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
    doc.text('ENGINEERING & TECHNOLOGY', tx, headerStartY + 15.5);

    // "(AN EMPOWERED AUTONOMOUS INSTITUTE)"
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
    doc.text('(AN EMPOWERED AUTONOMOUS INSTITUTE)', tx, headerStartY + 19.0);

    // Subtle navy underline below Autonomous subtitle
    doc.setDrawColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
    doc.setLineWidth(0.25);
    doc.line(tx, headerStartY + 20.4, rightEdge, headerStartY + 20.4);

    // "KASABA BAWADA, KOLHAPUR"
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
    doc.text('KASABA BAWADA, KOLHAPUR', tx, headerStartY + 23.1, { charSpace: 0.25 });

    // 1d. Official Affiliation, Address, Phone, Email & Website Lines (right-aligned)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(30, 41, 59);
    doc.text(
      'Approved by AICTE, New Delhi, Recognized by Govt. of Maharashtra & Affiliated to Shivaji University, Kolhapur.',
      rightEdge,
      headerStartY + 28.0,
      { align: 'right' }
    );

    drawRightSegments(
      [
        { text: 'Address: ' },
        { text: 'Kasaba Bawada, Kolhapur-416006', bold: true },
        { text: '  |  Phone: ' },
        { text: '0231-2601431/33', bold: true }
      ],
      headerStartY + 32.0,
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
      headerStartY + 35.8,
      7.9,
      [23, 23, 23]
    );

    // 1e. Full-Width Official Navy Horizontal Rule
    doc.setDrawColor(DYP_NAVY[0], DYP_NAVY[1], DYP_NAVY[2]);
    doc.setLineWidth(0.75);
    doc.line(MARGIN_X, headerStartY + 38.8, rightEdge, headerStartY + 38.8);

    y = headerStartY + 42.2;
    usedOfficialBannerWithRule = true;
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
      doc.addImage(config.headerImageDataUrl, 'PNG', imgX, y - 1.5, imgW, imgH, undefined, 'FAST');
      y += imgH + 1.5;
    } else {
      const collegeTitle = sanitizePdfText((config.otherCollegeName || 'COLLEGE OF ENGINEERING').toUpperCase());
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(0, 0, 0);
      const wrappedTitle = doc.splitTextToSize(collegeTitle, CONTENT_W - 8);
      wrappedTitle.forEach((line: string) => {
        doc.text(line, PAGE_W / 2, y + 4.5, { align: 'center' });
        y += 5.8;
      });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text('APPROVED BY AICTE', PAGE_W / 2, y + 1.5, { align: 'center' });
      y += 4;
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(0, 0, 0);
    doc.text('STUDENT CODE SUBMISSION RECORD', PAGE_W / 2, y + 4.5, { align: 'center' });
    y += 7.5;
    doc.setFont('courier', 'normal');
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
    doc.rect(MARGIN_X, y, CONTENT_W, boxH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Student Name:', MARGIN_X + 3, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.text(sanitizePdfText(config.studentName || 'Student').toUpperCase(), MARGIN_X + 28, y + 6);

    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Code Record', PAGE_W - MARGIN_X - 3, y + 6, { align: 'right' });

    y += boxH + 4.5;
  } else {
    const showExtraRow =
      config.includeAcademicSections &&
      (config.practicalNo.trim() || config.subjectName.trim() || config.dateStr.trim());
    const boxH = showExtraRow ? 22 : 16;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.35);
    doc.rect(MARGIN_X, y, CONTENT_W, boxH, 'FD');

    const col1 = MARGIN_X + 3;
    const col2 = MARGIN_X + 76;
    const col3 = MARGIN_X + 132;

    const drawField = (label: string, value: string, xPos: number, yPos: number, maxW: number, mono = false) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(51, 65, 85);
      doc.text(label, xPos, yPos);
      const labelW = doc.getTextWidth(label) + 1.5;

      doc.setFont(mono ? 'courier' : 'helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(0, 0, 0);
      const cleanVal = sanitizePdfText(value || '-');
      const truncated = doc.splitTextToSize(cleanVal, Math.max(15, maxW - labelW))[0] || '';
      doc.text(truncated, xPos + labelW, yPos);
    };

    // Row 1
    drawField('Student Name:', (config.studentName || 'Student').toUpperCase(), col1, y + 5.2, 71);
    drawField('Roll No. / PRN:', config.rollNo, col2, y + 5.2, 54, true);
    drawField('Class:', config.yearClass, col3, y + 5.2, 48);

    // Row 2
    drawField('Academic Year:', config.academicYear, col1, y + 11.2, 71);
    drawField('Branch:', config.department, col2, y + 11.2, 102);

    // Optional Row 3 (Practical No, Subject, Date)
    if (showExtraRow) {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.line(MARGIN_X + 2, y + 14.5, PAGE_W - MARGIN_X - 2, y + 14.5);
      drawField('Practical No.:', config.practicalNo || '-', col1, y + 19.2, 71);
      drawField('Subject:', config.subjectName || '-', col2, y + 19.2, 54);
      drawField('Date:', config.dateStr || '-', col3, y + 19.2, 48);
    }

    y += boxH + 4.5;
  }

  // =========================================================================
  // 3. OPTIONAL AIM / PROBLEM STATEMENT
  // =========================================================================
  if (config.includeAcademicSections && config.aimText.trim()) {
    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text('AIM / PROBLEM STATEMENT:', MARGIN_X, y + 3);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, y + 4.5, PAGE_W - MARGIN_X, y + 4.5);
    y += 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const aimLines = doc.splitTextToSize(sanitizePdfText(config.aimText.trim()), CONTENT_W);
    for (const line of aimLines) {
      ensureSpace(5);
      doc.text(line, MARGIN_X, y + 2.5);
      y += 4.5;
    }
    y += 3;
  }

  // =========================================================================
  // 4. SOURCE CODE SECTION (Line-by-Line Vector Pagination!)
  // =========================================================================
  const cleanCode = sanitizePdfText(config.code);
  const rawCodeLines = cleanCode.split('\n');
  const langLabel = config.filename.toLowerCase().endsWith('.cpp') ? 'C++' : 'C';

  ensureSpace(18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);
  doc.text(`SOURCE CODE: ${sanitizePdfText(config.filename)}`, MARGIN_X, y + 3);

  doc.setFont('courier', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`${rawCodeLines.length} lines  *  ${langLabel}`, PAGE_W - MARGIN_X, y + 3, { align: 'right' });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(MARGIN_X, y + 4.6, PAGE_W - MARGIN_X, y + 4.6);
  y += 6.5;

  // Code box geometry & exact monospace metrics
  const fontSize = config.codeFontSize; // 8 | 9 | 10 pt
  const lineH = fontSize === 8 ? 3.7 : fontSize === 9 ? 4.2 : 4.7;
  doc.setFont('courier', 'normal');
  doc.setFontSize(fontSize);
  const charW = doc.getTextWidth('M'); // exact mm width per monospace char
  const gutterDigits = Math.max(3, String(rawCodeLines.length).length);
  const gutterW = gutterDigits * charW + 4.5;
  const codeStartX = MARGIN_X + gutterW + 2.5;
  const availCodeW = CONTENT_W - gutterW - 4.5;
  const maxCharsPerLine = Math.max(40, Math.floor(availCodeW / charW));
  const useSyntaxColor = config.codeStyle === 'syntax';

  // Expand all code lines into wrapped visual rows
  interface VisualCodeRow {
    lineNum: number | null;
    text: string;
    spans: SyntaxSpan[];
  }

  const visualRows: VisualCodeRow[] = [];
  let inBlockComment = false;

  rawCodeLines.forEach((rawLine, idx) => {
    const wrapped = wrapCodeLine(rawLine, maxCharsPerLine);
    wrapped.forEach((chunk, wIdx) => {
      let spans: SyntaxSpan[];
      if (useSyntaxColor) {
        if (inBlockComment) {
          const endIdx = chunk.indexOf('*/');
          if (endIdx === -1) {
            spans = [{ text: chunk, rgb: [100, 116, 139], italic: true }];
          } else {
            inBlockComment = false;
            spans = [
              { text: chunk.slice(0, endIdx + 2), rgb: [100, 116, 139], italic: true },
              ...tokenizeLineForPdf(chunk.slice(endIdx + 2), true)
            ];
          }
        } else {
          spans = tokenizeLineForPdf(chunk, true);
          // Track unclosed /* on this line
          const stripped = chunk.replace(/"(?:\\.|[^"\\])*"/g, '').replace(/\/\/.*$/, '');
          const lastOpen = stripped.lastIndexOf('/*');
          const lastClose = stripped.lastIndexOf('*/');
          if (lastOpen !== -1 && lastOpen > lastClose) {
            inBlockComment = true;
          }
        }
      } else {
        spans = [{ text: chunk, rgb: [0, 0, 0] }];
      }

      visualRows.push({
        lineNum: wIdx === 0 ? idx + 1 : null,
        text: chunk,
        spans
      });
    });
  });

  // Render code rows across pages with clean bordered boxes & line-number gutter
  let boxTopY = y;
  const drawCodeBoxChrome = (topY: number, bottomY: number) => {
    // Outer border
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.rect(MARGIN_X, topY, CONTENT_W, bottomY - topY, 'S');
    // Gutter divider line
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X + gutterW, topY, MARGIN_X + gutterW, bottomY);
  };

  y += 2; // top inner padding inside code box

  for (let r = 0; r < visualRows.length; r++) {
    const row = visualRows[r];

    if (y + lineH + 2 > MAX_Y) {
      // Close box on current page cleanly
      drawCodeBoxChrome(boxTopY, y + 1.5);
      doc.addPage();
      drawRunningHeader();
      boxTopY = y;
      y += 2;
    }

    // Subtle gutter background strip for this row
    doc.setFillColor(248, 250, 252);
    doc.rect(MARGIN_X + 0.15, y - 0.5, gutterW - 0.3, lineH, 'F');

    // Line number
    if (row.lineNum !== null) {
      doc.setFont('courier', 'normal');
      doc.setFontSize(fontSize - 0.5);
      doc.setTextColor(148, 163, 184);
      doc.text(String(row.lineNum), MARGIN_X + gutterW - 2, y + lineH * 0.72, { align: 'right' });
    }

    // Syntax spans
    let cx = codeStartX;
    doc.setFontSize(fontSize);
    for (const sp of row.spans) {
      if (!sp.text) continue;
      const style = sp.bold ? 'bold' : sp.italic ? 'italic' : 'normal';
      doc.setFont('courier', style);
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
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text('PROGRAM EXECUTION OUTPUT:', MARGIN_X, y + 3);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.line(MARGIN_X, y + 4.6, PAGE_W - MARGIN_X, y + 4.6);
    y += 6.5;

    const cleanOut = sanitizePdfText(
      config.outputText.trim() ||
        'CForge Runtime Engine\nProcess completed with Exit Code: 0 (Normal Termination)'
    );
    const outFontSize = 8.5;
    const outLineH = 4.0;
    doc.setFont('courier', 'normal');
    doc.setFontSize(outFontSize);
    const outCharW = doc.getTextWidth('M');
    const outMaxChars = Math.max(45, Math.floor((CONTENT_W - 8) / outCharW));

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
        doc.setDrawColor(71, 85, 105);
      }
      doc.setLineWidth(0.35);
      doc.rect(MARGIN_X, y, CONTENT_W, boxH, 'FD');

      doc.setFont('courier', 'normal');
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

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      doc.text('BGI GRAPHICS OUTPUT (640 x 480 VGA):', MARGIN_X, y + 3);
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
  // 7. OPTIONAL CONCLUSION & SIGNATURE BLOCK
  // =========================================================================
  if (config.includeAcademicSections && config.conclusionText.trim()) {
    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text('CONCLUSION:', MARGIN_X, y + 3);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, y + 4.5, PAGE_W - MARGIN_X, y + 4.5);
    y += 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const conclLines = doc.splitTextToSize(sanitizePdfText(config.conclusionText.trim()), CONTENT_W);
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

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(30, 41, 59);
    doc.text('Student Signature', MARGIN_X + 27.5, y + 14.2, { align: 'center' });
    doc.text('Faculty Signature & Grade', PAGE_W - MARGIN_X - 27.5, y + 14.2, { align: 'center' });
    y += 18;
  }

  // =========================================================================
  // 8. FOOTER WITH PAGE NUMBERS ON EVERY PAGE
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  const collegeFooter = sanitizePdfText(
    config.template === 'dypcet'
      ? 'D. Y. Patil College of Engineering & Technology, Kolhapur'
      : config.template === 'other'
      ? `${config.otherCollegeName || 'College'} (Approved by AICTE)`
      : 'CForge Code Submission'
  );

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const fy = PAGE_H - 9;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, fy - 3.5, PAGE_W - MARGIN_X, fy - 3.5);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('CForge Developed by Maaz Patwekar', MARGIN_X, fy);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(100, 116, 139);
    doc.text(collegeFooter, PAGE_W / 2, fy, { align: 'center' });

    doc.setFont('courier', 'bold');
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

  const dypShieldHtml = config.headerImageDataUrl
    ? `<img src="${config.headerImageDataUrl}" alt="DYP Emblem" class="dyp-shield-img" />`
    : `<div class="dyp-shield">DYP</div>`;

  const headerHtml =
    config.template === 'dypcet'
      ? `<div class="dyp-official">
          <div class="dyp-top">
            <div class="dyp-accred">Accredited by NAAC<br/>NBA Accredited Programs</div>
            <div class="dyp-vbar"></div>
            ${dypShieldHtml}
            <div class="dyp-title">
              <div class="dyp-name">D Y PATIL</div>
              <div class="dyp-college">COLLEGE <span class="dyp-of">Of</span></div>
              <div class="dyp-eng">ENGINEERING &amp; TECHNOLOGY</div>
              <div class="dyp-auto">(AN EMPOWERED AUTONOMOUS INSTITUTE)</div>
              <div class="dyp-loc">KASABA BAWADA, KOLHAPUR</div>
            </div>
          </div>
          <div class="dyp-meta">
            <div>Approved by AICTE, New Delhi, Recognized by Govt. of Maharashtra &amp; Affiliated to Shivaji University, Kolhapur.</div>
            <div>Address: <strong>Kasaba Bawada, Kolhapur-416006</strong> &nbsp;|&nbsp; Phone: <strong>0231-2601431/33</strong></div>
            <div>Email: info.dypcet@dypgroup.edu.in &nbsp;|&nbsp; Website: coek.dypgroup.edu.in</div>
          </div>
        </div>`
      : config.template === 'other'
      ? config.headerImageDataUrl
        ? `<div class="letterhead-wrap with-rule"><img src="${config.headerImageDataUrl}" alt="${esc(config.otherCollegeName || 'College Letterhead')}" class="letterhead-img" /></div>`
        : `<div class="header center">
          <div class="big">${esc((config.otherCollegeName || 'COLLEGE OF ENGINEERING').toUpperCase())}</div>
          <div class="sub">APPROVED BY AICTE</div>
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
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; background: #e2e8f0; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; font-size: 12px; line-height: 1.45; }
    .sheet { max-width: 210mm; margin: 0 auto; background: #fff; padding: 14mm; box-shadow: 0 10px 30px rgba(0,0,0,0.18); }
    .letterhead-wrap { margin-bottom: 10px; text-align: center; }
    .letterhead-wrap.with-rule { border-bottom: 2px solid #0f172a; padding-bottom: 8px; }
    .letterhead-img { display: block; width: 100%; max-height: 170px; object-fit: contain; margin: 0 auto; }
    .dyp-official { border-bottom: 2.5px solid #0B2C5F; padding-bottom: 10px; margin-bottom: 12px; }
    .dyp-top { display: flex; align-items: center; justify-content: flex-end; gap: 12px; }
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
    .meta-box { border: 1px solid #0f172a; background: #f8fafc; padding: 10px 12px; margin-bottom: 14px; font-size: 11px; }
    .meta-box.single { display: flex; justify-content: space-between; align-items: center; }
    .meta-box.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 12px; }
    .meta-box .span2 { grid-column: span 2; }
    .u { text-decoration: underline; font-weight: 700; }
    .sec-title { font-weight: 800; font-size: 11px; text-transform: uppercase; letter-spacing: 0.6px; border-bottom: 1px solid #0f172a; padding-bottom: 3px; margin: 14px 0 8px; display: flex; justify-content: space-between; }
    .code-box { border: 1px solid #94a3b8; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: ${config.codeFontSize + 1.5}px; line-height: 1.45; }
    .code-line { display: flex; border-bottom: 1px solid #f1f5f9; }
    .code-line .ln { width: 38px; padding: 1px 8px 1px 4px; text-align: right; color: #94a3b8; background: #f8fafc; border-right: 1px solid #e2e8f0; user-select: none; flex-shrink: 0; }
    .code-line .src { padding: 1px 8px; white-space: pre-wrap; word-break: break-word; flex: 1; }
    .out-box { border: 1px solid #0f172a; padding: 10px 12px; font-family: ui-monospace, Consolas, monospace; font-size: 11px; white-space: pre-wrap; word-break: break-word; background: ${config.outputTheme === 'dark' ? '#0f172a' : '#f8fafc'}; color: ${config.outputTheme === 'dark' ? '#4ade80' : '#0f172a'}; }
    .gfx-wrap { text-align: center; margin: 10px 0; }
    .gfx-wrap img { max-width: 100%; width: 480px; border: 1px solid #0f172a; }
    .sigs { display: flex; justify-content: space-between; margin-top: 36px; padding-top: 10px; }
    .sig { width: 180px; border-top: 1px solid #334155; text-align: center; padding-top: 5px; font-weight: 700; font-size: 11px; }
    .footer { margin-top: 24px; padding-top: 8px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 9.5px; color: #475569; font-family: monospace; }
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
      <span>${esc(config.template === 'dypcet' ? 'D. Y. Patil College of Engineering & Technology, Kolhapur' : config.template === 'other' ? `${config.otherCollegeName} (Approved by AICTE)` : 'CForge Code Submission')}</span>
    </div>
  </div>
</body>
</html>`;
}
