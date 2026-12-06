import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Plus, RefreshCw, Shield, X } from 'lucide-react';
import { PROVINCE_NAMES } from '../domain/constants';
import { canonicalProvince, getProvinceCode } from '../domain/cylinderLogic';
import {
  approveHospitalAccessRequest,
  createOrToggleHospital,
  fetchAdminAccessData,
  reassignHospitalUser,
  rejectHospitalAccessRequest,
  removeUserProfile,
  setHospitalUserActive,
  toHospitalId,
  type AccessRequestDoc,
  type HospitalDoc,
  type UserProfileDoc,
} from '../domain/firebaseSync';

interface AdminAccessModalProps {
  open: boolean;
  adminUid: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type AdminTab = 'requests' | 'users' | 'hospitals';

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

  const [requests, setRequests] = useState<AccessRequestDoc[]>([]);
  const [users, setUsers] = useState<UserProfileDoc[]>([]);
  const [hospitals, setHospitals] = useState<HospitalDoc[]>([]);

  // Per-request assignment overrides
  const [reqHospitalSelect, setReqHospitalSelect] = useState<Record<string, string>>({});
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
      const data = await fetchAdminAccessData();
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
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load hospital access records.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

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

  const handleApprove = async (req: AccessRequestDoc) => {
    setBusyId(req.uid);
    setErrorMsg('');
    try {
      const selectedHospitalId = reqHospitalSelect[req.uid] || '__new__';
      const existingHosp = hospitals.find((h) => h.hospitalId === selectedHospitalId);

      const hospitalName = existingHosp ? existingHosp.name : req.requestedFacility;
      const hospitalId = existingHosp
        ? existingHosp.hospitalId
        : toHospitalId(req.requestedFacility);
      const province = existingHosp
        ? existingHosp.province
        : canonicalProvince(req.requestedProvince);
      const district = existingHosp ? existingHosp.district : req.requestedDistrict;

      await approveHospitalAccessRequest({
        adminUid,
        request: req,
        hospitalId,
        hospitalName,
        province,
        district,
      });
      onNotify(`Approved ${req.email} for ${hospitalName}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusyId('');
    }
  };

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
      await removeUserProfile(u.uid);
      onNotify(`Removed hospital access profile for ${u.email}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove user.');
    } finally {
      setBusyId('');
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
                Approve hospital clients, assign facilities, and manage active access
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

          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Loading access records...
            </p>
          ) : tab === 'requests' ? (
            requests.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No hospital access requests have been submitted yet.
              </p>
            ) : (
              <div className="space-y-3">
                {requests.map((req) => {
                  const isBusy = busyId === req.uid;
                  const matchingHosp = hospitals.find(
                    (h) => h.hospitalId === toHospitalId(req.requestedFacility)
                  );
                  const currentSelect =
                    reqHospitalSelect[req.uid] ??
                    (matchingHosp ? matchingHosp.hospitalId : '__new__');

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
                          <div className="flex flex-col gap-2 sm:items-end">
                            <select
                              aria-label={`Assign hospital for ${req.email}`}
                              value={currentSelect}
                              onChange={(e) =>
                                setReqHospitalSelect((p) => ({
                                  ...p,
                                  [req.uid]: e.target.value,
                                }))
                              }
                              className={inputClass}
                            >
                              <option value="__new__">
                                Create / Use &quot;{req.requestedFacility}&quot;
                              </option>
                              {hospitals.map((h) => (
                                <option key={h.hospitalId} value={h.hospitalId}>
                                  {h.name} ({h.province})
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleReject(req)}
                                className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                Decline
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleApprove({
                                    ...req,
                                  })
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#087fae] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#066990] disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{isBusy ? 'Saving...' : 'Approve'}</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : tab === 'users' ? (
            hospitalUsers.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No hospital staff accounts have been approved yet.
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
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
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
          )}
        </div>
      </div>
    </div>
  );
}
