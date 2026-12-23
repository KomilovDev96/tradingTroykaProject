// Run: npx tsx src/db/robotRules.test.ts
import assert from 'node:assert/strict';
import { cleanRobotName } from './robotRules';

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

console.log('robotRules: ok');
