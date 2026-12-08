import { ChevronLeft, ChevronRight, History, MoveRight, Pencil, Trash2 } from 'lucide-react';
import {
  contentStatusGroup,
  displayContentStatus,
  formatDateTime,
  norm,
  normalizePressure,
  todayDateString,
} from '../domain/cylinderLogic';
import { formatPeriodLabel } from '../domain/analytics';
import type { CylinderRecord, FilterState, RegisterEntry } from '../domain/types';

interface RegisterTableProps {
  entries: RegisterEntry[];
  totalRecords: number;
  filters: FilterState;
  currentPage: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onMove: (cylinderId: string) => void;
  onEdit: (cylinderId: string) => void;
  onHistory: (cylinderId: string) => void;
  onDelete: (record: CylinderRecord) => void;
  canWrite: boolean;
}

function contentColorClass(status: string): string {
  const g = contentStatusGroup(status);
  if (g === 'full') return 'text-emerald-700 font-semibold';
  if (g === 'partial') return 'text-[#087fae] font-semibold';
  if (g === 'empty') return 'text-amber-700 font-semibold';
  return 'text-slate-500 font-medium';
}

function conditionColorClass(condition: string): string {
  const n = norm(condition);
  if (n === 'serviceable') return 'text-emerald-700';
  if (n === 'test/inspection required') return 'text-amber-700 font-medium';
  if (n === 'damaged' || n === 'condemned') return 'text-red-700 font-semibold';
  return 'text-slate-700';
}

