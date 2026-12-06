import { ANALYTIC_SIZES } from './constants';
import {
  canonicalContentStatus,
  contentStatusGroup,
  currentLocation,
  hoursBetween,
  isCentralStore,
  isSupplyLocation,
  isTransitPoint,
  isUnitLocation,
  isWardLocation,
  localDateKey,
  norm,
} from './cylinderLogic';
import type {
  ConsumptionInterval,
  CylinderRecord,
  FilterState,
  MovementCycle,
  MovementEvent,
  RegisterEntry,
} from './types';

export function sizeGroup(value: string): 'C' | 'E' | 'G' | 'Other' {
  const s = String(value || '').trim().toUpperCase();
  if (s === 'C' || s === 'E' || s === 'G') return s;
  return 'Other';
}

export function isPartialOrEmpty(value: unknown): boolean {
  return ['partial', 'empty'].includes(contentStatusGroup(value));
}

export function sizeMatchesFilter(
  cylinderSize: string,
  filters: FilterState
): boolean {
  if (!filters.cylinderSize) return true;
  if (filters.cylinderSize === 'Other') {
    return (
      !!filters.cylinderSizeOther.trim() &&
      norm(cylinderSize) === norm(filters.cylinderSizeOther)
    );
  }
  return norm(cylinderSize) === norm(filters.cylinderSize);
}

export function matchesBaseFilters(
  item: {
    province?: string;
    district?: string;
    facility?: string;
    department_ward?: string;
    service_point?: string;
    content_status?: string;
    operational_status?: string;
    physical_condition?: string;
    cylinder_size?: string;
  },
  filters: FilterState
): boolean {
  if (filters.province && norm(item.province) !== norm(filters.province)) return false;
  if (filters.district && norm(item.district) !== norm(filters.district)) return false;
  if (filters.facility && norm(item.facility) !== norm(filters.facility)) return false;
  if (filters.department && norm(item.department_ward) !== norm(filters.department))
    return false;
  if (filters.servicePoint && norm(item.service_point) !== norm(filters.servicePoint))
    return false;
  if (
    filters.contentStatus &&
    contentStatusGroup(item.content_status) !==
      contentStatusGroup(filters.contentStatus)
  ) {
    return false;
  }
  if (
    filters.operationalStatus &&
    norm(item.operational_status) !== norm(filters.operationalStatus)
  ) {
    return false;
  }
  if (
    filters.physicalCondition &&
    norm(item.physical_condition) !== norm(filters.physicalCondition)
  ) {
    return false;
  }
  if (!sizeMatchesFilter(item.cylinder_size || '', filters)) return false;
  return true;
}

