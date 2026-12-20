import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Printer,
  Building2,
  Download,
  Loader2,
  FileCode,
  Terminal,
  FileCheck,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Shapes,
  CheckCircle2,
  ImagePlus,
  Trash2
} from 'lucide-react';
import { GraphicsCommand, LabGradingReport } from '../types/compiler';
import { renderBgiToDataUrl } from '../engine/bgiRenderer';
import {
  CollegeTemplate,
  LabReportExportConfig,
  LoadedHeaderImage,
  LoadedPdfFonts,
  PdfCodeFontSize,
  PdfCodeStyle,
  PdfOutputTheme,
  buildReportFileName,
  buildStandaloneHtmlReport,
  generateNativeLabReportPdf,
  getDypcetHeaderUrl,
  loadImageAsDataUrl,
  loadPdfFonts
} from '../services/pdfExportService';

interface LabReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  code: string;
  filename: string;
  outputLogs: string[];
  graphicsCommands?: GraphicsCommand[];
  labGradingReport?: LabGradingReport | null;
}

export type { CollegeTemplate };

export const DYPCET_UG_BRANCHES = [
  'Computer Science & Engineering (CSE)',
  'Artificial Intelligence & Machine Learning (AI & ML)',
  'Data Science',
  'Electronics & Telecommunication Engineering (E&TC)',
  'Mechanical Engineering',
  'Civil Engineering',
  'Chemical Engineering',
  'Architecture (B.Arch)'
] as const;

export const DYPCET_PG_BRANCHES = [
  'Computer Science and Engineering (CSE)',
  'Electronics and Telecommunication Engineering (E&TC)'
] as const;

export const DYPCET_BRANCHES = [
  ...DYPCET_UG_BRANCHES,
  ...DYPCET_PG_BRANCHES
] as const;

export const CLASS_YEAR_OPTIONS = [
  'Class / Year',
  'FY - First Year',
  'SY - Second Year',
  'TY - Third Year',
  'Final Year (B.Tech)',
  'Fifth Year (B.Arch)',
  'M.Tech FY - First Year',
  'M.Tech SY - Second Year'
] as const;

export const ACADEMIC_YEAR_OPTIONS = [
  'Academic Year',
  '2024-25',
  '2025-26',
  '2026-27',
  '2027-28',
  '2028-29',
  '2029-30'
] as const;

