import { ANALYTIC_COLORS, ANALYTIC_SIZES } from '../domain/constants';
import {
  computeMovementAnalytics,
  formatPeriodLabel,
} from '../domain/analytics';
import type { CylinderRecord, FilterState } from '../domain/types';
import { SvgGroupedBarChart, SvgPieChart } from './Charts';

interface UtilisationSectionProps {
  records: CylinderRecord[];
  filters: FilterState;
}

function formatLitres(value: number): string {
  return Number(value || 0).toLocaleString(undefined, {
    maximumFractionDigits: 1,
  });
}

export function UtilisationSection({
  records,
  filters,
}: UtilisationSectionProps) {
  const analytics = computeMovementAnalytics(records, filters);

  const pieSlices = ANALYTIC_SIZES.map((size) => ({
    label: size,
    value: analytics.sizeTotals[size],
    color: ANALYTIC_COLORS[size],
  }));

  return (
    <section
      id="utilisation"
      aria-labelledby="utilisation-heading"
      className="print-page-break scroll-mt-20 rounded-xl border border-slate-200 bg-white p-4"
    >
      <div className="mb-3 flex flex-col gap-1 border-b border-slate-100 pb-2.5 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <a
            href="#utilisation"
            className="group inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087fae]"
          >
            <h2
              id="utilisation-heading"
              className="font-display text-base font-bold text-[#0b3046] group-hover:text-[#087fae]"
            >
              Utilisation
            </h2>
          </a>
          <p className="mt-0.5 text-xs font-medium text-slate-600">
            Movement and Oxygen Utilisation
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Completed cylinder returns: {formatPeriodLabel(filters)}
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          {analytics.completedCount} completed{' '}
          {analytics.completedCount === 1 ? 'cycle' : 'cycles'} ·{' '}
          {analytics.openCycles.length} open
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-12 print:grid-cols-12 print:gap-3.5">
        {/* Route Stages Chart */}
        <article className="print-avoid-break flex flex-col rounded-lg border border-slate-200 bg-white p-3.5 md:col-span-6 print:col-span-6">
          <h3 className="text-sm font-bold text-slate-900">
            Central store route by cylinder size
          </h3>
          <p className="mt-0.5 mb-2 text-xs text-slate-500">
            Full store to transit or direct to unit; partial and empty returns back to transit and store.
          </p>
          <SvgGroupedBarChart
            groups={ANALYTIC_SIZES}
            series={analytics.routeSeries}
            ariaLabel="Cylinder counts by size and route stage"
          />
        </article>

        {/* Ward Cycle Chart */}
        <article className="print-avoid-break flex flex-col rounded-lg border border-slate-200 bg-white p-3.5 md:col-span-6 print:col-span-6">
          <h3 className="text-sm font-bold text-slate-900">
            Transit-to-ward use by cylinder size
          </h3>
          <p className="mt-0.5 mb-2 text-xs text-slate-500">
            Full deliveries to wards alongside partial and empty returns to transit.
          </p>
          <SvgGroupedBarChart
            groups={ANALYTIC_SIZES}
            series={analytics.wardSeries}
            ariaLabel="Ward cycle counts by cylinder size"
          />
        </article>

        {/* Oxygen Utilisation Summary & Pie */}
        <article className="print-avoid-break flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3.5 md:col-span-6 print:col-span-6">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Oxygen utilised by cylinder size (L)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Completed issue-return cycles counted once on the return date.
            </p>
          </div>

          <div className="mt-2 flex flex-col items-center gap-3 sm:flex-row md:flex-col xl:flex-row print:flex-row print:items-center">
            <div className="w-full min-w-0 flex-1">
              <SvgPieChart
                slices={pieSlices}
                ariaLabel="Proportion of oxygen utilised by cylinder size"
              />
            </div>

            <div className="w-full shrink-0 space-y-2.5 sm:w-44 md:w-full xl:w-48 print:w-44">
              <div
                aria-live="polite"
                className="border-b border-slate-200 pb-2.5"
              >
                <p className="text-xs font-semibold text-[#2b5469]">
                  Total estimated oxygen depletion
                </p>
                <p className="mt-0.5 font-mono text-2xl font-bold text-[#0b3046] tabular-nums">
                  {formatLitres(analytics.totalLitres)} L
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                  {analytics.completedCount} completed ·{' '}
                  {analytics.openCycles.length} open ·{' '}
                  {analytics.exceptions.length} invalid
                </p>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-1 md:grid-cols-2 xl:grid-cols-1 print:grid-cols-1">
                {pieSlices.map((slice) => (
                  <div
                    key={slice.label}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="flex items-center gap-1.5 text-slate-700">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: slice.color }}
                        aria-hidden="true"
                      />
                      <span>{slice.label}</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatLitres(slice.value)} L
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {analytics.exceptions.length > 0 && (
            <p className="mt-2 text-[11px] text-amber-800">
              Cycle notes: {analytics.exceptions.slice(0, 3).join('; ')}
            </p>
          )}
        </article>

        {/* Top 10 Wards Ranking */}
        <article className="print-avoid-break rounded-lg border border-slate-200 bg-white p-3.5 md:col-span-6 print:col-span-6">
          <h3 className="text-sm font-bold text-slate-900">
            Top 10 wards by completed-cycle oxygen depletion
          </h3>
          <p className="mt-0.5 mb-2 text-xs text-slate-500">
            Litres consumed across closed issue-return intervals within the selected period.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-1.5 pr-2 text-left font-semibold">Ward</th>
                  <th className="px-2 py-1.5 text-right font-semibold">C (L)</th>
                  <th className="px-2 py-1.5 text-right font-semibold">E (L)</th>
                  <th className="px-2 py-1.5 text-right font-semibold">G (L)</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Other (L)</th>
                  <th className="py-1.5 pl-2 text-right font-semibold">Total (L)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.topWards.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No measured oxygen depletion for selected filters and dates.
                    </td>
                  </tr>
                ) : (
                  analytics.topWards.map((row) => (
                    <tr key={row.ward} className="hover:bg-slate-50">
                      <td className="py-1.5 pr-2 font-medium text-slate-800">
                        {row.ward}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-slate-700 tabular-nums">
                        {formatLitres(row.bySize.C)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-slate-700 tabular-nums">
                        {formatLitres(row.bySize.E)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-slate-700 tabular-nums">
                        {formatLitres(row.bySize.G)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-slate-700 tabular-nums">
                        {formatLitres(row.bySize.Other)}
                      </td>
                      <td className="py-1.5 pl-2 text-right font-mono font-bold text-[#0b3046] tabular-nums">
                        {formatLitres(row.total)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </article>
      </div>
    </section>
  );
}
