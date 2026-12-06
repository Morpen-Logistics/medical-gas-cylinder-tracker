import { useEffect } from 'react';
import { Download, FileText, Mail, X } from 'lucide-react';

interface EmailCsvModalProps {
  open: boolean;
  recordCount: number;
  onClose: () => void;
  onDownloadEmlDraft: () => void;
  onDownloadCsvAndMailto: () => void;
}

export function EmailCsvModal({
  open,
  recordCount,
  onClose,
  onDownloadEmlDraft,
  onDownloadCsvAndMailto,
}: EmailCsvModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-csv-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Mail className="h-5 w-5 shrink-0 text-[#087fae]" aria-hidden="true" />
            <h2
              id="email-csv-title"
              className="font-display text-base font-bold text-[#0b3046]"
            >
              Email or Share Cylinder Register
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close email options"
            className="cursor-pointer rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4 text-sm text-slate-600">
          <p>
            Web browsers block standard email links (<span className="font-mono text-xs text-slate-800">mailto:</span>) from attaching local files automatically for security, and no desktop email companion was detected on this PC.
          </p>
          <p className="text-xs text-slate-500">
            Ready to send <strong className="font-mono text-slate-800 tabular-nums">{recordCount}</strong>{' '}
            {recordCount === 1 ? 'cylinder record' : 'cylinder records'} as{' '}
            <span className="font-mono text-slate-700">oxygen_cylinder_register.csv</span>:
          </p>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={onDownloadEmlDraft}
              className="flex w-full cursor-pointer items-start gap-3 rounded-lg border border-[#087fae]/30 bg-[#eef7fa] px-4 py-3 text-left transition-colors hover:bg-[#dff0f7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087fae]"
            >
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#087fae]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0b3046]">
                  Download Pre-Attached Email Draft (.eml)
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Contains the CSV file already attached inside. Open the downloaded file in Outlook Classic, Thunderbird, or Apple Mail to send immediately.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onDownloadCsvAndMailto}
              className="flex w-full cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087fae]"
            >
              <Download className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900">
                  Download CSV &amp; Open Default Email App
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Saves the CSV to your Downloads folder and opens a blank email draft for webmail or New Outlook where you can attach the file.
                </p>
              </div>
            </button>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
