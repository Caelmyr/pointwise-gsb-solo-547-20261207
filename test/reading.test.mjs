import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restorePath } from '../src/journal.mjs';
import { measure } from '../src/catcher.mjs';
import { mark } from '../src/archive.mjs';
import {
  createFirstReadOrder,
  evaluateSecondRead,
  makeReadingReceipt,
  verifyReadingDocument,
  verifyReadingOrder,
  verifyReadingReceipt,
} from '../src/reading.mjs';

const short = () => restorePath('glide', ['wait', 'north', 'north', 'south']);
const frugal = () => restorePath('glide', ['wait', 'north', 'wait', 'wait', 'north']);

test('reading / same short piece at one exit gives the three seat readings', () => {
  const log = short();
  assert.deepEqual(log.strokes.at(-1).q, [1, -2]);
  assert.deepEqual([0, 1].map(a => measure(log, 'fixed', a).relative), [-1, -1]);
  assert.deepEqual([0, 1].map(a => measure(log, 'rotor', a).relative), [-2, -1.5]);
  assert.equal(measure(log, 'covered', 0).relative, -1);
  assert.equal(measure(log, 'covered', 1).relative, null);
});

test('reading / the frugal piece exits at the same q but the rotating seat reads differently', () => {
  const log = frugal();
  assert.deepEqual(log.strokes.at(-1).q, [1, -2]);
  assert.deepEqual(log.strokes.at(-1).u, [1, 0]);
  assert.deepEqual([0, 1].map(a => measure(log, 'rotor', a).relative), [0, -0.5]);
  const shortRotor = [0, 1].map(a => measure(short(), 'rotor', a).relative);
  assert.notDeepEqual([0, -0.5], shortRotor);
});

test('reading / fixed-seat X first order verifies and the real Y completes an accepted handoff', () => {
  const log = short();
  const x = measure(log, 'fixed', 0);
  const order = createFirstReadOrder({ log, siteId: 'fixed', reading: x, createdAt: '2026-12-06T00:00:00Z' });
  assert.equal(order.schema, 'Inertia Dial/ReadingOrder/1');
  assert.equal(verifyReadingOrder(order).ok, true);
  const y = measure(log, 'fixed', 1);
  const result = evaluateSecondRead(order, y);
  assert.equal(result.ok, true);
  assert.equal(result.pending, false);
  assert.equal(result.x, -1);
  assert.equal(result.y, -1);
  assert.equal(result.verdict.accepted, true);
  const receipt = makeReadingReceipt(order, '2026-12-06T00:01:00Z');
  assert.equal(receipt.verdict, 'accept');
  assert.equal(verifyReadingReceipt(receipt).ok, true);
  assert.equal(verifyReadingDocument(receipt).ok, true);
});

test('reading / rotor short fails the 1.25 gate on both components', () => {
  const log = short();
  const order = createFirstReadOrder({ log, siteId: 'rotor', reading: measure(log, 'rotor', 0) });
  const result = evaluateSecondRead(order, measure(log, 'rotor', 1));
  assert.equal(result.verdict.accepted, false);
  assert.match(result.verdict.reason, /不能接收/);
  assert.throws(() => makeReadingReceipt(order), /不能接收|未达到接收条件/);
});

test('reading / covered Y stays pending and cannot be signed', () => {
  const log = short();
  const order = createFirstReadOrder({ log, siteId: 'covered', reading: measure(log, 'covered', 0) });
  assert.equal(verifyReadingOrder(order).ok, true); // the real X first read is valid
  const y = measure(log, 'covered', 1);
  assert.equal(y.relative, null);
  const result = evaluateSecondRead(order, y);
  assert.equal(result.ok, true);
  assert.equal(result.pending, true);
  assert.match(result.reasons[0], /待补/);
  assert.throws(() => makeReadingReceipt(order), /罩读 Y 仍为未知/);
});

test('reading / seat swap while reusing the issued first read is rejected even with a recomputed mark', () => {
  const log = short();
  const order = createFirstReadOrder({ log, siteId: 'fixed', reading: measure(log, 'fixed', 0) });
  const { mark: _oldMark, ...tampered } = order;
  tampered.seat = { id: 'rotor', label: '实转夹座', omega: 0.5, blockedAxis: null };
  tampered.mark = mark(tampered); // attacker recomputes the self-mark; physics still binds
  const checked = verifyReadingOrder(tampered);
  assert.equal(checked.ok, false);
  assert.match(checked.reasons.join(' '), /换座|重算不符/);
});

test('reading / editing one component is rejected by source-track recomputation', () => {
  const log = short();
  const order = createFirstReadOrder({ log, siteId: 'fixed', reading: measure(log, 'fixed', 0) });
  const { mark: _oldMark, ...tampered } = order;
  tampered.firstRead = { ...tampered.firstRead, value: -0.25 }; // looks inside the threshold
  tampered.mark = mark(tampered);
  const checked = verifyReadingOrder(tampered);
  assert.equal(checked.ok, false);
  assert.match(checked.reasons.join(' '), /改一分量|重算不符/);
});

test('reading / a substituted numeric Y for the hooded cover is rejected', () => {
  const log = short();
  const order = createFirstReadOrder({ log, siteId: 'covered', reading: measure(log, 'covered', 0) });
  // Attacker appends a fabricated Y supplement and re-seals the document.
  const { mark: _oldMark, ...tampered } = order;
  tampered.secondRead = { axis: 1, value: -1, q: [1, -2], u: [-1, -1], omega: 0 };
  tampered.mark = mark(tampered);
  const checked = verifyReadingOrder(tampered);
  assert.equal(checked.ok, false);
  assert.match(checked.reasons.join(' '), /罩住的 Y|补读/);

  // A fake completed receipt for the covered seat is likewise rejected.
  const fakeReceipt = {
    schema: 'Inertia Dial/ReadingReceipt/1',
    kind: 'reading-receipt',
    orderMark: order.mark,
    seat: order.seat,
    order,
    reads: { x: order.firstRead, y: { axis: 1, value: -1, q: [1, -2], u: [-1, -1], omega: 0 } },
    limit: 1.25,
    verdict: 'accept',
  };
  fakeReceipt.mark = mark(fakeReceipt);
  assert.equal(verifyReadingReceipt(fakeReceipt).ok, false);
});

test('reading / a second read on a switched seat refuses the handoff', () => {
  const log = short();
  const order = createFirstReadOrder({ log, siteId: 'fixed', reading: measure(log, 'fixed', 0) });
  const switchedY = measure(log, 'rotor', 1);
  const result = evaluateSecondRead(order, switchedY);
  assert.equal(result.ok, false);
  assert.match(result.reasons.join(' '), /不一致/);
});

test('reading / unknown documents and seats do not invent readings', () => {
  assert.equal(verifyReadingDocument({ schema: 'nope' }).ok, false);
  assert.throws(() => createFirstReadOrder({ log: short(), siteId: 'prototype', reading: null }), RangeError);
  assert.throws(() => measure(short(), 'fixed', 2), RangeError);
});
