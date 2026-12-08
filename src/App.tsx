import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { Menu } from 'lucide-react';
import { AdminAccessModal } from './components/AdminAccessModal';
import { AuthGate } from './components/AuthGate';
import { ConfirmDialog, type ConfirmDialogState } from './components/ConfirmDialog';
import {
  CylinderFormModal,
  type HospitalScopeConfig,
  type ModalMode,
} from './components/CylinderFormModal';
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
} from './domain/cylinderLogic';
import {
  loadAuthIdentity,
  subscribeCylinders,
  syncCylinderDeltaToFirestore,
  toCylinderDocId,
  toHospitalId,
  type CloudCylinderRecord,
  type UserProfileDoc,
} from './domain/firebaseSync';
import type { CylinderRecord, FilterState } from './domain/types';
import { auth, googleProvider } from './firebase';

const PAGE_SIZE = 25;

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [authError, setAuthError] = useState('');
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);

  const [records, setRecords] = useState<CloudCylinderRecord[]>([]);
  const recordsRef = useRef<CloudCylinderRecord[]>([]);
  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  const [legacyLocalRecords, setLegacyLocalRecords] = useState<CylinderRecord[]>(() =>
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

  if (fatalError) {
    throw fatalError;
  }

  const notify = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage('');
    }, 3800);
  }, []);

  const refreshIdentity = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      setIsAdmin(false);
      setProfile(null);
      setAuthReady(true);
      return;
    }
    setAuthError('');
    try {
      const identity = await loadAuthIdentity(
        firebaseUser.uid,
        firebaseUser.email,
        firebaseUser.displayName
      );
      setIsAdmin(identity.isAdmin);
      setProfile(identity.profile);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to verify hospital account.'
      );
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      void refreshIdentity(firebaseUser);
    });
    return () => unsub();
  }, [refreshIdentity]);

  const canAccessApp =
    authReady &&
    Boolean(user) &&
    (isAdmin ||
      Boolean(
        profile?.active &&
          profile.accountType === 'hospital_pc_viewer'
      ));

  useEffect(() => {
    if (!canAccessApp || !user) {
      setRecords([]);
      return;
    }
    const unsub = subscribeCylinders(
      {
        isAdmin,
        hospitalId: profile?.hospitalId,
      },
      (cloudRecords) => {
        setRecords(cloudRecords);
      },
      (err) => {
        setFatalError(err);
      }
    );
    return () => unsub();
  }, [canAccessApp, user, isAdmin, profile?.hospitalId]);

  const handleSignIn = useCallback(async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In was canceled or blocked.'
      );
    }
  }, []);

  const handlePasswordSignIn = useCallback(async (email: string, password: string) => {
    setAuthError('');
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String(err.code)
          : '';
      setAuthError(
        code === 'auth/invalid-credential' || code === 'auth/user-not-found'
          ? 'The email or password is incorrect.'
          : err instanceof Error
            ? err.message
            : 'Could not sign in to the hospital account.'
      );
      throw err;
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    setAdminModalOpen(false);
    setFormModal({ open: false, mode: 'register', cylinderId: null });
    setHistoryCylinderId(null);
    setRecords([]);
  }, []);

  const hospitalScope = useMemo<HospitalScopeConfig | undefined>(() => {
    if (isAdmin || !profile) return undefined;
    return {
      hospitalId: profile.hospitalId,
      hospitalName: profile.hospitalName,
      province: profile.province,
      district: profile.district,
      locked: true,
    };
  }, [isAdmin, profile]);

  const persistRecords = useCallback(
    (nextRecords: CylinderRecord[], successMessage?: string): boolean => {
      if (!user) return false;
      if (!isAdmin) {
        notify('Hospital accounts can only upload cylinder changes from the Android app.');
        return false;
      }
      const prevSnapshot = recordsRef.current;

      const scopedNext: CloudCylinderRecord[] = nextRecords.map((r) => {
        const cloud = r as CloudCylinderRecord;
        if (!isAdmin && profile) {
          const hId = profile.hospitalId;
          const hName = profile.hospitalName;
          return {
            ...cloud,
            province: profile.province,
            district: profile.district,
            facility: hName,
            _hospitalId: hId,
            _hospitalName: hName,
            _docId: cloud._docId || toCylinderDocId(hId, cloud.cylinder_id),
          };
        }
        const hId = cloud._hospitalId || toHospitalId(cloud.facility || 'National');
        const hName = cloud._hospitalName || cloud.facility || 'National';
        return {
          ...cloud,
          _hospitalId: hId,
          _hospitalName: hName,
          _docId: cloud._docId || toCylinderDocId(hId, cloud.cylinder_id),
        };
      });

      setRecords(scopedNext);
      recordsRef.current = scopedNext;

      void syncCylinderDeltaToFirestore(prevSnapshot, scopedNext, {
        uid: user.uid,
        isAdmin,
        hospitalId: profile?.hospitalId || 'ALL',
        hospitalName: profile?.hospitalName || 'National Ministry of Health',
      }).catch((err) => {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      });

      if (successMessage) notify(successMessage);
      return true;
    },
    [user, isAdmin, profile, notify]
  );

  const handleUploadLegacyLocalRecords = useCallback(() => {
    if (!legacyLocalRecords.length) return;
    if (!isAdmin) {
      notify('Only the National Administrator can upload local records from the PC app.');
      return;
    }
    const existingIds = new Set(
      records.map((r) => `${norm(r.facility)}|${norm(r.cylinder_id)}`)
    );
    const existingBarcodes = new Set(
      records.map((r) => `${norm(r.facility)}|${norm(r.barcode_qr)}`)
    );

    const toMerge: CloudCylinderRecord[] = [];
    for (const rec of legacyLocalRecords) {
      const targetFacility =
        !isAdmin && profile ? profile.hospitalName : rec.facility || 'Health Facility';
      const idKey = `${norm(targetFacility)}|${norm(rec.cylinder_id)}`;
      const bcKey = `${norm(targetFacility)}|${norm(rec.barcode_qr)}`;
      if (existingIds.has(idKey) || existingBarcodes.has(bcKey)) continue;
      existingIds.add(idKey);
      existingBarcodes.add(bcKey);
      if (!isAdmin && profile) {
        toMerge.push({
          ...rec,
          province: profile.province,
          district: profile.district,
          facility: profile.hospitalName,
        });
      } else {
        toMerge.push({ ...rec });
      }
    }

    if (toMerge.length > 0) {
      persistRecords(
        [...records, ...toMerge],
        `Uploaded ${toMerge.length} local browser record(s) to the cloud register.`
      );
    } else {
      notify('All local browser records already exist in the cloud register.');
    }

    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      // ignore storage failure
    }
    setLegacyLocalRecords([]);
  }, [legacyLocalRecords, records, isAdmin, profile, persistRecords, notify]);

  const handleDismissLegacyLocal = useCallback(() => {
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      // ignore storage failure
    }
    setLegacyLocalRecords([]);
  }, []);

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
    if (!isAdmin) return;
    setFormModal({ open: true, mode: 'register', cylinderId: null });
  }, [isAdmin]);

  const handleOpenMove = useCallback((cylinderId: string) => {
    if (!isAdmin) return;
    setFormModal({ open: true, mode: 'move', cylinderId });
  }, [isAdmin]);

  const handleOpenEdit = useCallback((cylinderId: string) => {
    if (!isAdmin) return;
    setFormModal({ open: true, mode: 'edit', cylinderId });
  }, [isAdmin]);

  const handleDeleteCylinder = useCallback(
    (record: CylinderRecord) => {
      if (!isAdmin) return;
      setConfirmState({
        open: true,
        title: `Delete ${record.cylinder_id}?`,
        message: `This will permanently delete cylinder ${record.cylinder_id} (${record.barcode_qr}) and all of its movement history from the cloud register.`,
        confirmLabel: 'Delete Cylinder',
        danger: true,
        onConfirm: () => {
          const next = records.filter((r) => r.cylinder_id !== record.cylinder_id);
          persistRecords(
            next,
            `Cylinder ${record.cylinder_id} and its movement history deleted.`
          );
        },
      });
    },
    [records, isAdmin, persistRecords]
  );

  const handleDeleteLatestHistoryEvent = useCallback(
    (cylinderId: string, eventIndex: number) => {
      if (!isAdmin) return;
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
    [records, isAdmin, persistRecords, notify]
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
    notify(
      'Pre-attached .eml email draft downloaded. Open it to launch your email app with the CSV attached.'
    );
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
      if (!isAdmin) {
        e.target.value = '';
        return;
      }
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

          const scopeImported = (list: CylinderRecord[]) =>
            !isAdmin && profile
              ? list.map((r) => ({
                  ...r,
                  province: profile.province,
                  district: profile.district,
                  facility: profile.hospitalName,
                }))
              : list;

          if (result.mode === 'merge') {
            if (
              persistRecords(
                scopeImported(result.records),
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
              message: `Replace all ${records.length} currently synced cylinder records and histories with ${result.records.length} record(s) from this CSV? Export a backup first if needed.`,
              confirmLabel: 'Replace Register',
              danger: true,
              onConfirm: () => {
                if (
                  persistRecords(
                    scopeImported(result.records),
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
                scopeImported(result.records),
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
    [records, isAdmin, profile, persistRecords, notify]
  );

  const handlePrintReport = useCallback(() => {
    if (!records.length) {
      notify('Register or import cylinders before printing the dashboard report.');
      return;
    }
    window.print();
  }, [records.length, notify]);

  const handleRequestClearRegister = useCallback(() => {
    if (!isAdmin) return;
    if (!records.length) {
      setFilters(INITIAL_FILTERS);
      setCurrentPage(1);
      notify('Register is already empty. Import a CSV or register a cylinder.');
      return;
    }
    const count = records.length;
    setConfirmState({
      open: true,
      title: 'Clear all synced cylinder records?',
      message: `This will permanently remove all ${count} cylinder records and movement histories in your ${
        isAdmin ? 'national' : 'hospital'
      } cloud register. Export a CSV backup first if needed.`,
      confirmLabel: 'Clear Register',
      danger: true,
      onConfirm: () => {
        if (persistRecords([], `Cleared ${count} cylinder records.`)) {
          setFilters(INITIAL_FILTERS);
          setCurrentPage(1);
        }
      },
    });
  }, [records.length, isAdmin, persistRecords, notify]);

  const accountLabel = user
    ? isAdmin
      ? `National Admin (${user.email})`
      : profile
        ? `${profile.hospitalName} (${user.email})`
        : user.email || ''
    : '';

  return (
    <div id="top" className="min-h-screen bg-[#f4f7f9] text-slate-900">
      <PartnerHeader />
      <TopBar
        showNav={canAccessApp}
        accountLabel={accountLabel}
        isAdmin={isAdmin}
        onOpenAdminAccess={() => setAdminModalOpen(true)}
        onSignOut={user ? () => void handleSignOut() : undefined}
      />

      {!canAccessApp ? (
        <AuthGate
          authReady={authReady}
          user={user}
          profile={profile}
          authError={authError}
          onPasswordSignIn={handlePasswordSignIn}
          onAdminSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />
      ) : (
        <>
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
              canWrite={isAdmin}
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
                    {isAdmin
                      ? 'National Home Dashboard'
                      : `${profile?.hospitalName || 'Hospital'} Dashboard`}
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    {isAdmin
                      ? 'Viewing synced medical oxygen cylinder data across all registered hospitals.'
                      : `Viewing medical oxygen cylinders assigned to ${
                          profile?.hospitalName || 'your hospital'
                        }.`}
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

              {legacyLocalRecords.length > 0 && (
                <div className="no-print flex flex-col gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-950 sm:flex-row sm:items-center sm:justify-between">
                  <p>
                    Found{' '}
                    <span className="font-bold">{legacyLocalRecords.length}</span>{' '}
                    cylinder record(s) saved locally in this browser before online sync
                    was enabled. Upload them to your{' '}
                    {isAdmin ? 'national' : 'hospital'} register or dismiss.
                  </p>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDismissLegacyLocal}
                      className="cursor-pointer rounded-lg border border-sky-300 bg-white px-3 py-1.5 font-semibold text-sky-900 hover:bg-sky-100"
                    >
                      Dismiss
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={handleUploadLegacyLocalRecords}
                        className="cursor-pointer rounded-lg bg-[#087fae] px-3 py-1.5 font-semibold text-white hover:bg-[#066990]"
                      >
                        Upload Local Records
                      </button>
                    )}
                  </div>
                </div>
              )}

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
                canWrite={isAdmin}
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
                canWrite={isAdmin}
              />
            </main>
          </div>

          <CylinderFormModal
            open={formModal.open}
            mode={formModal.mode}
            targetRecord={activeModalRecord}
            records={records}
            hospitalScope={hospitalScope}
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
            canDelete={isAdmin}
          />

          {isAdmin && user && (
            <AdminAccessModal
              open={adminModalOpen}
              adminUid={user.uid}
              onClose={() => setAdminModalOpen(false)}
              onNotify={notify}
            />
          )}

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
        </>
      )}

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
