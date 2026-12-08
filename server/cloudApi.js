import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const firebaseConfig = JSON.parse(
  readFileSync(path.join(rootDirectory, 'firebase-applet-config.json'), 'utf8')
);
const nationalAdminEmail = 'themorpen@gmail.com';
const hospitalAccountTypes = {
  android: {
    profileType: 'hospital_mobile_writer',
    uidField: 'androidUid',
    emailField: 'androidEmail',
  },
  pc: {
    profileType: 'hospital_pc_viewer',
    uidField: 'pcUid',
    emailField: 'pcEmail',
  },
};

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function getServices() {
  const app =
    getApps().find((candidate) => candidate.name === '[DEFAULT]') ||
    initializeApp({
      credential: applicationDefault(),
      projectId: firebaseConfig.projectId,
    });

  return {
    auth: getAuth(app),
    db: getFirestore(app, firebaseConfig.firestoreDatabaseId),
  };
}

function toHospitalId(value) {
  const slug = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 84);
  return slug.length >= 2 ? slug : 'hospital-facility';
}

export function toCylinderDocId(hospitalId, cylinderId) {
  const hospital = toHospitalId(hospitalId).slice(0, 60);
  const cylinder = String(cylinderId || 'CYL')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60);
  return `${hospital}__${cylinder || 'CYL'}`.slice(0, 128);
}

function cleanText(value, maxLength, fallback = '') {
  if (value !== undefined && value !== null && !['string', 'number'].includes(typeof value)) {
    throw new ApiError(400, 'Cylinder data contains an invalid text field.');
  }
  const text = String(value ?? fallback).trim();
  return text.slice(0, maxLength);
}

function enumValue(value, allowed, fallback) {
  const normalized = String(value || '').trim().toLowerCase();
  return allowed.find((entry) => entry.toLowerCase() === normalized) || fallback;
}

function sanitizeMovementEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    throw new ApiError(400, 'Cylinder movement history contains an invalid entry.');
  }

  const clean = {
    event_type: cleanText(event.event_type, 40, 'Movement'),
    timestamp: cleanText(event.timestamp, 64, new Date().toISOString()),
    from_location: cleanText(event.from_location, 120),
    to_location: cleanText(event.to_location, 120),
    operational_status: enumValue(
      event.operational_status,
      ['Delivery', 'Issued', 'Returned', 'Quarantined'],
      'Delivery'
    ),
    content_status: enumValue(
      event.content_status,
      ['Full', 'Partially Full', 'Empty', 'Unknown'],
      'Unknown'
    ),
    physical_condition: enumValue(
      event.physical_condition,
      ['Serviceable', 'Test/Inspection Required', 'Damaged', 'Condemned'],
      'Serviceable'
    ),
    operator_initials: cleanText(event.operator_initials, 20),
  };

  for (const key of ['remaining_oxygen_volume_l', 'measured_pressure_kpa']) {
    if (event[key] !== undefined && event[key] !== '') {
      const number = Number(event[key]);
      if (!Number.isFinite(number)) {
        throw new ApiError(400, 'Cylinder movement history contains an invalid measurement.');
      }
      clean[key] = number;
    }
  }

  const optionalStringFields = {
    tracking_cycle_id: 100,
    tracking_state: 40,
    serial_number: 120,
    transaction_id: 160,
    notes: 1000,
    department_ward: 120,
    service_point: 120,
  };
  for (const [key, maxLength] of Object.entries(optionalStringFields)) {
    if (event[key] !== undefined) clean[key] = cleanText(event[key], maxLength);
  }

  if (event.changes !== undefined) {
    if (!event.changes || typeof event.changes !== 'object' || Array.isArray(event.changes)) {
      throw new ApiError(400, 'Cylinder movement history contains invalid change details.');
    }
    clean.changes = Object.fromEntries(
      Object.entries(event.changes)
        .slice(0, 40)
        .map(([key, value]) => {
          if (!value || typeof value !== 'object' || Array.isArray(value)) {
            throw new ApiError(400, 'Cylinder movement history contains invalid change details.');
          }
          return [
            cleanText(key, 80),
            {
              from: typeof value.from === 'number' ? value.from : cleanText(value.from, 200),
              to: typeof value.to === 'number' ? value.to : cleanText(value.to, 200),
            },
          ];
        })
    );
  }

  return clean;
}

