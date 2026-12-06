import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Camera, CameraOff, ImageUp, MoveRight, Search, X } from 'lucide-react';
import {
  AMENDMENT_FIELD_LABELS,
  CONDITION_OPTIONS,
  CONTENT_OPTIONS,
  OPERATIONAL_OPTIONS,
  PROVINCE_NAMES,
  STANDARD_FULL_PRESSURE,
  STANDARD_UNITS,
} from '../domain/constants';
import {
  canonicalContentStatus,
  canonicalProvince,
  checkTrackingMovement,
  contentStatusGroup,
  currentEntryValues,
  currentLocation,
  currentRemainingVolume,
  generateCylinderId,
  generateTrackingSerial,
  getProvinceCode,
  getReferencePressure,
  getReferenceVolume,
  getStandardCapacity,
  isSupplyLocation,
  isTrackingSerialIssue,
  isUnitLocation,
  movementDatesFromHistory,
  norm,
  normalizePressure,
  pressureToVolume,
  volumeToPressure,
} from '../domain/cylinderLogic';
import type { CylinderRecord, FieldChangeDiff, MovementEvent } from '../domain/types';

export type ModalMode = 'register' | 'move' | 'edit';

interface BarcodeDetectorResult {
  rawValue: string;
}

interface BarcodeDetectorInstance {
  detect(source: ImageBitmap | HTMLVideoElement): Promise<BarcodeDetectorResult[]>;
}

declare global {
  interface Window {
    BarcodeDetector?: new () => BarcodeDetectorInstance;
  }
}

export interface HospitalScopeConfig {
  hospitalId: string;
  hospitalName: string;
  province: string;
  district: string;
  locked: boolean;
}

interface CylinderFormModalProps {
  open: boolean;
  mode: ModalMode;
  targetRecord: CylinderRecord | null;
  records: CylinderRecord[];
  hospitalScope?: HospitalScopeConfig;
  onClose: () => void;
  onSwitchToMove: (record: CylinderRecord) => void;
  onSaveRecords: (nextRecords: CylinderRecord[], toastMessage: string) => boolean;
  onNotify: (message: string) => void;
}

interface FormState {
  barcode: string;
  owner: string;
  ownerOther: string;
  gasType: string;
  gasTypeOther: string;
  source: string;
  sourceOther: string;
  size: string;
  sizeOther: string;
  workingPressure: string;
  oxygenVolume: string;
  movementPressure: string;
  remainingVolume: string;
  province: string;
  district: string;
  facility: string;
  department: string;
  departmentOther: string;
  servicePoint: string;
  servicePointOther: string;
  contentStatus: string;
  operationalStatus: string;
  physicalCondition: string;
  manufactureDate: string;
  lastTest: string;
  nextTest: string;
  operatorInitials: string;
  notes: string;
}

function splitOtherField(
  value: string,
  presets: string[]
): { select: string; other: string } {
  if (!value) return { select: presets[0] || '', other: '' };
  if (presets.includes(value) && value !== 'Other') {
    return { select: value, other: '' };
  }
  return { select: 'Other', other: value };
}

function buildInitialState(
  mode: ModalMode,
  record: CylinderRecord | null,
  hospitalScope?: HospitalScopeConfig
): FormState {
  if (!record || mode === 'register') {
    return {
      barcode: '',
      owner: 'BOC',
      ownerOther: '',
      gasType: 'Medical Oxygen',
      gasTypeOther: '',
      source: 'BOC',
      sourceOther: '',
      size: 'G',
      sizeOther: '',
      workingPressure: '',
      oxygenVolume: '',
      movementPressure: '',
      remainingVolume: '',
      province: hospitalScope?.province || '',
      district: hospitalScope?.district || '',
      facility: hospitalScope?.hospitalName || '',
      department: 'Central Cylinder Store',
      departmentOther: '',
      servicePoint: '',
      servicePointOther: '',
      contentStatus: 'Full',
      operationalStatus: 'Delivery',
      physicalCondition: 'Serviceable',
      manufactureDate: '',
      lastTest: '',
      nextTest: '',
      operatorInitials: '',
      notes: '',
    };
  }

  const values = currentEntryValues(record);
  const owner = splitOtherField(values.owner || 'BOC', ['BOC']);
  const gas = splitOtherField(values.gas_type || 'Medical Oxygen', ['Medical Oxygen']);
  const source = splitOtherField(values.source || 'BOC', ['BOC']);
  const size = splitOtherField(values.cylinder_size || 'G', ['G', 'E', 'C']);

  const originVal =
    mode === 'move' ? currentLocation(record) : values.department_ward || '';
  const dept = splitOtherField(originVal, STANDARD_UNITS);
  const sp =
    mode === 'move'
      ? { select: '', other: '' }
      : splitOtherField(values.service_point || '', STANDARD_UNITS);

  const remVol = currentRemainingVolume(record);
  const refVol = getReferenceVolume(values.cylinder_size, values.oxygen_volume_l);
  const refPress = getReferencePressure(values.working_pressure);
  const remPress =
    remVol !== '' && refVol > 0 ? String(volumeToPressure(Number(remVol), refVol, refPress)) : '';

  return {
    barcode: values.barcode_qr || '',
    owner: owner.select,
    ownerOther: owner.other,
    gasType: gas.select,
    gasTypeOther: gas.other,
    source: source.select,
    sourceOther: source.other,
    size: size.select,
    sizeOther: size.other,
    workingPressure: normalizePressure(values.working_pressure || ''),
    oxygenVolume:
      values.oxygen_volume_l !== '' && values.oxygen_volume_l !== undefined
        ? String(values.oxygen_volume_l)
        : '',
    movementPressure: mode === 'move' ? remPress : '',
    remainingVolume: remVol !== '' ? String(remVol) : '',
    province: values.province || '',
    district: values.district || '',
    facility: values.facility || '',
    department: dept.select,
    departmentOther: dept.other,
    servicePoint: sp.select,
    servicePointOther: sp.other,
    contentStatus: canonicalContentStatus(values.content_status || 'Full'),
    operationalStatus:
      mode === 'move' ? 'Delivery' : values.operational_status || 'Delivery',
    physicalCondition: values.physical_condition || 'Serviceable',
    manufactureDate: values.manufacture_date || '',
    lastTest: values.last_hydrostatic_test || '',
    nextTest: values.next_test_due || '',
    operatorInitials: mode === 'move' ? '' : values.operator_initials || '',
    notes: mode === 'move' ? '' : values.notes || '',
  };
}

