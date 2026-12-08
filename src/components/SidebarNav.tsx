import { useEffect } from 'react';
import {
  Download,
  FileSpreadsheet,
  History,
  Mail,
  Printer,
  QrCode,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface SidebarNavProps {
  recordCount: number;
  canWrite: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenRegister: () => void;
  onDownloadTemplate: () => void;
  onTriggerImportCsv: () => void;
  onExportCsv: () => void;
  onExportHistoryCsv: () => void;
  onEmailCsv: () => void;
  onPrintReport: () => void;
  onRequestClearRegister: () => void;
}

function SidebarContent({
  recordCount,
  canWrite,
  onOpenRegister,
  onDownloadTemplate,
  onTriggerImportCsv,
  onExportCsv,
  onExportHistoryCsv,
  onEmailCsv,
  onPrintReport,
  onRequestClearRegister,
  onActionComplete,
}: Omit<SidebarNavProps, 'mobileOpen' | 'onCloseMobile'> & {
  onActionComplete?: () => void;
}) {
  const wrap = (fn: () => void) => () => {
    fn();
    onActionComplete?.();
  };

  const navBtnClass =
    'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-sky-50 hover:text-[#087fae] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087fae]';

  return (
    <div className="flex h-full flex-col justify-between gap-6 p-4">
      <div className="space-y-6">
        {canWrite && (
          <div>
            <p className="px-3 pb-1.5 text-xs font-semibold tracking-wide text-slate-500">
              Operations
            </p>
            <button
              type="button"
              onClick={wrap(onOpenRegister)}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg bg-[#e8f5fa] px-3 py-2.5 text-left text-sm font-semibold text-[#087fae] transition-colors hover:bg-[#d8eff7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087fae]"
            >
              <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Scan / Register</span>
            </button>
          </div>
        )}

        <div>
          <p className="px-3 pb-1.5 text-xs font-semibold tracking-wide text-slate-500">
            Data Management
          </p>
          <div className="space-y-1">
            {canWrite && (
              <>
                <button type="button" onClick={wrap(onDownloadTemplate)} className={navBtnClass}>
                  <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Download CSV Template</span>
                </button>
                <button type="button" onClick={wrap(onTriggerImportCsv)} className={navBtnClass}>
                  <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Import CSV</span>
                </button>
              </>
            )}
            <button type="button" onClick={wrap(onExportCsv)} className={navBtnClass}>
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button type="button" onClick={wrap(onExportHistoryCsv)} className={navBtnClass}>
              <History className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Export Movement History</span>
            </button>
            <button type="button" onClick={wrap(onEmailCsv)} className={navBtnClass}>
              <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Email / Share CSV</span>
            </button>
          </div>
        </div>

        <div>
          <p className="px-3 pb-1.5 text-xs font-semibold tracking-wide text-slate-500">
            Reports
          </p>
          <button type="button" onClick={wrap(onPrintReport)} className={navBtnClass}>
            <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Print Dashboard / Save PDF</span>
          </button>
        </div>
      </div>

      <div className="border-t border-slate-200 pt-4">
        {canWrite && (
          <>
            <p className="px-3 pb-1.5 text-xs font-semibold tracking-wide text-slate-500">
              Reset
            </p>
            <button
              type="button"
              onClick={wrap(onRequestClearRegister)}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Clear Register</span>
            </button>
          </>
        )}
        <p className="mt-2 px-3 text-xs text-slate-500 tabular-nums">
          {recordCount} {recordCount === 1 ? 'cylinder' : 'cylinders'} in register
        </p>
      </div>
    </div>
  );
}

export function SidebarNav(props: SidebarNavProps) {
  const { mobileOpen, onCloseMobile, ...rest } = props;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside
        aria-label="Workspace actions"
        className="no-print hidden w-56 shrink-0 border-r border-slate-200 bg-white lg:block xl:w-60"
      >
        <div className="sticky top-[61px] max-h-[calc(100vh-61px)] overflow-y-auto">
          <SidebarContent {...rest} />
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Operations menu"
        >
          <div
            className="fixed inset-0 bg-slate-900/50 transition-opacity"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="font-display text-sm font-bold text-[#0b3046]">
                Operations &amp; Data
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close menu"
                className="cursor-pointer rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarContent {...rest} onActionComplete={onCloseMobile} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
