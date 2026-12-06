# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Verified Identity Required**: Every authenticated operation requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **National Administrator Exclusivity**: Only `TheMorpen@gmail.com` (verified email) or UIDs present in `/admins/{uid}` are National Administrators (`isAdmin()`). National Administrators can read/write all hospitals, approve/revoke user profiles, and read/manage cylinders across every hospital.
3. **Hospital Isolation**: An approved hospital user (`users/{uid}.active == true` and `users/{uid}.role == 'hospital_user'`) can `get`, `list`, `create`, `update`, and `delete` ONLY documents in `/cylinders/{docId}` whose `hospitalId` strictly equals `users/{uid}.hospitalId`, and whose referenced `/hospitals/{hospitalId}` exists and has `active == true`.
4. **No Self-Assigned Roles or Hospitals**: Non-admin users can NEVER create, update, or delete `/users/{userId}`, `/admins/{userId}`, or `/hospitals/{hospitalId}`. They may only submit `/access_requests/{request.auth.uid}` with `status == 'pending'`.
5. **PII Isolation**: `/users/{userId}` and `/access_requests/{userId}` (which contain `email` and `displayName`) can only be read (`get`) by the owning user (`request.auth.uid == userId`) or a National Admin (`isAdmin()`), and can only be listed (`list`) by `isAdmin()`.
6. **Immutable Ownership & Server Timestamps**: `createdAt`, `createdByUid` / `createdBy`, `uid`, `email`, and `hospitalId` on cylinders cannot be changed on update; `createdAt` and `updatedAt` must equal `request.time`.
7. **Strict Schema & Path Guarding**: Every single-document operation validates `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, `<= 128`), enforces exact allowed/required keys (`hasAll` + `hasOnly`), checks string/list sizes, and guards `movement_history` (`list`, `size() <= 500`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/List**: Anonymous request to `list /cylinders` or `get /hospitals/angau` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoofing**: Token with `email: "TheMorpen@gmail.com"` and `email_verified: false` attempting `list /cylinders` -> `PERMISSION_DENIED`.
3. **Cross-Hospital Read/List**: Approved user at `hospital-a` querying `/cylinders` without `where('hospitalId', '==', 'hospital-a')` or reading `hospital-b__MOR-001` -> `PERMISSION_DENIED`.
4. **Cross-Hospital Write Injection**: Approved user at `hospital-a` creating a cylinder with `hospitalId: "hospital-b"` -> `PERMISSION_DENIED`.
5. **Self-Assigned Role Escalation**: Non-admin user creating `/users/{myUid}` with `{ role: "national_admin", active: true, hospitalId: "ALL" }` -> `PERMISSION_DENIED`.
6. **Access Request Self-Approval**: Non-admin user creating or updating `/access_requests/{myUid}` with `status: "approved"` -> `PERMISSION_DENIED`.
7. **Shadow / Ghost Field Injection**: Approved user creating a cylinder with an extra `"isAdminOverride": true` field -> `PERMISSION_DENIED` (`hasOnly` rejects).
8. **Path Poisoning (Oversized / Invalid Doc ID)**: Creating `/cylinders/bad..id/../../x` or 300-char ID -> `PERMISSION_DENIED` (`isValidId` rejects).
9. **Client Timestamp Forgery**: Creating a cylinder with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
10. **PII Directory Scraping**: Approved hospital user calling `list /users` or `get /users/{otherUid}` -> `PERMISSION_DENIED`.
11. **Orphan / Suspended Hospital Write**: User creating a cylinder for non-existent `hospitalId: "ghost-hospital"` or deactivated hospital (`active: false`) -> `PERMISSION_DENIED`.
12. **Unbounded Array / Payload Exhaustion**: Creating a cylinder with `notes` > 1000 chars or `movement_history` > 500 entries or non-map element at index 0 -> `PERMISSION_DENIED`.
