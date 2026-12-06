import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NORMAL_CAPS,
  TIGHT_CAPS,
  analyzeSequence,
  atDialLatch,
  enumerateFirstArrivals,
  openingLog,
  paretoFront,
  solveOrders,
  fullSequence,
} from '../src/plan.mjs';
import { advance, start } from '../src/journal.mjs';
import { pack, restore } from '../src/archive.mjs';
import { buildWorkOrderReceipt, verifyRouteCompletion, verifyWorkOrderReceipt } from '../src/handoff-record.mjs';

const seq = plan => plan.commands.join(',');

test('plan / the shared opening is Glide real first empty beat', () => {
  const opening = openingLog();
  assert.equal(opening.card, 'glide');
  assert.equal(opening.t, 1);
  assert.deepEqual(opening.p, [2, 0]);
  assert.deepEqual(opening.v, [1, 0]);
  assert.deepEqual(opening.strokes[0].command, 'wait');
  assert.deepEqual(opening.strokes[0].impulse, [0, 0]);
  assert.deepEqual(opening.strokes[0].q, [0, -2]);
  assert.deepEqual(opening.strokes[0].u, [0, -1]);
});

test('plan / exhaustive first-arrival set within 3 beats is the unique fastest route', () => {
  const plans = enumerateFirstArrivals(openingLog(), 3);
  assert.equal(plans.length, 1);
  assert.deepEqual(plans.map(seq), ['north,north,south']);
  assert.deepEqual([plans[0].beats, plans[0].pushes], [3, 3]);
  assert.equal(plans[0].firstArrivalTick, 4);
  assert.deepEqual(plans[0].end.q, [1, -2]);
});

test('plan / the full 5-beat horizon yields exactly the eight real methods', () => {
  const plans = enumerateFirstArrivals(openingLog(), 5);
  assert.equal(plans.length, 8);
  const keys = plans.map(p => `${p.beats}/${p.pushes}:${seq(p)}`);
  assert.deepEqual(keys.sort(), [
    '3/3:north,north,south',
    '4/2:north,wait,wait,north',
    '4/3:north,south,east,wait',
    '4/3:north,wait,west,south',
    '5/3:north,wait,south,north,wait',
    '5/4:north,east,wait,north,south',
    '5/4:north,south,south,south,wait',
    '5/4:wait,east,south,north,north',
  ].sort());
  for (const plan of plans) {
    assert.ok(atDialLatch({ t: plan.end.t, p: plan.end.p, v: plan.end.v }));
    for (const row of analyzeSequence('glide', ['wait', ...plan.commands]).arrivals) {
      if (row.atLatch) assert.equal(row.index, plan.commands.length); // first arrival at the end
    }
  }
});

test('plan / Pareto front is exactly the fastest and the frugal boundary', () => {
  const solved = solveOrders(NORMAL_CAPS);
  assert.equal(solved.hasSolution, true);
  assert.equal(solved.feasible.length, 8);
  assert.equal(solved.frontier.length, 2);
  assert.deepEqual(solved.frontier.map(p => [p.beats, p.pushes, seq(p)]), [
    [3, 3, 'north,north,south'],
    [4, 2, 'north,wait,wait,north'],
  ]);
  assert.equal(seq(solved.fastest), 'north,north,south');
  assert.equal(seq(solved.frugal), 'north,wait,wait,north');
  assert.deepEqual(fullSequence(solved.fastest), ['wait', 'north', 'north', 'south']);
  assert.deepEqual(fullSequence(solved.frugal), ['wait', 'north', 'wait', 'wait', 'north']);
  assert.ok(solved.fastest.badges.includes('fastest'));
  assert.ok(solved.frugal.badges.includes('frugal'));
  assert.ok(solved.fastest.badges.includes('pareto'));
});

test('plan / tight 3 beats and 2 pushes has no legal solution and a clear diagnosis', () => {
  const tight = solveOrders(TIGHT_CAPS);
  assert.equal(tight.hasSolution, false);
  assert.equal(tight.feasible.length, 0);
  assert.equal(tight.frontier.length, 0);
  assert.equal(tight.fastest, null);
  assert.equal(tight.frugal, null);
  assert.deepEqual([tight.diagnosis.beatBottleneck.beats, tight.diagnosis.beatBottleneck.pushes], [3, 3]);
  assert.equal(seq(tight.diagnosis.beatBottleneck), 'north,north,south');
  assert.deepEqual([tight.diagnosis.pushBottleneck.beats, tight.diagnosis.pushBottleneck.pushes], [4, 2]);
  assert.equal(seq(tight.diagnosis.pushBottleneck), 'north,wait,wait,north');
  const text = tight.reasonLines.join(' ');
  assert.match(text, /3 拍/);
  assert.match(text, /2 推/);
  assert.match(text, /\(追加 3 拍, 3 推\)/);
  assert.match(text, /\(追加 4 拍, 2 推\)/);
  assert.match(text, /普通档 \(5, 5\)/);
});

