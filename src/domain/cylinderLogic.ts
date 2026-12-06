import {
  PROVINCE_CODES,
  STANDARD_CYLINDERS,
  STANDARD_FULL_PRESSURE,
  STORE_KEY,
} from './constants';
import type { CylinderRecord, MovementEvent } from './types';

export function norm(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function todayDateString(): string {
  const d = new Date();
  return (
    d.getFullYear() +
    '-' +
    String(d.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getDate()).padStart(2, '0')
  );
}

export function dateOnly(value: unknown): string {
  const match = String(value ?? '').match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

export function localDateKey(date: Date): string {
  return (
    date.getFullYear() +
    '-' +
    String(date.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(date.getDate()).padStart(2, '0')
  );
}

export function formatDateTime(value: unknown): string {
  if (!value) return '';
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

/**
 * Plain numeric values default to kilopascals (kPa) per project specification.
 * Unit suffixes (kPa, bar, MPa, psi) are normalized into kPa.
 */
export function normalizePressure(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const match = text.match(
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(kpa|kilopascals?|bar|bars|mpa|psi)?$/i
  );
  if (!match) return text;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return text;
  const unit = (match[2] || 'kpa').toLowerCase();
  const factor =
    unit === 'bar' || unit === 'bars'
      ? 100
      : unit === 'mpa'
        ? 1000
        : unit === 'psi'
          ? 6.894757
          : 1;
  return String(Number((amount * factor).toFixed(3)));
}

export function parsePressureNumber(value: unknown): number | null {
  const normalized = normalizePressure(value);
  if (normalized === '') return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export function getProvinceCode(name: string): string {
  const key = Object.keys(PROVINCE_CODES).find((p) => norm(p) === norm(name));
  return key ? PROVINCE_CODES[key] : '';
}

export function canonicalProvince(name: string): string {
  return Object.keys(PROVINCE_CODES).find((p) => norm(p) === norm(name)) || name.trim();
}

export function facilityCode(name: string): string {
  return String(name || '')
    .trim()
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export function unitCode(name: string): string {
  const key = norm(name);
  const known: Record<string, string> = {
    'emergency department': 'ED',
    'maternity ward': 'MAT',
    icu: 'ICU',
    'o&g ward': 'OG',
    'surgical ward': 'SUR',
    'paediatric ward': 'PAED',
    'outpatient department': 'OPD',
    'medical ward': 'MED',
    'operating theatre': 'OT',
    'labour ward': 'LAB',
  };
  if (known[key]) return known[key];
  return key
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export function getStandardCapacity(size: string): number {
  return STANDARD_CYLINDERS[String(size || '').trim().toUpperCase()] || 0;
}

export function getReferenceVolume(
  size: string,
  explicitVolume?: number | ''
): number {
  const explicitNum =
    explicitVolume !== undefined && explicitVolume !== ''
      ? Number(explicitVolume)
      : NaN;
  if (Number.isFinite(explicitNum) && explicitNum > 0) return explicitNum;
  return getStandardCapacity(size);
}

export function getReferencePressure(workingPressure?: string | number): number {
  const parsed = parsePressureNumber(workingPressure);
  return parsed !== null && parsed > 0 ? parsed : STANDARD_FULL_PRESSURE;
}

export function pressureToVolume(
  pressureKpa: number,
  referenceVolumeL: number,
  referencePressureKpa: number = STANDARD_FULL_PRESSURE
): number {
  if (referenceVolumeL <= 0 || referencePressureKpa <= 0) return 0;
  return Number(((pressureKpa / referencePressureKpa) * referenceVolumeL).toFixed(3));
}

export function volumeToPressure(
  volumeL: number,
  referenceVolumeL: number,
  referencePressureKpa: number = STANDARD_FULL_PRESSURE
): number {
  if (referenceVolumeL <= 0 || referencePressureKpa <= 0) return 0;
  return Number(((volumeL / referenceVolumeL) * referencePressureKpa).toFixed(3));
}

export function contentStatusGroup(value: unknown): string {
  const s = norm(value);
  return s === 'partially full' || s === 'partial' ? 'partial' : s;
}

export function canonicalContentStatus(value: unknown): string {
  const group = contentStatusGroup(value);
  if (group === 'full') return 'Full';
  if (group === 'partial') return 'Partially Full';
  if (group === 'empty') return 'Empty';
  if (group === 'unknown') return 'Unknown';
  return String(value ?? '').trim() || 'Unknown';
}

export function displayContentStatus(value: unknown): string {
  return contentStatusGroup(value) === 'partial' ? 'Partial' : String(value || '');
}

export function isCentralStore(value: unknown): boolean {
  return /^central cylinder stor(age|e)$/i.test(norm(value));
}

export function isTransitPoint(value: unknown): boolean {
  const n = norm(value);
  return n.startsWith('transit point') || n === 'transit';
}

export function isSupplyLocation(value: unknown): boolean {
  return isCentralStore(value) || isTransitPoint(value);
}

export function isUnitLocation(value: unknown): boolean {
  const n = norm(value);
  return !!n && !isSupplyLocation(n) && n !== 'boc' && n !== 'other' && n !== 'supplier';
}

export function isWardLocation(value: unknown): boolean {
  const n = norm(value);
  return !!n && !isCentralStore(n) && !isTransitPoint(n) && n !== 'boc' && n !== 'other';
}

export function isTrackingSerialIssue(
  from: string,
  to: string,
  operation: string
): boolean {
  return norm(operation) === 'issued' && isSupplyLocation(from) && isUnitLocation(to);
}

export function generateCylinderId(
  records: CylinderRecord[],
  province: string
): string {
  const code = getProvinceCode(province);
  if (!code) return '';
  const nums = records
    .map((r) => String(r.cylinder_id || ''))
    .filter((x) => x.toLowerCase().startsWith(code.toLowerCase() + '-'))
    .map((x) => {
      const m = x.match(/-(\d+)$/);
      return m ? Number(m[1]) : 0;
    });
  return code + '-' + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0');
}

function collectAllSerials(records: CylinderRecord[]): string[] {
  const serials = new Set<string>();
  records.forEach((r) => {
    if (r.serial_number) serials.add(norm(r.serial_number));
    (r.movement_history || []).forEach((e) => {
      if (e.serial_number) serials.add(norm(e.serial_number));
    });
  });
  return [...serials];
}

export function generateTrackingSerial(
  records: CylinderRecord[],
  province: string,
  facility: string,
  servicePoint: string,
  size: string
): string {
  const pCode = getProvinceCode(province);
  const fCode = facilityCode(facility);
  const uCode = unitCode(servicePoint);
  const sCode = String(size || '').trim().toUpperCase();
  if (!pCode || !fCode || !uCode || !sCode) return '';

  const prefix = [pCode, fCode, uCode, sCode].join('-');
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp('^' + escaped + '-(\\d+)$', 'i');
  const existingSerials = collectAllSerials(records);

  const nums = existingSerials.map((s) => {
    const m = s.match(pattern);
    return m ? Number(m[1]) : 0;
  });

  let n = (nums.length ? Math.max(...nums) : 0) + 1;
  let serial = prefix + '-' + String(n).padStart(3, '0');
  const serialSet = new Set(existingSerials);
  while (serialSet.has(norm(serial))) {
    n++;
    serial = prefix + '-' + String(n).padStart(3, '0');
  }
  return serial;
}

export function checkTrackingMovement(
  record: Pick<CylinderRecord, 'cylinder_id' | 'movement_history'>,
  from: string,
  to: string,
  operation: string,
  content: string,
  remaining: number | ''
): { error?: string; state?: 'Open' | 'Closed' | 'Not Issued'; id?: string } {
  const history = (record.movement_history || [])
    .slice()
    .sort((a, b) => Date.parse(a.timestamp || '') - Date.parse(b.timestamp || ''));

  let open: MovementEvent | null = null;
  for (const e of history) {
    if (norm(e.event_type) === 'update') continue;
    const op = norm(e.operational_status);
    if (op === 'issued' && isSupplyLocation(e.from_location) && isUnitLocation(e.to_location)) {
      if (!open) open = e;
    } else if (open && (op === 'returned' || op === 'quarantined') && isSupplyLocation(e.to_location)) {
      open = null;
    }
  }

  const op = norm(operation);
  if (op === 'issued') {
    if (open) return { error: 'Cylinder already has an open tracking cycle.' };
    if (!isSupplyLocation(from) || !isUnitLocation(to)) {
      return {
        error: 'Issue must originate at a Central Store or Transit Point and end at a clinical unit.',
      };
    }
    return { state: 'Open', id: `${record.cylinder_id}-${new Date().toISOString()}` };
  }

  if (op === 'returned' || op === 'quarantined') {
    // Allow Quarantined without an open cycle only if it's an internal store quarantine,
    // otherwise require matching return from the issued unit back to a supply location.
    if (op === 'returned') {
      if (!open) return { error: 'Return requires an open issue cycle.' };
      if (norm(from) !== norm(open.to_location) || !isSupplyLocation(to)) {
        return {
          error: 'Return must originate at the currently issued unit and end at a store or transit point.',
        };
      }
      if (!['empty', 'partial'].includes(contentStatusGroup(content))) {
        return { error: 'Returned cylinders must have Content Status set to Empty or Partial.' };
      }
      if (
        open.remaining_oxygen_volume_l !== undefined &&
        open.remaining_oxygen_volume_l !== '' &&
        Number(remaining) > Number(open.remaining_oxygen_volume_l)
      ) {
        return { error: 'Return oxygen volume cannot exceed the volume recorded on issue.' };
      }
      return {
        state: 'Closed',
        id: open.tracking_cycle_id || open.transaction_id || '',
      };
    }

    // Quarantined from an open ward cycle closes the cycle if returning to supply
    if (open && norm(from) === norm(open.to_location) && isSupplyLocation(to)) {
      if (
        open.remaining_oxygen_volume_l !== undefined &&
        open.remaining_oxygen_volume_l !== '' &&
        Number(remaining) > Number(open.remaining_oxygen_volume_l)
      ) {
        return { error: 'Return oxygen volume cannot exceed the volume recorded on issue.' };
      }
      return {
        state: 'Closed',
        id: open.tracking_cycle_id || open.transaction_id || '',
      };
    }
  }

  return {
    state: open ? 'Open' : 'Not Issued',
    id: open?.tracking_cycle_id || '',
  };
}

export function isOutboundMovement(
  departmentWard: string,
  servicePoint: string,
  operationalStatus: string
): boolean {
  const outboundStatus =
    operationalStatus === 'Delivery' || operationalStatus === 'Issued';
  return (
    outboundStatus &&
    isCentralStore(departmentWard) &&
    !!servicePoint &&
    !isCentralStore(servicePoint) &&
    (operationalStatus !== 'Issued' || !isTransitPoint(servicePoint))
  );
}

export function isReturnedMovement(
  departmentWard: string,
  servicePoint: string,
  operationalStatus: string
): boolean {
  return (
    (operationalStatus === 'Returned' || operationalStatus === 'Quarantined') &&
    isCentralStore(servicePoint) &&
    !!departmentWard &&
    !isCentralStore(departmentWard)
  );
}

export function movementDatesFromHistory(
  history: MovementEvent[]
): { movement_started_date: string; movement_returned_date: string } {
  let started = '';
  let returned = '';
  const ordered = (history || [])
    .slice()
    .sort((a, b) => Date.parse(a.timestamp || '') - Date.parse(b.timestamp || ''));

  for (const event of ordered) {
    if (['registration', 'update'].includes(norm(event.event_type))) {
      // If a registration event itself was directly Issued from store/transit to a ward, start tracking
      if (
        norm(event.event_type) === 'registration' &&
        norm(event.operational_status) === 'issued' &&
        isSupplyLocation(event.from_location) &&
        isUnitLocation(event.to_location)
      ) {
        started = dateOnly(event.timestamp);
        returned = '';
      }
      continue;
    }

    if (
      isOutboundMovement(
        event.from_location || '',
        event.to_location || '',
        event.operational_status || ''
      ) ||
      (norm(event.operational_status) === 'issued' &&
        isSupplyLocation(event.from_location) &&
        isUnitLocation(event.to_location))
    ) {
      if (!started || returned) {
        started = dateOnly(event.timestamp);
        returned = '';
      }
    } else if (
      (isReturnedMovement(
        event.from_location || '',
        event.to_location || '',
        event.operational_status || ''
      ) ||
        (['returned', 'quarantined'].includes(norm(event.operational_status)) &&
          isSupplyLocation(event.to_location))) &&
      started
    ) {
      returned = dateOnly(event.timestamp);
    }
  }
  return { movement_started_date: started, movement_returned_date: returned };
}

export function hoursBetween(start: string, end: string): string | null {
  const startTime = new Date(start || '').getTime();
  const endTime = new Date(end || '').getTime();
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) return null;
  return Math.max(0, (endTime - startTime) / 3600000).toFixed(1);
}

export function currentEntryValues(record: CylinderRecord): CylinderRecord {
  const events = Array.isArray(record.movement_history) ? record.movement_history : [];
  const last = events[events.length - 1];
  if (!last) return record;
  const isUpdate = norm(last.event_type) === 'update';
  return {
    ...record,
    department_ward: isUpdate
      ? last.department_ward ?? record.department_ward
      : last.from_location || record.department_ward || '',
    service_point: isUpdate
      ? last.service_point ?? record.service_point
      : last.to_location || record.service_point || '',
    content_status: canonicalContentStatus(last.content_status || record.content_status),
    operational_status: last.operational_status || record.operational_status,
    physical_condition: last.physical_condition || record.physical_condition,
    operator_initials: last.operator_initials || record.operator_initials,
    serial_number: last.serial_number ?? record.serial_number,
    notes: last.notes === undefined ? record.notes : last.notes,
  };
}

export function currentLocation(record: CylinderRecord): string {
  const history = Array.isArray(record.movement_history) ? record.movement_history : [];
  for (let i = history.length - 1; i >= 0; i--) {
    const e = history[i];
    if (norm(e.event_type) === 'update') continue;
    if (e.to_location) return String(e.to_location).trim();
  }
  return String(record.service_point || record.department_ward || '').trim();
}

export function currentRemainingVolume(record: CylinderRecord): number | '' {
  const history = Array.isArray(record.movement_history) ? record.movement_history : [];
  for (let i = history.length - 1; i >= 0; i--) {
    const volume = history[i].remaining_oxygen_volume_l;
    if (volume !== undefined && volume !== '') return Number(volume);
  }
  if (
    record.remaining_oxygen_volume_l !== undefined &&
    record.remaining_oxygen_volume_l !== ''
  ) {
    return Number(record.remaining_oxygen_volume_l);
  }
  return contentStatusGroup(record.content_status) === 'full'
    ? record.oxygen_volume_l
    : '';
}

export function normalizeLoadedRecord(raw: Partial<CylinderRecord>): CylinderRecord {
  const history = Array.isArray(raw.movement_history)
    ? raw.movement_history.map((e) => ({
        ...e,
        content_status: canonicalContentStatus(e.content_status || raw.content_status),
      }))
    : [];

  const sortedHistory = history
    .slice()
    .sort((a, b) => Date.parse(a.timestamp || '') - Date.parse(b.timestamp || ''));

  const normalizedPressure = normalizePressure(raw.working_pressure);
  const size = String(raw.cylinder_size || '').trim();
  const volume =
    raw.oxygen_volume_l !== undefined && raw.oxygen_volume_l !== ''
      ? Number(raw.oxygen_volume_l)
      : getStandardCapacity(size) || '';

  const base: CylinderRecord = {
    cylinder_id: String(raw.cylinder_id || '').trim(),
    barcode_qr: String(raw.barcode_qr || '').trim(),
    serial_number: String(raw.serial_number || '').trim(),
    owner: String(raw.owner || 'BOC').trim(),
    gas_type: String(raw.gas_type || 'Medical Oxygen').trim(),
    source: String(raw.source || 'BOC').trim(),
    cylinder_size: size,
    working_pressure: normalizedPressure,
    oxygen_volume_l: volume,
    remaining_oxygen_volume_l:
      raw.remaining_oxygen_volume_l !== undefined &&
      raw.remaining_oxygen_volume_l !== ''
        ? Number(raw.remaining_oxygen_volume_l)
        : '',
    province: canonicalProvince(String(raw.province || '')),
    district: String(raw.district || '').trim(),
    facility: String(raw.facility || '').trim(),
    department_ward: String(raw.department_ward || '').trim(),
    service_point: String(raw.service_point || '').trim(),
    content_status: canonicalContentStatus(raw.content_status),
    operational_status: String(raw.operational_status || 'Delivery').trim(),
    physical_condition: String(raw.physical_condition || 'Serviceable').trim(),
    manufacture_date: String(raw.manufacture_date || '').trim(),
    last_hydrostatic_test: String(raw.last_hydrostatic_test || '').trim(),
    next_test_due: String(raw.next_test_due || '').trim(),
    valve_type: String(raw.valve_type || '').trim(),
    notes: String(raw.notes || '').trim(),
    operator_initials: String(raw.operator_initials || '').trim(),
    date_scanned: String(raw.date_scanned || raw.last_updated || '').trim(),
    last_updated: String(raw.last_updated || raw.date_scanned || '').trim(),
    movement_started_date: String(raw.movement_started_date || '').trim(),
    movement_returned_date: String(raw.movement_returned_date || '').trim(),
    movement_history: sortedHistory,
  };

  if (sortedHistory.length) {
    const dates = movementDatesFromHistory(sortedHistory);
    if (dates.movement_started_date) {
      base.movement_started_date = dates.movement_started_date;
      base.movement_returned_date = dates.movement_returned_date;
    }
  }

  return base;
}

export function loadRecordsFromStorage(): CylinderRecord[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => normalizeLoadedRecord(item));
  } catch {
    return [];
  }
}

export function saveRecordsToStorage(records: CylinderRecord[]): boolean {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}
