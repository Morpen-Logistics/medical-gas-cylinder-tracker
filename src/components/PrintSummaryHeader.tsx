import { displayContentStatus } from '../domain/cylinderLogic';
import type { FilterState } from '../domain/types';

interface PrintSummaryHeaderProps {
  filters: FilterState;
  totalRecordCount: number;
}

export function PrintSummaryHeader({
  filters,
  totalRecordCount,
}: PrintSummaryHeaderProps) {
  const generated = new Date().toLocaleString();
  const sizeValue =
    filters.cylinderSize === 'Other'
      ? filters.cylinderSizeOther || 'Other (unspecified)'
      : filters.cylinderSize || 'All sizes';

  const items: Array<[string, string]> = [
    ['Province', filters.province || 'All provinces'],
    ['District', filters.district || 'All districts'],
    ['Facility', filters.facility || 'All facilities'],
    ['Entity / Unit From', filters.department || 'All locations'],
    ['Entity / Unit To', filters.servicePoint || 'All locations'],
    [
      'Content Status',
      filters.contentStatus
        ? displayContentStatus(filters.contentStatus)
        : 'All states',
    ],
    ['Operational Status', filters.operationalStatus || 'All statuses'],
    ['Physical Condition', filters.physicalCondition || 'All conditions'],
    ['Cylinder Size', sizeValue],
    ['Date From', filters.dateFrom || 'Any date'],
    ['Date To', filters.dateTo || 'Any date'],
  ];

  if (filters.search.trim()) {
    items.push(['Search Query', filters.search.trim()]);
  }

  return (
    <div className="print-only hidden pb-4">
      <div className="border-b-2 border-[#087fae] pb-3">
        <h1 className="font-display text-xl font-bold text-[#0b3046]">
          Medical Gas Cylinder Tracker — Dashboard Report
        </h1>
        <p className="mt-1 text-xs text-slate-600 tabular-nums">
          Generated: {generated} · {totalRecordCount} cylinder record(s) in local register
        </p>
      </div>

      <div className="mt-3">
        <h2 className="mb-2 text-xs font-bold text-[#0b3046]">
          Selected Inventory Scope
        </h2>
        <dl className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[10px]">
          {items.map(([label, value]) => (
            <div
              key={label}
              className="rounded border border-slate-200 bg-white px-2 py-1.5"
            >
              <dt className="font-semibold text-slate-500">{label}</dt>
              <dd className="mt-0.5 font-medium text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
