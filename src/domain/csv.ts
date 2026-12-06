import { CSV_HEADERS, STANDARD_CYLINDERS } from './constants';
import {
  canonicalContentStatus,
  canonicalProvince,
  contentStatusGroup,
  getProvinceCode,
  getStandardCapacity,
  movementDatesFromHistory,
  norm,
  normalizeLoadedRecord,
  normalizePressure,
} from './cylinderLogic';
import type { CylinderRecord, MovementEvent } from './types';

/**
 * Escapes CSV cell values per RFC 4180 and neutralizes spreadsheet formula injection
 * (=, +, -, @, \t, \r) so exported CSVs are safe in Excel/Sheets.
 */
export function csvEscape(value: unknown): string {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) {
    text = "'" + text;
  }
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function stripFormulaPrefix(value: string): string {
  // If an exported CSV prefixed a leading quote before a formula character, strip only if followed by formula trigger
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

export function parseCsv(text: string): string[][] {
  const clean = String(text).replace(/^\ufeff/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some(Boolean)) rows.push(row);
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

export function buildStandardCsv(rows: Partial<CylinderRecord>[]): string {
  const headers = [
    ...CSV_HEADERS,
    'event_type',
    'event_timestamp',
    'from_location',
    'to_location',
    'remaining_oxygen_volume_l',
  ];
  const blankEventFields = new Set([
    'event_type',
    'event_timestamp',
    'from_location',
    'to_location',
    'remaining_oxygen_volume_l',
  ]);

  const headerLine = headers
    .map((h) => csvEscape(h === 'working_pressure' ? 'working_pressure_kpa' : h))
    .join(',');

  const dataLines = rows.map((record) =>
    headers
      .map((h) => {
        if (h === 'working_pressure') {
          return csvEscape(normalizePressure(record.working_pressure));
        }
        if (h === 'movement_history') {
          return csvEscape(
            JSON.stringify(
              Array.isArray(record.movement_history) ? record.movement_history : []
            )
          );
        }
        if (blankEventFields.has(h)) {
          return '';
        }
        return csvEscape((record as Record<string, unknown>)[h] ?? '');
      })
      .join(',')
  );

  return [headerLine, ...dataLines].join('\r\n');
}

export function buildCsvTemplate(): string {
  const sample: Partial<CylinderRecord> = {
    cylinder_id: 'NCD-001',
    barcode_qr: 'QR-000001',
    serial_number: '',
    owner: 'BOC',
    gas_type: 'Medical Oxygen',
    source: 'BOC',
    cylinder_size: 'G',
    working_pressure: '20000',
    oxygen_volume_l: 3400,
    province: 'National Capital District',
    district: 'Port Moresby',
    facility: 'Port Moresby General Hospital',
    department_ward: 'Central Cylinder Store',
    service_point: 'Emergency Department',
    content_status: 'Full',
    operational_status: 'Delivery',
    physical_condition: 'Serviceable',
    manufacture_date: '2021-01-01',
    last_hydrostatic_test: '2025-01-01',
    next_test_due: '2030-01-01',
    valve_type: '',
    notes: 'Sample row',
    operator_initials: 'JD',
    date_scanned: '2026-10-29T09:00:00+10:00',
    last_updated: '2026-10-29T09:00:00+10:00',
    movement_started_date: '',
    movement_returned_date: '',
    movement_history: [],
  };
  return buildStandardCsv([sample]);
}

export function buildMovementHistoryCsv(records: CylinderRecord[]): string {
  const headers = [
    'cylinder_id',
    'barcode_qr',
    'serial_number',
    'event_type',
    'timestamp',
    'from_location',
    'to_location',
    'operational_status',
    'content_status',
    'physical_condition',
    'remaining_oxygen_volume_l',
    'operator_initials',
    'notes',
    'tracking_cycle_id',
    'tracking_state',
    'measured_pressure_kpa',
  ];

  const rows: Record<string, unknown>[] = [];
  records.forEach((record) => {
    (Array.isArray(record.movement_history) ? record.movement_history : []).forEach(
      (event) => {
        rows.push({
          ...event,
          cylinder_id: record.cylinder_id,
          barcode_qr: record.barcode_qr,
          serial_number: event.serial_number ?? record.serial_number,
        });
      }
    );
  });

  if (!rows.length) return '';
  return [
    headers.map(csvEscape).join(','),
    ...rows.map((row) => headers.map((h) => csvEscape(row[h])).join(',')),
  ].join('\r\n');
}

export function parseStandardCsvImport(text: string): CylinderRecord[] {
  const matrix = parseCsv(text);
  if (!matrix.length) throw new Error('CSV file is empty.');

  const rawHeaders = matrix[0].map((x) => x.trim().toLowerCase());
  const h = rawHeaders.map((x) =>
    x === 'working_pressure_kpa' ? 'working_pressure' : x
  );

  if (
    !['cylinder_id', 'barcode_qr', 'province', 'district', 'facility'].every((col) =>
      h.includes(col)
    )
  ) {
    throw new Error(
      'Missing required columns (cylinder_id, barcode_qr, province, district, facility).'
    );
  }

  const groups = new Map<
    string,
    {
      record: CylinderRecord;
      barcode: string;
      events: MovementEvent[];
      rowDate: number;
    }
  >();
  const barcodes = new Map<string, string>();
  let bad = 0;
  let dup = 0;

  matrix.slice(1).forEach((cells) => {
    const raw: Record<string, string> = {};
    h.forEach((headerName, idx) => {
      if ((CSV_HEADERS as readonly string[]).includes(headerName)) {
        raw[headerName] = stripFormulaPrefix(String(cells[idx] ?? '').trim());
      }
    });

    if (
      !raw.cylinder_id ||
      !raw.barcode_qr ||
      !raw.province ||
      !raw.district ||
      !raw.facility
    ) {
      bad++;
      return;
    }

    const id = norm(raw.cylinder_id);
    const barcode = norm(raw.barcode_qr);

    let parsedVolume: number | '' = '';
    if (raw.oxygen_volume_l !== undefined && raw.oxygen_volume_l !== '') {
      const n = Number(raw.oxygen_volume_l);
      if (!Number.isFinite(n) || n <= 0) {
        throw new Error(
          `Invalid oxygen volume for cylinder ${raw.cylinder_id}. Saved data was not changed.`
        );
      }
      parsedVolume = n;
    } else {
      parsedVolume = getStandardCapacity(raw.cylinder_size || '') || '';
    }

    let parsedHistory: MovementEvent[] = [];
    if (raw.movement_history) {
      try {
        const parsed = JSON.parse(raw.movement_history);
        if (!Array.isArray(parsed)) throw new Error('not array');
        parsedHistory = parsed;
      } catch {
        throw new Error(
          `Invalid movement history JSON for cylinder ${raw.cylinder_id}. Saved data was not changed.`
        );
      }
    }

    parsedHistory.forEach((event) => {
      const vol = event.remaining_oxygen_volume_l;
      if (vol !== undefined && vol !== '') {
        const n = Number(vol);
        if (!Number.isFinite(n) || n < 0) {
          throw new Error(
            `Invalid remaining oxygen volume in movement history for cylinder ${raw.cylinder_id}.`
          );
        }
        event.remaining_oxygen_volume_l = n;
      }
      if (event.measured_pressure_kpa !== undefined && event.measured_pressure_kpa !== '') {
        const p = Number(normalizePressure(event.measured_pressure_kpa));
        if (!Number.isFinite(p) || p < 0) {
          throw new Error(
            `Invalid measured pressure in movement history for cylinder ${raw.cylinder_id}.`
          );
        }
        event.measured_pressure_kpa = p;
      }
    });

    const csvValue = (name: string) => {
      const idx = h.indexOf(name);
      return idx < 0 ? '' : stripFormulaPrefix(String(cells[idx] ?? '').trim());
    };

    const eventType = csvValue('event_type');
    const eventTimestamp = csvValue('event_timestamp');
    const fromLocation = csvValue('from_location');
    const toLocation = csvValue('to_location');
    const trackingCycleId = csvValue('tracking_cycle_id');
    const trackingState = csvValue('tracking_state');
    const measuredPressureRaw = csvValue('measured_pressure_kpa');
    let measuredPressure: number | '' = '';
    if (measuredPressureRaw !== '') {
      const mp = Number(normalizePressure(measuredPressureRaw));
      if (!Number.isFinite(mp) || mp < 0) {
        throw new Error(`Invalid measured pressure for cylinder ${raw.cylinder_id}.`);
      }
      measuredPressure = mp;
    }

    const remainingVolumeRaw = csvValue('remaining_oxygen_volume_l');
    let remainingVolume: number | '' = '';
    if (remainingVolumeRaw !== '') {
      const rv = Number(remainingVolumeRaw);
      if (!Number.isFinite(rv) || rv < 0) {
        throw new Error(
          `Invalid remaining oxygen volume for cylinder ${raw.cylinder_id}.`
        );
      }
      remainingVolume = rv;
    }

    const rowEvents = parsedHistory.slice();
    if (
      !rowEvents.length &&
      (eventType ||
        eventTimestamp ||
        fromLocation ||
        toLocation ||
        raw.department_ward ||
        raw.service_point)
    ) {
      rowEvents.push({
        event_type: eventType || 'Movement',
        timestamp:
          eventTimestamp || raw.last_updated || raw.date_scanned || new Date().toISOString(),
        from_location: fromLocation || raw.department_ward || '',
        to_location: toLocation || raw.service_point || '',
        operational_status: raw.operational_status || 'Delivery',
        content_status: canonicalContentStatus(raw.content_status),
        physical_condition: raw.physical_condition || 'Serviceable',
        operator_initials: raw.operator_initials || '',
        remaining_oxygen_volume_l:
          remainingVolume === '' ? undefined : remainingVolume,
        notes: raw.notes || '',
        tracking_cycle_id: trackingCycleId,
        tracking_state: trackingState,
        serial_number: raw.serial_number || '',
        measured_pressure_kpa:
          measuredPressure === '' ? undefined : measuredPressure,
      });
    }

    const normalizedPressure = normalizePressure(raw.working_pressure);
    if (normalizedPressure !== '') {
      const pNum = Number(normalizedPressure);
      if (!Number.isFinite(pNum) || pNum < 0) {
        throw new Error(
          `Invalid working pressure for cylinder ${raw.cylinder_id}.`
        );
      }
    }

    const dateScanned = raw.date_scanned || raw.last_updated || new Date().toISOString();
    const lastUpdated = raw.last_updated || dateScanned;

    const record = normalizeLoadedRecord({
      ...raw,
      working_pressure: normalizedPressure,
      oxygen_volume_l: parsedVolume,
      date_scanned: dateScanned,
      last_updated: lastUpdated,
      movement_history: [],
    });

    const rowDate = new Date(eventTimestamp || lastUpdated || dateScanned).getTime() || 0;
    const group = groups.get(id);
    const barcodeOwner = barcodes.get(barcode);

    if (group) {
      if (group.barcode !== barcode || barcodeOwner !== id) {
        dup++;
        return;
      }
      group.events.push(...rowEvents);
      if (rowDate >= group.rowDate) {
        group.record = record;
        group.rowDate = rowDate;
      }
    } else if (barcodeOwner && barcodeOwner !== id) {
      dup++;
      return;
    } else {
      groups.set(id, {
        record,
        barcode,
        events: rowEvents,
        rowDate,
      });
      barcodes.set(barcode, id);
    }
  });

  if (bad) {
    throw new Error(`${bad} invalid row(s) missing required fields. Saved data was not changed.`);
  }
  if (dup) {
    throw new Error(
      `${dup} conflicting cylinder/barcode row(s) in CSV. Saved data was not changed.`
    );
  }

  const imported = [...groups.values()].map((group) => {
    const uniqueEvents = new Map<string, MovementEvent>();
    group.events.forEach((event) => {
      const key = JSON.stringify([
        event.event_type,
        event.timestamp,
        event.from_location,
        event.to_location,
        event.operational_status,
        event.content_status,
        event.physical_condition,
        event.operator_initials,
        event.remaining_oxygen_volume_l,
        event.notes,
        event.tracking_cycle_id,
        event.tracking_state,
        event.serial_number,
        event.measured_pressure_kpa,
      ]);
      if (!uniqueEvents.has(key)) uniqueEvents.set(key, event);
    });

    const history = [...uniqueEvents.values()].sort(
      (a, b) => new Date(a.timestamp || '').getTime() - new Date(b.timestamp || '').getTime()
    );

    const record = group.record;
    record.movement_history = history;
    if (history.length) {
      const last = history[history.length - 1];
      record.department_ward = last.from_location || record.department_ward;
      record.service_point = last.to_location || record.service_point;
      record.operational_status = last.operational_status || record.operational_status;
      record.content_status = canonicalContentStatus(
        last.content_status || record.content_status
      );
      record.physical_condition = last.physical_condition || record.physical_condition;
      record.operator_initials = last.operator_initials || record.operator_initials;
      record.serial_number = last.serial_number ?? record.serial_number;
      record.remaining_oxygen_volume_l =
        last.remaining_oxygen_volume_l === undefined
          ? ''
          : last.remaining_oxygen_volume_l;
      record.notes = last.notes === undefined ? record.notes : last.notes;
      record.last_updated = last.timestamp || record.last_updated;
      const dates = movementDatesFromHistory(history);
      record.movement_started_date = dates.movement_started_date;
      record.movement_returned_date = dates.movement_returned_date;
    } else {
      record.remaining_oxygen_volume_l =
        contentStatusGroup(record.content_status) === 'full'
          ? record.oxygen_volume_l
          : '';
    }
    return record;
  });

  if (!imported.length) {
    throw new Error('CSV contains no cylinder records. Saved data was not changed.');
  }

  return imported;
}

export function parseAndroidCsvImport(
  text: string,
  existingRecords: CylinderRecord[]
): {
  records: CylinderRecord[];
  kind: 'events' | 'assets';
  added: number;
  skipped: number;
} {
  const lines = parseCsv(text);
  if (lines.length < 2) throw new Error('No data rows found in CSV.');

  const headers = lines[0].map((x) => x.trim().toLowerCase());
  const rows = lines.slice(1).map((cells) =>
    Object.fromEntries(
      headers.map((h, i) => [h, stripFormulaPrefix(String(cells[i] ?? '').trim())])
    )
  );

  const isEvents = headers.includes('transaction_id') && headers.includes('from_location');
  if (!isEvents && !headers.includes('cylinder_id')) {
    throw new Error('Unrecognised CSV format.');
  }

  const clone: CylinderRecord[] = JSON.parse(JSON.stringify(existingRecords));
  let added = 0;
  let skipped = 0;

  if (isEvents) {
    for (const e of rows) {
      if (!e.cylinder_id || !e.timestamp || !e.from_location || !e.to_location) {
        throw new Error('Invalid event row: missing cylinder_id, timestamp, or locations.');
      }
      const record = clone.find((x) => norm(x.cylinder_id) === norm(e.cylinder_id));
      if (!record) {
        throw new Error(`Import cylinder assets before events: ${e.cylinder_id}`);
      }

      const history = Array.isArray(record.movement_history)
        ? record.movement_history
        : [];
      const id =
        e.transaction_id ||
        [e.cylinder_id, e.timestamp, e.from_location, e.to_location, e.event_type].join('|');

      if (history.some((h) => h.transaction_id === id)) {
        skipped++;
        continue;
      }

      const vRaw = String(e.remaining_oxygen_volume_l ?? '').trim();
      const pRaw = normalizePressure(e.measured_pressure_kpa ?? '');
      const vNum = Number(vRaw);
      const pNum = Number(pRaw);

      if (
        vRaw === '' ||
        pRaw === '' ||
        !Number.isFinite(vNum) ||
        vNum < 0 ||
        !Number.isFinite(pNum) ||
        pNum < 0
      ) {
        throw new Error(`Missing or invalid non-negative reading for ${e.cylinder_id}`);
      }

      history.push({
        event_type: e.event_type || 'Movement',
        timestamp: e.timestamp,
        from_location: e.from_location,
        to_location: e.to_location,
        operational_status: e.operational_status || record.operational_status,
        content_status: canonicalContentStatus(e.content_status || record.content_status),
        physical_condition: e.physical_condition || record.physical_condition,
        operator_initials: (e.operator_initials || '').toUpperCase(),
        remaining_oxygen_volume_l: vNum,
        measured_pressure_kpa: pNum,
        tracking_cycle_id: e.tracking_cycle_id || '',
        tracking_state: e.tracking_state || '',
        serial_number: e.serial_number || record.serial_number,
        transaction_id: id,
        notes: e.notes || '',
      });

      history.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      record.movement_history = history;
      const last = history[history.length - 1];
      const dates = movementDatesFromHistory(history);

      Object.assign(record, {
        department_ward: last.from_location,
        service_point: last.to_location,
        content_status: last.content_status,
        operational_status: last.operational_status,
        physical_condition: last.physical_condition,
        operator_initials: last.operator_initials || record.operator_initials,
        serial_number: last.serial_number ?? record.serial_number,
        remaining_oxygen_volume_l: last.remaining_oxygen_volume_l ?? '',
        last_updated: last.timestamp,
        movement_started_date: dates.movement_started_date,
        movement_returned_date: dates.movement_returned_date,
      });
      added++;
    }
  } else {
    for (const a of rows) {
      if (!a.cylinder_id || !a.barcode_qr || !a.facility) {
        throw new Error('Asset row missing cylinder_id, barcode_qr, or facility.');
      }
      if (a.province && !getProvinceCode(a.province)) {
        throw new Error(`Unrecognised PNG province on asset ${a.cylinder_id}: ${a.province}`);
      }

      const prior = clone.find((r) => norm(r.cylinder_id) === norm(a.cylinder_id));
      if (prior) {
        if (norm(prior.barcode_qr) !== norm(a.barcode_qr)) {
          throw new Error(`Barcode conflict on existing cylinder ${a.cylinder_id}`);
        }
        skipped++;
        continue;
      }

      if (clone.some((r) => norm(r.barcode_qr) === norm(a.barcode_qr))) {
        throw new Error(`Duplicate barcode on another cylinder: ${a.barcode_qr}`);
      }

      const sizeKey = String(a.cylinder_size || '').trim().toUpperCase();
      const cap = Number(
        a.reference_volume_l || a.oxygen_volume_l || STANDARD_CYLINDERS[sizeKey] || 0
      );
      const pressureStr = normalizePressure(
        a.working_pressure_kpa || a.working_pressure || '0'
      );
      const pressureNum = Number(pressureStr);

      if (
        !Number.isFinite(cap) ||
        cap <= 0 ||
        !Number.isFinite(pressureNum) ||
        pressureNum < 0
      ) {
        throw new Error(`Invalid cylinder capacity or working pressure on ${a.cylinder_id}`);
      }

      clone.push(
        normalizeLoadedRecord({
          ...a,
          province: canonicalProvince(a.province || ''),
          working_pressure: String(pressureNum),
          oxygen_volume_l: cap,
          remaining_oxygen_volume_l:
            a.remaining_oxygen_volume_l !== undefined &&
            a.remaining_oxygen_volume_l !== ''
              ? Number(a.remaining_oxygen_volume_l)
              : '',
          movement_history: [],
          date_scanned: a.date_scanned || a.last_updated || new Date().toISOString(),
        })
      );
      added++;
    }
  }

  return {
    records: clone,
    kind: isEvents ? 'events' : 'assets',
    added,
    skipped,
  };
}

export type UnifiedCsvImportResult =
  | {
      mode: 'replace';
      records: CylinderRecord[];
    }
  | {
      mode: 'merge';
      records: CylinderRecord[];
      kind: 'events' | 'assets';
      added: number;
      skipped: number;
    };

export function parseUnifiedCsvImport(
  text: string,
  existingRecords: CylinderRecord[]
): UnifiedCsvImportResult {
  const lines = parseCsv(text);
  if (!lines.length) throw new Error('CSV file is empty.');

  const headers = lines[0].map((x) => x.trim().toLowerCase());
  const isEvents = headers.includes('transaction_id') && headers.includes('from_location');
  if (isEvents) {
    return {
      mode: 'merge',
      ...parseAndroidCsvImport(text, existingRecords),
    };
  }

  const hasStandardRequired = [
    'cylinder_id',
    'barcode_qr',
    'province',
    'district',
    'facility',
  ].every((col) => headers.includes(col));

  const looksLikeStandardRegister =
    hasStandardRequired &&
    !headers.includes('reference_volume_l') &&
    (headers.includes('movement_history') ||
      headers.includes('event_type') ||
      headers.includes('movement_started_date') ||
      headers.includes('hydrostatic_test_date'));

  if (looksLikeStandardRegister) {
    return {
      mode: 'replace',
      records: parseStandardCsvImport(text),
    };
  }

  if (headers.includes('cylinder_id')) {
    return {
      mode: 'merge',
      ...parseAndroidCsvImport(text, existingRecords),
    };
  }

  throw new Error(
    'Unrecognised CSV format. Ensure the file includes cylinder_id and valid register or mobile capture columns.'
  );
}

function encodeUtf8ToBase64Lines(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/(.{76})/g, '$1\r\n');
}

export function buildEmailDraftEml(
  csv: string,
  attachmentFilename = 'oxygen_cylinder_register.csv',
  recordCount?: number
): string {
  const safeName = attachmentFilename.replace(/[\r\n"]/g, '') || 'register.csv';
  const boundary = `----=_OxygenTracker_${Date.now().toString(36)}`;
  const countLine =
    typeof recordCount === 'number'
      ? ` (${recordCount} ${recordCount === 1 ? 'cylinder' : 'cylinders'})`
      : '';
  const bodyText = `Please find the exported oxygen cylinder register attached (${safeName}${countLine}).`;
  const csvBase64 = encodeUtf8ToBase64Lines('\ufeff' + csv);

  return [
    'X-Unsent: 1',
    'Subject: Oxygen Cylinder Register CSV',
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    bodyText,
    '',
    `--${boundary}`,
    `Content-Type: text/csv; name="${safeName}"; charset="UTF-8"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${safeName}"`,
    '',
    csvBase64,
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mime = 'text/csv;charset=utf-8',
  includeBom = true
): void {
  const payload = includeBom ? ['\ufeff', content] : [content];
  const blob = new Blob(payload, { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
