// Run: npx tsx src/db/strategyActivation.test.ts
import assert from 'node:assert/strict';
import { selectRecipients, type RecipientCandidate } from './strategyActivation';

const accounts: RecipientCandidate[] = [
  { id: 'user-off', role: 'USER', analysisPaused: false },
  { id: 'user-on', role: 'USER', analysisPaused: false },
  { id: 'user-on-paused', role: 'USER', analysisPaused: true },
  { id: 'admin-on', role: 'SUPERADMIN', analysisPaused: false },
  { id: 'admin-off', role: 'SUPERADMIN', analysisPaused: false },
];
const enabled = new Set(['user-on', 'user-on-paused', 'admin-on']);

// Default OFF: nobody switched on -> nobody gets a position.
assert.deepEqual(selectRecipients(accounts, new Set(), false), []);
// Only enabled, not-paused accounts get it.
assert.deepEqual(selectRecipients(accounts, enabled, false), ['user-on', 'admin-on']);
// AI strategies: enabled super admins only, even if a plain user somehow has a row.
assert.deepEqual(selectRecipients(accounts, enabled, true), ['admin-on']);
console.log('strategyActivation: ok');
