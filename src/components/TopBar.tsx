import { LogOut, Shield } from 'lucide-react';
import { CylinderPlaque } from './CylinderPlaque';

interface TopBarProps {
  showNav?: boolean;
  accountLabel?: string;
  isAdmin?: boolean;
  onOpenAdminAccess?: () => void;
  onSignOut?: () => void;
}

export function TopBar({
  showNav = true,
  accountLabel,
  isAdmin = false,
  onOpenAdminAccess,
  onSignOut,
}: TopBarProps) {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-800/80 bg-[#0b3046] text-white">
      <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3 px-3 py-1.5 sm:gap-6 sm:px-6">
        <a
          href="#top"
          className="font-display flex items-center gap-2 whitespace-nowrap shrink-0 text-[13px] font-bold tracking-tight text-white sm:gap-3 sm:text-lg"
        >
          <CylinderPlaque />
          <span>Medical Oxygen Cylinder Tracker</span>
        </a>

        <div className="flex items-center gap-3 sm:gap-5">
          {showNav && (
            <nav
              aria-label="Primary sections"
              className="hidden items-center gap-5 text-sm font-medium text-slate-200 md:flex"
            >
              <a
                href="#filters"
                className="whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline underline-offset-4"
              >
                Filters
              </a>
              <a
                href="#inventory"
                className="whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline underline-offset-4"
              >
                Inventory
              </a>
              <a
                href="#utilisation"
                className="whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline underline-offset-4"
              >
                Utilisation
              </a>
              <a
                href="#register"
                className="whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline underline-offset-4"
              >
                Register
              </a>
            </nav>
          )}

          {accountLabel && (
            <div className="flex items-center gap-2">
              <span className="hidden max-w-[200px] truncate text-xs font-medium text-sky-200 lg:inline">
                {accountLabel}
              </span>
              {isAdmin && onOpenAdminAccess && (
                <button
                  type="button"
                  onClick={onOpenAdminAccess}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-sky-400/50 bg-[#087fae] px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#066990]"
                >
                  <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hospital Access</span>
                </button>
              )}
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-600 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
