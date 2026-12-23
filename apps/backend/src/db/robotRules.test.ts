// Run: npx tsx src/db/robotRules.test.ts
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cleanRobotName, ROBOT_MAX_BYTES, seedAction } from './robotRules';

assert.equal(cleanRobotName('BrokerKillers_FiboQM.mq5'), 'BrokerKillers_FiboQM.mq5');
assert.equal(cleanRobotName('Тройка робот.EX5'), 'Тройка робот.EX5');
assert.equal(cleanRobotName('..\\..\\etc/robot.zip'), 'robot.zip');
assert.equal(cleanRobotName('a"b\r\n.mq4'), 'ab.mq4');
assert.equal(cleanRobotName('robot.exe'), null);
assert.equal(cleanRobotName('robot.mq5.exe'), null);
assert.equal(cleanRobotName('.mq5'), null);
assert.equal(cleanRobotName('robot'), null);
assert.equal(cleanRobotName(`${'a'.repeat(120)}.mq5`), null);
assert.equal(cleanRobotName(undefined), null);

// Bundled robots: what a server start does with each.
assert.equal(seedAction(null, null, 'v1'), 'upload'); // a new strategy
assert.equal(seedAction(null, 'v1', 'v2'), 'skip'); // the super admin removed it: it stays removed
assert.equal(seedAction('v1', 'v1', 'v1'), 'skip');
assert.equal(seedAction('v1', 'v1', 'v2'), 'upload'); // a newer build replaces its own earlier one
assert.equal(seedAction('own', 'v1', 'v2'), 'skip'); // the super admin's own file stays
assert.equal(seedAction('own', null, 'v1'), 'skip');
assert.equal(seedAction('v1', null, 'v1'), 'remember');

// Every bundled archive exists and fits the upload limit.
const bundle = fileURLToPath(new URL('../../robots/', import.meta.url));
const manifest = JSON.parse(readFileSync(`${bundle}manifest.json`, 'utf8')) as Record<string, string>;
assert.equal(Object.keys(manifest).length, 16);
for (const name of Object.values(manifest)) {
  assert.equal(cleanRobotName(name), name);
  assert.ok(existsSync(bundle + name) && statSync(bundle + name).size <= ROBOT_MAX_BYTES, name);
}

console.log('robotRules: ok');
