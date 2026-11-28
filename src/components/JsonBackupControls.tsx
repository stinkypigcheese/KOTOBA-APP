import { Download, Upload } from 'lucide-react';
import { useRef } from 'react';
import type { KotobaEntry } from '../types/kotoba';
import { parseBackupJson, serializeBackup } from '../utils/kotobaLogic';

interface JsonBackupControlsProps {
  entries: KotobaEntry[];
  onImportEntries: (entries: KotobaEntry[]) => Promise<void>;
  onNotify: (message: string) => void;
}

export default function JsonBackupControls({
  entries,
  onImportEntries,
  onNotify,
}: JsonBackupControlsProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExport = () => {
    const json = serializeBackup(entries);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `kotoba-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Exported ${entries.length} ${entries.length === 1 ? 'word' : 'words'} to JSON`);
  };

  const handleFileSelected = async (file: File) => {
    try {
      const text = await file.text();
      const { entries: parsedEntries, error } = parseBackupJson(text);
      if (error) {
        onNotify(error);
        return;
      }
      await onImportEntries(parsedEntries);
    } catch {
      onNotify('Could not read that JSON file');
    }
  };

  return (
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={handleExport}
        className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-[#2B2E34] bg-[#1A1C1F] text-[#CFCBC2] hover:border-[#3E434C] hover:text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC]"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        Export JSON
      </button>

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-lg border border-[#2B2E34] bg-[#1A1C1F] text-[#CFCBC2] hover:border-[#3E434C] hover:text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6CA0DC]"
      >
        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
        Import JSON
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        aria-label="Import Kotoba JSON backup file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleFileSelected(file);
            e.target.value = '';
          }
        }}
      />
    </div>
  );
}
