#!/usr/bin/env node
// Dump authoritative solver / opening artifacts for the evidence run.
// Usage: node tools/plan_dump.mjs [evidenceDir]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { local } from '../src/dial.mjs';
import { advance, start } from '../src/journal.mjs';
import { pack } from '../src/archive.mjs';
import { NORMAL_CAPS, TIGHT_CAPS, openingLog, solveOrders } from '../src/plan.mjs';
import { SEATS, measure } from '../src/catcher.mjs';
import { restorePath } from '../src/journal.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(here, '..');
const out = resolve(process.argv[2] || resolve(workspace, 'evidence'));
for (const sub of ['orders', 'csv', 'png', 'catcher/fraud', 'screenshots', 'logs']) {
  mkdirSync(resolve(out, sub), { recursive: true });
}
const write = (rel, value) => writeFileSync(resolve(out, rel), JSON.stringify(value, null, 2) + '\n');

const normal = solveOrders(NORMAL_CAPS);
const tight = solveOrders(TIGHT_CAPS);
write('orders/plan-normal.json', normal);
write('orders/plan-tight.json', tight);
write('orders/opening-original.json', pack(openingLog()));

// The two cards share the exact original contour mark; their real first empty
// beats already separate world position/velocity and dial position/velocity.
function firstBeat(card) {
  const log = advance(start(card), 'wait');
  return {
    card,
    startContour: { p: [1, 0], rim: 4, oldMark: { radius: 4, position: [1, 0], turn: 0 } },
    tick: log.t,
    world: { p: [...log.p], v: [...log.v] },
    dial: { q: local(log).position, u: local(log).velocity },
    firstStroke: log.strokes[0],
  };
}
write('orders/first-beat-comparison.json', {
  sharedStartingContour: { cardA: 'glide', cardB: 'slip', position: [1, 0], rim: 4, oldExport: 'dial-old.png via oldMark()' },
  glide: firstBeat('glide'),
  slip: firstBeat('slip'),
});

// Authoritative three-seat readings for the same short piece and for the
// frugal piece exiting at the same dial contact q=(1,-2).
const short = restorePath('glide', ['wait', 'north', 'north', 'south']);
const frugal = restorePath('glide', ['wait', 'north', 'wait', 'wait', 'north']);
function seatMatrix(log, label) {
  return Object.values(SEATS).map(spec => {
    const rx = measure(log, spec.id, 0);
    const ry = measure(log, spec.id, 1);
    return {
      piece: label,
      seat: { id: spec.id, label: spec.label, omega: spec.omega, blockedAxis: spec.blockedAxis },
      exit: { tick: log.t, p: [...log.p], v: [...log.v], q: [...rx.q], u: [...rx.u] },
      x: rx.relative,
      y: ry.relative,
    };
  });
}
write('catcher/three-seat-authoritative.json', {
  limit: 1.25,
  formula: 'relative = u - omega*(-q_y, q_x), u = R(-t)v',
  short: seatMatrix(short, 'short wait,N,N,S'),
  frugal: seatMatrix(frugal, 'frugal wait,N,wait,wait,N'),
});

console.log(JSON.stringify({
  out,
  normalPlans: normal.feasible.length,
  pareto: normal.frontier.map(p => [p.beats, p.pushes, p.commands.join(',')]),
  tightHasSolution: tight.hasSolution,
}, null, 2));
