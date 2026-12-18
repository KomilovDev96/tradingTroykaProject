import assert from 'node:assert/strict';
import { DIAGRAMS, DIAGRAM_LABELS } from './entryDiagrams';
import { ENTRY_STEPS } from './entrySteps';
import { schemePng } from './entryScheme';

// Every strategy with written steps has a drawing, and every label of every drawing exists in both languages.
for (const strategy of Object.keys(ENTRY_STEPS)) assert.ok(DIAGRAMS[strategy], `no drawing for ${strategy}`);
for (const [strategy, d] of Object.entries(DIAGRAMS)) {
  const keys = [...d.levels.map((l) => l.label), ...(d.lines ?? []).map((l) => l.label), ...(d.notes ?? []).map((n) => n.text), 'how.d.signal'];
  for (const lang of ['uz', 'ru'] as const) for (const key of keys) assert.ok(DIAGRAM_LABELS[lang][key], `${strategy} ${lang} ${key}`);
}
// A PNG for both directions, nothing for an unknown strategy.
for (const direction of ['BUY', 'SELL'] as const) assert.equal(schemePng({ symbol: 'XAUUSD', strategy: 'SR_ZONE', direction }, 'ru')?.subarray(1, 4).toString(), 'PNG');
assert.equal(schemePng({ symbol: 'XAUUSD', strategy: 'NOPE', direction: 'BUY' }, 'uz'), null);
console.log('entry scheme ok');