export function getEffectiveTimestamp(item: {
  event_timestamp?: string;
  last_updated?: string;
  date_scanned?: string;
}): Date | null {
  const ts = item.event_timestamp || item.last_updated || item.date_scanned || '';
  if (!ts) return null;
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function matchesPeriod(
  timestampSource: {
    event_timestamp?: string;
    last_updated?: string;
    date_scanned?: string;
  },
  filters: FilterState
): boolean {
  const { dateFrom, dateTo } = filters;
  if (dateFrom && dateTo && dateFrom > dateTo) return false;
  if (!dateFrom && !dateTo) return true;
  const d = getEffectiveTimestamp(timestampSource);
  if (!d) return false;
  const key = localDateKey(d);
  return (!dateFrom || key >= dateFrom) && (!dateTo || key <= dateTo);
}

export function formatPeriodLabel(filters: FilterState): string {
  const { dateFrom, dateTo } = filters;
  if (dateFrom && dateTo && dateFrom > dateTo) {
    return 'Invalid date range: Date from must not be after Date to';
  }
  if (!dateFrom && !dateTo) return 'All scan & activity dates';
  return `${dateFrom || 'Any date'} to ${dateTo || 'Any date'}`;
}

export function matchesSearch(
  item: Record<string, unknown>,
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return Object.entries(item).some(([k, v]) => {
    if (k === 'movement_history' && Array.isArray(v)) {
      return JSON.stringify(v).toLowerCase().includes(q);
    }
    return String(v ?? '').toLowerCase().includes(q);
  });
}

export function buildRegisterEntries(records: CylinderRecord[]): RegisterEntry[] {
  const rows: RegisterEntry[] = [];
  const nowIso = new Date().toISOString();

  records.forEach((record) => {
    const events = Array.isArray(record.movement_history)
      ? record.movement_history
      : [];
    if (!events.length) {
      const ts = record.date_scanned || record.last_updated || '';
      const isReturnedOrSupply =
        ['returned', 'quarantined'].includes(norm(record.operational_status)) &&
        isSupplyLocation(currentLocation(record));
      const endTs = isReturnedOrSupply ? record.last_updated || ts : nowIso;

      rows.push({
        ...record,
        event_type: 'Registration',
        event_timestamp: ts,
        from_location: record.department_ward || '',
        to_location: record.service_point || record.department_ward || '',
        tracking_cycle_id: '',
        tracking_state: '',
        measured_pressure_kpa: '',
        remaining_oxygen_volume_l:
          record.remaining_oxygen_volume_l !== '' &&
          record.remaining_oxygen_volume_l !== undefined
            ? record.remaining_oxygen_volume_l
            : contentStatusGroup(record.content_status) === 'full'
              ? record.oxygen_volume_l
              : '',
        _isLatestEntry: true,
        _eventIndex: 0,
        _hoursAtDepartment: ts ? hoursBetween(ts, endTs) : null,
      });
      return;
    }

    events.forEach((event, index) => {
      const ts = event.timestamp || record.date_scanned || record.last_updated || '';
      const eventType = event.event_type || (index === 0 ? 'Registration' : 'Movement');
      const isUpdate = norm(eventType) === 'update';
      const nextEvent = events[index + 1];
      const nextTs = nextEvent?.timestamp;
      const isLatest = index === events.length - 1;
      const eventOp = norm(event.operational_status || record.operational_status);
      const returnedToSupply =
        (eventOp === 'returned' || eventOp === 'quarantined') &&
        isSupplyLocation(event.to_location || record.service_point);

      // Stop accruing hours at a clinical unit once the cylinder has been returned/quarantined to a supply point
      let hoursAtUnit: string | null = null;
      if (ts && !isUpdate) {
        if (nextTs) {
          hoursAtUnit = hoursBetween(ts, nextTs);
        } else if (isLatest) {
          hoursAtUnit = returnedToSupply ? '0.0' : hoursBetween(ts, nowIso);
        }
      }

      const content = canonicalContentStatus(
        event.content_status || record.content_status
      );

      rows.push({
        ...record,
        event_type: eventType,
        event_timestamp: ts,
        from_location: isUpdate ? '' : event.from_location || record.department_ward || '',
        to_location: isUpdate ? '' : event.to_location || record.service_point || '',
        department_ward: isUpdate
          ? event.department_ward || record.department_ward
          : event.from_location || record.department_ward || '',
        service_point: isUpdate
          ? event.service_point || record.service_point
          : event.to_location || record.service_point || '',
        content_status: content,
        operational_status: event.operational_status || record.operational_status,
        physical_condition: event.physical_condition || record.physical_condition,
        operator_initials: event.operator_initials || record.operator_initials,
        serial_number: event.serial_number ?? record.serial_number,
        remaining_oxygen_volume_l:
          event.remaining_oxygen_volume_l === undefined
            ? eventType === 'Registration' && contentStatusGroup(content) === 'full'
              ? record.oxygen_volume_l || ''
              : ''
            : event.remaining_oxygen_volume_l,
        notes: event.notes === undefined ? record.notes : event.notes,
        tracking_cycle_id: event.tracking_cycle_id || '',
        tracking_state: event.tracking_state || '',
        measured_pressure_kpa: event.measured_pressure_kpa ?? '',
        _isLatestEntry: isLatest,
        _eventIndex: index,
        _hoursAtDepartment: hoursAtUnit,
      });
    });
  });

  return rows.sort(
    (a, b) =>
      new Date(b.event_timestamp || 0).getTime() -
      new Date(a.event_timestamp || 0).getTime()
  );
}

export function getFilteredRegisterEntries(
  records: CylinderRecord[],
  filters: FilterState
): RegisterEntry[] {
  return buildRegisterEntries(records).filter(
    (entry) =>
      matchesBaseFilters(entry, filters) &&
      matchesPeriod(entry, filters) &&
      matchesSearch(entry as unknown as Record<string, unknown>, filters.search)
  );
}

export function getFilteredInventoryRecords(
  records: CylinderRecord[],
  filters: FilterState
): CylinderRecord[] {
  return records.filter(
    (r) =>
      matchesBaseFilters(r, filters) &&
      matchesPeriod(
        {
          last_updated: r.last_updated,
          date_scanned: r.date_scanned,
        },
        filters
      ) &&
      matchesSearch(r as unknown as Record<string, unknown>, filters.search)
  );
}

export function analyticsRecordScope(
  record: CylinderRecord,
  ward: string,
  filters: FilterState,
  issueEvent?: MovementEvent
): boolean {
  const candidate: CylinderRecord & { event_timestamp?: string } = {
    ...record,
    department_ward: issueEvent?.from_location || record.department_ward,
    service_point: ward || issueEvent?.to_location || record.service_point,
    content_status: issueEvent?.content_status || record.content_status,
    operational_status: issueEvent?.operational_status || record.operational_status,
    physical_condition: issueEvent?.physical_condition || record.physical_condition,
  };
  return (
    matchesBaseFilters(candidate, filters) &&
    matchesSearch(record as unknown as Record<string, unknown>, filters.search)
  );
}

export function computeConsumptionIntervals(
  records: CylinderRecord[],
  filters: FilterState
): {
  intervals: ConsumptionInterval[];
  exceptions: string[];
  openCycles: string[];
} {
  const intervals: ConsumptionInterval[] = [];
  const exceptions: string[] = [];
  const openCycles: string[] = [];

  for (const record of records) {
    if (norm(record.gas_type) !== 'medical oxygen') continue;
    const history = (
      Array.isArray(record.movement_history) ? record.movement_history : []
    )
      .slice()
      .sort((a, b) => Date.parse(a.timestamp || '') - Date.parse(b.timestamp || ''));

    let issue: MovementEvent | null = null;
    for (const e of history) {
      const op = norm(e.operational_status);
      const kind = norm(e.event_type);
      if (kind === 'update') continue;

      if (
        op === 'issued' &&
        isSupplyLocation(e.from_location) &&
        isUnitLocation(e.to_location)
      ) {
        if (issue) {
          if (analyticsRecordScope(record, e.to_location, filters, e)) {
            exceptions.push(`${record.cylinder_id}: overlapping issue`);
          }
          continue;
        }
        const v =
          e.remaining_oxygen_volume_l === undefined ||
          String(e.remaining_oxygen_volume_l).trim() === ''
            ? NaN
            : Number(e.remaining_oxygen_volume_l);
        if (
          !Number.isFinite(v) ||
          v < 0 ||
          !Number.isFinite(Date.parse(e.timestamp || ''))
        ) {
          if (analyticsRecordScope(record, e.to_location, filters, e)) {
            exceptions.push(`${record.cylinder_id}: invalid issue volume/date`);
          }
          continue;
        }
        issue = e;
        continue;
      }

      if (
        !issue ||
        (op !== 'returned' && op !== 'quarantined') ||
        !isSupplyLocation(e.to_location)
      ) {
        continue;
      }

      const iv = Number(issue.remaining_oxygen_volume_l);
      const rv =
        e.remaining_oxygen_volume_l === undefined ||
        String(e.remaining_oxygen_volume_l).trim() === ''
          ? NaN
          : Number(e.remaining_oxygen_volume_l);
      const begin = Date.parse(issue.timestamp || '');
      const finish = Date.parse(e.timestamp || '');
      const iid = String(issue.tracking_cycle_id || '').trim();
      const rid = String(e.tracking_cycle_id || '').trim();

      let problem = '';
      if (norm(e.from_location) !== norm(issue.to_location)) {
        problem = 'return origin does not match issued ward';
      } else if (iid && rid && iid !== rid) {
        problem = 'issue and return tracking IDs differ';
      } else if (!Number.isFinite(rv) || rv < 0 || rv > iv) {
        problem = 'invalid return volume';
      } else if (!Number.isFinite(finish) || finish <= begin) {
        problem = 'invalid return date/time';
      }

      if (problem) {
        if (analyticsRecordScope(record, issue.to_location, filters, issue)) {
          exceptions.push(`${record.cylinder_id}: ${problem}`);
        }
      } else {
        intervals.push({
          record,
          ward: issue.to_location,
          size: sizeGroup(record.cylinder_size),
          start: begin,
          end: finish,
          returnTimestamp: e.timestamp,
          litres: Number((iv - rv).toFixed(3)),
          issue,
          returnEvent: e,
          trackingId: iid || rid,
        });
      }
      issue = null;
    }

    if (issue && analyticsRecordScope(record, issue.to_location, filters, issue)) {
      openCycles.push(record.cylinder_id);
    }
  }

  return { intervals, exceptions, openCycles };
}

export function periodAllocation(
  cycle: ConsumptionInterval,
  filters: FilterState
): number {
  const { dateFrom, dateTo } = filters;
  if (dateFrom && dateTo && dateFrom > dateTo) return 0;
  const returnDate = new Date(cycle.end);
  if (Number.isNaN(returnDate.getTime())) return 0;
  const day = localDateKey(returnDate);
  return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo)
    ? cycle.litres
    : 0;
}

