import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Building2, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import type { UserProfileDoc } from '../domain/firebaseSync';

interface AuthGateProps {
  authReady: boolean;
  user: User | null;
  profile: UserProfileDoc | null;
  authError: string;
  onPasswordSignIn: (email: string, password: string) => Promise<void>;
  onAdminSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function AuthGate({
  authReady,
  user,
  profile,
  authError,
  onPasswordSignIn,
  onAdminSignIn,
  onSignOut,
}: AuthGateProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [adminSigningIn, setAdminSigningIn] = useState(false);
  const [formError, setFormError] = useState('');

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
    const handleSubmit = async (event: FormEvent) => {
      event.preventDefault();
      setFormError('');
      setSigningIn(true);
      try {
        await onPasswordSignIn(email.trim(), password);
      } catch (error) {
        setFormError(
          error instanceof Error ? error.message : 'Could not sign in to the hospital account.'
        );
      } finally {
        setSigningIn(false);
      }
    };

    return (
      <div className="mx-auto flex min-h-[75vh] max-w-lg items-center justify-center p-4 sm:p-6">
        <div className="w-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e8f5fa] text-[#087fae]">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-[#0b3046]">
                Hospital Sign-In
              </h1>
              <p className="text-xs text-slate-500">
                Medical Gas Cylinder Tracker
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-600">
            Enter the shared email and password issued by the National Administrator.
            Hospital accounts can view their own hospital register here.
          </p>

          {(authError || formError) && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {formError || authError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-3">
            <label className="block text-xs font-semibold text-slate-600">
              Hospital login email
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#087fae] focus:outline-none focus:ring-2 focus:ring-[#087fae]/20"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#087fae] focus:outline-none focus:ring-2 focus:ring-[#087fae]/20"
              />
            </label>
            <button
              type="submit"
              disabled={signingIn}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#087fae] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#066990] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>{signingIn ? 'Signing In...' : 'Sign in to Hospital Register'}</span>
            </button>
          </form>

          <div className="my-5 border-t border-slate-100" />
          <button
            type="button"
            disabled={adminSigningIn}
            onClick={async () => {
              setAdminSigningIn(true);
              try {
                await onAdminSignIn();
              } finally {
                setAdminSigningIn(false);
              }
            }}
            className="w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {adminSigningIn ? 'Opening Admin Sign-In...' : 'National Administrator sign-in'}
          </button>
        </div>
      </div>
    );
  }

  if (profile && !profile.active) {
    return (
      <div className="mx-auto flex min-h-[75vh] max-w-lg items-center justify-center p-4 sm:p-6">
        <div className="w-full rounded-xl border border-red-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="font-display text-xl font-bold text-[#0b3046]">
            Hospital Access Suspended
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            The shared account for {profile.hospitalName} is inactive. Contact the National
            Administrator.
          </p>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-lg items-center justify-center p-4 sm:p-6">
      <div className="w-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <Building2 className="h-6 w-6 text-[#087fae]" aria-hidden="true" />
          <h1 className="font-display text-lg font-bold text-[#0b3046]">
            Hospital Login Not Provisioned
          </h1>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          {profile?.accountType === 'hospital_mobile_writer'
            ? 'This is an Android uploader login. Sign out and use the separate PC viewer credentials here.'
            : profile
              ? `This account is not a National Admin-issued PC viewer login for ${profile.hospitalName}.`
              : `No hospital access has been assigned to ${user.email || 'this account'}. Ask the National Administrator to create the hospital logins.`}
        </p>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
