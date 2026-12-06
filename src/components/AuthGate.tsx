import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Building2, LogIn, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { PROVINCE_NAMES } from '../domain/constants';
import { canonicalProvince, getProvinceCode } from '../domain/cylinderLogic';
import {
  submitAccessRequest,
  type AccessRequestDoc,
  type UserProfileDoc,
} from '../domain/firebaseSync';

interface AuthGateProps {
  authReady: boolean;
  user: User | null;
  profile: UserProfileDoc | null;
  accessRequest: AccessRequestDoc | null;
  authError: string;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onRefreshStatus: () => Promise<void>;
  onRequestSubmitted: (next: AccessRequestDoc) => void;
}

export function AuthGate({
  authReady,
  user,
  profile,
  accessRequest,
  authError,
  onSignIn,
  onSignOut,
  onRefreshStatus,
  onRequestSubmitted,
}: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [formError, setFormError] = useState('');
  const [formNotice, setFormNotice] = useState('');

  const [facility, setFacility] = useState(accessRequest?.requestedFacility || '');
  const [province, setProvince] = useState(accessRequest?.requestedProvince || '');
  const [district, setDistrict] = useState(accessRequest?.requestedDistrict || '');
  const [initials, setInitials] = useState(accessRequest?.operatorInitials || '');

  if (!authReady) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg items-center justify-center p-6">
        <div className="w-full rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="font-display text-lg font-bold text-[#0b3046]">
            Loading Account Session
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Checking your secure hospital sign-in and offline cache.
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex min-h-[75vh] max-w-lg items-center justify-center p-4 sm:p-6">
        <div className="w-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e8f5fa] text-[#087fae]">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-[#0b3046]">
                Sign-In
              </h1>
              <p className="text-xs text-slate-500">
                Medical Oxygen Cylinder Tracker
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-600">
            Sign in with your Google account to access your hospital&apos;s cylinder
            register. Hospital staff view and update only their approved facility&apos;s
            data, while the National Administrator oversees all hospitals nationwide.
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={async () => {
              setSigningIn(true);
              try {
                await onSignIn();
              } finally {
                setSigningIn(false);
              }
            }}
            className="mt-6 flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-lg bg-[#087fae] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#066990] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>{signingIn ? 'Signing In...' : 'Sign in with Google'}</span>
          </button>
        </div>
      </div>
    );
  }

  // Signed in, but suspended by National Admin
  if (profile && !profile.active) {
    return (
      <div className="mx-auto flex min-h-[75vh] max-w-lg items-center justify-center p-4 sm:p-6">
        <div className="w-full rounded-xl border border-red-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="font-display text-xl font-bold text-[#0b3046]">
            Hospital Access Suspended
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your account ({user.email}) is currently inactive for{' '}
            <span className="font-semibold text-slate-800">
              {profile.hospitalName}
            </span>
            . Contact the National Administrator to reactivate facility access.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefreshStatus();
                } finally {
                  setRefreshing(false);
                }
              }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#087fae] px-4 py-2 text-xs font-semibold text-white hover:bg-[#066990]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{refreshing ? 'Checking...' : 'Check Status'}</span>
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormNotice('');

    const cleanFacility = facility.trim();
    const cleanProvince = canonicalProvince(province.trim());
    const cleanDistrict = district.trim();
    const cleanInitials = initials.trim().toUpperCase();

    if (!cleanFacility || !cleanProvince || !cleanDistrict || !cleanInitials) {
      setFormError('Complete all hospital details and your operator initials.');
      return;
    }
    if (!getProvinceCode(cleanProvince)) {
      setFormError('Select or enter a recognised Papua New Guinea province.');
      return;
    }

    setSubmitting(true);
    try {
      await submitAccessRequest({
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email || 'Hospital Staff',
        requestedFacility: cleanFacility,
        requestedProvince: cleanProvince,
        requestedDistrict: cleanDistrict,
        operatorInitials: cleanInitials,
        hasExisting: Boolean(accessRequest),
      });
      onRequestSubmitted({
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email || 'Hospital Staff',
        requestedFacility: cleanFacility,
        requestedProvince: cleanProvince,
        requestedDistrict: cleanDistrict,
        operatorInitials: cleanInitials,
        status: 'pending',
      });
      setFormNotice(
        'Hospital access request submitted. The National Administrator will review and approve your facility access.'
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not submit access request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#087fae] focus:outline-none focus:ring-2 focus:ring-[#087fae]/20';
  const labelClass = 'mb-1 block text-xs font-semibold text-slate-600';

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-xl items-center justify-center p-4 sm:p-6">
      <div className="w-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e8f5fa] text-[#087fae]">
              <Building2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#0b3046]">
                Request Hospital Access
              </h1>
              <p className="text-xs text-slate-500">
                Signed in as {user.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>

        {accessRequest?.status === 'pending' && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <p className="font-semibold">Approval Pending</p>
            <p className="mt-1">
              Your request for{' '}
              <span className="font-semibold">{accessRequest.requestedFacility}</span>{' '}
              ({accessRequest.requestedProvince}) is awaiting approval from the National
              Administrator. You may update your facility details below or check for
              approval.
            </p>
          </div>
        )}

        {accessRequest?.status === 'rejected' && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
            <p className="font-semibold">Previous Request Declined</p>
            <p className="mt-1">
              {accessRequest.note ||
                'Your previous access request was declined. Verify your hospital details and resubmit.'}
            </p>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {formError}
          </div>
        )}

        {formNotice && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
            {formNotice}
          </div>
        )}

        <form onSubmit={handleSubmitRequest} className="mt-5 space-y-4">
          <div>
            <label htmlFor="reqFacility" className={labelClass}>
              Hospital / Health Facility Name <span className="text-red-600">*</span>
            </label>
            <input
              id="reqFacility"
              type="text"
              value={facility}
              onChange={(e) => setFacility(e.target.value)}
              placeholder="e.g. Port Moresby General Hospital"
              className={inputClass}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reqProvince" className={labelClass}>
                Province <span className="text-red-600">*</span>
              </label>
              <input
                id="reqProvince"
                list="authProvinceOptions"
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                placeholder="Select PNG province"
                className={inputClass}
                required
              />
              <datalist id="authProvinceOptions">
                {PROVINCE_NAMES.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="reqDistrict" className={labelClass}>
                District <span className="text-red-600">*</span>
              </label>
              <input
                id="reqDistrict"
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="e.g. Moresby South"
                className={inputClass}
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="reqInitials" className={labelClass}>
              Operator Initials <span className="text-red-600">*</span>
            </label>
            <input
              id="reqInitials"
              type="text"
              maxLength={10}
              value={initials}
              onChange={(e) => setInitials(e.target.value)}
              placeholder="e.g. JD"
              className={`${inputClass} font-mono uppercase`}
              required
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefreshStatus();
                } finally {
                  setRefreshing(false);
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{refreshing ? 'Checking...' : 'Check Approval'}</span>
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="cursor-pointer rounded-lg bg-[#087fae] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#066990] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? 'Submitting...'
                : accessRequest
                  ? 'Update Access Request'
                  : 'Request Hospital Access'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
