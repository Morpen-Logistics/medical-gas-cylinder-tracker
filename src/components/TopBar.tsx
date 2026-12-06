import { CylinderPlaque } from './CylinderPlaque';

export function TopBar() {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-800/80 bg-[#0b3046] text-white">
      <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-4 px-3 py-1.5 sm:gap-8 sm:px-6">
        <a
          href="#top"
          className="font-display flex items-center gap-2 whitespace-nowrap shrink-0 text-[13px] font-bold tracking-tight text-white sm:gap-3 sm:text-lg"
        >
          <CylinderPlaque />
          <span>Medical Oxygen Cylinder Tracker</span>
        </a>

        <nav
          aria-label="Primary sections"
          className="hidden items-center gap-6 text-sm font-medium text-slate-200 md:flex"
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
      </div>
    </header>
  );
}