export function analyticsEventMatches(
  record: CylinderRecord,
  event: MovementEvent,
  filters: FilterState
): boolean {
  const entry = {
    ...record,
    ...event,
    event_timestamp: event.timestamp || record.date_scanned || record.last_updated || '',
    department_ward: event.from_location || record.department_ward || '',
    service_point: event.to_location || record.service_point || '',
    content_status: canonicalContentStatus(
      event.content_status || record.content_status
    ),
    operational_status: event.operational_status || record.operational_status,
    physical_condition: event.physical_condition || record.physical_condition,
  };
  return (
    matchesBaseFilters(entry, filters) &&
    matchesPeriod(entry, filters) &&
    matchesSearch(entry as unknown as Record<string, unknown>, filters.search)
  );
}

export function buildMovementCycles(records: CylinderRecord[]): MovementCycle[] {
  const cycles: MovementCycle[] = [];

  records.forEach((record) => {
    const events = (
      Array.isArray(record.movement_history) ? record.movement_history : []
    )
      .filter((event) => norm(event.event_type || 'Movement') !== 'update')
      .slice()
      .sort(
        (a, b) =>
          new Date(a.timestamp || '').getTime() -
          new Date(b.timestamp || '').getTime()
      );

    let active: MovementCycle | null = null;
    events.forEach((event) => {
      const from = event.from_location || '';
      const to = event.to_location || '';
      const status = contentStatusGroup(event.content_status);
      const op = norm(event.operational_status);
      const isReturnOp = op === 'returned' || op === 'quarantined' || op === 'delivery';

      if (norm(event.event_type) === 'registration' && op !== 'issued') {
        // Non-issue registrations that already represent Store->Transit or Store->Ward can start if Movement;
        // pure initial registrations at Store->Store do not start a ward route cycle.
        if (isCentralStore(from) && isCentralStore(to)) return;
      }

      if (isCentralStore(from) && isTransitPoint(to) && status === 'full') {
        active = {
          record,
          size: sizeGroup(record.cylinder_size),
          storeToTransit: event,
        };
        cycles.push(active);
        return;
      }

      if (isCentralStore(from) && isWardLocation(to) && status === 'full') {
        active = {
          record,
          size: sizeGroup(record.cylinder_size),
          storeToUnit: event,
          ward: to,
        };
        cycles.push(active);
        return;
      }

      if (!active) {
        // Direct Transit -> Ward issue without prior Store -> Transit log
        if (isTransitPoint(from) && isWardLocation(to) && status === 'full') {
          active = {
            record,
            size: sizeGroup(record.cylinder_size),
            transitToWard: event,
            ward: to,
          };
          cycles.push(active);
        }
        return;
      }

      if (isTransitPoint(from) && isWardLocation(to) && status === 'full') {
        active.transitToWard = event;
        active.ward = to;
        return;
      }

      // Direct return to Central Store (from Store->Unit OR Transit->Ward)
      if (
        active.ward &&
        norm(from) === norm(active.ward) &&
        isCentralStore(to) &&
        isReturnOp &&
        isPartialOrEmpty(status)
      ) {
        active.unitToStore = event;
        if (status === 'partial') active.unitToStorePartial = event;
        else active.unitToStoreEmpty = event;
        active = null;
        return;
      }

      if (
        active.transitToWard &&
        active.ward &&
        norm(from) === norm(active.ward) &&
        isTransitPoint(to) &&
        isReturnOp &&
        isPartialOrEmpty(status)
      ) {
        active.wardToTransit = event;
        if (status === 'partial') active.wardToTransitPartial = event;
        else active.wardToTransitEmpty = event;
        return;
      }

      if (
        active.wardToTransit &&
        isTransitPoint(from) &&
        isCentralStore(to) &&
        isReturnOp &&
        isPartialOrEmpty(status)
      ) {
        active.transitToStore = event;
        if (status === 'partial') active.transitToStorePartial = event;
        else active.transitToStoreEmpty = event;
        active = null;
      }
    });
  });

  return cycles;
}