export function CylinderFormModal({
  open,
  mode,
  targetRecord,
  records,
  hospitalScope,
  onClose,
  onSwitchToMove,
  onSaveRecords,
  onNotify,
}: CylinderFormModalProps) {
  const [form, setForm] = useState<FormState>(() =>
    buildInitialState(mode, targetRecord, hospitalScope)
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageScanNote, setImageScanNote] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanningRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    scanningRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const revokePreview = useCallback((url: string | null) => {
    if (url) URL.revokeObjectURL(url);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setImagePreviewUrl((prev) => {
        revokePreview(prev);
        return null;
      });
      setImageScanNote('');
      setErrorMsg('');
      return;
    }
    setForm(buildInitialState(mode, targetRecord, hospitalScope));
    setErrorMsg('');
  }, [open, mode, targetRecord, hospitalScope, stopCamera, revokePreview]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const resolvedSize =
    form.size === 'Other' ? form.sizeOther.trim() : form.size.trim();
  const resolvedDept =
    form.department === 'Other' ? form.departmentOther.trim() : form.department.trim();
  const resolvedServicePoint =
    form.servicePoint === 'Other'
      ? form.servicePointOther.trim()
      : form.servicePoint.trim();

  // Dynamic reference capacity & pressure — never stale!
  const activeRefVolume = useMemo(() => {
    if (mode === 'move' && targetRecord) {
      return getReferenceVolume(
        targetRecord.cylinder_size,
        targetRecord.oxygen_volume_l
      );
    }
    return getReferenceVolume(resolvedSize, form.oxygenVolume ? Number(form.oxygenVolume) : '');
  }, [mode, targetRecord, resolvedSize, form.oxygenVolume]);

  const activeRefPressure = useMemo(() => {
    if (mode === 'move' && targetRecord) {
      return getReferencePressure(targetRecord.working_pressure);
    }
    return getReferencePressure(form.workingPressure);
  }, [mode, targetRecord, form.workingPressure]);

  // Dynamic Cylinder ID & Per-Issue Tracking Serial preview
  const computedCylinderId = useMemo(() => {
    if (mode !== 'register') return targetRecord?.cylinder_id || '';
    return generateCylinderId(records, form.province);
  }, [mode, targetRecord, records, form.province]);

  const computedSerial = useMemo(() => {
    if (mode === 'edit' && targetRecord) return targetRecord.serial_number || '';
    const isIssue = isTrackingSerialIssue(
      resolvedDept,
      resolvedServicePoint,
      form.operationalStatus
    );
    if (isIssue) {
      return generateTrackingSerial(
        records,
        form.province,
        form.facility,
        resolvedServicePoint,
        resolvedSize
      );
    }
    if (mode === 'move' && targetRecord) {
      return targetRecord.serial_number || '';
    }
    return '';
  }, [
    mode,
    targetRecord,
    records,
    form.province,
    form.facility,
    resolvedDept,
    resolvedServicePoint,
    resolvedSize,
    form.operationalStatus,
  ]);

  const lookupBarcodeMatch = useCallback(
    (rawBarcode: string): CylinderRecord | undefined => {
      const target = norm(rawBarcode);
      if (!target) return undefined;
      return records.find(
        (r) => norm(r.barcode_qr) === target || norm(r.cylinder_id) === target
      );
    },
    [records]
  );

  const handleExplicitBarcodeLookup = useCallback(() => {
    if (mode !== 'register') return;
    const match = lookupBarcodeMatch(form.barcode);
    if (match) {
      onNotify(
        `Existing cylinder ${match.cylinder_id} found. Switched to Movement mode.`
      );
      onSwitchToMove(match);
    } else if (form.barcode.trim()) {
      onNotify('New barcode — complete cylinder details to register.');
    }
  }, [mode, form.barcode, lookupBarcodeMatch, onNotify, onSwitchToMove]);

  const handleDetectedBarcode = useCallback(
    (code: string) => {
      const trimmed = code.trim();
      if (!trimmed) return;
      if (mode === 'register') {
        const match = lookupBarcodeMatch(trimmed);
        if (match) {
          onNotify(
            `Existing cylinder ${match.cylinder_id} detected. Switched to Movement mode.`
          );
          onSwitchToMove(match);
          return;
        }
      }
      setForm((prev) => ({ ...prev, barcode: trimmed }));
      onNotify(`Barcode detected: ${trimmed}`);
    },
    [mode, lookupBarcodeMatch, onNotify, onSwitchToMove]
  );

  const startCamera = async () => {
    if (!window.BarcodeDetector) {
      onNotify(
        'Live barcode detection is unavailable in this browser. Enter the barcode manually or upload an image.'
      );
      return;
    }
    try {
      const detector = new window.BarcodeDetector();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      scanningRef.current = true;

      requestAnimationFrame(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const loop = async () => {
          if (!scanningRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length && codes[0].rawValue) {
              stopCamera();
              handleDetectedBarcode(codes[0].rawValue);
              return;
            }
          } catch {
            // Continue polling frames
          }
          if (scanningRef.current) {
            rafRef.current = requestAnimationFrame(loop);
          }
        };
        rafRef.current = requestAnimationFrame(loop);
      });
    } catch {
      stopCamera();
      onNotify('Camera access could not be started.');
    }
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const nextUrl = URL.createObjectURL(file);
    setImagePreviewUrl((prev) => {
      revokePreview(prev);
      return nextUrl;
    });

    if (!window.BarcodeDetector) {
      setImageScanNote('Image uploaded. Enter the barcode value manually.');
      return;
    }

    try {
      const bitmap = await createImageBitmap(file);
      const detector = new window.BarcodeDetector();
      const codes = await detector.detect(bitmap);
      if (codes.length && codes[0].rawValue) {
        setImageScanNote(`Decoded: ${codes[0].rawValue}`);
        handleDetectedBarcode(codes[0].rawValue);
      } else {
        setImageScanNote('No barcode detected in image. Enter value manually.');
      }
    } catch {
      setImageScanNote('Automatic decoding failed. Enter value manually.');
    } finally {
      e.target.value = '';
    }
  };

  const updateDestination = (nextDest: string, nextDestOther: string) => {
    setForm((prev) => {
      const dest = nextDest === 'Other' ? nextDestOther.trim() : nextDest.trim();
      const origin =
        prev.department === 'Other'
          ? prev.departmentOther.trim()
          : prev.department.trim();

      let nextOp = prev.operationalStatus;
      if (mode === 'move' && prev.operationalStatus !== 'Quarantined' && dest) {
        if (isSupplyLocation(dest) && isUnitLocation(origin)) {
          nextOp = 'Returned';
        } else if (isSupplyLocation(origin) && isUnitLocation(dest)) {
          nextOp = 'Issued';
        } else {
          nextOp = 'Delivery';
        }
      }
      return {
        ...prev,
        servicePoint: nextDest,
        servicePointOther: nextDestOther,
        operationalStatus: nextOp,
      };
    });
  };

  const handleSizeChange = (nextSize: string, nextOther: string) => {
    const effectiveSize = nextSize === 'Other' ? nextOther.trim() : nextSize;
    const cap = getStandardCapacity(effectiveSize);
    setForm((prev) => {
      const next = { ...prev, size: nextSize, sizeOther: nextOther };
      if (cap > 0) {
        const refP = getReferencePressure(prev.workingPressure);
        if (prev.workingPressure !== '') {
          const pNum = Number(prev.workingPressure);
          if (Number.isFinite(pNum) && pNum >= 0) {
            next.oxygenVolume = String(pressureToVolume(pNum, cap, STANDARD_FULL_PRESSURE));
          }
        } else if (prev.oxygenVolume !== '') {
          const vNum = Number(prev.oxygenVolume);
          if (Number.isFinite(vNum) && vNum > 0) {
            next.workingPressure = String(volumeToPressure(vNum, cap, refP));
          }
        }
      }
      return next;
    });
  };

  const handleReceiptPressureChange = (valStr: string) => {
    setForm((prev) => {
      const sizeStr = prev.size === 'Other' ? prev.sizeOther.trim() : prev.size;
      const cap = getStandardCapacity(sizeStr);
      const next = { ...prev, workingPressure: valStr };
      if (cap > 0) {
        if (valStr === '') {
          next.oxygenVolume = '';
        } else {
          const n = Number(valStr);
          if (Number.isFinite(n) && n >= 0) {
            next.oxygenVolume = String(
              pressureToVolume(n, cap, STANDARD_FULL_PRESSURE)
            );
          }
        }
      }
      return next;
    });
  };

  const handleReceiptVolumeChange = (valStr: string) => {
    setForm((prev) => {
      const sizeStr = prev.size === 'Other' ? prev.sizeOther.trim() : prev.size;
      const cap = getStandardCapacity(sizeStr);
      const next = { ...prev, oxygenVolume: valStr };
      if (cap > 0) {
        if (valStr === '') {
          next.workingPressure = '';
        } else {
          const n = Number(valStr);
          if (Number.isFinite(n) && n >= 0) {
            next.workingPressure = String(
              volumeToPressure(n, cap, STANDARD_FULL_PRESSURE)
            );
          }
        }
      }
      return next;
    });
  };

  const handleMovementPressureChange = (valStr: string) => {
    setForm((prev) => {
      const next = { ...prev, movementPressure: valStr };
      // Only sync remaining volume if we have a positive reference capacity!
      if (activeRefVolume > 0) {
        if (valStr === '') {
          next.remainingVolume = '';
        } else {
          const n = Number(valStr);
          if (Number.isFinite(n) && n >= 0 && n <= activeRefPressure) {
            next.remainingVolume = String(
              pressureToVolume(n, activeRefVolume, activeRefPressure)
            );
          }
        }
      }
      return next;
    });
  };

  const handleRemainingVolumeChange = (valStr: string) => {
    setForm((prev) => {
      const next = { ...prev, remainingVolume: valStr };
      if (activeRefVolume > 0) {
        if (valStr === '') {
          next.movementPressure = '';
        } else {
          const n = Number(valStr);
          if (Number.isFinite(n) && n >= 0 && n <= activeRefVolume) {
            next.movementPressure = String(
              volumeToPressure(n, activeRefVolume, activeRefPressure)
            );
          }
        }
      }
      return next;
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const barcode = form.barcode.trim();
    if (!barcode) {
      setErrorMsg('Barcode / QR value is required.');
      return;
    }

    if (mode === 'register') {
      const existing = lookupBarcodeMatch(barcode);
      if (existing) {
        onNotify(
          `Existing cylinder ${existing.cylinder_id} found. Switched to Movement mode.`
        );
        onSwitchToMove(existing);
        return;
      }
    }

    if (mode === 'move' && targetRecord) {
      const from = resolvedDept;
      const to = resolvedServicePoint;
      const operator = form.operatorInitials.trim().toUpperCase();
      if (!from || !to || !operator) {
        setErrorMsg('Origin, destination, and operator initials are required.');
        return;
      }
      if (norm(from) === norm(to)) {
        setErrorMsg('Choose a destination different from the current origin.');
        return;
      }
      if (form.department === 'Other' && !form.departmentOther.trim()) {
        setErrorMsg('Complete the custom Entity / Unit From field.');
        return;
      }
      if (form.servicePoint === 'Other' && !form.servicePointOther.trim()) {
        setErrorMsg('Complete the custom Entity / Unit To field.');
        return;
      }

      if (form.movementPressure !== '') {
        const mp = Number(form.movementPressure);
        if (!Number.isFinite(mp) || mp < 0 || mp > activeRefPressure) {
          setErrorMsg(
            `Measured cylinder pressure must be between 0 and ${activeRefPressure.toLocaleString()} kPa.`
          );
          return;
        }
      }

      const remRaw = form.remainingVolume.trim();
      const remVol = Number(remRaw);
      if (remRaw === '' || !Number.isFinite(remVol) || remVol < 0) {
        setErrorMsg('Enter the measured remaining oxygen volume in litres.');
        return;
      }

      const registeredVol = Number(targetRecord.oxygen_volume_l);
      const hasRegVol = Number.isFinite(registeredVol) && registeredVol > 0;
      if (hasRegVol && remVol > registeredVol) {
        setErrorMsg(
          'Remaining oxygen volume cannot exceed the full volume recorded on receipt.'
        );
        return;
      }

      const contentGroup = contentStatusGroup(form.contentStatus);
      if (
        contentGroup === 'full' &&
        hasRegVol &&
        Math.abs(remVol - registeredVol) > Math.max(0.01, registeredVol * 0.001)
      ) {
        setErrorMsg('A Full cylinder must match its recorded full oxygen volume.');
        return;
      }
      if (contentGroup === 'empty' && remVol > 0.01) {
        setErrorMsg('An Empty cylinder must have 0 litres remaining.');
        return;
      }
      if (
        contentGroup === 'partial' &&
        (remVol <= 0 || (hasRegVol && remVol >= registeredVol))
      ) {
        setErrorMsg(
          'A Partial cylinder must have a positive volume strictly below its recorded full volume.'
        );
        return;
      }

      const tracking = checkTrackingMovement(
        targetRecord,
        from,
        to,
        form.operationalStatus,
        form.contentStatus,
        remVol
      );
      if (tracking.error) {
        setErrorMsg(tracking.error);
        return;
      }

      const now = new Date().toISOString();
      const newIssueSerial = isTrackingSerialIssue(
        from,
        to,
        form.operationalStatus
      )
        ? generateTrackingSerial(
            records,
            targetRecord.province,
            targetRecord.facility,
            to,
            targetRecord.cylinder_size
          )
        : targetRecord.serial_number || '';

      const event: MovementEvent = {
        event_type: 'Movement',
        timestamp: now,
        from_location: from,
        to_location: to,
        operational_status: form.operationalStatus,
        content_status: canonicalContentStatus(form.contentStatus),
        physical_condition: form.physicalCondition,
        operator_initials: operator,
        remaining_oxygen_volume_l: remVol,
        measured_pressure_kpa:
          form.movementPressure === '' ? '' : Number(form.movementPressure),
        tracking_cycle_id: tracking.id,
        tracking_state: tracking.state,
        serial_number: newIssueSerial,
        notes: form.notes.trim(),
      };

      const nextHistory = [
        ...(Array.isArray(targetRecord.movement_history)
          ? targetRecord.movement_history
          : []),
        event,
      ];
      const dates = movementDatesFromHistory(nextHistory);

      const updated: CylinderRecord = {
        ...targetRecord,
        serial_number: newIssueSerial,
        department_ward: from,
        service_point: to,
        operational_status: event.operational_status,
        content_status: event.content_status,
        physical_condition: event.physical_condition,
        operator_initials: operator,
        remaining_oxygen_volume_l: remVol,
        notes: event.notes || '',
        last_updated: now,
        movement_started_date: dates.movement_started_date,
        movement_returned_date: dates.movement_returned_date,
        movement_history: nextHistory,
      };

      const nextRecords = records.map((r) =>
        r.cylinder_id === targetRecord.cylinder_id ? updated : r
      );
      if (
        onSaveRecords(
          nextRecords,
          `Movement for ${targetRecord.cylinder_id} recorded.`
        )
      ) {
        onClose();
      }
      return;
    }

    // Validate Register or Edit Metadata fields
    const owner = form.owner === 'Other' ? form.ownerOther.trim() : form.owner;
    const gasType =
      form.gasType === 'Other' ? form.gasTypeOther.trim() : form.gasType;
    const source = form.source === 'Other' ? form.sourceOther.trim() : form.source;
    const size = resolvedSize;
    const operator = form.operatorInitials.trim().toUpperCase();

    if (
      !form.province.trim() ||
      !form.district.trim() ||
      !form.facility.trim() ||
      !size ||
      !operator
    ) {
      setErrorMsg(
        'Operator initials, province, district, facility, and cylinder size are required.'
      );
      return;
    }

    if (!getProvinceCode(form.province)) {
      setErrorMsg('Enter a recognised Papua New Guinea province.');
      return;
    }

    if (
      (form.owner === 'Other' && !form.ownerOther.trim()) ||
      (form.gasType === 'Other' && !form.gasTypeOther.trim()) ||
      (form.source === 'Other' && !form.sourceOther.trim()) ||
      (form.size === 'Other' && !form.sizeOther.trim()) ||
      (form.department === 'Other' && !form.departmentOther.trim()) ||
      (form.servicePoint === 'Other' && !form.servicePointOther.trim())
    ) {
      setErrorMsg('Complete all selected custom "Other" text fields.');
      return;
    }

    if (form.lastTest && form.nextTest && form.nextTest < form.lastTest) {
      setErrorMsg('Next test due date cannot be before the last hydrostatic test.');
      return;
    }

    if (
      records.some(
        (r) =>
          norm(r.barcode_qr) === norm(barcode) &&
          (!targetRecord || r.cylinder_id !== targetRecord.cylinder_id)
      )
    ) {
      setErrorMsg('Another cylinder already uses this Barcode / QR value.');
      return;
    }

    const volInput = form.oxygenVolume.trim();
    const volNum = Number(volInput);
    if (volInput && (!Number.isFinite(volNum) || volNum <= 0)) {
      setErrorMsg('Full oxygen volume on receipt must be a positive number of litres.');
      return;
    }

    const normalizedPressure = normalizePressure(form.workingPressure);
    if (normalizedPressure !== '') {
      const pNum = Number(normalizedPressure);
      if (
        !Number.isFinite(pNum) ||
        pNum < 0 ||
        (getStandardCapacity(size) > 0 && pNum > STANDARD_FULL_PRESSURE)
      ) {
        setErrorMsg('Working pressure must be between 0 and 20,000 kPa.');
        return;
      }
    }

    const finalVolume: number | '' = volInput
      ? volNum
      : getStandardCapacity(size) || (targetRecord?.oxygen_volume_l ?? '');

    const now = new Date().toISOString();

    if (mode === 'edit' && targetRecord) {
      // Edit mode strictly modifies metadata & maintenance fields only — location, operational status, content status, and volume remain untouched
      const previousEntry = currentEntryValues(targetRecord);
      const amendedFields: Record<string, string | number> = {
        barcode_qr: barcode,
        owner,
        gas_type: gasType,
        source,
        cylinder_size: size,
        working_pressure: normalizedPressure,
        oxygen_volume_l: finalVolume,
        province: canonicalProvince(form.province),
        district: form.district.trim(),
        facility: form.facility.trim(),
        physical_condition: form.physicalCondition,
        manufacture_date: form.manufactureDate,
        last_hydrostatic_test: form.lastTest,
        next_test_due: form.nextTest,
        notes: form.notes.trim(),
        operator_initials: operator,
      };

      const changes: Record<string, FieldChangeDiff> = {};
      Object.entries(AMENDMENT_FIELD_LABELS).forEach(([field, label]) => {
        const rawBefore =
          field === 'working_pressure'
            ? normalizePressure(
                (previousEntry as unknown as Record<string, unknown>)[field]
              )
            : (previousEntry as unknown as Record<string, unknown>)[field] ?? '';
        const rawAfter = amendedFields[field] ?? '';
        if (String(rawBefore) !== String(rawAfter)) {
          changes[label] = {
            from: rawBefore as string | number,
            to: rawAfter,
          };
        }
      });

      const hasChanges = Object.keys(changes).length > 0;
      const nextHistory = [...(targetRecord.movement_history || [])];
      if (hasChanges) {
        const updateEvent: MovementEvent = {
          event_type: 'Update',
          timestamp: now,
          from_location: '',
          to_location: '',
          department_ward: targetRecord.department_ward,
          service_point: targetRecord.service_point,
          operational_status: targetRecord.operational_status,
          content_status: targetRecord.content_status,
          physical_condition: form.physicalCondition,
          operator_initials: operator,
          notes: form.notes.trim(),
          changes,
        };
        nextHistory.push(updateEvent);
      }

      const updated: CylinderRecord = {
        ...targetRecord,
        barcode_qr: barcode,
        owner,
        gas_type: gasType,
        source,
        cylinder_size: size,
        working_pressure: normalizedPressure,
        oxygen_volume_l: finalVolume,
        province: canonicalProvince(form.province),
        district: form.district.trim(),
        facility: form.facility.trim(),
        physical_condition: form.physicalCondition,
        manufacture_date: form.manufactureDate,
        last_hydrostatic_test: form.lastTest,
        next_test_due: form.nextTest,
        notes: form.notes.trim(),
        operator_initials: operator,
        last_updated: now,
        movement_history: nextHistory,
      };

      const nextRecords = records.map((r) =>
        r.cylinder_id === targetRecord.cylinder_id ? updated : r
      );
      if (
        onSaveRecords(
          nextRecords,
          hasChanges
            ? `Cylinder ${targetRecord.cylinder_id} updated; amendment added to history.`
            : `No metadata changes detected on ${targetRecord.cylinder_id}.`
        )
      ) {
        onClose();
      }
      return;
    }

    // Registration mode
    const from = resolvedDept || 'Central Cylinder Store';
    const to = resolvedServicePoint || from;
    const cid = computedCylinderId;
    if (!cid) {
      setErrorMsg('Cylinder ID could not be generated. Check the Province field.');
      return;
    }

    const isDirectIssue = isTrackingSerialIssue(from, to, form.operationalStatus);
    if (form.operationalStatus === 'Issued' && !isDirectIssue) {
      setErrorMsg(
        'Direct Issue on registration must originate at a Central Store or Transit Point and end at a clinical unit.'
      );
      return;
    }

    const serial = isDirectIssue ? computedSerial : '';
    if (isDirectIssue && !serial) {
      setErrorMsg(
        'Tracking serial could not be generated. Verify Province, Facility, Destination, and Size.'
      );
      return;
    }

    // Determine initial remaining volume cleanly (fixes direct-issue & non-Full registration volume bugs)
    let initialRemaining: number | '' = '';
    if (contentStatusGroup(form.contentStatus) === 'full') {
      initialRemaining = finalVolume;
    } else if (form.remainingVolume.trim() !== '') {
      const rv = Number(form.remainingVolume);
      if (!Number.isFinite(rv) || rv < 0) {
        setErrorMsg('Remaining oxygen volume must be a non-negative number.');
        return;
      }
      if (typeof finalVolume === 'number' && rv > finalVolume) {
        setErrorMsg('Remaining volume cannot exceed full volume on receipt.');
        return;
      }
      initialRemaining = rv;
    } else if (isDirectIssue) {
      setErrorMsg(
        'Enter the initial remaining oxygen volume (L) when registering a non-Full cylinder directly as Issued.'
      );
      return;
    } else if (contentStatusGroup(form.contentStatus) === 'empty') {
      initialRemaining = 0;
    }

    const cycleId = isDirectIssue ? `${cid}-${now}` : '';
    const regEvent: MovementEvent = {
      event_type: 'Registration',
      timestamp: now,
      from_location: from,
      to_location: to,
      operational_status: form.operationalStatus,
      content_status: canonicalContentStatus(form.contentStatus),
      physical_condition: form.physicalCondition,
      operator_initials: operator,
      remaining_oxygen_volume_l: initialRemaining,
      measured_pressure_kpa:
        form.movementPressure !== ''
          ? Number(form.movementPressure)
          : normalizedPressure !== ''
            ? Number(normalizedPressure)
            : '',
      tracking_cycle_id: cycleId,
      tracking_state: isDirectIssue ? 'Open' : 'Not Issued',
      serial_number: serial,
      notes: form.notes.trim(),
    };

    const history = [regEvent];
    const dates = movementDatesFromHistory(history);

    const newRecord: CylinderRecord = {
      cylinder_id: cid,
      barcode_qr: barcode,
      serial_number: serial,
      owner,
      gas_type: gasType,
      source,
      cylinder_size: size,
      working_pressure: normalizedPressure,
      oxygen_volume_l: finalVolume,
      remaining_oxygen_volume_l: initialRemaining,
      province: canonicalProvince(form.province),
      district: form.district.trim(),
      facility: form.facility.trim(),
      department_ward: from,
      service_point: to,
      content_status: regEvent.content_status,
      operational_status: form.operationalStatus,
      physical_condition: form.physicalCondition,
      manufacture_date: form.manufactureDate,
      last_hydrostatic_test: form.lastTest,
      next_test_due: form.nextTest,
      valve_type: '',
      notes: form.notes.trim(),
      operator_initials: operator,
      date_scanned: now,
      last_updated: now,
      movement_started_date: dates.movement_started_date,
      movement_returned_date: dates.movement_returned_date,
      movement_history: history,
    };

    if (onSaveRecords([...records, newRecord], `Cylinder ${cid} registered.`)) {
      onClose();
    }
  };

  if (!open) return null;

  const isMove = mode === 'move';
  const isEdit = mode === 'edit';
  const showRemainingFields =
    isMove ||
    (mode === 'register' &&
      (contentStatusGroup(form.contentStatus) !== 'full' ||
        form.operationalStatus === 'Issued'));

  const modalTitle =
    mode === 'move' && targetRecord
      ? `Record Movement — ${targetRecord.cylinder_id}`
      : mode === 'edit' && targetRecord
        ? `Edit Cylinder Metadata — ${targetRecord.cylinder_id}`
        : 'Scan and Register Cylinder';

  const inputClass =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#087fae] focus:outline-none focus:ring-2 focus:ring-[#087fae]/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500';
  const readonlyClass =
    'w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-sm font-semibold text-slate-700';
  const labelClass = 'mb-1 block text-xs font-semibold text-slate-600';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cylinder-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2
            id="cylinder-modal-title"
            className="font-display text-lg font-bold text-[#0b3046]"
          >
            {modalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="cursor-pointer rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5">
          {/* Context Guidance Banner */}
          <div className="mb-4 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <p>
              {mode === 'register' &&
                'Scan or enter a barcode. Use Check Barcode to switch existing cylinders to Movement mode; a tracking serial generates automatically when issued to a clinical unit.'}
              {mode === 'move' &&
                'Confirm the current origin, choose a new destination, record measured pressure or volume, and enter operator initials. A fresh tracking serial is generated on every new issue.'}
              {mode === 'edit' &&
                'Asset metadata and maintenance dates can be amended here. Location, operational status, content state, and oxygen readings are locked to the Move flow to keep movement history accurate.'}
            </p>
            {isEdit && targetRecord && (
              <button
                type="button"
                onClick={() => onSwitchToMove(targetRecord)}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#087fae] bg-white px-3 py-1.5 text-xs font-semibold text-[#087fae] hover:bg-sky-50"
              >
                <MoveRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Record Movement Instead</span>
              </button>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800"
            >
              {errorMsg}
            </div>
          )}

          {/* Top Section: Scanner & Generated Identifiers */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex min-h-[210px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#8fc5d8] bg-[#f2f9fc] p-4 text-center">
              {!cameraActive ? (
                <>
                  <p className="text-sm font-bold text-[#0b3046]">
                    Barcode / QR Scanner
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Scan via device camera or decode from an uploaded photo.
                  </p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      disabled={isMove}
                      onClick={startCamera}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#087fae] px-3 py-2 text-xs font-semibold text-white hover:bg-[#066990] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Start Camera</span>
                    </button>
                    <button
                      type="button"
                      disabled={isMove}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <ImageUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Upload Image</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      hidden
                    />
                  </div>
                  {imagePreviewUrl && (
                    <img
                      src={imagePreviewUrl}
                      alt="Uploaded barcode preview"
                      className="mt-3 max-h-36 rounded-lg border border-slate-200 object-contain"
                    />
                  )}
                  {imageScanNote && (
                    <p className="mt-2 text-xs font-medium text-slate-700">
                      {imageScanNote}
                    </p>
                  )}
                </>
              ) : (
                <div className="w-full space-y-2">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="max-h-52 w-full rounded-lg bg-slate-900 object-cover"
                  />
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Stop Camera</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              <div>
                <label htmlFor="modalCylinderId" className={labelClass}>
                  Automatically generated Cylinder ID
                </label>
                <input
                  id="modalCylinderId"
                  readOnly
                  value={computedCylinderId}
                  placeholder="Generated when PNG province is selected"
                  className={readonlyClass}
                />
              </div>

              <div>
                <label htmlFor="modalSerial" className={labelClass}>
                  Tracking Serial Number (new serial generated per issue cycle)
                </label>
                <input
                  id="modalSerial"
                  readOnly
                  value={computedSerial}
                  placeholder="Generated when issued to a clinical unit"
                  className={readonlyClass}
                />
              </div>

              <div>
                <label htmlFor="modalBarcode" className={labelClass}>
                  Barcode / QR Value <span className="text-red-600">*</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="modalBarcode"
                    value={form.barcode}
                    readOnly={isMove}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, barcode: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && mode === 'register') {
                        e.preventDefault();
                        handleExplicitBarcodeLookup();
                      }
                    }}
                    placeholder="Scan or type barcode / QR"
                    className={isMove ? readonlyClass : `${inputClass} font-mono`}
                  />
                  {mode === 'register' && (
                    <button
                      type="button"
                      onClick={handleExplicitBarcodeLookup}
                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Lookup</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <h3 className="mt-6 mb-3 border-b border-slate-100 pb-2 font-display text-sm font-bold text-[#0b3046]">
            {isMove ? 'Movement Details' : 'Cylinder & Location Information'}
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="mOwner" className={labelClass}>
                Owner
              </label>
              <select
                id="mOwner"
                disabled={isMove}
                value={form.owner}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    owner: e.target.value,
                    ownerOther: e.target.value === 'Other' ? p.ownerOther : '',
                  }))
                }
                className={inputClass}
              >
                <option value="BOC">BOC</option>
                <option value="Other">Other</option>
              </select>
              {form.owner === 'Other' && (
                <input
                  aria-label="Custom owner"
                  disabled={isMove}
                  value={form.ownerOther}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, ownerOther: e.target.value }))
                  }
                  placeholder="Enter owner"
                  className={`${inputClass} mt-1.5`}
                />
              )}
            </div>

            <div>
              <label htmlFor="mGasType" className={labelClass}>
                Gas Type
              </label>
              <select
                id="mGasType"
                disabled={isMove}
                value={form.gasType}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    gasType: e.target.value,
                    gasTypeOther:
                      e.target.value === 'Other' ? p.gasTypeOther : '',
                  }))
                }
                className={inputClass}
              >
                <option value="Medical Oxygen">Medical Oxygen</option>
                <option value="Other">Other</option>
              </select>
              {form.gasType === 'Other' && (
                <input
                  aria-label="Custom gas type"
                  disabled={isMove}
                  value={form.gasTypeOther}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, gasTypeOther: e.target.value }))
                  }
                  placeholder="Enter gas type"
                  className={`${inputClass} mt-1.5`}
                />
              )}
            </div>

            <div>
              <label htmlFor="mSource" className={labelClass}>
                Source
              </label>
              <select
                id="mSource"
                disabled={isMove}
                value={form.source}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    source: e.target.value,
                    sourceOther: e.target.value === 'Other' ? p.sourceOther : '',
                  }))
                }
                className={inputClass}
              >
                <option value="BOC">BOC</option>
                <option value="Other">Other</option>
              </select>
              {form.source === 'Other' && (
                <input
                  aria-label="Custom source"
                  disabled={isMove}
                  value={form.sourceOther}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, sourceOther: e.target.value }))
                  }
                  placeholder="Enter source"
                  className={`${inputClass} mt-1.5`}
                />
              )}
            </div>

            <div>
              <label htmlFor="mSize" className={labelClass}>
                Cylinder Size <span className="text-red-600">*</span>
              </label>
              <select
                id="mSize"
                disabled={isMove}
                value={form.size}
                onChange={(e) =>
                  handleSizeChange(
                    e.target.value,
                    e.target.value === 'Other' ? form.sizeOther : ''
                  )
                }
                className={inputClass}
              >
                <option value="G">G (3,400 L)</option>
                <option value="E">E (680 L)</option>
                <option value="C">C (300 L)</option>
                <option value="Other">Other</option>
              </select>
              {form.size === 'Other' && (
                <input
                  aria-label="Custom cylinder size"
                  disabled={isMove}
                  value={form.sizeOther}
                  onChange={(e) => handleSizeChange('Other', e.target.value)}
                  placeholder="Enter size"
                  className={`${inputClass} mt-1.5`}
                />
              )}
            </div>

            <div>
              <label htmlFor="mWorkingPressure" className={labelClass}>
                Working Pressure on Receipt (kPa)
              </label>
              <input
                id="mWorkingPressure"
                type="number"
                min={0}
                step="any"
                disabled={isMove}
                value={form.workingPressure}
                onChange={(e) => handleReceiptPressureChange(e.target.value)}
                placeholder="e.g. 20000"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="mOxygenVolume" className={labelClass}>
                Full Oxygen Volume on Receipt (L) (optional)
              </label>
              <input
                id="mOxygenVolume"
                type="number"
                min={0.001}
                step="any"
                disabled={isMove}
                value={form.oxygenVolume}
                onChange={(e) => handleReceiptVolumeChange(e.target.value)}
                placeholder="Auto-filled for G/E/C or enter custom litres"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            {showRemainingFields && (
              <>
                <div>
                  <label htmlFor="mMovementPressure" className={labelClass}>
                    Measured Cylinder Pressure (kPa)
                    {activeRefVolume > 0 && (
                      <span className="ml-1 font-normal text-slate-400">
                        (0–{activeRefPressure.toLocaleString()} kPa)
                      </span>
                    )}
                  </label>
                  <input
                    id="mMovementPressure"
                    type="number"
                    min={0}
                    max={activeRefPressure}
                    step="any"
                    disabled={isEdit}
                    value={form.movementPressure}
                    onChange={(e) => handleMovementPressureChange(e.target.value)}
                    placeholder={`0 to ${activeRefPressure}`}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label htmlFor="mRemainingVolume" className={labelClass}>
                    Remaining Oxygen Volume (L){' '}
                    {isMove && <span className="text-red-600">*</span>}
                  </label>
                  <input
                    id="mRemainingVolume"
                    type="number"
                    min={0}
                    step="any"
                    disabled={isEdit}
                    value={form.remainingVolume}
                    onChange={(e) => handleRemainingVolumeChange(e.target.value)}
                    placeholder={
                      activeRefVolume > 0
                        ? `Calculated from pressure (max ${activeRefVolume} L)`
                        : 'Enter measured litres'
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="mProvince" className={labelClass}>
                Province <span className="text-red-600">*</span>
              </label>
              <input
                id="mProvince"
                list="modalProvinceOptions"
                disabled={isMove || Boolean(hospitalScope?.locked)}
                value={form.province}
                onChange={(e) =>
                  setForm((p) => ({ ...p, province: e.target.value }))
                }
                placeholder="Select or type a PNG province"
                className={inputClass}
              />
              <datalist id="modalProvinceOptions">
                {PROVINCE_NAMES.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="mDistrict" className={labelClass}>
                District <span className="text-red-600">*</span>
              </label>
              <input
                id="mDistrict"
                disabled={isMove || Boolean(hospitalScope?.locked)}
                value={form.district}
                onChange={(e) =>
                  setForm((p) => ({ ...p, district: e.target.value }))
                }
                placeholder="District name"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="mFacility" className={labelClass}>
                Facility <span className="text-red-600">*</span>
              </label>
              <input
                id="mFacility"
                disabled={isMove || Boolean(hospitalScope?.locked)}
                value={form.facility}
                onChange={(e) =>
                  setForm((p) => ({ ...p, facility: e.target.value }))
                }
                placeholder="Hospital or health centre"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="mDepartment" className={labelClass}>
                Entity / Unit From
              </label>
              <select
                id="mDepartment"
                disabled={isEdit}
                value={form.department}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    department: e.target.value,
                    departmentOther:
                      e.target.value === 'Other' ? p.departmentOther : '',
                  }))
                }
                className={inputClass}
              >
                {STANDARD_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              {form.department === 'Other' && (
                <input
                  aria-label="Custom origin location"
                  disabled={isEdit}
                  value={form.departmentOther}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, departmentOther: e.target.value }))
                  }
                  placeholder="Enter Entity / Unit From"
                  className={`${inputClass} mt-1.5`}
                />
              )}
            </div>

            <div>
              <label htmlFor="mServicePoint" className={labelClass}>
                Entity / Unit To {isMove && <span className="text-red-600">*</span>}
              </label>
              <select
                id="mServicePoint"
                disabled={isEdit}
                value={form.servicePoint}
                onChange={(e) =>
                  updateDestination(
                    e.target.value,
                    e.target.value === 'Other' ? form.servicePointOther : ''
                  )
                }
                className={inputClass}
              >
                <option value="" disabled>
                  Select destination
                </option>
                {STANDARD_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              {form.servicePoint === 'Other' && (
                <input
                  aria-label="Custom destination location"
                  disabled={isEdit}
                  value={form.servicePointOther}
                  onChange={(e) => updateDestination('Other', e.target.value)}
                  placeholder="Enter Entity / Unit To"
                  className={`${inputClass} mt-1.5`}
                />
              )}
            </div>

            <div>
              <label htmlFor="mContentStatus" className={labelClass}>
                Content Status
              </label>
              <select
                id="mContentStatus"
                disabled={isEdit}
                value={form.contentStatus}
                onChange={(e) =>
                  setForm((p) => ({ ...p, contentStatus: e.target.value }))
                }
                className={inputClass}
              >
                {CONTENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mOperationalStatus" className={labelClass}>
                Operational Status
              </label>
              <select
                id="mOperationalStatus"
                disabled={isEdit}
                value={form.operationalStatus}
                onChange={(e) =>
                  setForm((p) => ({ ...p, operationalStatus: e.target.value }))
                }
                className={inputClass}
              >
                {OPERATIONAL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mCondition" className={labelClass}>
                Physical Condition
              </label>
              <select
                id="mCondition"
                value={form.physicalCondition}
                onChange={(e) =>
                  setForm((p) => ({ ...p, physicalCondition: e.target.value }))
                }
                className={inputClass}
              >
                {CONDITION_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mManufactureDate" className={labelClass}>
                Manufacture Date
              </label>
              <input
                id="mManufactureDate"
                type="date"
                disabled={isMove}
                value={form.manufactureDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, manufactureDate: e.target.value }))
                }
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="mLastTest" className={labelClass}>
                Last Hydrostatic Test
              </label>
              <input
                id="mLastTest"
                type="date"
                disabled={isMove}
                value={form.lastTest}
                onChange={(e) =>
                  setForm((p) => ({ ...p, lastTest: e.target.value }))
                }
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="mNextTest" className={labelClass}>
                Next Test Due
              </label>
              <input
                id="mNextTest"
                type="date"
                disabled={isMove}
                value={form.nextTest}
                onChange={(e) =>
                  setForm((p) => ({ ...p, nextTest: e.target.value }))
                }
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="mOperatorInitials" className={labelClass}>
                Operator Initials <span className="text-red-600">*</span>
              </label>
              <input
                id="mOperatorInitials"
                type="text"
                maxLength={10}
                autoComplete="off"
                value={form.operatorInitials}
                onChange={(e) =>
                  setForm((p) => ({ ...p, operatorInitials: e.target.value }))
                }
                placeholder="e.g. JD"
                className={`${inputClass} font-mono uppercase`}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="mNotes" className={labelClass}>
                Notes
              </label>
              <textarea
                id="mNotes"
                rows={2}
                value={form.notes}
                onChange={(e) =>
                  setForm((p) => ({ ...p, notes: e.target.value }))
                }
                placeholder="Optional handover, inspection, or condition notes"
                className={inputClass}
              />
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-[#087fae] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#066990]"
            >
              {isMove
                ? 'Save Movement'
                : isEdit
                  ? 'Update Metadata'
                  : 'Save Cylinder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
