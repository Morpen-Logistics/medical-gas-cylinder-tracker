import { useEffect } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  displayContentStatus,
  formatDateTime,
  norm,
} from '../domain/cylinderLogic';
import type { CylinderRecord } from '../domain/types';

interface HistoryModalProps {
  record: CylinderRecord | null;
  onClose: () => void;
  onDeleteLatestEvent: (cylinderId: string, eventIndex: number) => void;
  canDelete: boolean;
}

export function HistoryModal({
  record,
  onClose,
  onDeleteLatestEvent,
  canDelete,
}: HistoryModalProps) {
  useEffect(() => {
    if (!record) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [record, onClose]);

  if (!record) return null;

  const events = Array.isArray(record.movement_history)
    ? record.movement_history
    : [];
  const reversed = events
    .map((event, index) => ({ event, index }))
    .reverse();

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2
              id="history-modal-title"
              className="font-display text-lg font-bold text-[#0b3046]"
            >
              Cylinder Entry History — {record.cylinder_id}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Barcode: <span className="font-mono">{record.barcode_qr}</span> ·{' '}
              {record.facility}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="cursor-pointer rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          <div
            className={`mb-4 rounded-lg border px-3.5 py-2.5 text-xs ${
              canDelete
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            {canDelete
              ? 'Only the latest non-registration history entry can be deleted to preserve chain-of-custody integrity.'
              : 'View-only access: movement history cannot be changed from the PC app.'}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-600">
                  <th className="px-2.5 py-2 whitespace-nowrap">Date / Time</th>
                  <th className="px-2.5 py-2 whitespace-nowrap">Event</th>
                  <th className="px-2.5 py-2 whitespace-nowrap">Metadata Changes</th>
                  <th className="px-2.5 py-2 whitespace-nowrap">From</th>
                  <th className="px-2.5 py-2 whitespace-nowrap">To</th>
                  <th className="px-2.5 py-2 whitespace-nowrap">Status / Content</th>
                  <th className="px-2.5 py-2 whitespace-nowrap">Cycle Serial</th>
                  <th className="px-2.5 py-2 text-right whitespace-nowrap">
                    Rem. (L)
                  </th>
                  <th className="px-2.5 py-2 text-right whitespace-nowrap">
                    Pressure (kPa)
                  </th>
                  <th className="px-2.5 py-2 whitespace-nowrap">Operator</th>
                  <th className="px-2.5 py-2 whitespace-nowrap">Notes</th>
                  <th className="px-2.5 py-2 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reversed.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-8 text-center text-slate-500">
                      No movement history recorded for this cylinder.
                    </td>
                  </tr>
                ) : (
                  reversed.map(({ event, index }) => {
                    const eventType =
                      event.event_type || (index === 0 ? 'Registration' : 'Movement');
                    const isLatest = index === events.length - 1;
                    const isReg = norm(eventType) === 'registration';
                    const changeList =
                      event.changes &&
                      typeof event.changes === 'object' &&
                      !Array.isArray(event.changes)
                        ? Object.entries(event.changes)
                        : [];

                    return (
                      <tr key={`${index}-${event.timestamp}`} className="align-top">
                        <td className="px-2.5 py-2.5 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {formatDateTime(event.timestamp)}
                        </td>
                        <td className="px-2.5 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                          {eventType}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-600">
                          {changeList.length > 0 ? (
                            <ul className="space-y-0.5">
                              {changeList.map(([field, diff]) => (
                                <li key={field}>
                                  <span className="font-medium text-slate-800">
                                    {field}:
                                  </span>{' '}
                                  {String(diff?.from ?? '') || '—'} →{' '}
                                  {String(diff?.to ?? '') || '—'}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                          {event.from_location || '—'}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                          {event.to_location || '—'}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">
                          {event.operational_status} ·{' '}
                          {displayContentStatus(event.content_status)}
                        </td>
                        <td className="px-2.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                          {event.serial_number || '—'}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-slate-800 tabular-nums whitespace-nowrap">
                          {event.remaining_oxygen_volume_l !== undefined &&
                          event.remaining_oxygen_volume_l !== ''
                            ? Number(event.remaining_oxygen_volume_l).toLocaleString(
                                undefined,
                                { maximumFractionDigits: 1 }
                              )
                            : '—'}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {event.measured_pressure_kpa !== undefined &&
                          event.measured_pressure_kpa !== ''
                            ? Number(event.measured_pressure_kpa).toLocaleString()
                            : '—'}
                        </td>
                        <td className="px-2.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                          {event.operator_initials || '—'}
                        </td>
                        <td className="max-w-[200px] px-2.5 py-2.5 text-slate-600">
                          {event.notes || '—'}
                        </td>
                        <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                          {canDelete && isLatest ? (
                            isReg ? (
                              <span className="text-slate-400">Protected</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  onDeleteLatestEvent(record.cylinder_id, index)
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            )
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
