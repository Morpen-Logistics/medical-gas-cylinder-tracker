import { Component, type ErrorInfo, type ReactNode } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendly = this.state.message;
    try {
      const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
      if (parsed?.error) {
        friendly = `Database permission or sync error (${parsed.operationType || 'read'} ${parsed.path || ''}): ${parsed.error}`;
      }
    } catch {
      // plain error message
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f7f9] p-4">
        <div className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="font-display text-lg font-bold text-[#0b3046]">
            Unable to Complete Operation
          </h1>
          <p className="mt-2 text-sm text-slate-600 break-words">{friendly}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cursor-pointer rounded-lg bg-[#087fae] px-4 py-2 text-sm font-semibold text-white hover:bg-[#06658b]"
            >
              Reload App
            </button>
            <button
              type="button"
              onClick={() => {
                void signOut(auth).finally(() => window.location.reload());
              }}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }
}
