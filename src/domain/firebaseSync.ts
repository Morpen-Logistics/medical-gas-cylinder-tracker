import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db, NATIONAL_ADMIN_EMAIL } from '../firebase';
import { normalizeLoadedRecord } from './cylinderLogic';
import type { CylinderRecord, MovementEvent } from './types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface HospitalDoc {
  hospitalId: string;
  name: string;
  province: string;
  district: string;
  active: boolean;
  createdBy: string;
}

export interface HospitalAccountDoc {
  hospitalId: string;
  hospitalName: string;
  androidEmail: string;
  pcEmail: string;
  androidActive: boolean;
  pcActive: boolean;
}

export interface IssuedHospitalCredential {
  email: string;
  temporaryPassword: string;
}

export interface IssuedHospitalCredentials {
  hospitalName: string;
  credentials: {
    android: IssuedHospitalCredential;
    pc: IssuedHospitalCredential;
  };
}

export interface UserProfileDoc {
  uid: string;
  email: string;
  displayName: string;
  role: 'hospital_user' | 'national_admin';
  accountType?: 'hospital_mobile_writer' | 'hospital_pc_viewer';
  hospitalId: string;
  hospitalName: string;
  province: string;
  district: string;
  active: boolean;
  approvedBy: string;
}

export interface AccessRequestDoc {
  uid: string;
  email: string;
  displayName: string;
  requestedFacility: string;
  requestedProvince: string;
  requestedDistrict: string;
  operatorInitials: string;
  status: 'pending' | 'approved' | 'rejected';
  note?: string;
}

export interface CloudCylinderRecord extends CylinderRecord {
  _docId?: string;
  _hospitalId?: string;
  _hospitalName?: string;
  _createdAt?: unknown;
  _createdByUid?: string;
}