export function buildCylinderPayload(record, hospital, uid, existing = null) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new ApiError(400, 'A cylinder record is required.');
  }

  const cylinderId = cleanText(record.cylinder_id, 64);
  const barcode = cleanText(record.barcode_qr, 160);
  if (!cylinderId || !barcode) {
    throw new ApiError(400, 'Cylinder ID and barcode are required.');
  }

  const movementHistory = record.movement_history ?? [];
  if (!Array.isArray(movementHistory) || movementHistory.length > 500) {
    throw new ApiError(400, 'Cylinder movement history exceeds the allowed size.');
  }

  const payload = {
    hospitalId: hospital.hospitalId,
    hospitalName: cleanText(hospital.name, 160),
    cylinder_id: cylinderId,
    barcode_qr: barcode,
    serial_number: cleanText(record.serial_number, 120),
    owner: cleanText(record.owner, 120),
    gas_type: cleanText(record.gas_type, 120),
    source: cleanText(record.source, 120),
    cylinder_size: cleanText(record.cylinder_size, 64, 'G'),
    working_pressure: cleanText(record.working_pressure, 40),
    oxygen_volume_l: cleanText(record.oxygen_volume_l, 20),
    remaining_oxygen_volume_l: cleanText(record.remaining_oxygen_volume_l, 20),
    province: cleanText(hospital.province, 80),
    district: cleanText(hospital.district, 80),
    facility: cleanText(hospital.name, 160),
    department_ward: cleanText(record.department_ward, 120),
    service_point: cleanText(record.service_point, 120),
    content_status: enumValue(
      record.content_status,
      ['Full', 'Partially Full', 'Empty', 'Unknown'],
      'Unknown'
    ),
    operational_status: enumValue(
      record.operational_status,
      ['Delivery', 'Issued', 'Returned', 'Quarantined'],
      'Delivery'
    ),
    physical_condition: enumValue(
      record.physical_condition,
      ['Serviceable', 'Test/Inspection Required', 'Damaged', 'Condemned'],
      'Serviceable'
    ),
    manufacture_date: cleanText(record.manufacture_date, 40),
    last_hydrostatic_test: cleanText(record.last_hydrostatic_test, 40),
    next_test_due: cleanText(record.next_test_due, 40),
    valve_type: cleanText(record.valve_type, 80),
    notes: cleanText(record.notes, 1000),
    operator_initials: cleanText(record.operator_initials, 20),
    date_scanned: cleanText(record.date_scanned, 64),
    last_updated: cleanText(record.last_updated, 64),
    movement_started_date: cleanText(record.movement_started_date, 40),
    movement_returned_date: cleanText(record.movement_returned_date, 40),
    movement_history: movementHistory.map(sanitizeMovementEvent),
    createdByUid: existing?.createdByUid || uid,
    updatedByUid: uid,
    createdAt: existing?.createdAt || FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  return payload;
}

function newTemporaryPassword() {
  return randomBytes(24).toString('base64url');
}

function validateHospitalId(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{2,128}$/.test(value)) {
    throw new ApiError(400, 'A valid hospital must be selected.');
  }
  return value;
}

function validateEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (
    email.length < 3 ||
    email.length > 200 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new ApiError(400, 'Enter a valid hospital login email address.');
  }
  return email;
}

async function getIdentity(request) {
  const authorization = request.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new ApiError(401, 'Sign in is required.');

  const { auth, db } = getServices();
  let decoded;
  try {
    decoded = await auth.verifyIdToken(match[1], true);
  } catch {
    throw new ApiError(401, 'Your sign-in has expired. Sign in again.');
  }
  if (decoded.email_verified !== true) {
    throw new ApiError(403, 'A verified account is required.');
  }

  let isAdmin = String(decoded.email || '').toLowerCase() === nationalAdminEmail;
  if (!isAdmin) {
    const adminSnap = await db.doc(`admins/${decoded.uid}`).get();
    isAdmin = adminSnap.exists;
  }

  const profileSnap = await db.doc(`users/${decoded.uid}`).get();
  return {
    auth,
    db,
    decoded,
    isAdmin,
    profile: profileSnap.exists ? profileSnap.data() : null,
  };
}

function requireAdmin(identity) {
  if (!identity.isAdmin) throw new ApiError(403, 'National Administrator access is required.');
}

async function getTargetHospital(identity, hospitalId, isAdmin) {
  const scopedId = isAdmin
    ? validateHospitalId(hospitalId)
    : identity.profile?.hospitalId;
  if (!scopedId) throw new ApiError(403, 'This account has no assigned hospital.');

  const hospitalSnap = await identity.db.doc(`hospitals/${scopedId}`).get();
  if (!hospitalSnap.exists || hospitalSnap.data().active !== true) {
    throw new ApiError(403, 'This hospital is inactive or is not registered.');
  }
  return { ...hospitalSnap.data(), hospitalId: scopedId };
}

