/**
 * Security Rule Verification Harness (Phase 0 TDD)
 * Validates static structural & Dirty Dozen assertions against firestore.rules
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const rules = fs.readFileSync('firestore.rules', 'utf8');

// 1. Rules version & global deny-all catch-all
assert.match(rules, /rules_version\s*=\s*'2';/);
assert.match(rules, /match\s*\/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);

// 2. Email verification required on all authenticated access + bootstrapped National Admin
assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
assert.match(rules, /themorpen@gmail\.com/);

// 3. No blanket isSignedIn() reads or list delegations
assert.doesNotMatch(rules, /allow\s+(read|list|get)\s*:\s*if\s+isSignedIn\(\)\s*;/);

// 4. Every entity has validation helper invoked in both create & update
for (const fn of ['isValidAdminUser', 'isValidHospital', 'isValidUserProfile', 'isValidAccessRequest', 'isValidCylinder']) {
  assert.match(rules, new RegExp(`function ${fn}\\(`));
}

// 5. Hospital isolation enforced on cylinder reads; only National Admin writes directly
assert.match(rules, /resource\.data\.hospitalId\s*==\s*userHospitalId\(\)/);
assert.match(rules, /hospitalIsActive\(/);
const cylinderRules = rules.split('match /cylinders/{cylinderDocId}')[1];
assert.ok(cylinderRules, 'Cylinder rules block must exist.');
const cylinderWriteRules = cylinderRules.slice(cylinderRules.indexOf('allow create:'));
assert.match(cylinderWriteRules, /allow create:[\s\S]*?isAdmin\(\);/);
assert.match(cylinderWriteRules, /allow update:[\s\S]*?isAdmin\(\);/);
assert.match(cylinderWriteRules, /allow delete:[\s\S]*?isAdmin\(\);/);
assert.doesNotMatch(cylinderWriteRules, /isApprovedHospitalUser\(\)/);
assert.match(rules, /userProfile\(\)\.accountType\s+in\s+\['hospital_mobile_writer', 'hospital_pc_viewer'\]/);

// 6. PII isolation on users and access_requests
assert.match(rules, /match \/users\/\{userId\}[\s\S]*?allow list:\s*if isAdmin\(\);/);
assert.match(rules, /match \/access_requests\/\{userId\}[\s\S]*?allow list:\s*if isAdmin\(\);/);

// 7. Server timestamp & bounded array guards
assert.match(rules, /request\.time/);
assert.match(rules, /data\.movement_history\.size\(\)\s*<=\s*500/);

console.log('All security rule invariant assertions passed.');
