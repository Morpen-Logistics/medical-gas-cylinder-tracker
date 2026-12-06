import type { FilterState } from './types';

export const STORE_KEY = 'oxygenCylinderRecords';

export const CSV_HEADERS = [
  'cylinder_id',
  'barcode_qr',
  'serial_number',
  'owner',
  'gas_type',
  'source',
  'cylinder_size',
  'working_pressure',
  'oxygen_volume_l',
  'province',
  'district',
  'facility',
  'department_ward',
  'service_point',
  'content_status',
  'operational_status',
  'physical_condition',
  'manufacture_date',
  'last_hydrostatic_test',
  'next_test_due',
  'valve_type',
  'notes',
  'operator_initials',
  'date_scanned',
  'last_updated',
  'movement_started_date',
  'movement_returned_date',
  'movement_history',
] as const;

export const PROVINCE_CODES: Record<string, string> = {
  'Autonomous Region of Bougainville': 'ARoB',
  'New Ireland': 'NIP',
  'East New Britain': 'ENB',
  'West New Britain': 'WNB',
  Manus: 'MAN',
  'West Sepik': 'WSP',
  'East Sepik': 'ESP',
  Madang: 'MAD',
  Morobe: 'MOR',
  Northern: 'ORO',
  'Milne Bay': 'MBP',
  Central: 'CEN',
  'National Capital District': 'NCD',
  Gulf: 'GUL',
  Western: 'WES',
  'Southern Highlands': 'SHP',
  Hela: 'HEL',
  Enga: 'ENG',
  'Western Highlands': 'WHP',
  Jiwaka: 'JKA',
  Simbu: 'SMB',
  'Eastern Highlands': 'EHP',
};

export const PROVINCE_NAMES = Object.keys(PROVINCE_CODES);

export const STANDARD_UNITS = [
  'Central Cylinder Store',
  'Transit Point',
  'Emergency Department',
  'Operating Theatre',
  'Maternity Ward',
  'Medical Ward',
  'Surgical Ward',
  'Paediatric Ward',
  'Labour Ward',
  'O&G Ward',
  'Outpatient Department',
  'ICU',
  'Other',
];

export const STANDARD_CYLINDERS: Record<string, number> = {
  G: 3400,
  E: 680,
  C: 300,
};

export const STANDARD_FULL_PRESSURE = 20000;

export const CONTENT_OPTIONS = [
  { value: 'Full', label: 'Full' },
  { value: 'Partially Full', label: 'Partial' },
  { value: 'Empty', label: 'Empty' },
  { value: 'Unknown', label: 'Unknown' },
] as const;

export const OPERATIONAL_OPTIONS = [
  'Delivery',
  'Issued',
  'Returned',
  'Quarantined',
] as const;

export const CONDITION_OPTIONS = [
  'Serviceable',
  'Test/Inspection Required',
  'Damaged',
  'Condemned',
] as const;

export const ANALYTIC_SIZES = ['C', 'E', 'G', 'Other'] as const;

export const ANALYTIC_COLORS: Record<(typeof ANALYTIC_SIZES)[number], string> = {
  C: '#087fae',
  E: '#16805b',
  G: '#d87918',
  Other: '#7358b5',
};

export const AMENDMENT_FIELD_LABELS: Record<string, string> = {
  barcode_qr: 'Barcode / QR',
  owner: 'Owner',
  gas_type: 'Gas type',
  source: 'Source',
  cylinder_size: 'Cylinder size',
  working_pressure: 'Working pressure (kPa)',
  oxygen_volume_l: 'Full oxygen volume on receipt (L)',
  province: 'Province',
  district: 'District',
  facility: 'Facility',
  physical_condition: 'Physical condition',
  manufacture_date: 'Manufacture date',
  last_hydrostatic_test: 'Last hydrostatic test',
  next_test_due: 'Next test due',
  notes: 'Notes',
  operator_initials: 'Operator initials',
};

export const INITIAL_FILTERS: FilterState = {
  province: '',
  district: '',
  facility: '',
  department: '',
  servicePoint: '',
  contentStatus: '',
  operationalStatus: '',
  physicalCondition: '',
  cylinderSize: '',
  cylinderSizeOther: '',
  dateFrom: '',
  dateTo: '',
  search: '',
};