export function computeMovementAnalytics(
  records: CylinderRecord[],
  filters: FilterState
) {
  const { intervals, exceptions, openCycles } = computeConsumptionIntervals(
    records,
    filters
  );

  const sizeTotals: Record<(typeof ANALYTIC_SIZES)[number], number> = {
    C: 0,
    E: 0,
    G: 0,
    Other: 0,
  };
  const wards = new Map<
    string,
    { total: number; bySize: Record<(typeof ANALYTIC_SIZES)[number], number> }
  >();

  let totalLitres = 0;
  let completedCount = 0;

  for (const interval of intervals) {
    if (!analyticsRecordScope(interval.record, interval.ward, filters, interval.issue)) {
      continue;
    }
    const used = periodAllocation(interval, filters);
    if (used < 0) continue;
    // Count completed cycle if its return date matches the period (even 0L return, or >0)
    const { dateFrom, dateTo } = filters;
    const retDate = localDateKey(new Date(interval.end));
    const inPeriod =
      !(dateFrom && dateTo && dateFrom > dateTo) &&
      (!dateFrom || retDate >= dateFrom) &&
      (!dateTo || retDate <= dateTo);
    if (!inPeriod) continue;

    completedCount++;
    sizeTotals[interval.size] += used;
    totalLitres += used;

    if (!wards.has(interval.ward)) {
      wards.set(interval.ward, {
        total: 0,
        bySize: { C: 0, E: 0, G: 0, Other: 0 },
      });
    }
    const w = wards.get(interval.ward)!;
    w.total += used;
    w.bySize[interval.size] += used;
  }

  const topWards = [...wards.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 10)
    .map(([ward, data]) => ({ ward, ...data }));

  const cycles = buildMovementCycles(records);

  const stageConfigs: Array<{
    key: keyof MovementCycle;
    label: string;
    color: string;
  }> = [
    { key: 'storeToTransit', label: 'Store to transit', color: '#087fae' },
    { key: 'transitToWard', label: 'Transit to ward', color: '#16805b' },
    {
      key: 'wardToTransitPartial',
      label: 'Ward to transit partial',
      color: '#d87918',
    },
    {
      key: 'wardToTransitEmpty',
      label: 'Ward to transit empty',
      color: '#a84715',
    },
    { key: 'storeToUnit', label: 'Store to ward', color: '#7358b5' },
    {
      key: 'unitToStorePartial',
      label: 'Ward to store partial',
      color: '#ce8533',
    },
    {
      key: 'unitToStoreEmpty',
      label: 'Ward to store empty',
      color: '#589c7b',
    },
  ];

  const routeSeries = stageConfigs.map((cfg) => ({
    label: cfg.label,
    color: cfg.color,
    values: ANALYTIC_SIZES.map(
      (size) =>
        cycles.filter((cycle) => {
          const event = cycle[cfg.key] as MovementEvent | undefined;
          return (
            cycle.size === size &&
            !!event &&
            analyticsEventMatches(cycle.record, event, filters)
          );
        }).length
    ),
  }));

  const wardSeries = routeSeries.slice(1, 4);

  return {
    totalLitres,
    completedCount,
    openCycles,
    exceptions,
    sizeTotals,
    topWards,
    routeSeries,
    wardSeries,
  };
}
