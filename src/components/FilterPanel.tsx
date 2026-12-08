import { RotateCcw, Search } from 'lucide-react';
import {
  CONDITION_OPTIONS,
  CONTENT_OPTIONS,
  OPERATIONAL_OPTIONS,
  STANDARD_UNITS,
} from '../domain/constants';
import { buildRegisterEntries } from '../domain/analytics';
import { norm } from '../domain/cylinderLogic';
import type { CylinderRecord, FilterState } from '../domain/types';

interface FilterPanelProps {
  records: CylinderRecord[];
  filters: FilterState;
  onChange: (patch: Partial<FilterState>) => void;
  onReset: () => void;
}

function uniqueSorted(values: Array<string | undefined>): string[] {
  return [...new Set(values.map((v) => String(v || '').trim()).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b)
  );
}

export function FilterPanel({
  records,
  filters,
  onChange,
  onReset,
}: FilterPanelProps) {
  const provinces = uniqueSorted(records.map((r) => r.province));
  const pr = records.filter(
    (r) => !filters.province || norm(r.province) === norm(filters.province)
  );
  const districts = uniqueSorted(pr.map((r) => r.district));
  const dr = pr.filter(
    (r) => !filters.district || norm(r.district) === norm(filters.district)
  );
  const facilities = uniqueSorted(dr.map((r) => r.facility));
  const fr = dr.filter(
    (r) => !filters.facility || norm(r.facility) === norm(filters.facility)
  );
  const entries = buildRegisterEntries(fr);
  const baseUnits = STANDARD_UNITS.filter((u) => u !== 'Other');
  const departments = uniqueSorted([
    ...baseUnits,
    ...entries.map((e) => e.department_ward),
  ]);
  const servicePoints = uniqueSorted([
    ...baseUnits,
    ...entries.map((e) => e.service_point),
  ]);

  const inputClass =
    'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#087fae] focus:outline-none focus:ring-2 focus:ring-[#087fae]/20';
  const labelClass = 'mb-1 block text-xs font-semibold text-slate-600';

  return (
    <section
      id="filters"
      aria-labelledby="filters-heading"
      className="no-print scroll-mt-20 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4"
    >
      <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <a
          href="#filters"
          className="group inline-flex shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087fae]"
        >
          <h2
            id="filters-heading"
            className="font-display text-base font-bold text-[#0b3046] group-hover:text-[#087fae]"
          >
            Filters
          </h2>
        </a>

        <div className="relative flex-1 sm:max-w-md">
          <label htmlFor="globalSearch" className="sr-only">
            Search cylinder ID, barcode, serial number, facility, or location
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="globalSearch"
            type="search"
            value={filters.search}
            onChange={(e) => onChange({ search: e.target.value })}
            placeholder="Search cylinder ID, barcode, serial, facility, or location..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#087fae] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087fae]/20"
          />
        </div>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087fae]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset Filters</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        <div>
          <label htmlFor="fProvince" className={labelClass}>
            Province
          </label>
          <input
            id="fProvince"
            list="provinceOptions"
            value={filters.province}
            onChange={(e) => onChange({ province: e.target.value })}
            placeholder="All provinces"
            className={inputClass}
          />
          <datalist id="provinceOptions">
            {provinces.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="fDistrict" className={labelClass}>
            District
          </label>
          <input
            id="fDistrict"
            list="districtOptions"
            value={filters.district}
            onChange={(e) => onChange({ district: e.target.value })}
            placeholder="All districts"
            className={inputClass}
          />
          <datalist id="districtOptions">
            {districts.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="fFacility" className={labelClass}>
            Facility
          </label>
          <input
            id="fFacility"
            list="facilityOptions"
            value={filters.facility}
            onChange={(e) => onChange({ facility: e.target.value })}
            placeholder="All facilities"
            className={inputClass}
          />
          <datalist id="facilityOptions">
            {facilities.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="fDepartment" className={labelClass}>
            Entity / Unit From
          </label>
          <input
            id="fDepartment"
            list="departmentOptions"
            value={filters.department}
            onChange={(e) => onChange({ department: e.target.value })}
            placeholder="All origin locations"
            className={inputClass}
          />
          <datalist id="departmentOptions">
            {departments.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="fServicePoint" className={labelClass}>
            Entity / Unit To
          </label>
          <input
            id="fServicePoint"
            list="servicePointOptions"
            value={filters.servicePoint}
            onChange={(e) => onChange({ servicePoint: e.target.value })}
            placeholder="All destination locations"
            className={inputClass}
          />
          <datalist id="servicePointOptions">
            {servicePoints.map((sp) => (
              <option key={sp} value={sp} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="fContent" className={labelClass}>
            Content Status
          </label>
          <select
            id="fContent"
            value={filters.contentStatus}
            onChange={(e) => onChange({ contentStatus: e.target.value })}
            className={inputClass}
          >
            <option value="">All states</option>
            {CONTENT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="fOperational" className={labelClass}>
            Operational Status
          </label>
          <select
            id="fOperational"
            value={filters.operationalStatus}
            onChange={(e) => onChange({ operationalStatus: e.target.value })}
            className={inputClass}
          >
            <option value="">All statuses</option>
            {OPERATIONAL_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="fCondition" className={labelClass}>
            Physical Condition
          </label>
          <select
            id="fCondition"
            value={filters.physicalCondition}
            onChange={(e) => onChange({ physicalCondition: e.target.value })}
            className={inputClass}
          >
            <option value="">All conditions</option>
            {CONDITION_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="inventorySize" className={labelClass}>
            Cylinder Size
          </label>
          <select
            id="inventorySize"
            value={filters.cylinderSize}
            onChange={(e) =>
              onChange({
                cylinderSize: e.target.value,
                cylinderSizeOther:
                  e.target.value === 'Other' ? filters.cylinderSizeOther : '',
              })
            }
            className={inputClass}
          >
            <option value="">All sizes</option>
            <option value="G">G (3,400 L)</option>
            <option value="E">E (680 L)</option>
            <option value="C">C (300 L)</option>
            <option value="Other">Other</option>
          </select>
          {filters.cylinderSize === 'Other' && (
            <input
              id="inventorySizeOther"
              aria-label="Custom cylinder size filter"
              value={filters.cylinderSizeOther}
              onChange={(e) => onChange({ cylinderSizeOther: e.target.value })}
              placeholder="Enter custom size"
              className={`${inputClass} mt-1.5`}
            />
          )}
        </div>

        <div>
          <label htmlFor="inventoryDateFrom" className={labelClass}>
            Date From
          </label>
          <input
            id="inventoryDateFrom"
            type="date"
            value={filters.dateFrom}
            onChange={(e) => onChange({ dateFrom: e.target.value })}
            className={`${inputClass} font-mono tabular-nums`}
          />
        </div>

        <div>
          <label htmlFor="inventoryDateTo" className={labelClass}>
            Date To
          </label>
          <input
            id="inventoryDateTo"
            type="date"
            value={filters.dateTo}
            onChange={(e) => onChange({ dateTo: e.target.value })}
            className={`${inputClass} font-mono tabular-nums`}
          />
        </div>
      </div>

      {filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo && (
        <p role="alert" className="mt-3 text-xs font-semibold text-red-700">
          Invalid date range: Date From must not be after Date To.
        </p>
      )}
    </section>
  );
}
