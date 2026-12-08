import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCylinderPayload, toCylinderDocId } from './cloudApi.js';

const hospital = {
  hospitalId: 'port-moresby-general',
  name: 'Port Moresby General Hospital',
  province: 'National Capital District',
  district: 'Moresby South',
};

const cylinder = {
  cylinder_id: 'O2-001',
  barcode_qr: 'QR-001',
  facility: 'Untrusted Facility',
  province: 'Untrusted Province',
  district: 'Untrusted District',
  movement_history: [],
};

test('cylinder document IDs match the Android client format', () => {
  assert.equal(toCylinderDocId(hospital.hospitalId, 'O2 001'), 'port-moresby-general__O2-001');
});

test('server assigns hospital scope and audit fields from verified identity', () => {
  const payload = buildCylinderPayload(cylinder, hospital, 'verified-user');

  assert.equal(payload.hospitalId, hospital.hospitalId);
  assert.equal(payload.hospitalName, hospital.name);
  assert.equal(payload.facility, hospital.name);
  assert.equal(payload.province, hospital.province);
  assert.equal(payload.district, hospital.district);
  assert.equal(payload.createdByUid, 'verified-user');
  assert.equal(payload.updatedByUid, 'verified-user');
  assert.equal(payload.cylinder_id, cylinder.cylinder_id);
});

test('updates preserve original creation metadata', () => {
  const createdAt = { seconds: 123 };
  const payload = buildCylinderPayload(cylinder, hospital, 'verified-user', {
    createdAt,
    createdByUid: 'original-user',
  });

  assert.equal(payload.createdAt, createdAt);
  assert.equal(payload.createdByUid, 'original-user');
  assert.equal(payload.updatedByUid, 'verified-user');
});

test('rejects invalid movement-history entries and oversized history', () => {
  assert.throws(
    () => buildCylinderPayload({ ...cylinder, movement_history: [null] }, hospital, 'uid'),
    /invalid entry/
  );
  assert.throws(
    () =>
      buildCylinderPayload(
        { ...cylinder, movement_history: Array.from({ length: 501 }, () => ({})) },
        hospital,
        'uid'
      ),
    /exceeds the allowed size/
  );
});