function buildPageNumbers(current: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  if (current > 3) pages.push('ellipsis');
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);
  for (let p = start; p <= end; p++) pages.push(p);
  if (current < totalPages - 2) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export function RegisterTable({
  entries,
  totalRecords,
  filters,
  currentPage,
  pageSize,
  onPageChange,
  onMove,
  onEdit,
  onHistory,
  onDelete,
  canWrite,
}: RegisterTableProps) {
  const total = entries.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const start = (safePage - 1) * pageSize;
  const pageRows = entries.slice(start, start + pageSize);
  const today = todayDateString();
  const pageButtons = buildPageNumbers(safePage, totalPages);

  return (
    <section
      id="register"
      aria-labelledby="register-heading"
      className="no-print scroll-mt-20 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-col gap-1 border-b border-slate-100 pb-3 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <a
            href="#register"
            className="group inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087fae]"
          >
            <h2
              id="register-heading"
              className="font-display text-base font-bold text-[#0b3046] group-hover:text-[#087fae]"
            >
              Register
            </h2>
          </a>
          <p className="mt-0.5 text-xs font-medium text-slate-600">
            Cylinder Register
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Scan period: {formatPeriodLabel(filters)}
          </p>
        </div>
        <div className="text-xs font-medium text-slate-600 tabular-nums">
          {total} {total === 1 ? 'entry' : 'entries'} matching filters
        </div>
      </div>

      {total === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            {totalRecords === 0
              ? 'The cylinder register is empty.'
              : 'No cylinder entries match the selected filters.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {totalRecords === 0
              ? 'Use the Android app or import a CSV dataset to begin logging cylinder movements.'
              : 'Try broadening your search query, date range, or status filters.'}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] font-semibold text-slate-600">
                  <th className="px-2.5 py-2.5 whitespace-nowrap">No.</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Cylinder ID</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Barcode / QR</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Tracking Serial</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Owner</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Gas / Size</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">
                    Pressure (kPa)
                  </th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">
                    Rem. (L)
                  </th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Facility</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">District</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">From</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">To</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Content</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Condition</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Next Test Due</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Entry Type</th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Event Timestamp</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">
                    Hours at Unit
                  </th>
                  <th className="px-2.5 py-2.5 whitespace-nowrap">Operator</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((row, idx) => {
                  const overdue = !!row.next_test_due && row.next_test_due < today;
                  const pressureDisplay = normalizePressure(
                    row.measured_pressure_kpa !== '' &&
                      row.measured_pressure_kpa !== undefined
                      ? row.measured_pressure_kpa
                      : row.working_pressure
                  );
                  const remDisplay =
                    row.remaining_oxygen_volume_l !== '' &&
                    row.remaining_oxygen_volume_l !== undefined
                      ? Number(row.remaining_oxygen_volume_l).toLocaleString(
                          undefined,
                          { maximumFractionDigits: 1 }
                        )
                      : '—';

                  return (
                    <tr
                      key={`${row.cylinder_id}-${row._eventIndex}-${row.event_timestamp}`}
                      className="transition-colors hover:bg-sky-50/40"
                    >
                      <td className="px-2.5 py-2.5 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {start + idx + 1}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono font-semibold text-[#0b3046] whitespace-nowrap">
                        {row.cylinder_id}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {row.barcode_qr}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {row.serial_number || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.owner}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.gas_type} / {row.cylinder_size}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono text-slate-800 tabular-nums whitespace-nowrap">
                        {pressureDisplay ? Number(pressureDisplay).toLocaleString() : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono text-slate-800 tabular-nums whitespace-nowrap">
                        {remDisplay}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-800 whitespace-nowrap">
                        {row.facility}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-600 whitespace-nowrap">
                        {row.district}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.department_ward || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.service_point || '—'}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 whitespace-nowrap ${contentColorClass(
                          row.content_status
                        )}`}
                      >
                        {displayContentStatus(row.content_status)}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-800 whitespace-nowrap">
                        {row.operational_status}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 whitespace-nowrap ${conditionColorClass(
                          row.physical_condition
                        )}`}
                      >
                        {row.physical_condition}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 font-mono tabular-nums whitespace-nowrap ${
                          overdue ? 'font-semibold text-red-700' : 'text-slate-700'
                        }`}
                      >
                        {row.next_test_due
                          ? overdue
                            ? `${row.next_test_due} (Overdue)`
                            : row.next_test_due
                          : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.event_type}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTime(row.event_timestamp) || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {row._hoursAtDepartment === null
                          ? '—'
                          : `${row._hoursAtDepartment} h`}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {row.operator_initials || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canWrite && row._isLatestEntry && (
                            <button
                              type="button"
                              onClick={() => onMove(row.cylinder_id)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#087fae]/30 bg-[#e8f5fa] px-2 py-1 text-[11px] font-semibold text-[#087fae] transition-colors hover:bg-[#d7eff7]"
                            >
                              <MoveRight className="h-3 w-3" aria-hidden="true" />
                              <span>Move</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onHistory(row.cylinder_id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
                          >
                            <History className="h-3 w-3" aria-hidden="true" />
                            <span>
                              History ({(row.movement_history || []).length})
                            </span>
                          </button>
                          {canWrite && row._isLatestEntry && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEdit(row.cylinder_id)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDelete(row)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 transition-colors hover:bg-red-50"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-3 sm:flex-row">
            <p className="text-xs text-slate-500 tabular-nums">
              Showing {start + 1}–{Math.min(start + pageSize, total)} of {total}{' '}
              entries
            </p>

            {totalPages > 1 && (
              <nav aria-label="Register pagination" className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => onPageChange(safePage - 1)}
                  aria-label="Previous page"
                  className="inline-flex cursor-pointer items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                {pageButtons.map((item, i) =>
                  item === 'ellipsis' ? (
                    <span
                      key={`ellipsis-${i}`}
                      className="px-2 text-xs text-slate-400"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => onPageChange(item)}
                      className={`min-w-[32px] cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-xs font-medium tabular-nums transition-colors ${
                        item === safePage
                          ? 'border-[#087fae] bg-[#087fae] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => onPageChange(safePage + 1)}
                  aria-label="Next page"
                  className="inline-flex cursor-pointer items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            )}
          </div>
        </>
      )}
    </section>
  );
}
