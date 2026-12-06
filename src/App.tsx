import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Menu } from 'lucide-react';
import { ConfirmDialog, type ConfirmDialogState } from './components/ConfirmDialog';
import { CylinderFormModal, type ModalMode } from './components/CylinderFormModal';
import { EmailCsvModal } from './components/EmailCsvModal';
import { FilterPanel } from './components/FilterPanel';
import { HistoryModal } from './components/HistoryModal';
import { InventorySection } from './components/InventorySection';
import { PartnerHeader } from './components/PartnerHeader';
import { PrintSummaryHeader } from './components/PrintSummaryHeader';
import { RegisterTable } from './components/RegisterTable';
import { SidebarNav } from './components/SidebarNav';
import { TopBar } from './components/TopBar';
import { UtilisationSection } from './components/UtilisationSection';
import {
  getFilteredInventoryRecords,
  getFilteredRegisterEntries,
} from './domain/analytics';
import { AMENDMENT_FIELD_LABELS, INITIAL_FILTERS, STORE_KEY } from './domain/constants';
import {
  buildCsvTemplate,
  buildEmailDraftEml,
  buildMovementHistoryCsv,
  buildStandardCsv,
  parseUnifiedCsvImport,
  triggerFileDownload,
} from './domain/csv';
import {
  currentEntryValues,
  currentRemainingVolume,
  loadRecordsFromStorage,
  movementDatesFromHistory,
  norm,
  saveRecordsToStorage,
} from './domain/cylinderLogic';
import type { CylinderRecord, FilterState } from './domain/types';

const PAGE_SIZE = 25;