async function listHospitalAccounts(identity, response) {
  requireAdmin(identity);
  const snapshot = await identity.db.collection('hospital_accounts').limit(200).get();
  const accounts = await Promise.all(
    snapshot.docs.map(async (accountDoc) => {
      const account = accountDoc.data();
      const [hospitalSnap, androidUserSnap, pcUserSnap] = await Promise.all([
        identity.db.doc(`hospitals/${accountDoc.id}`).get(),
        identity.db.doc(`users/${account.androidUid}`).get(),
        identity.db.doc(`users/${account.pcUid}`).get(),
      ]);
      return {
        hospitalId: accountDoc.id,
        androidEmail: account.androidEmail,
        pcEmail: account.pcEmail,
        hospitalName: hospitalSnap.exists ? hospitalSnap.data().name : accountDoc.id,
        androidActive: androidUserSnap.exists && androidUserSnap.data().active === true,
        pcActive: pcUserSnap.exists && pcUserSnap.data().active === true,
      };
    })
  );
  response.json({ accounts });
}

async function provisionHospitalAccount(identity, request, response) {
  requireAdmin(identity);
  const operation = request.body?.operation;
  const hospitalId = validateHospitalId(request.body?.hospitalId);
  const hospitalSnap = await identity.db.doc(`hospitals/${hospitalId}`).get();
  if (!hospitalSnap.exists) throw new ApiError(404, 'The selected hospital does not exist.');
  const hospital = { ...hospitalSnap.data(), hospitalId };
  const mappingRef = identity.db.doc(`hospital_accounts/${hospitalId}`);

  if (operation === 'create') {
    if (hospital.active !== true) throw new ApiError(403, 'Activate this hospital before creating logins.');
    const androidEmail = validateEmail(request.body?.androidEmail);
    const pcEmail = validateEmail(request.body?.pcEmail);
    if (androidEmail === pcEmail) {
      throw new ApiError(400, 'Use separate email addresses for Android and PC logins.');
    }
    const activeProfiles = await identity.db
      .collection('users')
      .where('hospitalId', '==', hospitalId)
      .where('role', '==', 'hospital_user')
      .where('active', '==', true)
      .limit(10)
      .get();
    if (!activeProfiles.empty) {
      throw new ApiError(
        409,
        'Suspend existing hospital accounts before creating the Android and PC logins.'
      );
    }

    const credentials = {
      android: { email: androidEmail, temporaryPassword: newTemporaryPassword() },
      pc: { email: pcEmail, temporaryPassword: newTemporaryPassword() },
    };
    const createdUsers = {};
    try {
      for (const [key, credential] of Object.entries(credentials)) {
        createdUsers[key] = await identity.auth.createUser({
          email: credential.email,
          emailVerified: true,
          displayName: hospital.name,
          password: credential.temporaryPassword,
        });
      }
    } catch (error) {
      await Promise.all(
        Object.values(createdUsers).map((user) =>
          identity.auth.deleteUser(user.uid).catch(() => {})
        )
      );
      if (error?.code === 'auth/email-already-exists') {
        throw new ApiError(409, 'One of those email addresses already has a Firebase account.');
      }
      throw error;
    }

    try {
      await identity.db.runTransaction(async (transaction) => {
        const [mappingSnap, androidProfileSnap, pcProfileSnap] = await Promise.all([
          transaction.get(mappingRef),
          transaction.get(identity.db.doc(`users/${createdUsers.android.uid}`)),
          transaction.get(identity.db.doc(`users/${createdUsers.pc.uid}`)),
        ]);
        if (mappingSnap.exists) {
          throw new ApiError(409, 'Android and PC logins already exist for this hospital.');
        }
        if (androidProfileSnap.exists || pcProfileSnap.exists) {
          throw new ApiError(409, 'A new login already has an access profile.');
        }
        const now = FieldValue.serverTimestamp();
        transaction.create(mappingRef, {
          androidUid: createdUsers.android.uid,
          androidEmail,
          pcUid: createdUsers.pc.uid,
          pcEmail,
          createdAt: now,
        });
        for (const [key, accountType] of Object.entries(hospitalAccountTypes)) {
          const createdUser = createdUsers[key];
          const email = credentials[key].email;
          transaction.create(identity.db.doc(`users/${createdUser.uid}`), {
            uid: createdUser.uid,
            email,
            displayName: hospital.name,
            role: 'hospital_user',
            accountType: accountType.profileType,
            hospitalId,
            hospitalName: hospital.name,
            province: hospital.province,
            district: hospital.district,
            active: true,
            createdAt: now,
            updatedAt: now,
            approvedBy: identity.decoded.uid,
          });
        }
      });
    } catch (error) {
      await Promise.all(
        Object.values(createdUsers).map((user) =>
          identity.auth.deleteUser(user.uid).catch(() => {})
        )
      );
      throw error;
    }

    response.status(201).json({
      hospitalId,
      hospitalName: hospital.name,
      credentials,
    });
    return;
  }

  if (operation === 'reset-password') {
    const mappingSnap = await mappingRef.get();
    if (!mappingSnap.exists) throw new ApiError(404, 'No hospital logins exist for this hospital.');
    const mapping = mappingSnap.data();
    const accountType = request.body?.accountType;
    const account = Object.values(hospitalAccountTypes).find(
      (candidate) => candidate.profileType === accountType
    );
    if (!account) throw new ApiError(400, 'Choose an Android or PC login to reset.');
    const password = newTemporaryPassword();
    await identity.auth.updateUser(mapping[account.uidField], { password });
    response.json({
      hospitalId,
      hospitalName: hospital.name,
      accountType,
      email: mapping[account.emailField],
      temporaryPassword: password,
    });
    return;
  }

  if (operation === 'delete') {
    const mappingSnap = await mappingRef.get();
    if (!mappingSnap.exists) throw new ApiError(404, 'No hospital logins exist for this hospital.');
    const mapping = mappingSnap.data();
    for (const account of Object.values(hospitalAccountTypes)) {
      try {
        await identity.auth.deleteUser(mapping[account.uidField]);
      } catch (error) {
        if (error?.code !== 'auth/user-not-found') throw error;
      }
    }
    const batch = identity.db.batch();
    for (const account of Object.values(hospitalAccountTypes)) {
      batch.delete(identity.db.doc(`users/${mapping[account.uidField]}`));
    }
    batch.delete(mappingRef);
    await batch.commit();
    response.json({ ok: true });
    return;
  }

  throw new ApiError(400, 'Choose a supported hospital account action.');
}

