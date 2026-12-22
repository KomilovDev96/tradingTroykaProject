import assert from 'node:assert/strict';
import { computePublicResults, type ResultRow } from './publicResults';

const row = (over: Partial<ResultRow>): ResultRow => ({ signalId: 'a', strategy: 'TROYKA', result: 'PROFIT', pnlPoints: 5, openedAt: 100, fromChannel: false, ...over });

// One signal copied to many accounts is counted once.
assert.deepEqual(computePublicResults([row({}), row({}), row({})]), [{ strategy: 'TROYKA', trades: 1, wins: 1, losses: 0, net: 5, since: 100 }]);

// A user's own manual close is not the strategy's result; the channel's copy wins over the others.
assert.deepEqual(computePublicResults([row({ result: 'MANUAL_CLOSE', pnlPoints: 1 })]), []);
assert.equal(computePublicResults([row({}), row({ fromChannel: true, result: 'MANUAL_CLOSE', pnlPoints: -2 })])[0].net, -2);

// Wins and losses go by the points, not by the label (a moved stop can close in profit).
const mixed = computePublicResults([row({ result: 'STOP_LOSS', pnlPoints: 3 }), row({ signalId: 'b', pnlPoints: -4, openedAt: 50 })])[0];
assert.deepEqual([mixed.trades, mixed.wins, mixed.losses, mixed.net, mixed.since], [2, 1, 1, -1, 50]);

console.log('publicResults: ok');
