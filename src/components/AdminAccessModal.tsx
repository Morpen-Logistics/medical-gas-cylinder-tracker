import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Copy, Plus, RefreshCw, Shield, X } from 'lucide-react';
import { PROVINCE_NAMES } from '../domain/constants';
import { canonicalProvince, getProvinceCode } from '../domain/cylinderLogic';
import {
  createOrToggleHospital,
  deleteHospitalAccount,
  fetchAdminAccessData,
  fetchHospitalAccounts,
  provisionHospitalAccount,
  reassignHospitalUser,
  rejectHospitalAccessRequest,
  resetHospitalAccountPassword,
  removeUserProfile,
  setHospitalUserActive,
  type AccessRequestDoc,
  type HospitalAccountDoc,
  type HospitalDoc,
  type UserProfileDoc,
} from '../domain/firebaseSync';

interface AdminAccessModalProps {
  open: boolean;
  adminUid: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type AdminTab = 'requests' | 'users' | 'hospitals' | 'accounts';
type CredentialLine = {
  label: string;
  email: string;
  temporaryPassword: string;
};

export function AdminAccessModal({
  open,
  adminUid,
  onClose,
  onNotify,
}: AdminAccessModalProps) {
  const [tab, setTab] = useState<AdminTab>('requests');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [accountError, setAccountError] = useState('');

  const [requests, setRequests] = useState<AccessRequestDoc[]>([]);
  const [users, setUsers] = useState<UserProfileDoc[]>([]);
  const [hospitals, setHospitals] = useState<HospitalDoc[]>([]);
  const [accounts, setAccounts] = useState<HospitalAccountDoc[]>([]);
  const [accountHospitalId, setAccountHospitalId] = useState('');
  const [androidEmail, setAndroidEmail] = useState('');
  const [pcEmail, setPcEmail] = useState('');
  const [issuedCredentials, setIssuedCredentials] = useState<{
    hospitalName: string;
    credentials: CredentialLine[];
  } | null>(null);

  // Per-user hospital reassignment
  const [userHospitalSelect, setUserHospitalSelect] = useState<Record<string, string>>({});

  // New Hospital form
  const [newHospName, setNewHospName] = useState('');
  const [newHospProvince, setNewHospProvince] = useState('');
  const [newHospDistrict, setNewHospDistrict] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [data, accountResult] = await Promise.all([
        fetchAdminAccessData(),
        fetchHospitalAccounts()
          .then((value) => ({ value }))
          .catch((error: unknown) => ({ error })),
      ]);
      setRequests(
        [...data.requests].sort((a, b) => {
          if (a.status === 'pending' && b.status !== 'pending') return -1;
          if (a.status !== 'pending' && b.status === 'pending') return 1;
          return a.requestedFacility.localeCompare(b.requestedFacility);
        })
      );
      setUsers(
        [...data.users].sort((a, b) => a.email.localeCompare(b.email))
      );
      setHospitals(
        [...data.hospitals].sort((a, b) => a.name.localeCompare(b.name))
      );
      if ('value' in accountResult) {
        setAccounts(accountResult.value);
        setAccountError('');
      } else {
        setAccounts([]);
        setAccountError(
          accountResult.error instanceof Error
            ? accountResult.error.message
            : 'Could not load shared hospital accounts.'
        );
      }
      setAccountHospitalId((current) =>
        current || data.hospitals.find((hospital) => hospital.active)?.hospitalId || ''
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load hospital access records.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) setIssuedCredentials(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    void loadData();
  }, [open, loadData]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests]
  );

  const hospitalUsers = useMemo(
    () => users.filter((u) => u.role !== 'national_admin'),
    [users]
  );

  if (!open) return null;

  const handleReject = async (req: AccessRequestDoc) => {
    setBusyId(req.uid);
    setErrorMsg('');
    try {
      await rejectHospitalAccessRequest(req.uid);
      onNotify(`Declined access request from ${req.email}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId('');
    }
  };

  const handleToggleUser = async (u: UserProfileDoc) => {
    setBusyId(u.uid);
    setErrorMsg('');
    try {
      await setHospitalUserActive(adminUid, u, !u.active);
      onNotify(
        `${u.email} ${u.active ? 'suspended' : 'reactivated'} for ${u.hospitalName}.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update user.');
    } finally {
      setBusyId('');
    }
  };

  const handleReassignUser = async (u: UserProfileDoc) => {
    if (
      u.accountType === 'hospital_mobile_writer' ||
      u.accountType === 'hospital_pc_viewer'
    ) {
      return;
    }
    const targetId = userHospitalSelect[u.uid] || u.hospitalId;
    const target = hospitals.find((h) => h.hospitalId === targetId);
    if (!target || target.hospitalId === u.hospitalId) return;

    setBusyId(u.uid);
    setErrorMsg('');
    try {
      await reassignHospitalUser(adminUid, u, target);
      onNotify(`Reassigned ${u.email} to ${target.name}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reassign hospital.');
    } finally {
      setBusyId('');
    }
  };

  const handleRemoveUser = async (u: UserProfileDoc) => {
    setBusyId(u.uid);
    setErrorMsg('');
    try {
      if (
        u.accountType === 'hospital_mobile_writer' ||
        u.accountType === 'hospital_pc_viewer'
      ) {
        await deleteHospitalAccount(u.hospitalId);
        onNotify(`Deleted the Android and PC logins for ${u.hospitalName}.`);
      } else {
        await removeUserProfile(u.uid);
        onNotify(`Removed hospital access profile for ${u.email}.`);
      }
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove user.');
    } finally {
      setBusyId('');
    }
  };

  const handleProvisionAccount = async (event: FormEvent) => {
    event.preventDefault();
    setAccountError('');
    setIssuedCredentials(null);
    if (!accountHospitalId || !androidEmail.trim() || !pcEmail.trim()) {
      setAccountError('Select a hospital and enter separate Android and PC login emails.');
      return;
    }

    setBusyId('__hospital_account__');
    try {
      const credentials = await provisionHospitalAccount(
        accountHospitalId,
        androidEmail.trim(),
        pcEmail.trim()
      );
      setIssuedCredentials({
        hospitalName: credentials.hospitalName,
        credentials: [
          {
            label: 'Android uploader',
            ...credentials.credentials.android,
          },
          {
            label: 'PC viewer',
            ...credentials.credentials.pc,
          },
        ],
      });
      setAndroidEmail('');
      setPcEmail('');
      onNotify(`Created Android and PC logins for ${credentials.hospitalName}.`);
      await loadData();
    } catch (error) {
      setAccountError(
        error instanceof Error ? error.message : 'Could not create the hospital login.'
      );
    } finally {
      setBusyId('');
    }
  };

  const handleResetAccountPassword = async (
    account: HospitalAccountDoc,
    accountType: 'hospital_mobile_writer' | 'hospital_pc_viewer'
  ) => {
    setBusyId(`password:${account.hospitalId}:${accountType}`);
    setAccountError('');
    setIssuedCredentials(null);
    try {
      const credential = await resetHospitalAccountPassword(
        account.hospitalId,
        accountType
      );
      setIssuedCredentials({
        hospitalName: credential.hospitalName,
        credentials: [
          {
            label:
              accountType === 'hospital_mobile_writer'
                ? 'Android uploader'
                : 'PC viewer',
            email: credential.email,
            temporaryPassword: credential.temporaryPassword,
          },
        ],
      });
      onNotify(`Generated a new password for ${credential.email}.`);
    } catch (error) {
      setAccountError(
        error instanceof Error ? error.message : 'Could not reset the hospital password.'
      );
    } finally {
      setBusyId('');
    }
  };

  const handleCopyCredentials = async () => {
    if (!issuedCredentials) return;
    try {
      await navigator.clipboard.writeText(
        issuedCredentials.credentials
          .map(
            (credential) =>
              `${credential.label} email: ${credential.email}\nPassword: ${credential.temporaryPassword}`
          )
          .join('\n\n')
      );
      onNotify('Hospital login credentials copied to the clipboard.');
    } catch {
      setAccountError('Clipboard access was denied. Copy the email and password manually.');
    }
  };

  const handleAddHospital = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const name = newHospName.trim();
    const prov = canonicalProvince(newHospProvince.trim());
    const dist = newHospDistrict.trim();
    if (!name || !prov || !dist) {
      setErrorMsg('Enter facility name, province, and district.');
      return;
    }
    if (!getProvinceCode(prov)) {
      setErrorMsg('Select a recognised Papua New Guinea province.');
      return;
    }

    setBusyId('__new_hospital__');
    try {
      await createOrToggleHospital({
        adminUid,
        name,
        province: prov,
        district: dist,
        active: true,
        isUpdate: false,
      });
      setNewHospName('');
      setNewHospProvince('');
      setNewHospDistrict('');
      onNotify(`Hospital "${name}" added and activated.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add hospital.');
    } finally {
      setBusyId('');
    }
  };

  const handleToggleHospital = async (h: HospitalDoc) => {
    setBusyId(h.hospitalId);
    setErrorMsg('');
    try {
      await createOrToggleHospital({
        adminUid,
        hospitalId: h.hospitalId,
        name: h.name,
        province: h.province,
        district: h.district,
        active: !h.active,
        isUpdate: true,
      });
      onNotify(`${h.name} ${h.active ? 'deactivated' : 'activated'}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update hospital.');
    } finally {
      setBusyId('');
    }
  };

  const inputClass =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#087fae] focus:outline-none focus:ring-2 focus:ring-[#087fae]/20';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-access-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0b3046] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-sky-300" aria-hidden="true" />
            <div>
              <h2 id="admin-access-title" className="font-display text-base font-bold">
                National Administrator — Hospital Access Control
              </h2>
              <p className="text-xs text-slate-300">
                Create hospital logins, manage active access, and review legacy requests
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadData()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="cursor-pointer rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex border-b border-slate-200 bg-slate-50 px-5 pt-2">
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`cursor-pointer border-b-2 px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'requests'
                ? 'border-[#087fae] text-[#087fae]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Pending Requests ({pendingRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`cursor-pointer border-b-2 px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'users'
                ? 'border-[#087fae] text-[#087fae]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Hospital Users ({hospitalUsers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('hospitals')}
            className={`cursor-pointer border-b-2 px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'hospitals'
                ? 'border-[#087fae] text-[#087fae]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Hospitals ({hospitals.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('accounts')}
            className={`cursor-pointer border-b-2 px-4 py-2 text-xs font-semibold transition-colors ${
              tab === 'accounts'
                ? 'border-[#087fae] text-[#087fae]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Hospital Logins ({accounts.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {errorMsg && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {errorMsg}
            </div>
          )}
          {accountError && tab === 'accounts' && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {accountError}
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Loading access records...
            </p>
          ) : tab === 'requests' ? (
            <div className="space-y-3">
              <p className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-950">
                New access is issued as separate Android uploader and PC viewer logins
                from the Hospital Logins tab. Legacy Google requests cannot be approved
                as these new hospital accounts.
              </p>
              {requests.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No legacy access requests are stored.
                </p>
              ) : (
                requests.map((req) => {
                  const isBusy = busyId === req.uid;
                  return (
                    <div
                      key={req.uid}
                      className="rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#0b3046]">
                              {req.displayName}
                            </span>
                            <span className="text-xs text-slate-500">{req.email}</span>
                            <span
                              className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
                                req.status === 'pending'
                                  ? 'bg-amber-100 text-amber-900'
                                  : req.status === 'approved'
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : 'bg-red-100 text-red-900'
                              }`}
                            >
                              {req.status}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-700">
                            Requested Facility:{' '}
                            <span className="font-semibold">{req.requestedFacility}</span>{' '}
                            — {req.requestedProvince} ({req.requestedDistrict}) · Initials:{' '}
                            <span className="font-mono font-semibold">
                              {req.operatorInitials}
                            </span>
                          </p>
                        </div>

                        {req.status === 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReject(req)}
                            className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {isBusy ? 'Closing...' : 'Close Legacy Request'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : tab === 'users' ? (
            hospitalUsers.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No hospital login accounts have been created yet.
              </p>
            ) : (
              <div className="space-y-3">
                {hospitalUsers.map((u) => {
                  const isBusy = busyId === u.uid;
                  const selectedHosp = userHospitalSelect[u.uid] ?? u.hospitalId;
                  return (
                    <div
                      key={u.uid}
                      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#0b3046]">
                          {u.displayName}{' '}
                          <span className="font-normal text-xs text-slate-500">
                            ({u.email})
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          Assigned Hospital:{' '}
                          <span className="font-semibold text-slate-800">
                            {u.hospitalName}
                          </span>{' '}
                          ({u.province}) ·{' '}
                          <span
                            className={
                              u.active
                                ? 'font-semibold text-emerald-700'
                                : 'font-semibold text-red-700'
                            }
                          >
                            {u.active ? 'Active' : 'Suspended'}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {u.accountType !== 'hospital_mobile_writer' &&
                          u.accountType !== 'hospital_pc_viewer' && (
                          <>
                            <select
                              aria-label={`Reassign hospital for ${u.email}`}
                              value={selectedHosp}
                              onChange={(e) =>
                                setUserHospitalSelect((p) => ({
                                  ...p,
                                  [u.uid]: e.target.value,
                                }))
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                            >
                              {hospitals.map((h) => (
                                <option key={h.hospitalId} value={h.hospitalId}>
                                  {h.name}
                                </option>
                              ))}
                            </select>
                            {selectedHosp !== u.hospitalId && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleReassignUser(u)}
                                className="cursor-pointer rounded-lg bg-[#087fae] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#066990]"
                              >
                                Move
                              </button>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleUser(u)}
                          className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {u.active ? 'Suspend' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRemoveUser(u)}
                          className="cursor-pointer rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          {u.accountType === 'hospital_mobile_writer' ||
                          u.accountType === 'hospital_pc_viewer'
                            ? 'Delete Hospital Logins'
                            : 'Remove Profile'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : tab === 'hospitals' ? (
            <div className="space-y-5">
              <form
                onSubmit={handleAddHospital}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <p className="mb-3 text-xs font-bold text-[#0b3046]">
                  Register New Hospital Facility
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    value={newHospName}
                    onChange={(e) => setNewHospName(e.target.value)}
                    placeholder="Facility Name"
                    className={inputClass}
                    required
                  />
                  <div>
                    <input
                      list="adminHospProvinces"
                      value={newHospProvince}
                      onChange={(e) => setNewHospProvince(e.target.value)}
                      placeholder="Province"
                      className={inputClass}
                      required
                    />
                    <datalist id="adminHospProvinces">
                      {PROVINCE_NAMES.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newHospDistrict}
                      onChange={(e) => setNewHospDistrict(e.target.value)}
                      placeholder="District"
                      className={inputClass}
                      required
                    />
                    <button
                      type="submit"
                      disabled={busyId === '__new_hospital__'}
                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-[#087fae] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#066990]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              </form>

              {hospitals.length === 0 ? (
                <p className="py-4 text-center text-sm text-slate-500">
                  No hospitals registered yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {hospitals.map((h) => (
                    <div
                      key={h.hospitalId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#0b3046]">{h.name}</p>
                        <p className="text-xs text-slate-600">
                          {h.province} · {h.district} · ID:{' '}
                          <span className="font-mono">{h.hospitalId}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === h.hospitalId}
                        onClick={() => void handleToggleHospital(h)}
                        className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          h.active
                            ? 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {h.active ? 'Active (Deactivate)' : 'Inactive (Activate)'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-950">
                Create separate Firebase email/password logins for Android uploading and
                PC viewing.                 The generated passwords are shown only once; deliver each
                credential set only to its intended users.
              </div>
              <form
                onSubmit={handleProvisionAccount}
                className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2"
              >
                <select
                  value={accountHospitalId}
                  onChange={(event) => setAccountHospitalId(event.target.value)}
                  className={inputClass}
                  required
                >
                  <option value="">Select active hospital</option>
                  {hospitals
                    .filter((hospital) => hospital.active)
                    .map((hospital) => (
                      <option key={hospital.hospitalId} value={hospital.hospitalId}>
                        {hospital.name}
                      </option>
                    ))}
                </select>
                <input
                  type="email"
                  value={androidEmail}
                  onChange={(event) => setAndroidEmail(event.target.value)}
                  placeholder="Android uploader email"
                  className={inputClass}
                  required
                />
                <input
                  type="email"
                  value={pcEmail}
                  onChange={(event) => setPcEmail(event.target.value)}
                  placeholder="PC viewer email"
                  className={inputClass}
                  required
                />
                <button
                  type="submit"
                  disabled={
                    busyId === '__hospital_account__' ||
                    !accountHospitalId ||
                    accounts.some((account) => account.hospitalId === accountHospitalId)
                  }
                  className="inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-[#087fae] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#066990] disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-2"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {busyId === '__hospital_account__'
                      ? 'Creating...'
                      : 'Create Hospital Login'}
                  </span>
                </button>
              </form>

              {issuedCredentials && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
                  <p className="font-bold">
                    Credentials for {issuedCredentials.hospitalName}
                  </p>
                  {issuedCredentials.credentials.map((credential) => (
                    <div key={credential.label} className="mt-3 border-t border-emerald-200 pt-2">
                      <p className="text-xs font-semibold">{credential.label}</p>
                      <p className="mt-1 text-xs">
                        Email: <span className="font-mono">{credential.email}</span>
                      </p>
                      <p className="mt-1 text-xs">
                        Generated password:{' '}
                        <span className="break-all font-mono font-bold">
                          {credential.temporaryPassword}
                        </span>
                      </p>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => void handleCopyCredentials()}
                    className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy credentials
                  </button>
                </div>
              )}

              {accounts.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No paired Android and PC hospital logins have been created yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {accounts.map((account) => (
                    <div
                      key={account.hospitalId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#0b3046]">
                          {account.hospitalName}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          Android: {account.androidEmail} ·{' '}
                          {account.androidActive ? 'Active' : 'Suspended'}
                        </p>
                        <p className="text-xs text-slate-600">
                          PC: {account.pcEmail} · {account.pcActive ? 'Active' : 'Suspended'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={
                            busyId ===
                            `password:${account.hospitalId}:hospital_mobile_writer`
                          }
                          onClick={() =>
                            void handleResetAccountPassword(
                              account,
                              'hospital_mobile_writer'
                            )
                          }
                          className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Reset Android Password
                        </button>
                        <button
                          type="button"
                          disabled={
                            busyId ===
                            `password:${account.hospitalId}:hospital_pc_viewer`
                          }
                          onClick={() =>
                            void handleResetAccountPassword(
                              account,
                              'hospital_pc_viewer'
                            )
                          }
                          className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          Reset PC Password
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