export default function App() {
  const [records, setRecords] = useState<CylinderRecord[]>(() =>
    loadRecordsFromStorage()
  );
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [currentPage, setCurrentPage] = useState(1);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const [formModal, setFormModal] = useState<{
    open: boolean;
    mode: ModalMode;
    cylinderId: string | null;
  }>({ open: false, mode: 'register', cylinderId: null });

  const [historyCylinderId, setHistoryCylinderId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [emailModalOpen, setEmailModalOpen] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage('');
    }, 3800);
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORE_KEY) {
        setRecords(loadRecordsFromStorage());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const persistRecords = useCallback(
    (nextRecords: CylinderRecord[], successMessage?: string): boolean => {
      if (!saveRecordsToStorage(nextRecords)) {
        notify('Warning: browser storage is full or unavailable. Changes were not saved.');
        return false;
      }
      setRecords(nextRecords);
      if (successMessage) notify(successMessage);
      return true;
    },
    [notify]
  );

  const filteredInventory = useMemo(
    () => getFilteredInventoryRecords(records, filters),
    [records, filters]
  );

  const filteredEntries = useMemo(
    () => getFilteredRegisterEntries(records, filters),
    [records, filters]
  );

  const activeModalRecord = useMemo(
    () =>
      formModal.cylinderId
        ? records.find((r) => r.cylinder_id === formModal.cylinderId) || null
        : null,
    [records, formModal.cylinderId]
  );

  const activeHistoryRecord = useMemo(
    () =>
      historyCylinderId
        ? records.find((r) => r.cylinder_id === historyCylinderId) || null
        : null,
    [records, historyCylinderId]
  );

  const handleFilterChange = useCallback((patch: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setCurrentPage(1);
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
    setCurrentPage(1);
    notify('Dashboard filters reset. Saved records are unchanged.');
  }, [notify]);

  const handleOpenRegister = useCallback(() => {
    setFormModal({ open: true, mode: 'register', cylinderId: null });
  }, []);

  const handleOpenMove = useCallback((cylinderId: string) => {
    setFormModal({ open: true, mode: 'move', cylinderId });
  }, []);

  const handleOpenEdit = useCallback((cylinderId: string) => {
    setFormModal({ open: true, mode: 'edit', cylinderId });
  }, []);

  const handleDeleteCylinder = useCallback(
    (record: CylinderRecord) => {
      setConfirmState({
        open: true,
        title: `Delete ${record.cylinder_id}?`,
        message: `This will permanently delete cylinder ${record.cylinder_id} (${record.barcode_qr}) and all of its movement history from local storage.`,
        confirmLabel: 'Delete Cylinder',
        danger: true,
        onConfirm: () => {
          const next = records.filter((r) => r.cylinder_id !== record.cylinder_id);
          persistRecords(next, `Cylinder ${record.cylinder_id} and its movement history deleted.`);
        },
      });
    },
    [records, persistRecords]
  );

  const handleDeleteLatestHistoryEvent = useCallback(
    (cylinderId: string, eventIndex: number) => {
      const target = records.find((r) => r.cylinder_id === cylinderId);
      if (!target) {
        notify('Cylinder record not found.');
        return;
      }
      const history = Array.isArray(target.movement_history)
        ? target.movement_history
        : [];
      if (eventIndex !== history.length - 1) {
        notify('Only the latest history entry can be deleted.');
        return;
      }
      const deleted = history[eventIndex];
      const deletedType =
        deleted.event_type || (eventIndex === 0 ? 'Registration' : 'Movement');
      if (norm(deletedType) === 'registration') {
        notify('Registration entries cannot be deleted.');
        return;
      }

      setConfirmState({
        open: true,
        title: `Delete latest ${deletedType} entry?`,
        message: `Remove the most recent ${deletedType} entry for ${cylinderId}? Earlier cylinder history and metadata will be preserved.`,
        confirmLabel: 'Delete Entry',
        danger: true,
        onConfirm: () => {
          const remainingHistory = history.slice(0, -1);
          const restored: CylinderRecord = {
            ...target,
            movement_history: remainingHistory,
          };

          if (
            norm(deletedType) === 'update' &&
            deleted.changes &&
            typeof deleted.changes === 'object' &&
            !Array.isArray(deleted.changes)
          ) {
            Object.entries(AMENDMENT_FIELD_LABELS).forEach(([field, label]) => {
              const diff = deleted.changes?.[label];
              if (
                diff &&
                typeof diff === 'object' &&
                Object.prototype.hasOwnProperty.call(diff, 'from')
              ) {
                (restored as unknown as Record<string, unknown>)[field] = diff.from;
              }
            });
          }

          const state = currentEntryValues(restored);
          const dates = movementDatesFromHistory(remainingHistory);
          const nextRecord: CylinderRecord = {
            ...restored,
            department_ward: state.department_ward,
            service_point: state.service_point,
            content_status: state.content_status,
            operational_status: state.operational_status,
            physical_condition: state.physical_condition,
            operator_initials: state.operator_initials,
            serial_number: state.serial_number,
            notes: state.notes,
            remaining_oxygen_volume_l: currentRemainingVolume(restored),
            last_updated: remainingHistory.length
              ? remainingHistory[remainingHistory.length - 1].timestamp ||
                restored.date_scanned
              : restored.date_scanned,
            movement_started_date: dates.movement_started_date,
            movement_returned_date: dates.movement_returned_date,
          };

          const nextRecords = records.map((r) =>
            r.cylinder_id === cylinderId ? nextRecord : r
          );
          persistRecords(
            nextRecords,
            `Latest ${deletedType} entry deleted for ${cylinderId}.`
          );
        },
      });
    },
    [records, persistRecords, notify]
  );

  const handleDownloadTemplate = useCallback(() => {
    triggerFileDownload('oxygen_cylinder_import_template.csv', buildCsvTemplate());
    notify('CSV import template downloaded.');
  }, [notify]);

  const handleExportCsv = useCallback(() => {
    if (!records.length) {
      notify('There are no cylinder records to export.');
      return;
    }
    triggerFileDownload('oxygen_cylinder_register.csv', buildStandardCsv(records));
    notify('Cylinder register exported as CSV.');
  }, [records, notify]);

  const handleExportHistoryCsv = useCallback(() => {
    const csv = buildMovementHistoryCsv(records);
    if (!csv) {
      notify('There are no movement events to export.');
      return;
    }
    triggerFileDownload('oxygen_cylinder_movement_history.csv', csv);
    notify('Cylinder movement history exported as CSV.');
  }, [records, notify]);

  const tryDesktopEmailCompanion = useCallback(
    async (csv: string): Promise<'opened' | 'cancelled' | 'unavailable'> => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1400);
      try {
        const response = await fetch('http://127.0.0.1:43186/email-csv', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: csv,
          signal: controller.signal,
        });
        let result: { cancelled?: boolean } = {};
        try {
          result = (await response.json()) as { cancelled?: boolean };
        } catch {
          // ignore non-JSON body
        }
        if (response.status === 409 && result.cancelled) return 'cancelled';
        if (!response.ok) return 'unavailable';
        return 'opened';
      } catch {
        return 'unavailable';
      } finally {
        window.clearTimeout(timer);
      }
    },
    []
  );

  const handleEmailCsv = useCallback(async () => {
    if (!records.length) {
      notify('There are no cylinder records to email.');
      return;
    }
    const filename = 'oxygen_cylinder_register.csv';
    const csv = buildStandardCsv(records);
    const mime = 'text/csv;charset=utf-8';

    const companionResult = await tryDesktopEmailCompanion(csv);
    if (companionResult === 'opened') {
      notify('Default email app draft opened with the CSV attached.');
      return;
    }
    if (companionResult === 'cancelled') {
      notify('Email draft canceled.');
      return;
    }

    if (
      typeof File === 'function' &&
      typeof navigator.canShare === 'function' &&
      typeof navigator.share === 'function'
    ) {
      const file = new File(['\ufeff', csv], filename, { type: mime });
      try {
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'Oxygen Cylinder Register CSV',
            text: 'Please find the exported cylinder register attached.',
          });
          notify('CSV shared.');
          return;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          notify('Share canceled.');
          return;
        }
      }
    }

    setEmailModalOpen(true);
  }, [records, notify, tryDesktopEmailCompanion]);

  const handleDownloadEmlDraft = useCallback(() => {
    if (!records.length) {
      setEmailModalOpen(false);
      return;
    }
    const csv = buildStandardCsv(records);
    const eml = buildEmailDraftEml(csv, 'oxygen_cylinder_register.csv', records.length);
    triggerFileDownload(
      'oxygen_cylinder_register.eml',
      eml,
      'message/rfc822;charset=utf-8',
      false
    );
    setEmailModalOpen(false);
    notify('Pre-attached .eml email draft downloaded. Open it to launch your email app with the CSV attached.');
  }, [records, notify]);

  const handleDownloadCsvAndMailto = useCallback(() => {
    if (!records.length) {
      setEmailModalOpen(false);
      return;
    }
    const csv = buildStandardCsv(records);
    triggerFileDownload('oxygen_cylinder_register.csv', csv, 'text/csv;charset=utf-8');
    setEmailModalOpen(false);
    notify('CSV downloaded. Opening default email draft — attach the downloaded file.');
    window.location.href =
      'mailto:?subject=' +
      encodeURIComponent('Oxygen Cylinder Register CSV') +
      '&body=' +
      encodeURIComponent(
        'Please attach the downloaded oxygen_cylinder_register.csv file.'
      );
  }, [records, notify]);

  const handleCsvSelected = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const result = parseUnifiedCsvImport(
            String(reader.result ?? ''),
            records
          );

          if (result.mode === 'merge') {
            if (
              persistRecords(
                result.records,
                `Import complete: ${result.added} new ${result.kind} added, ${result.skipped} duplicate(s) skipped.`
              )
            ) {
              setCurrentPage(1);
            }
            return;
          }

          if (records.length > 0) {
            setConfirmState({
              open: true,
              title: 'Replace saved cylinder register?',
              message: `Replace all ${records.length} currently saved cylinder records and histories with ${result.records.length} record(s) from this CSV? Export a backup first if needed.`,
              confirmLabel: 'Replace Register',
              danger: true,
              onConfirm: () => {
                if (
                  persistRecords(
                    result.records,
                    `Import complete: ${result.records.length} record(s) loaded.`
                  )
                ) {
                  setFilters(INITIAL_FILTERS);
                  setCurrentPage(1);
                }
              },
            });
          } else {
            if (
              persistRecords(
                result.records,
                `Import complete: ${result.records.length} record(s) loaded.`
              )
            ) {
              setFilters(INITIAL_FILTERS);
              setCurrentPage(1);
            }
          }
        } catch (err) {
          notify(
            'Import failed: ' +
              (err instanceof Error ? err.message : 'Unable to parse CSV.')
          );
        }
      };
      reader.readAsText(file);
    },
    [records, persistRecords, notify]
  );

  const handlePrintReport = useCallback(() => {
    if (!records.length) {
      notify('Register or import cylinders before printing the dashboard report.');
      return;
    }
    window.print();
  }, [records.length, notify]);

  const handleRequestClearRegister = useCallback(() => {
    if (!records.length) {
      setFilters(INITIAL_FILTERS);
      setCurrentPage(1);
      notify('Register is already empty. Import a CSV or register a cylinder.');
      return;
    }
    const count = records.length;
    setConfirmState({
      open: true,
      title: 'Clear all saved cylinder records?',
      message: `This will permanently remove all ${count} cylinder records and movement histories from local storage. Export a CSV backup first if needed.`,
      confirmLabel: 'Clear Register',
      danger: true,
      onConfirm: () => {
        try {
          localStorage.removeItem(STORE_KEY);
          setRecords([]);
          setFilters(INITIAL_FILTERS);
          setCurrentPage(1);
          notify(`Cleared ${count} cylinder records from local storage.`);
        } catch (err) {
          notify(
            'Could not clear saved data: ' +
              (err instanceof Error ? err.message : 'Storage error')
          );
        }
      },
    });
  }, [records.length, notify]);

  return (
    <div id="top" className="min-h-screen bg-[#f4f7f9] text-slate-900">
      <PartnerHeader />
      <TopBar />

      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleCsvSelected}
        hidden
      />

      <div className="mx-auto flex max-w-[1680px]">
        <SidebarNav
          recordCount={records.length}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onOpenRegister={handleOpenRegister}
          onDownloadTemplate={handleDownloadTemplate}
          onTriggerImportCsv={() => csvInputRef.current?.click()}
          onExportCsv={handleExportCsv}
          onExportHistoryCsv={handleExportHistoryCsv}
          onEmailCsv={handleEmailCsv}
          onPrintReport={handlePrintReport}
          onRequestClearRegister={handleRequestClearRegister}
        />

        <main className="min-w-0 flex-1 space-y-4 p-4 sm:p-5">
          <div className="no-print flex items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#0b3046]">
                Home Dashboard
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Scan, register, and monitor medical oxygen cylinders across facilities and internal service points.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
              <span>Operations</span>
            </button>
          </div>

          <PrintSummaryHeader
            filters={filters}
            totalRecordCount={records.length}
          />

          <FilterPanel
            records={records}
            filters={filters}
            onChange={handleFilterChange}
            onReset={handleResetFilters}
          />

          <InventorySection
            filteredRecords={filteredInventory}
            filters={filters}
            totalRecordCount={records.length}
            onOpenRegister={handleOpenRegister}
          />

          <UtilisationSection records={records} filters={filters} />

          <RegisterTable
            entries={filteredEntries}
            totalRecords={records.length}
            filters={filters}
            currentPage={currentPage}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            onMove={handleOpenMove}
            onEdit={handleOpenEdit}
            onHistory={(id) => setHistoryCylinderId(id)}
            onDelete={handleDeleteCylinder}
          />
        </main>
      </div>

      <CylinderFormModal
        open={formModal.open}
        mode={formModal.mode}
        targetRecord={activeModalRecord}
        records={records}
        onClose={() =>
          setFormModal({ open: false, mode: 'register', cylinderId: null })
        }
        onSwitchToMove={(record) =>
          setFormModal({
            open: true,
            mode: 'move',
            cylinderId: record.cylinder_id,
          })
        }
        onSaveRecords={persistRecords}
        onNotify={notify}
      />

      <HistoryModal
        record={activeHistoryRecord}
        onClose={() => setHistoryCylinderId(null)}
        onDeleteLatestEvent={handleDeleteLatestHistoryEvent}
      />

      <ConfirmDialog
        state={confirmState}
        onClose={() => setConfirmState(null)}
      />

      <EmailCsvModal
        open={emailModalOpen}
        recordCount={records.length}
        onClose={() => setEmailModalOpen(false)}
        onDownloadEmlDraft={handleDownloadEmlDraft}
        onDownloadCsvAndMailto={handleDownloadCsvAndMailto}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed right-4 bottom-4 z-50 max-w-sm rounded-xl border border-slate-700 bg-[#0b3046] px-4 py-3 text-xs font-medium text-white shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