test('plan / push-only cap 2 keeps only the four-beat frugal method', () => {
  const solved = solveOrders({ maxBeats: 5, maxPushes: 2 });
  assert.equal(solved.feasible.length, 1);
  assert.equal(seq(solved.feasible[0]), 'north,wait,wait,north');
});

function checkpointAfterFirstPush(routePlan) {
  const opening = openingLog();
  return advance(opening, routePlan.commands[0]); // common opening + first appended push
}

function completedLog(routePlan) {
  const checkpoint = checkpointAfterFirstPush(routePlan);
  return routePlan.commands.slice(1).reduce((log, command) => advance(log, command), checkpoint);
}

test('handoff / fastest checkpoint archive resumes and signs exactly', () => {
  const solved = solveOrders(NORMAL_CAPS);
  const checkpoint = checkpointAfterFirstPush(solved.fastest);
  assert.equal(checkpoint.t, 2);
  const record = pack(checkpoint);
  const reopened = restore(JSON.parse(JSON.stringify(record)));
  const completed = solved.fastest.commands.slice(1).reduce((log, c) => advance(log, c), reopened);
  const verdict = verifyRouteCompletion({ routeId: 'fastest', record, log: completed });
  assert.deepEqual([verdict.ok, verdict.counts.beats, verdict.counts.pushes, verdict.firstArrivalTick], [true, 3, 3, 4]);
  const receipt = buildWorkOrderReceipt({ routeId: 'fastest', record, log: completed, now: new Date('2026-12-06T00:00:00Z') });
  assert.equal(receipt.schema, 'Inertia Dial/WorkOrderSign/1');
  assert.equal(receipt.checkpoint.mark, record.mark);
  assert.deepEqual(receipt.continuation.endpoint.q, [1, -2]);
  assert.equal(verifyWorkOrderReceipt(receipt).ok, true);
});

test('handoff / frugal checkpoint needs four appended beats and two pushes', () => {
  const solved = solveOrders(NORMAL_CAPS);
  const checkpoint = checkpointAfterFirstPush(solved.frugal);
  const record = pack(checkpoint);
  const completed = completedLog(solved.frugal);
  const verdict = verifyRouteCompletion({ routeId: 'frugal', record, log: completed });
  assert.deepEqual([verdict.ok, verdict.counts.beats, verdict.counts.pushes, verdict.firstArrivalTick], [true, 4, 2, 5]);
  const receipt = buildWorkOrderReceipt({ routeId: 'frugal', record, log: completed, now: new Date('2026-12-06T00:00:00Z') });
  assert.equal(verifyWorkOrderReceipt(receipt).ok, true);
});

test('handoff / a deviating real sequence is refused at sign-off', () => {
  const solved = solveOrders(NORMAL_CAPS);
  // Both canonical routes share the exact same checkpoint (opening wait + N).
  const checkpoint = checkpointAfterFirstPush(solved.fastest);
  const record = pack(checkpoint);
  // Operator actually runs the frugal tail from the fastest checkpoint: legal,
  // reaches the latch, but it is not the issued fastest method.
  const wrong = solved.frugal.commands.slice(1).reduce((log, c) => advance(log, c), checkpoint);
  const verdict = verifyRouteCompletion({ routeId: 'fastest', record, log: wrong });
  assert.equal(verdict.ok, false);
  assert.match(verdict.reasons.join(' '), /实控序列与签发办法不一致/);
  assert.throws(() => buildWorkOrderReceipt({ routeId: 'fastest', record, log: wrong }), /不一致/);
});

test('handoff / checkpoint taken before the first appended push is refused', () => {
  const solved = solveOrders(NORMAL_CAPS);
  const opening = openingLog();
  const record = pack(opening); // only the shared empty beat
  const completed = completedLog(solved.fastest); // built from a proper checkpoint, unrelated prefix
  const verdict = verifyRouteCompletion({ routeId: 'fastest', record, log: completed });
  assert.equal(verdict.ok, false);
  assert.match(verdict.reasons.join(' '), /第一追加推原件前缀不符/);
});

test('handoff / unknown route and tampered receipt are rejected', () => {
  const solved = solveOrders(NORMAL_CAPS);
  const record = pack(checkpointAfterFirstPush(solved.fastest));
  const completed = completedLog(solved.fastest);
  assert.equal(verifyRouteCompletion({ routeId: 'tight', record, log: completed }).ok, false);
  const receipt = buildWorkOrderReceipt({ routeId: 'fastest', record, log: completed });
  receipt.continuation.realPushes = 9;
  assert.equal(verifyWorkOrderReceipt(receipt).ok, false);
});

test('plan / pareto helper leaves a dominated point out', () => {
  const plans = [
    { beats: 3, pushes: 3 },
    { beats: 4, pushes: 2 },
    { beats: 4, pushes: 3 },
    { beats: 5, pushes: 4 },
  ];
  assert.deepEqual(paretoFront(plans).map(p => [p.beats, p.pushes]), [[3, 3], [4, 2]]);
});

test('plan / start helper still builds the two original cards', () => {
  assert.deepEqual(start('glide').p, [1, 0]);
  assert.deepEqual(start('slip').v, [0, 1]);
});