async function syncCylinder(identity, request, response) {
  const isAdmin = identity.isAdmin;
  if (!isAdmin) {
    if (
      !identity.profile ||
      identity.profile.active !== true ||
      identity.profile.role !== 'hospital_user' ||
      identity.profile.accountType !== 'hospital_mobile_writer' ||
      identity.decoded.firebase?.sign_in_provider !== 'password'
    ) {
      throw new ApiError(403, 'An active Android uploader login is required.');
    }
  }

  const body = request.body || {};
  const hospital = await getTargetHospital(identity, body.hospitalId, isAdmin);
  const action = body.action;

  if (action === 'delete') {
    const docId = typeof body.docId === 'string' ? body.docId : '';
    const prefix = `${toHospitalId(hospital.hospitalId).slice(0, 60)}__`;
    if (
      !/^[a-zA-Z0-9_-]{1,128}$/.test(docId) ||
      !docId.startsWith(prefix)
    ) {
      throw new ApiError(400, 'Cylinder delete request is invalid.');
    }
    const ref = identity.db.doc(`cylinders/${docId}`);
    const existing = await ref.get();
    if (!existing.exists) {
      response.json({ ok: true });
      return;
    }
    if (!isAdmin && existing.data().hospitalId !== hospital.hospitalId) {
      throw new ApiError(403, 'You cannot change another hospital’s records.');
    }
    await ref.delete();
    response.json({ ok: true });
    return;
  }

  if (action !== 'upsert') throw new ApiError(400, 'Choose a supported cylinder sync action.');
  const record = request.body?.record;
  const docId = toCylinderDocId(hospital.hospitalId, record?.cylinder_id);
  if (body.docId !== docId) throw new ApiError(400, 'Cylinder record ID does not match its data.');

  const ref = identity.db.doc(`cylinders/${docId}`);
  const existingSnap = await ref.get();
  const existing = existingSnap.exists ? existingSnap.data() : null;
  if (existing && existing.hospitalId !== hospital.hospitalId) {
    throw new ApiError(403, 'You cannot change another hospital’s records.');
  }
  const payload = buildCylinderPayload(record, hospital, identity.decoded.uid, existing);
  await ref.set(payload);
  response.json({ ok: true });
}

function sendApiError(response, error) {
  if (error instanceof ApiError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  console.error('Cloud API request failed:', error);
  response.status(503).json({ error: 'The secure cloud service is temporarily unavailable.' });
}

export function registerCloudApi(app) {
  app.get('/api/admin/hospital-accounts', async (request, response) => {
    try {
      await listHospitalAccounts(await getIdentity(request), response);
    } catch (error) {
      sendApiError(response, error);
    }
  });

  app.post('/api/admin/hospital-accounts', async (request, response) => {
    try {
      await provisionHospitalAccount(await getIdentity(request), request, response);
    } catch (error) {
      sendApiError(response, error);
    }
  });

  app.post('/api/android/sync', async (request, response) => {
    try {
      await syncCylinder(await getIdentity(request), request, response);
    } catch (error) {
      sendApiError(response, error);
    }
  });
}
