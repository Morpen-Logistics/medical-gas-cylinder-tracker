import { contentStatusGroup, norm } from '../domain/cylinderLogic';
import { formatPeriodLabel } from '../domain/analytics';
import type { CylinderRecord, FilterState } from '../domain/types';
import { SvgDonutChart } from './Charts';

interface InventorySectionProps {
  filteredRecords: CylinderRecord[];
  filters: FilterState;
  totalRecordCount: number;
  canWrite: boolean;
  onOpenRegister: () => void;
}

export function InventorySection({
  filteredRecords,
  filters,
  totalRecordCount,
  canWrite,
  onOpenRegister,
}: InventorySectionProps) {
  const needsCustomSize =
    filters.cylinderSize === 'Other' && !filters.cylinderSizeOther.trim();

  const scopeParts = [
    filters.province || 'All provinces',
    filters.district || 'All districts',
    filters.facility || 'All facilities',
    filters.cylinderSize
      ? filters.cylinderSize === 'Other'
        ? filters.cylinderSizeOther || 'Other'
        : filters.cylinderSize
      : 'All sizes',
    formatPeriodLabel(filters),
  ];

  const contentSlices = [
    {
      label: 'Full',
      value: filteredRecords.filter((r) => contentStatusGroup(r.content_status) === 'full')
        .length,
      color: '#16805b',
    },
    {
      label: 'Partial',
      value: filteredRecords.filter(
        (r) => contentStatusGroup(r.content_status) === 'partial'
      ).length,
      color: '#087fae',
    },
    {
      label: 'Empty',
      value: filteredRecords.filter((r) => contentStatusGroup(r.content_status) === 'empty')
        .length,
      color: '#d87918',
    },
    {
      label: 'Unknown',
      value: filteredRecords.filter(
        (r) => contentStatusGroup(r.content_status) === 'unknown'
      ).length,
      color: '#87949c',
    },
  ];

  const operationalSlices = [
    {
      label: 'Delivery',
      value: filteredRecords.filter((r) => norm(r.operational_status) === 'delivery')
        .length,
      color: '#087fae',
    },
    {
      label: 'Issued',
      value: filteredRecords.filter((r) => norm(r.operational_status) === 'issued')
        .length,
      color: '#7358b5',
    },
    {
      label: 'Returned',
      value: filteredRecords.filter((r) => norm(r.operational_status) === 'returned')
        .length,
      color: '#16805b',
    },
    {
      label: 'Quarantined',
      value: filteredRecords.filter((r) => norm(r.operational_status) === 'quarantined')
        .length,
      color: '#c44141',
    },
  ];

  const conditionSlices = [
    {
      label: 'Serviceable',
      value: filteredRecords.filter((r) => norm(r.physical_condition) === 'serviceable')
        .length,
      color: '#16805b',
    },
    {
      label: 'Test/Inspection Required',
      value: filteredRecords.filter(
        (r) => norm(r.physical_condition) === 'test/inspection required'
      ).length,
      color: '#d87918',
    },
    {
      label: 'Damaged',
      value: filteredRecords.filter((r) => norm(r.physical_condition) === 'damaged')
        .length,
      color: '#c44141',
    },
    {
      label: 'Condemned',
      value: filteredRecords.filter((r) => norm(r.physical_condition) === 'condemned')
        .length,
      color: '#7358b5',
    },
  ];

  return (
    <section
      id="inventory"
      aria-labelledby="inventory-heading"
      className="print-avoid-break scroll-mt-20 rounded-xl border border-slate-200 bg-white p-4"
    >
      <div className="mb-3 flex flex-col gap-1 border-b border-slate-100 pb-2.5 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <a
            href="#inventory"
            className="group inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087fae]"
          >
            <h2
              id="inventory-heading"
              className="font-display text-base font-bold text-[#0b3046] group-hover:text-[#087fae]"
            >
              Inventory
            </h2>
          </a>
          <p className="mt-0.5 text-xs font-medium text-slate-600">
            Internal Facility Inventory
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {scopeParts.join(' · ')}
          </p>
        </div>
        <div className="text-xs font-medium text-slate-600 tabular-nums">
          {filteredRecords.length} matching{' '}
          {filteredRecords.length === 1 ? 'cylinder' : 'cylinders'}
        </div>
      </div>

      {totalRecordCount === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-6 py-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            No cylinders are currently saved in the local register.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {canWrite
              ? 'Scan or register a cylinder, or import a CSV dataset to populate facility inventory charts.'
              : 'No cylinder records are available for this hospital yet.'}
          </p>
          {canWrite && (
            <button
              type="button"
              onClick={onOpenRegister}
              className="mt-4 cursor-pointer rounded-lg bg-[#087fae] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#066990]"
            >
              Register First Cylinder
            </button>
          )}
        </div>
      ) : needsCustomSize ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-6 text-center text-sm text-amber-800">
          Enter a custom cylinder size in the filter bar above to display size-specific inventory charts.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:divide-x md:divide-slate-100 print:grid-cols-3 print:gap-4 print:divide-x print:divide-slate-100">
          <div className="md:pr-4 print:pr-3">
            <h3 className="mb-2 text-sm font-semibold text-slate-800">
              Content Status
            </h3>
            <SvgDonutChart slices={contentSlices} total={filteredRecords.length} />
          </div>

          <div className="md:px-4 print:px-3">
            <h3 className="mb-2 text-sm font-semibold text-slate-800">
              Operational Status
            </h3>
            <SvgDonutChart
              slices={operationalSlices}
              total={filteredRecords.length}
            />
          </div>

          <div className="md:pl-4 print:pl-3">
            <h3 className="mb-2 text-sm font-semibold text-slate-800">
              Physical Condition
            </h3>
            <SvgDonutChart slices={conditionSlices} total={filteredRecords.length} />
          </div>
        </div>
      )}
    </section>
  );
}