export function LabReportModal({
  isOpen,
  onClose,
  code,
  filename,
  outputLogs,
  graphicsCommands = [],
  labGradingReport = null
}: LabReportModalProps) {
  const [template, setTemplate] = useState<CollegeTemplate>(() => {
    try {
      const saved = localStorage.getItem('turboc_lab_template');
      if (saved === 'other' || saved === 'dypcet' || saved === 'none') return saved;
    } catch {}
    return 'dypcet';
  });

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const [otherCollegeName, setOtherCollegeName] = useState(() => {
    try {
      const saved = localStorage.getItem('turboc_other_college_name_v2');
      if (saved && saved.trim()) return saved;
    } catch {}
    return 'College Name';
  });

  const [studentName, setStudentName] = useState(() => {
    try {
      const saved = localStorage.getItem('turboc_student_name');
      if (saved && saved !== 'Maaz Patwekar' && saved !== 'Student Name') return saved;
    } catch {}
    return '';
  });
  const [rollNo, setRollNo] = useState(() => {
    try {
      const saved = localStorage.getItem('turboc_student_roll');
      if (saved && saved !== '23CSE101' && saved !== 'Roll No') return saved;
    } catch {}
    return '';
  });
  const [department, setDepartment] = useState(() => {
    try {
      return localStorage.getItem('turboc_student_dept') || 'Department / Branch';
    } catch {
      return 'Department / Branch';
    }
  });
  const [yearClass, setYearClass] = useState(() => {
    try {
      const saved = localStorage.getItem('turboc_student_class');
      if (saved && saved !== 'S.Y. B.Tech') return saved;
    } catch {}
    return 'Class / Year';
  });
  const [academicYear, setAcademicYear] = useState(() => {
    try {
      const saved = localStorage.getItem('turboc_academic_year');
      if (saved && saved !== '2025 - 2026') return saved;
    } catch {}
    return 'Academic Year';
  });

  // Formatting & content toggles
  const [includeOutput, setIncludeOutput] = useState(true);
  const [includeGraphics, setIncludeGraphics] = useState(true);
  const [codeFontSize, setCodeFontSize] = useState<PdfCodeFontSize>(9);
  const [codeStyle, setCodeStyle] = useState<PdfCodeStyle>('syntax');
  const [outputTheme, setOutputTheme] = useState<PdfOutputTheme>('light');

  // Optional academic sections (Practical No, Subject, Date, Aim, Conclusion, Signatures)
  const [showAcademicDrawer, setShowAcademicDrawer] = useState(false);
  const [includeAcademicSections, setIncludeAcademicSections] = useState(false);
  const [practicalNo, setPracticalNo] = useState('Practical 01');
  const [subjectName, setSubjectName] = useState('Programming in C / C++');
  const [dateStr, setDateStr] = useState(() => new Date().toLocaleDateString('en-GB'));
  const [aimText, setAimText] = useState('');
  const [conclusionText, setConclusionText] = useState('');
  const [includeSignatureBlock, setIncludeSignatureBlock] = useState(false);

  // Custom input mode toggles for Class / Year & Academic Year dropdowns
  const [isCustomClass, setIsCustomClass] = useState(
    () => !(CLASS_YEAR_OPTIONS as readonly string[]).includes(yearClass)
  );
  const [isCustomAcademicYear, setIsCustomAcademicYear] = useState(
    () => !(ACADEMIC_YEAR_OPTIONS as readonly string[]).includes(academicYear)
  );

  // Official DYPCET letterhead + optional custom uploaded college letterhead + embedded PDF fonts
  const dypcetHeaderUrl = useMemo(() => getDypcetHeaderUrl(), []);
  const [dypcetHeaderData, setDypcetHeaderData] = useState<LoadedHeaderImage | null>(null);
  const [pdfFonts, setPdfFonts] = useState<LoadedPdfFonts | null>(null);
  const [customHeaderData, setCustomHeaderData] = useState<LoadedHeaderImage | null>(() => {
    try {
      const saved = localStorage.getItem('turboc_custom_header_img');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.dataUrl === 'string' && typeof parsed.aspect === 'number') {
          return parsed as LoadedHeaderImage;
        }
      }
    } catch {}
    return null;
  });
  const headerFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    loadImageAsDataUrl(dypcetHeaderUrl).then((res) => {
      if (active && res) setDypcetHeaderData(res);
    });
    loadPdfFonts().then((fonts) => {
      if (active && fonts) setPdfFonts(fonts);
    });
    return () => {
      active = false;
    };
  }, [isOpen, dypcetHeaderUrl]);

  // Keep Practical No & Aim synced with the active graded lab assignment report
  const lastSyncedLabKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen || !labGradingReport) return;
    const syncKey = `${labGradingReport.assignmentId}:${labGradingReport.verificationCode}`;
    if (lastSyncedLabKeyRef.current !== syncKey) {
      lastSyncedLabKeyRef.current = syncKey;
      const formattedNo = /^practical\s/i.test(labGradingReport.practicalNo.trim())
        ? labGradingReport.practicalNo.trim()
        : `Practical ${labGradingReport.practicalNo.trim() || '01'}`;
      setPracticalNo(formattedNo);
      setAimText(labGradingReport.aim || '');
      setIncludeAcademicSections(true);
    }
  }, [isOpen, labGradingReport]);

  const handleUploadCustomHeader = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) return;
      loadImageAsDataUrl(rawUrl).then((loaded) => {
        if (!loaded) return;
        setCustomHeaderData(loaded);
        try {
          if (loaded.dataUrl.length < 1_800_000) {
            localStorage.setItem('turboc_custom_header_img', JSON.stringify(loaded));
          }
        } catch {}
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleClearCustomHeader = () => {
    setCustomHeaderData(null);
    try {
      localStorage.removeItem('turboc_custom_header_img');
    } catch {}
  };

  const graphicsPreviewUrl = useMemo(() => {
    if (!isOpen || !graphicsCommands || graphicsCommands.length === 0) return null;
    return renderBgiToDataUrl(graphicsCommands);
  }, [isOpen, graphicsCommands]);

  const handleSelectTemplate = (selected: CollegeTemplate) => {
    setTemplate(selected);
    try {
      localStorage.setItem('turboc_lab_template', selected);
    } catch {}
  };

  const handleSaveOtherCollegeMeta = (name: string) => {
    setOtherCollegeName(name);
    try {
      localStorage.setItem('turboc_other_college_name_v2', name);
    } catch {}
  };

  const handleSaveStudentMeta = (
    sName: string,
    rNo: string,
    dept: string,
    yClass?: string,
    acadYear?: string
  ) => {
    setStudentName(sName);
    setRollNo(rNo);
    setDepartment(dept);
    if (yClass !== undefined) setYearClass(yClass);
    if (acadYear !== undefined) setAcademicYear(acadYear);
    try {
      localStorage.setItem('turboc_student_name', sName);
      localStorage.setItem('turboc_student_roll', rNo);
      localStorage.setItem('turboc_student_dept', dept);
      if (yClass !== undefined) localStorage.setItem('turboc_student_class', yClass);
      if (acadYear !== undefined) localStorage.setItem('turboc_academic_year', acadYear);
    } catch {}
  };

  const outputText =
    outputLogs.length > 0
      ? outputLogs.join('\n')
      : 'CForge Runtime Engine\nProcess completed with Exit Code: 0 (Normal Termination)';

  const buildConfig = (
    resolvedHeader?: LoadedHeaderImage | null,
    resolvedFonts?: LoadedPdfFonts | null
  ): LabReportExportConfig => {
    const activeHeader =
      resolvedHeader !== undefined
        ? resolvedHeader
        : template === 'dypcet'
        ? dypcetHeaderData
        : template === 'other'
        ? customHeaderData
        : null;

    return {
      template,
      otherCollegeName,
      studentName,
      rollNo,
      department,
      yearClass,
      academicYear,
      filename,
      code,
      outputText,
      graphicsCommands,
      includeOutput,
      includeGraphics: includeGraphics && Boolean(graphicsPreviewUrl),
      includeAcademicSections: includeAcademicSections || Boolean(labGradingReport),
      practicalNo: practicalNo || labGradingReport?.practicalNo || '',
      subjectName,
      dateStr,
      aimText: aimText || labGradingReport?.aim || '',
      conclusionText,
      includeSignatureBlock,
      codeFontSize,
      codeStyle,
      outputTheme,
      headerImageDataUrl: activeHeader?.dataUrl ?? null,
      headerImageAspect: activeHeader?.aspect,
      pdfFonts: resolvedFonts !== undefined ? resolvedFonts : pdfFonts,
      labGradingReport
    };
  };

  const flashFeedback = (msg: string) => {
    setExportFeedback(msg);
    setTimeout(() => setExportFeedback(null), 3500);
  };

  // Native Vector PDF download (instant, zero html2canvas crashes, embedded JetBrains Mono + Liberation Sans!)
  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      // Ensure official DYPCET banner and crisp embedded TrueType fonts are loaded in parallel
      const [activeHeader, activeFonts] = await Promise.all([
        template === 'dypcet'
          ? dypcetHeaderData
            ? Promise.resolve(dypcetHeaderData)
            : loadImageAsDataUrl(dypcetHeaderUrl)
          : Promise.resolve(template === 'other' ? customHeaderData : null),
        pdfFonts ? Promise.resolve(pdfFonts) : loadPdfFonts()
      ]);
      if (template === 'dypcet' && activeHeader && !dypcetHeaderData) {
        setDypcetHeaderData(activeHeader);
      }
      if (activeFonts && !pdfFonts) {
        setPdfFonts(activeFonts);
      }
      await new Promise((r) => setTimeout(r, 30));

      const config = buildConfig(activeHeader, activeFonts);
      const doc = generateNativeLabReportPdf(config);
      const totalPages = doc.getNumberOfPages();
      const finalFileName = buildReportFileName(config, 'pdf');

      const blob = doc.output('blob');
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = finalFileName;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);
      }, 15000);

      flashFeedback(`Downloaded crisp vector PDF (${totalPages} ${totalPages === 1 ? 'page' : 'pages'})`);
    } catch (err: any) {
      console.error('Native PDF generation error:', err);
      flashFeedback('PDF export failed — opening clean print dialog instead.');
      setTimeout(() => window.print(), 250);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Download self-contained styled HTML report
  const handleDownloadHtml = async () => {
    let activeHeader: LoadedHeaderImage | null = null;
    if (template === 'dypcet') {
      activeHeader = dypcetHeaderData || (await loadImageAsDataUrl(dypcetHeaderUrl));
      if (activeHeader && !dypcetHeaderData) setDypcetHeaderData(activeHeader);
    } else if (template === 'other') {
      activeHeader = customHeaderData;
    }
    const config = buildConfig(activeHeader);
    const htmlContent = buildStandaloneHtmlReport(config);
    const finalFileName = buildReportFileName(config, 'html');
    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = finalFileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 10000);
    flashFeedback('Downloaded self-contained printable HTML sheet');
  };

  const handleBrowserPrint = () => {
    setTimeout(() => window.print(), 120);
  };

  if (!isOpen) return null;

  const linesOfCode = code.split('\n');
  const linesPerPageApprox = codeFontSize === 8 ? 58 : codeFontSize === 9 ? 50 : 44;
  const estPages = Math.max(
    1,
    Math.ceil(
      (linesOfCode.length +
        (includeOutput ? Math.min(20, outputText.split('\n').length + 4) : 0) +
        (graphicsPreviewUrl && includeGraphics ? 25 : 0) +
        14) /
        linesPerPageApprox
    )
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs overflow-y-auto p-2 sm:p-6 print-modal-container">
      {/* Generating PDF Loading Overlay */}
      {isGeneratingPdf && (
        <div className="fixed inset-0 z-70 bg-black/80 flex flex-col items-center justify-center p-6 no-print">
          <div className="p-6 bg-neutral-900 border border-neutral-700 rounded-2xl flex flex-col items-center gap-3 text-center max-w-sm shadow-2xl">
            <Loader2 size={32} className="text-emerald-400 animate-spin" />
            <div className="font-bold text-white text-sm">Building Native Vector PDF...</div>
            <p className="text-xs text-neutral-400">
              Paginating {linesOfCode.length} lines cleanly across A4 pages
            </p>
          </div>
        </div>
      )}

      {/* Main Modal Dialog */}
      <div className="max-w-5xl w-full mx-auto my-3 sm:my-8 bg-[#0c0e14] border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden print-modal-content">
        {/* Top Header Bar */}
        <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-900 text-neutral-100 no-print select-none shrink-0">
          <div className="flex items-center gap-2.5">
            <FileCheck className="text-amber-400" size={18} />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                Export Student Code &amp; Lab Report (Vector PDF)
              </h2>
              <p className="text-xs text-neutral-400">
                Crisp selectable A4 PDF with automatic multi-page wrapping &amp; zero cut-off lines
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
            aria-label="Close export dialog"
          >
            <X size={18} />
          </button>
        </div>

        {/* Configuration Toolbar - Hidden on print */}
        <div className="bg-neutral-950 border-b border-neutral-800 p-4 sm:p-5 space-y-4 no-print text-xs text-neutral-300 shrink-0">
          {/* Template Selection Radio */}
          <div className="space-y-1.5">
            <label className="font-semibold text-white flex items-center gap-2">
              <Building2 size={14} className="text-amber-400" />
              <span>College Header Option:</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5">
              <label
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer ${
                  template === 'dypcet'
                    ? 'border-amber-400 bg-amber-950/20 text-white shadow-sm'
                    : 'border-neutral-800 bg-neutral-900/60 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <input
                  type="radio"
                  name="collegeTemplate"
                  checked={template === 'dypcet'}
                  onChange={() => handleSelectTemplate('dypcet')}
                  className="mt-0.5 accent-amber-400"
                />
                <div>
                  <div className="font-bold text-white text-xs">DYPCET Student</div>
                  <p className="text-[10px] text-neutral-400 mt-0.5">
                    D. Y. Patil College of Engineering &amp; Technology (Autonomous)
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer ${
                  template === 'other'
                    ? 'border-blue-400 bg-blue-950/20 text-white shadow-sm'
                    : 'border-neutral-800 bg-neutral-900/60 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <input
                  type="radio"
                  name="collegeTemplate"
                  checked={template === 'other'}
                  onChange={() => handleSelectTemplate('other')}
                  className="mt-0.5 accent-blue-400"
                />
                <div>
                  <div className="font-bold text-white text-xs">Outside of DYPCET</div>
                  <p className="text-[10px] text-neutral-400 mt-0.5">
                    Custom College Name
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer ${
                  template === 'none'
                    ? 'border-emerald-400 bg-emerald-950/20 text-white shadow-sm'
                    : 'border-neutral-800 bg-neutral-900/60 text-neutral-400 hover:border-neutral-700'
                }`}
              >
                <input
                  type="radio"
                  name="collegeTemplate"
                  checked={template === 'none'}
                  onChange={() => handleSelectTemplate('none')}
                  className="mt-0.5 accent-emerald-400"
                />
                <div>
                  <div className="font-bold text-white text-xs">Without College Name</div>
                  <p className="text-[10px] text-neutral-400 mt-0.5">
                    Only Student Name (No college banner)
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Outside DYPCET College Field + Optional Letterhead Upload */}
          {template === 'other' && (
            <div className="p-2.5 bg-neutral-900/80 border border-neutral-800 rounded-xl space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] text-neutral-300 font-semibold">
                  College Name
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={headerFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadCustomHeader}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => headerFileInputRef.current?.click()}
                    className="px-2.5 py-1 bg-neutral-800/90 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 hover:text-white rounded-lg text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <ImagePlus size={12} className="text-neutral-400" />
                    <span>{customHeaderData ? 'Change Header Image' : 'Header Image (Optional)'}</span>
                  </button>
                  {customHeaderData && (
                    <button
                      type="button"
                      onClick={handleClearCustomHeader}
                      className="px-2 py-1 bg-red-950/40 hover:bg-red-900/50 border border-red-800/60 text-red-300 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                      title="Remove uploaded letterhead image"
                    >
                      <Trash2 size={12} />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
              <input
                type="text"
                value={otherCollegeName}
                placeholder="College Name"
                onChange={(e) => handleSaveOtherCollegeMeta(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white font-medium focus:outline-none focus:border-blue-400 text-xs"
              />
            </div>
          )}

          {/* Student Details */}
          {template === 'none' ? (
            <div className="space-y-1">
              <label className="text-[11px] text-neutral-400 font-semibold">
                Student Full Name{' '}
                <span className="text-neutral-500 font-normal">
                  (Only name will be printed on the code sheet)
                </span>
              </label>
              <input
                type="text"
                value={studentName}
                placeholder="Student Name"
                onChange={(e) =>
                  handleSaveStudentMeta(e.target.value, rollNo, department, yearClass, academicYear)
                }
                className="w-full sm:w-1/2 px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white placeholder:text-neutral-500 font-medium"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-neutral-400">Student Name</label>
                <input
                  type="text"
                  value={studentName}
                  placeholder="Student Name"
                  onChange={(e) =>
                    handleSaveStudentMeta(e.target.value, rollNo, department, yearClass, academicYear)
                  }
                  className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white placeholder:text-neutral-500 font-medium"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-neutral-400">Roll No. / PRN</label>
                <input
                  type="text"
                  value={rollNo}
                  placeholder="Roll No"
                  onChange={(e) =>
                    handleSaveStudentMeta(studentName, e.target.value, department, yearClass, academicYear)
                  }
                  className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white placeholder:text-neutral-500 font-medium font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-neutral-400">Class / Year</label>
                {isCustomClass ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={yearClass}
                      placeholder="e.g. SY B.Tech"
                      onChange={(e) =>
                        handleSaveStudentMeta(studentName, rollNo, department, e.target.value, academicYear)
                      }
                      className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-medium text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomClass(false);
                        if (!(CLASS_YEAR_OPTIONS as readonly string[]).includes(yearClass)) {
                          handleSaveStudentMeta(studentName, rollNo, department, CLASS_YEAR_OPTIONS[0], academicYear);
                        }
                      }}
                      title="Switch back to dropdown options"
                      className="px-2 py-1.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-neutral-300 text-[10px] shrink-0 cursor-pointer"
                    >
                      List
                    </button>
                  </div>
                ) : (
                  <select
                    value={
                      (CLASS_YEAR_OPTIONS as readonly string[]).includes(yearClass)
                        ? yearClass
                        : CLASS_YEAR_OPTIONS[0]
                    }
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setIsCustomClass(true);
                        if (yearClass === 'Class / Year') {
                          handleSaveStudentMeta(studentName, rollNo, department, '', academicYear);
                        }
                      } else {
                        handleSaveStudentMeta(studentName, rollNo, department, e.target.value, academicYear);
                      }
                    }}
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-medium text-[11px]"
                  >
                    {CLASS_YEAR_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                    <option value="__custom__">Other (Custom)...</option>
                  </select>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-neutral-400">Academic Year</label>
                {isCustomAcademicYear ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={academicYear}
                      placeholder="e.g. 2026-27"
                      onChange={(e) =>
                        handleSaveStudentMeta(studentName, rollNo, department, yearClass, e.target.value)
                      }
                      className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-medium text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomAcademicYear(false);
                        if (!(ACADEMIC_YEAR_OPTIONS as readonly string[]).includes(academicYear)) {
                          handleSaveStudentMeta(studentName, rollNo, department, yearClass, ACADEMIC_YEAR_OPTIONS[0]);
                        }
                      }}
                      title="Switch back to dropdown options"
                      className="px-2 py-1.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-neutral-300 text-[10px] shrink-0 cursor-pointer"
                    >
                      List
                    </button>
                  </div>
                ) : (
                  <select
                    value={
                      (ACADEMIC_YEAR_OPTIONS as readonly string[]).includes(academicYear)
                        ? academicYear
                        : ACADEMIC_YEAR_OPTIONS[0]
                    }
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setIsCustomAcademicYear(true);
                        if (academicYear === 'Academic Year') {
                          handleSaveStudentMeta(studentName, rollNo, department, yearClass, '');
                        }
                      } else {
                        handleSaveStudentMeta(studentName, rollNo, department, yearClass, e.target.value);
                      }
                    }}
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-medium text-[11px]"
                  >
                    {ACADEMIC_YEAR_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                    <option value="__custom__">Other (Custom)...</option>
                  </select>
                )}
              </div>
              <div className="space-y-1 col-span-2 sm:col-span-1">
                <label className="text-[11px] text-neutral-400">Branch / Department</label>
                {template === 'dypcet' ? (
                  <select
                    value={
                      (DYPCET_BRANCHES as readonly string[]).includes(department)
                        ? department
                        : DYPCET_UG_BRANCHES[0]
                    }
                    onChange={(e) =>
                      handleSaveStudentMeta(studentName, rollNo, e.target.value, yearClass, academicYear)
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-medium text-[11px]"
                  >
                    <optgroup label="Undergraduate (B.Tech & B.Arch)">
                      {DYPCET_UG_BRANCHES.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Postgraduate (M.Tech)">
                      {DYPCET_PG_BRANCHES.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={department}
                    placeholder="e.g. Computer Engineering / BCA / B.Sc CS"
                    onChange={(e) =>
                      handleSaveStudentMeta(studentName, rollNo, e.target.value, yearClass, academicYear)
                    }
                    className="w-full px-2.5 py-1.5 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-medium text-[11px]"
                  />
                )}
              </div>
            </div>
          )}

          {/* PDF Layout & Print Style Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-neutral-800/80">
            <div className="flex flex-wrap items-center gap-3">
              {/* Code Color Style */}
              <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-800 rounded-lg p-1">
                <span className="text-[10px] text-neutral-400 px-1.5 font-semibold">Code:</span>
                <button
                  type="button"
                  onClick={() => setCodeStyle('syntax')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    codeStyle === 'syntax' ? 'bg-blue-600 text-white' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Syntax Color
                </button>
                <button
                  type="button"
                  onClick={() => setCodeStyle('bw')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    codeStyle === 'bw' ? 'bg-neutral-200 text-black font-bold' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Ink-Saver B&amp;W
                </button>
              </div>

              {/* Output Box Theme */}
              <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-800 rounded-lg p-1">
                <span className="text-[10px] text-neutral-400 px-1.5 font-semibold">Output:</span>
                <button
                  type="button"
                  onClick={() => setOutputTheme('light')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    outputTheme === 'light' ? 'bg-neutral-200 text-black font-bold' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Light (Print)
                </button>
                <button
                  type="button"
                  onClick={() => setOutputTheme('dark')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    outputTheme === 'dark' ? 'bg-emerald-600 text-black font-bold' : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Dark Console
                </button>
              </div>

              {/* Font Size */}
              <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-800 rounded-lg p-1">
                <span className="text-[10px] text-neutral-400 px-1.5 font-semibold">Size:</span>
                {([8, 9, 10] as PdfCodeFontSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setCodeFontSize(sz)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                      codeFontSize === sz ? 'bg-amber-400 text-black font-bold' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {sz}pt
                  </button>
                ))}
              </div>
            </div>

            {/* Expandable Formal Lab Report Fields Toggle */}
            <button
              type="button"
              onClick={() => setShowAcademicDrawer((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-lg text-[11px] font-semibold text-amber-300 cursor-pointer transition-colors"
            >
              <SlidersHorizontal size={12} />
              <span>Aim, Practical No. &amp; Signature</span>
              {showAcademicDrawer ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>

          {/* Optional Academic Details Drawer */}
          {showAcademicDrawer && (
            <div className="p-3 bg-neutral-900/70 border border-neutral-800 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer text-white font-semibold">
                  <input
                    type="checkbox"
                    checked={includeAcademicSections}
                    onChange={(e) => setIncludeAcademicSections(e.target.checked)}
                    className="accent-amber-400 w-3.5 h-3.5"
                  />
                  <span>Include Practical No., Subject, Date, Aim &amp; Conclusion</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-neutral-200 font-medium">
                  <input
                    type="checkbox"
                    checked={includeSignatureBlock}
                    onChange={(e) => setIncludeSignatureBlock(e.target.checked)}
                    className="accent-amber-400 w-3.5 h-3.5"
                  />
                  <span>Include Student &amp; Faculty Signature Lines</span>
                </label>
              </div>

              {includeAcademicSections && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] text-neutral-400">Practical / Exp. No.</label>
                      <input
                        type="text"
                        value={practicalNo}
                        onChange={(e) => setPracticalNo(e.target.value)}
                        placeholder="e.g. Practical 04"
                        className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-neutral-400">Subject Name</label>
                      <input
                        type="text"
                        value={subjectName}
                        onChange={(e) => setSubjectName(e.target.value)}
                        placeholder="e.g. Data Structures in C"
                        className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-neutral-400">Date</label>
                      <input
                        type="text"
                        value={dateStr}
                        onChange={(e) => setDateStr(e.target.value)}
                        placeholder="DD/MM/YYYY"
                        className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] text-neutral-400">Aim / Problem Statement (Optional)</label>
                      <textarea
                        rows={2}
                        value={aimText}
                        onChange={(e) => setAimText(e.target.value)}
                        placeholder="Write a C/C++ program to implement..."
                        className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white text-xs resize-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-neutral-400">Conclusion (Optional)</label>
                      <textarea
                        rows={2}
                        value={conclusionText}
                        onChange={(e) => setConclusionText(e.target.value)}
                        placeholder="Thus, the program was implemented and verified successfully."
                        className="w-full px-2.5 py-1.5 bg-neutral-950 border border-neutral-700 rounded-lg text-white text-xs resize-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Export Actions & Output Toggles (positioned above preview for instant access on long code) */}
        <div className="w-full px-4 sm:px-5 py-3.5 bg-[#0a0c10] border-b-2 border-neutral-800 flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-300 no-print shrink-0">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer text-neutral-200 font-medium select-none">
              <input
                type="checkbox"
                checked={includeOutput}
                onChange={(e) => setIncludeOutput(e.target.checked)}
                className="accent-amber-400 rounded w-4 h-4 cursor-pointer"
              />
              <span>Include Output</span>
            </label>

            {graphicsPreviewUrl && (
              <label className="flex items-center gap-2 cursor-pointer text-purple-300 font-medium select-none">
                <input
                  type="checkbox"
                  checked={includeGraphics}
                  onChange={(e) => setIncludeGraphics(e.target.checked)}
                  className="accent-purple-400 rounded w-4 h-4 cursor-pointer"
                />
                <span>Include BGI Graphics</span>
              </label>
            )}

            {exportFeedback && (
              <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <CheckCircle2 size={14} />
                <span>{exportFeedback}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg text-xs font-medium cursor-pointer transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="px-3.5 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Download standalone styled HTML report"
            >
              <FileCode size={14} className="text-purple-400" />
              <span>HTML</span>
            </button>
            <button
              type="button"
              onClick={handleBrowserPrint}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Open browser print dialog"
            >
              <Printer size={14} />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-neutral-950 font-bold rounded-lg text-xs flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-950/40 transition-colors"
              title="Download PDF"
            >
              <Download size={15} />
              <span>{isGeneratingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
          </div>
        </div>

        {/* Live A4 Document Preview Container */}
        <div className="w-full p-4 sm:p-8 pb-10 bg-[#07090e] flex flex-col items-center justify-start min-h-[420px] overflow-x-auto">
          <div className="w-full max-w-[210mm] mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-400 select-none px-1 no-print">
            <span className="font-semibold text-neutral-300 flex items-center gap-1.5">
              <FileCheck size={14} className="text-amber-400" />
              <span>Live Document Preview</span>
            </span>
            <span className="text-[11px] font-mono text-neutral-400">
              A4 Portrait · {linesOfCode.length} lines · ~{estPages} {estPages === 1 ? 'page' : 'pages'} · 100% Vector Text
            </span>
          </div>

          <div
            id="lab-report-sheet"
            style={{ backgroundColor: '#ffffff', color: '#000000' }}
            className="bg-white text-black w-full max-w-[210mm] p-6 sm:p-10 shadow-[0_10px_35px_rgba(0,0,0,0.6)] border border-neutral-300 print-sheet font-sans text-xs leading-normal rounded-xs mb-4"
          >
            {/* Header 1: Official Ultra-HD DYPCET Full Letterhead Banner */}
            {template === 'dypcet' ? (
              <div className="select-none">
                <img
                  src={dypcetHeaderData?.dataUrl || dypcetHeaderUrl}
                  alt="D Y Patil College of Engineering & Technology (An Empowered Autonomous Institute), Kasaba Bawada, Kolhapur"
                  className="w-full h-auto block"
                />
              </div>
            ) : template === 'other' ? (
              customHeaderData ? (
                <div className="border-b-2 border-black pb-2 select-none">
                  <img
                    src={customHeaderData.dataUrl}
                    alt={otherCollegeName || 'College Header'}
                    className="w-full max-h-44 object-contain mx-auto block"
                  />
                </div>
              ) : (
                <div className="border-b-2 border-black pb-3 text-center select-none">
                  <div className="text-xl sm:text-2xl font-black uppercase tracking-wider text-black">
                    {otherCollegeName || 'COLLEGE NAME'}
                  </div>
                </div>
              )
            ) : (
              <div className="border-b-2 border-black pb-2 text-center select-none">
                <div className="text-base sm:text-lg font-black uppercase tracking-widest text-black">
                  STUDENT CODE SUBMISSION RECORD
                </div>
                <div className="text-[10px] text-neutral-600 font-mono font-medium mt-0.5">
                  CForge Developed by Maaz Patwekar
                </div>
              </div>
            )}

            {/* Student Information Box */}
            {template === 'none' ? (
              <div className="border border-black p-2.5 rounded-xs my-3 text-[11px] leading-relaxed bg-neutral-50 flex items-center justify-between">
                <div>
                  <span className="font-bold">Student Name: </span>
                  <span className="font-semibold underline uppercase text-xs">{studentName.trim() || '—'}</span>
                </div>
                <div className="text-[10px] font-mono text-neutral-500">Code Record</div>
              </div>
            ) : (
              <div className="border border-black p-3 rounded-xs my-3 text-[11px] leading-relaxed bg-neutral-50">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5">
                  <div>
                    <span className="font-bold">Student Name: </span>
                    <span className="font-semibold underline uppercase">{studentName.trim() || '—'}</span>
                  </div>
                  <div>
                    <span className="font-bold">Roll No. / PRN: </span>
                    <span className="font-mono font-bold">{rollNo.trim() || '—'}</span>
                  </div>
                  <div>
                    <span className="font-bold">Class / Year: </span>
                    <span>{yearClass}</span>
                  </div>
                  <div>
                    <span className="font-bold">Academic Year: </span>
                    <span>{academicYear}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="font-bold">Branch: </span>
                    <span className="font-semibold">{department}</span>
                  </div>
                  {includeAcademicSections && (practicalNo || subjectName || dateStr) && (
                    <>
                      <div className="border-t border-neutral-300 pt-1.5">
                        <span className="font-bold">Practical No.: </span>
                        <span>{practicalNo || '-'}</span>
                      </div>
                      <div className="border-t border-neutral-300 pt-1.5">
                        <span className="font-bold">Subject: </span>
                        <span>{subjectName || '-'}</span>
                      </div>
                      <div className="border-t border-neutral-300 pt-1.5">
                        <span className="font-bold">Date: </span>
                        <span className="font-mono">{dateStr || '-'}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Optional Aim */}
            {includeAcademicSections && aimText.trim() && (
              <div className="mb-3 space-y-1">
                <div className="border-b border-black pb-0.5 font-bold text-xs uppercase tracking-wider">
                  AIM / PROBLEM STATEMENT:
                </div>
                <p className="text-[11px] text-neutral-800 whitespace-pre-wrap">{aimText}</p>
              </div>
            )}

            {/* Source Code Section */}
            <div className="mb-3 space-y-1">
              <div className="flex justify-between items-baseline border-b border-black pb-1">
                <span className="font-bold text-xs uppercase tracking-wider">
                  SOURCE CODE: <span className="font-mono underline">{filename}</span>
                </span>
                <span className="text-[10px] font-mono text-neutral-600">
                  {linesOfCode.length} lines · {filename.toLowerCase().endsWith('.cpp') ? 'C++' : 'C'}
                </span>
              </div>

              <div className="border border-neutral-400 bg-white rounded-xs overflow-visible">
                <pre
                  style={{ fontSize: `${codeFontSize + 1}px` }}
                  className="font-mono leading-relaxed text-black whitespace-pre-wrap break-words m-0"
                >
                  {linesOfCode.map((line, idx) => (
                    <div key={idx} className="flex border-b border-neutral-100 last:border-b-0">
                      <span className="w-9 text-neutral-400 bg-neutral-50 border-r border-neutral-200 select-none text-right pr-2 py-0.5 font-mono shrink-0">
                        {idx + 1}
                      </span>
                      <span className="flex-1 px-2 py-0.5 font-mono">{line || ' '}</span>
                    </div>
                  ))}
                </pre>
              </div>
            </div>

            {/* Program Execution Output Section */}
            {includeOutput && (
              <div className="mb-3 space-y-1">
                <div className="flex items-center gap-1.5 border-b border-black pb-1 font-bold text-xs uppercase tracking-wider">
                  <Terminal size={13} />
                  <span>PROGRAM EXECUTION OUTPUT:</span>
                </div>
                <div
                  className={`border p-3 rounded-xs font-mono text-[10.5px] leading-relaxed ${
                    outputTheme === 'dark'
                      ? 'border-black bg-slate-900 text-[#4ade80]'
                      : 'border-neutral-500 bg-neutral-50 text-black'
                  }`}
                >
                  <pre className="whitespace-pre-wrap break-words m-0">{outputText}</pre>
                </div>
              </div>
            )}

            {/* BGI Graphics Snapshot Preview */}
            {graphicsPreviewUrl && includeGraphics && (
              <div className="mb-3 space-y-1.5">
                <div className="flex items-center gap-1.5 border-b border-black pb-1 font-bold text-xs uppercase tracking-wider">
                  <Shapes size={13} />
                  <span>BGI GRAPHICS OUTPUT (640 × 480 VGA):</span>
                </div>
                <div className="flex justify-center pt-1">
                  <img
                    src={graphicsPreviewUrl}
                    alt="BGI Graphics Output"
                    className="w-full max-w-[460px] border border-black"
                  />
                </div>
              </div>
            )}

            {/* Optional Conclusion */}
            {includeAcademicSections && conclusionText.trim() && (
              <div className="mb-3 space-y-1">
                <div className="border-b border-black pb-0.5 font-bold text-xs uppercase tracking-wider">
                  CONCLUSION:
                </div>
                <p className="text-[11px] text-neutral-800 whitespace-pre-wrap">{conclusionText}</p>
              </div>
            )}

            {/* Optional Signature Block */}
            {includeSignatureBlock && (
              <div className="mt-10 pt-4 flex items-end justify-between text-[11px] font-bold text-neutral-800">
                <div className="w-44 border-t border-black pt-1 text-center">Student Signature</div>
                <div className="w-48 border-t border-black pt-1 text-center">Faculty Signature &amp; Grade</div>
              </div>
            )}

            {/* Academic Footer */}
            <div className="mt-6 pt-2 border-t border-neutral-300 flex justify-between items-center text-[9px] text-neutral-600 font-mono">
              <div className="font-semibold text-black">CForge Developed by Maaz Patwekar</div>
              <div>
                {template === 'dypcet'
                  ? 'D. Y. Patil College of Engineering & Technology, Kolhapur'
                  : template === 'other'
                  ? otherCollegeName || 'College Name'
                  : 'CForge Code Submission'}
              </div>
              <div className="text-neutral-500">Page 1 of {estPages}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
