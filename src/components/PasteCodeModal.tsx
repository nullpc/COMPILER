import React, { useState } from 'react';
import { X, ClipboardPaste, ArrowRight, Play } from 'lucide-react';

interface PasteCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertCode: (code: string, filename: string, autoRun?: boolean) => void;
}

export function PasteCodeModal({ isOpen, onClose, onInsertCode }: PasteCodeModalProps) {
  const [pastedCode, setPastedCode] = useState('');
  const [targetFilename, setTargetFilename] = useState('PASTED.C');
  const [filenameTouched, setFilenameTouched] = useState(false);

  if (!isOpen) return null;

  const detectCpp = (src: string) =>
    /\b(iostream|using\s+namespace\s+std|cout\s*<<|cin\s*>>|class\s+\w+|vector\s*<|std::)\b/.test(src);

  const handleCodeChange = (val: string) => {
    setPastedCode(val);
    if (!filenameTouched) {
      setTargetFilename(detectCpp(val) ? 'PASTED.CPP' : 'PASTED.C');
    }
  };

  const handleInsert = (autoRun: boolean) => {
    if (!pastedCode.trim()) return;
    onInsertCode(pastedCode, targetFilename.trim() || 'PASTED.C', autoRun);
    setPastedCode('');
    setFilenameTouched(false);
    onClose();
  };

  const lineCount = pastedCode ? pastedCode.split('\n').length : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="max-w-2xl w-full bg-[#0c0e14] border border-neutral-800 rounded-xl p-5 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            <ClipboardPaste size={18} className="text-purple-400" />
            <h3 className="text-base font-bold text-white">Paste C / C++ Code into CForge</h3>
          </div>
          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-xs text-neutral-400 leading-relaxed">
          Paste any C or C++ program — including heavy programs with structs, pointers, linked lists, trees, sorting, DP, STL vectors, or BGI graphics.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleInsert(false);
          }}
          className="space-y-4 text-xs"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-neutral-300 font-semibold">Target Filename</label>
              {lineCount > 0 && (
                <span className="text-[11px] font-mono text-neutral-400">
                  {lineCount} lines · {detectCpp(pastedCode) ? 'C++ Detected' : 'C Detected'}
                </span>
              )}
            </div>
            <input
              type="text"
              required
              placeholder="e.g. ASSIGNMENT.C or GRAPH.CPP"
              value={targetFilename}
              onChange={(e) => {
                setFilenameTouched(true);
                setTargetFilename(e.target.value.toUpperCase());
              }}
              className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-white font-mono text-xs focus:outline-none focus:border-purple-400"
            />
          </div>

          <div className="space-y-1">
            <label className="text-neutral-300 font-semibold">Source Code</label>
            <textarea
              rows={12}
              required
              placeholder={"#include <stdio.h>\n\nint main() {\n    printf(\"Hello from CForge!\\n\");\n    return 0;\n}"}
              value={pastedCode}
              onChange={(e) => handleCodeChange(e.target.value)}
              spellCheck={false}
              className="w-full p-3 bg-neutral-950 border border-neutral-800 rounded-lg font-mono text-xs text-neutral-200 focus:outline-none focus:border-purple-400 leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>Insert into Editor</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              onClick={() => handleInsert(true)}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-neutral-950 font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Play size={13} fill="currentColor" />
              <span>Insert &amp; Run</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
