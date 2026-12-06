export type ContentStatus = 'Full' | 'Partially Full' | 'Empty' | 'Unknown';
export type OperationalStatus = 'Delivery' | 'Issued' | 'Returned' | 'Quarantined';
export type PhysicalCondition =
  | 'Serviceable'
  | 'Test/Inspection Required'
  | 'Damaged'
  | 'Condemned';

export interface FieldChangeDiff {
  from: string | number;
  to: string | number;
}

export interface MovementEvent {
  event_type: 'Registration' | 'Movement' | 'Update' | string;
  timestamp: string;
  from_location: string;
  to_location: string;
  operational_status: OperationalStatus | string;
  content_status: ContentStatus | string;
  physical_condition: PhysicalCondition | string;
  operator_initials: string;
  remaining_oxygen_volume_l?: number | '';
  measured_pressure_kpa?: number | '';
  tracking_cycle_id?: string;
  tracking_state?: 'Open' | 'Closed' | 'Not Issued' | string;
  serial_number?: string;
  transaction_id?: string;
  notes?: string;
  changes?: Record<string, FieldChangeDiff>;
  // Legacy optional fields from Update events
  department_ward?: string;
  service_point?: string;
}

export interface CylinderRecord {
  cylinder_id: string;
  barcode_qr: string;
  serial_number: string;
  owner: string;
  gas_type: string;
  source: string;
  cylinder_size: string;
  working_pressure: string;
  oxygen_volume_l: number | '';
  remaining_oxygen_volume_l: number | '';
  province: string;
  district: string;
  facility: string;
  department_ward: string;
  service_point: string;
  content_status: ContentStatus | string;
  operational_status: OperationalStatus | string;
  physical_condition: PhysicalCondition | string;
  manufacture_date: string;
  last_hydrostatic_test: string;
  next_test_due: string;
  valve_type: string;
  notes: string;
  operator_initials: string;
  date_scanned: string;
  last_updated: string;
  movement_started_date: string;
  movement_returned_date: string;
  movement_history: MovementEvent[];
}

export interface RegisterEntry extends CylinderRecord {
  event_type: string;
  event_timestamp: string;
  from_location: string;
  to_location: string;
  tracking_cycle_id: string;
  tracking_state: string;
  measured_pressure_kpa: number | '';
  _isLatestEntry: boolean;
  _eventIndex: number;
  _hoursAtDepartment: string | null;
}

export interface FilterState {
  province: string;
  district: string;
  facility: string;
  department: string;
  servicePoint: string;
  contentStatus: string;
  operationalStatus: string;
  physicalCondition: string;
  cylinderSize: string;
  cylinderSizeOther: string;
  dateFrom: string;
  dateTo: string;
  search: string;
}

export interface ConsumptionInterval {
  record: CylinderRecord;
  ward: string;
  size: 'C' | 'E' | 'G' | 'Other';
  start: number;
  end: number;
  returnTimestamp: string;
  litres: number;
  issue: MovementEvent;
  returnEvent: MovementEvent;
  trackingId: string;
}

export interface MovementCycle {
  record: CylinderRecord;
  size: 'C' | 'E' | 'G' | 'Other';
  ward?: string;
  storeToTransit?: MovementEvent;
  transitToWard?: MovementEvent;
  wardToTransit?: MovementEvent;
  wardToTransitPartial?: MovementEvent;
  wardToTransitEmpty?: MovementEvent;
  transitToStore?: MovementEvent;
  transitToStorePartial?: MovementEvent;
  transitToStoreEmpty?: MovementEvent;
  storeToUnit?: MovementEvent;
  unitToStore?: MovementEvent;
  unitToStorePartial?: MovementEvent;
  unitToStoreEmpty?: MovementEvent;
}
