import LZString from 'lz-string';
import { LabAssignment, ProjectFile } from '../types/compiler';

export interface SharedCodePayload {
  v: 1;
  title?: string;
  activeFile: string;
  files: ProjectFile[];
  stdin?: string;
}

const SHARE_PREFIX = '#share=';
const LAB_PREFIX = '#lab=';

function getBaseShareUrl(): string {
  if (typeof window === 'undefined') return 'https://cforge.app/';
  return `${window.location.origin}${window.location.pathname}`;
}

export function encodeCodeShareUrl(payload: Omit<SharedCodePayload, 'v'>): string {
  const fullPayload: SharedCodePayload = {
    v: 1,
    title: payload.title,
    activeFile: payload.activeFile,
    files: payload.files.map((f) => ({ name: f.name, content: f.content })),
    stdin: payload.stdin && payload.stdin.trim().length > 0 ? payload.stdin : undefined,
  };
  const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(fullPayload));
  return `${getBaseShareUrl()}${SHARE_PREFIX}${compressed}`;
}

export function decodeCodeShareFromHash(hash?: string): SharedCodePayload | null {
  const rawHash = typeof hash === 'string' ? hash : typeof window !== 'undefined' ? window.location.hash : '';
  if (!rawHash.startsWith(SHARE_PREFIX)) return null;
  try {
    const encoded = rawHash.slice(SHARE_PREFIX.length);
    if (!encoded) return null;
    const json = LZString.decompressFromEncodedURIComponent(encoded);
    if (!json) return null;
    const parsed = JSON.parse(json) as Partial<SharedCodePayload>;
    if (!Array.isArray(parsed.files) || parsed.files.length === 0) return null;
    const validFiles: ProjectFile[] = parsed.files
      .filter((f): f is ProjectFile => Boolean(f && typeof f.name === 'string' && typeof f.content === 'string'))
      .slice(0, 20);
    if (validFiles.length === 0) return null;
    const activeFile =
      typeof parsed.activeFile === 'string' && validFiles.some((f) => f.name === parsed.activeFile)
        ? parsed.activeFile
        : validFiles[0].name;
    return {
      v: 1,
      title: typeof parsed.title === 'string' ? parsed.title : undefined,
      activeFile,
      files: validFiles,
      stdin: typeof parsed.stdin === 'string' ? parsed.stdin : undefined,
    };
  } catch {
    return null;
  }
}

export function encodeLabAssignmentUrl(assignment: LabAssignment): string {
  const compact = {
    v: 1,
    id: assignment.id,
    title: assignment.title,
    practicalNo: assignment.practicalNo,
    aim: assignment.aim,
    language: assignment.language,
    starterCode: assignment.starterCode,
    extraFiles: assignment.extraFiles?.length ? assignment.extraFiles : undefined,
    testCases: assignment.testCases.map((tc) => ({
      id: tc.id,
      label: tc.label,
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      isHidden: tc.isHidden,
    })),
    author: assignment.author,
  };
  const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(compact));
  return `${getBaseShareUrl()}${LAB_PREFIX}${compressed}`;
}

export function decodeLabAssignmentFromHash(hash?: string): LabAssignment | null {
  const rawHash = typeof hash === 'string' ? hash : typeof window !== 'undefined' ? window.location.hash : '';
  if (!rawHash.startsWith(LAB_PREFIX)) return null;
  try {
    const encoded = rawHash.slice(LAB_PREFIX.length);
    if (!encoded) return null;
    const json = LZString.decompressFromEncodedURIComponent(encoded);
    if (!json) return null;
    const parsed = JSON.parse(json) as Partial<LabAssignment>;
    if (!parsed || typeof parsed.title !== 'string' || typeof parsed.starterCode !== 'string') {
      return null;
    }
    const testCases = Array.isArray(parsed.testCases)
      ? parsed.testCases
          .filter(
            (tc) =>
              tc &&
              typeof tc.id === 'string' &&
              tc.id.trim().length > 0 &&
              typeof tc.expectedOutput === 'string'
          )
          .map((tc, idx) => ({
            id: tc.id,
            label: typeof tc.label === 'string' && tc.label.trim() ? tc.label : `Test Case ${idx + 1}`,
            input: typeof tc.input === 'string' ? tc.input : '',
            expectedOutput: tc.expectedOutput,
            isHidden: Boolean(tc.isHidden),
          }))
      : [];
    const extraFiles: ProjectFile[] | undefined = Array.isArray(parsed.extraFiles)
      ? parsed.extraFiles
          .filter(
            (f): f is ProjectFile =>
              Boolean(f && typeof f.name === 'string' && f.name.trim() && typeof f.content === 'string')
          )
          .slice(0, 19)
      : undefined;
    return {
      id: typeof parsed.id === 'string' ? parsed.id : `lab-${Date.now()}`,
      title: parsed.title,
      practicalNo: typeof parsed.practicalNo === 'string' ? parsed.practicalNo : '01',
      aim: typeof parsed.aim === 'string' ? parsed.aim : parsed.title,
      language: parsed.language === 'cpp' ? 'cpp' : 'c',
      starterCode: parsed.starterCode,
      extraFiles: extraFiles?.length ? extraFiles : undefined,
      testCases,
      author: typeof parsed.author === 'string' ? parsed.author : undefined,
    };
  } catch {
    return null;
  }
}

export function clearUrlHash(): void {
  if (typeof window === 'undefined') return;
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  } catch {
    // Ignore restricted history API contexts
  }
}