function clampStr(v: unknown, maxLen: number, fallback = ''): string {
  const s = String(v ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function toHospitalId(facilityName: string): string {
  const slug = String(facilityName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 84);
  return slug.length >= 2 ? slug : 'hospital-facility';
}

export function toCylinderDocId(hospitalId: string, cylinderId: string): string {
  const h = toHospitalId(hospitalId).slice(0, 60);
  const c = String(cylinderId || 'CYL')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60);
  return `${h}__${c || 'CYL'}`.slice(0, 128);
}

function sanitizeHistoryEvent(ev: MovementEvent): Record<string, unknown> {
  const out: Record<string, unknown> = {
    event_type: clampStr(ev.event_type || 'Movement', 40),
    timestamp: clampStr(ev.timestamp || new Date().toISOString(), 64),
    from_location: clampStr(ev.from_location || '', 120),
    to_location: clampStr(ev.to_location || '', 120),
    operational_status: clampStr(ev.operational_status || 'Delivery', 40),
    content_status: clampStr(ev.content_status || 'Unknown', 40),
    physical_condition: clampStr(ev.physical_condition || 'Serviceable', 40),
    operator_initials: clampStr(ev.operator_initials || '', 20),
  };
  if (ev.remaining_oxygen_volume_l !== undefined && ev.remaining_oxygen_volume_l !== '') {
    out.remaining_oxygen_volume_l = Number(ev.remaining_oxygen_volume_l);
  }
  if (ev.measured_pressure_kpa !== undefined && ev.measured_pressure_kpa !== '') {
    out.measured_pressure_kpa = Number(ev.measured_pressure_kpa);
  }
  if (ev.tracking_cycle_id) out.tracking_cycle_id = clampStr(ev.tracking_cycle_id, 100);
  if (ev.tracking_state) out.tracking_state = clampStr(ev.tracking_state, 40);
  if (ev.serial_number !== undefined) out.serial_number = clampStr(ev.serial_number, 120);
  if (ev.transaction_id) out.transaction_id = clampStr(ev.transaction_id, 160);
  if (ev.notes !== undefined) out.notes = clampStr(ev.notes, 1000);
  if (ev.department_ward !== undefined) out.department_ward = clampStr(ev.department_ward, 120);
  if (ev.service_point !== undefined) out.service_point = clampStr(ev.service_point, 120);
  if (ev.changes && typeof ev.changes === 'object' && !Array.isArray(ev.changes)) {
    const cleanChanges: Record<string, { from: string | number; to: string | number }> = {};
    Object.entries(ev.changes).forEach(([k, diff]) => {
      if (diff && typeof diff === 'object') {
        cleanChanges[clampStr(k, 80)] = {
          from: typeof diff.from === 'number' ? diff.from : clampStr(diff.from ?? '', 200),
          to: typeof diff.to === 'number' ? diff.to : clampStr(diff.to ?? '', 200),
        };
      }
    });
    out.changes = cleanChanges;
  }
  return out;
}

function canonicalEnum<T extends string>(
  value: string,
  allowed: readonly T[],
  fallback: T
): T {
  const match = allowed.find((a) => a.toLowerCase() === String(value || '').trim().toLowerCase());
  return match || fallback;
}

export function serializeCylinderForFirestore(
  record: CloudCylinderRecord,
  hospitalId: string,
  hospitalName: string,
  uid: string,
  existingMeta?: { createdAt?: unknown; createdByUid?: string }
): Record<string, unknown> {
  const history = (Array.isArray(record.movement_history) ? record.movement_history : [])
    .slice(-500)
    .map(sanitizeHistoryEvent);

  const isUpdate = Boolean(existingMeta?.createdAt && existingMeta?.createdByUid);

  return {
    hospitalId: clampStr(hospitalId, 128),
    hospitalName: clampStr(hospitalName || record.facility, 160, 'Health Facility'),
    cylinder_id: clampStr(record.cylinder_id, 64, 'CYL-001'),
    barcode_qr: clampStr(record.barcode_qr, 160, record.cylinder_id || 'UNKNOWN'),
    serial_number: clampStr(record.serial_number, 120),
    owner: clampStr(record.owner, 120),
    gas_type: clampStr(record.gas_type, 120),
    source: clampStr(record.source, 120),
    cylinder_size: clampStr(record.cylinder_size, 64, 'G'),
    working_pressure: clampStr(record.working_pressure, 40),
    oxygen_volume_l:
      record.oxygen_volume_l === '' || record.oxygen_volume_l === undefined
        ? ''
        : clampStr(record.oxygen_volume_l, 20),
    remaining_oxygen_volume_l:
      record.remaining_oxygen_volume_l === '' ||
      record.remaining_oxygen_volume_l === undefined
        ? ''
        : clampStr(record.remaining_oxygen_volume_l, 20),
    province: clampStr(record.province, 80, 'Unknown'),
    district: clampStr(record.district, 80, 'Unknown'),
    facility: clampStr(record.facility || hospitalName, 160, 'Health Facility'),
    department_ward: clampStr(record.department_ward, 120),
    service_point: clampStr(record.service_point, 120),
    content_status: canonicalEnum(
      record.content_status,
      ['Full', 'Partially Full', 'Empty', 'Unknown'] as const,
      'Unknown'
    ),
    operational_status: canonicalEnum(
      record.operational_status,
      ['Delivery', 'Issued', 'Returned', 'Quarantined'] as const,
      'Delivery'
    ),
    physical_condition: canonicalEnum(
      record.physical_condition,
      ['Serviceable', 'Test/Inspection Required', 'Damaged', 'Condemned'] as const,
      'Serviceable'
    ),
    manufacture_date: clampStr(record.manufacture_date, 40),
    last_hydrostatic_test: clampStr(record.last_hydrostatic_test, 40),
    next_test_due: clampStr(record.next_test_due, 40),
    valve_type: clampStr(record.valve_type, 80),
    notes: clampStr(record.notes, 1000),
    operator_initials: clampStr(record.operator_initials, 20),
    date_scanned: clampStr(record.date_scanned, 64),
    last_updated: clampStr(record.last_updated, 64),
    movement_started_date: clampStr(record.movement_started_date, 40),
    movement_returned_date: clampStr(record.movement_returned_date, 40),
    movement_history: history,
    createdByUid: isUpdate ? existingMeta!.createdByUid : uid,
    updatedByUid: uid,
    createdAt: isUpdate ? existingMeta!.createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function firestoreDocToCylinder(
  data: Record<string, unknown>,
  docId: string
): CloudCylinderRecord {
  const normalized = normalizeLoadedRecord(data);
  return {
    ...normalized,
    _docId: docId,
    _hospitalId: String(data.hospitalId || ''),
    _hospitalName: String(data.hospitalName || normalized.facility || ''),
    _createdAt: data.createdAt,
    _createdByUid: String(data.createdByUid || ''),
  };
}

export async function loadAuthIdentity(uid: string, email: string | null, displayName: string | null): Promise<{
  isAdmin: boolean;
  profile: UserProfileDoc | null;
  accessRequest: AccessRequestDoc | null;
}> {
  const emailLower = (email || '').trim().toLowerCase();
  const isBootstrappedAdmin = emailLower === NATIONAL_ADMIN_EMAIL;

  let isAdminDoc = false;
  if (!isBootstrappedAdmin) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      isAdminDoc = adminSnap.exists();
    } catch {
      isAdminDoc = false;
    }
  }

  const isAdmin = isBootstrappedAdmin || isAdminDoc;

  let profile: UserProfileDoc | null = null;
  const userPath = `users/${uid}`;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      profile = userSnap.data() as UserProfileDoc;
    } else if (isAdmin && email) {
      const adminProfile: Record<string, unknown> = {
        uid,
        email,
        displayName: clampStr(displayName || 'National Administrator', 120),
        role: 'national_admin',
        hospitalId: 'ALL',
        hospitalName: 'National Ministry of Health',
        province: 'National Capital District',
        district: 'National',
        active: true,
        approvedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', uid), adminProfile);
      profile = {
        uid,
        email,
        displayName: String(adminProfile.displayName),
        role: 'national_admin',
        hospitalId: 'ALL',
        hospitalName: 'National Ministry of Health',
        province: 'National Capital District',
        district: 'National',
        active: true,
        approvedBy: uid,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let accessRequest: AccessRequestDoc | null = null;
  if (!isAdmin && (!profile || !profile.active)) {
    const reqPath = `access_requests/${uid}`;
    try {
      const reqSnap = await getDoc(doc(db, 'access_requests', uid));
      if (reqSnap.exists()) {
        accessRequest = reqSnap.data() as AccessRequestDoc;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, reqPath);
    }
  }

  return { isAdmin, profile, accessRequest };
}

export async function submitAccessRequest(params: {
  uid: string;
  email: string;
  displayName: string;
  requestedFacility: string;
  requestedProvince: string;
  requestedDistrict: string;
  operatorInitials: string;
  hasExisting: boolean;
}): Promise<void> {
  const path = `access_requests/${params.uid}`;
  try {
    const ref = doc(db, 'access_requests', params.uid);
    if (params.hasExisting) {
      await updateDoc(ref, {
        displayName: clampStr(params.displayName || params.email, 120),
        requestedFacility: clampStr(params.requestedFacility, 160),
        requestedProvince: clampStr(params.requestedProvince, 80),
        requestedDistrict: clampStr(params.requestedDistrict, 80),
        operatorInitials: clampStr(params.operatorInitials.toUpperCase(), 16),
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: params.uid,
        email: clampStr(params.email, 200),
        displayName: clampStr(params.displayName || params.email, 120),
        requestedFacility: clampStr(params.requestedFacility, 160),
        requestedProvince: clampStr(params.requestedProvince, 80),
        requestedDistrict: clampStr(params.requestedDistrict, 80),
        operatorInitials: clampStr(params.operatorInitials.toUpperCase(), 16),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeCylinders(
  scope: { isAdmin: boolean; hospitalId?: string },
  onData: (records: CloudCylinderRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'cylinders';
  const q = scope.isAdmin
    ? query(collection(db, path), orderBy('last_updated', 'desc'), limit(500))
    : query(
        collection(db, path),
        where('hospitalId', '==', scope.hospitalId || ''),
        limit(500)
      );

  return onSnapshot(
    q,
    (snapshot) => {
      const next = snapshot.docs.map((d) =>
        firestoreDocToCylinder(d.data() as Record<string, unknown>, d.id)
      );
      next.sort(
        (a, b) =>
          new Date(b.last_updated || b.date_scanned || 0).getTime() -
          new Date(a.last_updated || a.date_scanned || 0).getTime()
      );
      onData(next);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function ensureHospitalDoc(
  hospitalId: string,
  name: string,
  province: string,
  district: string,
  uid: string
): Promise<void> {
  const path = `hospitals/${hospitalId}`;
  try {
    const ref = doc(db, 'hospitals', hospitalId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        hospitalId: clampStr(hospitalId, 128),
        name: clampStr(name, 160),
        province: clampStr(province, 80),
        district: clampStr(district, 80),
        active: true,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function stripCloudMeta(rec: CloudCylinderRecord): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...rec };
  delete copy._docId;
  delete copy._hospitalId;
  delete copy._hospitalName;
  delete copy._createdAt;
  delete copy._createdByUid;
  return copy;
}

export async function syncCylinderDeltaToFirestore(
  prevRecords: CloudCylinderRecord[],
  nextRecords: CloudCylinderRecord[],
  ctx: {
    uid: string;
    isAdmin: boolean;
    hospitalId: string;
    hospitalName: string;
  }
): Promise<void> {
  const prevMap = new Map<string, CloudCylinderRecord>();
  prevRecords.forEach((r) => {
    const key = r._docId || toCylinderDocId(r._hospitalId || toHospitalId(r.facility), r.cylinder_id);
    prevMap.set(key, r);
  });

  const nextMap = new Map<string, { docId: string; hospitalId: string; hospitalName: string; rec: CloudCylinderRecord }>();
  for (const r of nextRecords) {
    const hId = ctx.isAdmin
      ? r._hospitalId || toHospitalId(r.facility || ctx.hospitalName)
      : ctx.hospitalId;
    const hName = ctx.isAdmin
      ? r._hospitalName || r.facility || ctx.hospitalName
      : ctx.hospitalName;
    const docId = r._docId || toCylinderDocId(hId, r.cylinder_id);
    nextMap.set(docId, { docId, hospitalId: hId, hospitalName: hName, rec: r });
  }

  const deletedDocIds: string[] = [];
  prevMap.forEach((_, docId) => {
    if (!nextMap.has(docId)) deletedDocIds.push(docId);
  });

  const changedWrites: Array<{
    docId: string;
    hospitalId: string;
    hospitalName: string;
    rec: CloudCylinderRecord;
    prev?: CloudCylinderRecord;
  }> = [];

  nextMap.forEach((entry, docId) => {
    const prev = prevMap.get(docId);
    if (!prev || JSON.stringify(stripCloudMeta(prev)) !== JSON.stringify(stripCloudMeta(entry.rec))) {
      changedWrites.push({ ...entry, prev });
    }
  });

  if (ctx.isAdmin) {
    const seenHospitals = new Set<string>();
    for (const item of changedWrites) {
      if (!seenHospitals.has(item.hospitalId)) {
        seenHospitals.add(item.hospitalId);
        await ensureHospitalDoc(
          item.hospitalId,
          item.hospitalName,
          item.rec.province || 'National Capital District',
          item.rec.district || 'Unknown',
          ctx.uid
        );
      }
    }
  }

  let batch = writeBatch(db);
  let opCount = 0;
  const batches = [batch];

  const pushOp = (fn: (b: typeof batch) => void) => {
    if (opCount >= 400) {
      batch = writeBatch(db);
      batches.push(batch);
      opCount = 0;
    }
    fn(batch);
    opCount++;
  };

  deletedDocIds.forEach((docId) => {
    pushOp((b) => b.delete(doc(db, 'cylinders', docId)));
  });

  changedWrites.forEach(({ docId, hospitalId, hospitalName, rec, prev }) => {
    const payload = serializeCylinderForFirestore(
      rec,
      hospitalId,
      hospitalName,
      ctx.uid
    );
    if (prev) {
      delete payload.hospitalId;
      delete payload.cylinder_id;
      delete payload.createdByUid;
      delete payload.createdAt;
      pushOp((b) => b.update(doc(db, 'cylinders', docId), payload));
    } else {
      pushOp((b) => b.set(doc(db, 'cylinders', docId), payload));
    }
  });

  try {
    for (const b of batches) {
      await b.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'cylinders');
  }
}

export async function fetchAdminAccessData(): Promise<{
  requests: AccessRequestDoc[];
  users: UserProfileDoc[];
  hospitals: HospitalDoc[];
}> {
  try {
    const [reqSnap, userSnap, hospSnap] = await Promise.all([
      getDocs(query(collection(db, 'access_requests'), limit(100))),
      getDocs(query(collection(db, 'users'), limit(150))),
      getDocs(query(collection(db, 'hospitals'), limit(150))),
    ]);
    return {
      requests: reqSnap.docs.map((d) => d.data() as AccessRequestDoc),
      users: userSnap.docs.map((d) => d.data() as UserProfileDoc),
      hospitals: hospSnap.docs.map((d) => d.data() as HospitalDoc),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'access_requests');
  }
}

export async function approveHospitalAccessRequest(params: {
  adminUid: string;
  request: AccessRequestDoc;
  hospitalId: string;
  hospitalName: string;
  province: string;
  district: string;
}): Promise<void> {
  const hId = toHospitalId(params.hospitalId || params.hospitalName);
  try {
    await ensureHospitalDoc(
      hId,
      params.hospitalName,
      params.province,
      params.district,
      params.adminUid
    );

    const userRef = doc(db, 'users', params.request.uid);
    const existingUser = await getDoc(userRef);

    const batch = writeBatch(db);
    if (existingUser.exists()) {
      batch.update(userRef, {
        displayName: clampStr(params.request.displayName, 120),
        role: 'hospital_user',
        hospitalId: hId,
        hospitalName: clampStr(params.hospitalName, 160),
        province: clampStr(params.province, 80),
        district: clampStr(params.district, 80),
        active: true,
        approvedBy: params.adminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(userRef, {
        uid: params.request.uid,
        email: clampStr(params.request.email, 200),
        displayName: clampStr(params.request.displayName, 120),
        role: 'hospital_user',
        hospitalId: hId,
        hospitalName: clampStr(params.hospitalName, 160),
        province: clampStr(params.province, 80),
        district: clampStr(params.district, 80),
        active: true,
        approvedBy: params.adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'access_requests', params.request.uid), {
      status: 'approved',
      note: clampStr(`Approved for ${params.hospitalName}`, 300),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.request.uid}`);
  }
}

export async function rejectHospitalAccessRequest(
  uid: string,
  note = 'Access request declined by National Administrator.'
): Promise<void> {
  const path = `access_requests/${uid}`;
  try {
    await updateDoc(doc(db, 'access_requests', uid), {
      status: 'rejected',
      note: clampStr(note, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setHospitalUserActive(
  adminUid: string,
  user: UserProfileDoc,
  active: boolean
): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      active,
      approvedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reassignHospitalUser(
  adminUid: string,
  user: UserProfileDoc,
  hospital: HospitalDoc
): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      hospitalId: hospital.hospitalId,
      hospitalName: hospital.name,
      province: hospital.province,
      district: hospital.district,
      approvedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createOrToggleHospital(params: {
  adminUid: string;
  hospitalId?: string;
  name: string;
  province: string;
  district: string;
  active: boolean;
  isUpdate?: boolean;
}): Promise<void> {
  const hId = toHospitalId(params.hospitalId || params.name);
  const path = `hospitals/${hId}`;
  try {
    const ref = doc(db, 'hospitals', hId);
    if (params.isUpdate) {
      await updateDoc(ref, {
        name: clampStr(params.name, 160),
        province: clampStr(params.province, 80),
        district: clampStr(params.district, 80),
        active: params.active,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        hospitalId: hId,
        name: clampStr(params.name, 160),
        province: clampStr(params.province, 80),
        district: clampStr(params.district, 80),
        active: params.active,
        createdBy: params.adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeUserProfile(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function callHospitalAccountApi<T>(
  method: 'GET' | 'POST',
  body?: Record<string, string>
): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Sign in as the National Administrator first.');

  const response = await fetch('/api/admin/hospital-accounts', {
    method,
    headers: {
      Authorization: `Bearer ${await currentUser.getIdToken()}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = (await response.json().catch(() => ({}))) as {
    error?: string;
    accounts?: HospitalAccountDoc[];
    email?: string;
    hospitalId?: string;
    hospitalName?: string;
    temporaryPassword?: string;
    accountType?: 'hospital_mobile_writer' | 'hospital_pc_viewer';
    credentials?: {
      android: IssuedHospitalCredential;
      pc: IssuedHospitalCredential;
    };
  };
  if (!response.ok) {
    throw new Error(result.error || 'The secure hospital account service is unavailable.');
  }
  return result as T;
}

export async function fetchHospitalAccounts(): Promise<HospitalAccountDoc[]> {
  const result = await callHospitalAccountApi<{ accounts: HospitalAccountDoc[] }>('GET');
  return result.accounts;
}

export async function provisionHospitalAccount(
  hospitalId: string,
  androidEmail: string,
  pcEmail: string
): Promise<IssuedHospitalCredentials> {
  return callHospitalAccountApi('POST', {
    operation: 'create',
    hospitalId,
    androidEmail,
    pcEmail,
  });
}

export async function resetHospitalAccountPassword(
  hospitalId: string,
  accountType: 'hospital_mobile_writer' | 'hospital_pc_viewer'
): Promise<IssuedHospitalCredential & { hospitalName: string }> {
  return callHospitalAccountApi('POST', {
    operation: 'reset-password',
    hospitalId,
    accountType,
  });
}

export async function deleteHospitalAccount(hospitalId: string): Promise<void> {
  await callHospitalAccountApi('POST', {
    operation: 'delete',
    hospitalId,
  });
}
