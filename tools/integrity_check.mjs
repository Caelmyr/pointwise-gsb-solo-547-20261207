#!/usr/bin/env node
// Verify every genuine evidence document and mint semantic-tamper cases that
// the browser evidence run loads into the 390px catcher page.
// Usage: node tools/integrity_check.mjs [evidenceDir]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mark } from '../src/archive.mjs';
import { verifyReadingOrder, verifyReadingReceipt } from '../src/reading.mjs';
import { verifyWorkOrderReceipt, verifyRouteCompletion } from '../src/handoff-record.mjs';
import { restore } from '../src/archive.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const workspace = resolve(here, '..');
const out = resolve(process.argv[2] || resolve(workspace, 'evidence'));
const fraudDir = resolve(out, 'catcher/fraud');
mkdirSync(fraudDir, { recursive: true });

const readJson = rel => JSON.parse(readFileSync(resolve(out, rel), 'utf8'));
const results = { genuine: [], fraud: [], workOrders: [] };
const record = (bucket, name, ok, extra = {}) => {
  results[bucket].push({ name, ok, ...extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${bucket} / ${name}${extra.reasons ? ' :: ' + extra.reasons.join(' | ') : ''}`);
};

// ---- Genuine catcher documents ----
const fixedOrder = readJson('catcher/reading-x-fixed-short.json');
const fixedCheck = verifyReadingOrder(fixedOrder);
record('genuine', 'reading-x-fixed-short', fixedCheck.ok, { reasons: fixedCheck.reasons });

const coveredOrder = readJson('catcher/reading-x-covered-short.json');
const coveredCheck = verifyReadingOrder(coveredOrder);
record('genuine', 'reading-x-covered-short', coveredCheck.ok, { reasons: coveredCheck.reasons });

const fixedReceipt = readJson('catcher/signoff-fixed-short.json');
const receiptCheck = verifyReadingReceipt(fixedReceipt);
record('genuine', 'signoff-fixed-short receipt', receiptCheck.ok, { reasons: receiptCheck.reasons });

// ---- Genuine work-order receipts + checkpoint -> completed continuity ----
for (const route of ['fastest', 'frugal']) {
  const receipt = readJson(`orders/signoff-${route}.json`);
  const rc = verifyWorkOrderReceipt(receipt);
  record('workOrders', `signoff-${route} receipt`, rc.ok, { reasons: rc.reasons });

  const checkpoint = readJson(`orders/${route}-checkpoint.json`);
  const completedPack = readJson(`orders/${route}-completed.json`);
  const completedLog = restore(completedPack);
  const cont = verifyRouteCompletion({ routeId: route, record: checkpoint, log: completedLog });
  record('workOrders', `${route} checkpoint->completed continuity`, cont.ok, {
    reasons: cont.reasons,
    counts: cont.ok ? cont.counts : undefined,
  });
}

// ---- Tamper case 1: switch seat but reuse the issued first X read ----
{
  const { mark: _old, ...content } = fixedOrder;
  const tampered = {
    ...content,
    seat: { id: 'rotor', label: '实转夹座', omega: 0.5, blockedAxis: null },
  };
  tampered.mark = mark(tampered);
  writeFileSync(resolve(fraudDir, 'seat-swap.json'), JSON.stringify(tampered, null, 2));
  const checked = verifyReadingOrder(tampered);
  record('fraud', 'seat-swap-reuse-first-read', !checked.ok && /换座|重算不符/.test(checked.reasons.join(' ')), {
    expectedReject: true, reasons: checked.reasons,
  });
}

// ---- Tamper case 2: edit one component (value kept inside the threshold) ----
{
  const { mark: _old, ...content } = fixedOrder;
  const tampered = { ...content, firstRead: { ...content.firstRead, value: -0.25 } };
  tampered.mark = mark(tampered);
  writeFileSync(resolve(fraudDir, 'component-edit.json'), JSON.stringify(tampered, null, 2));
  const checked = verifyReadingOrder(tampered);
  record('fraud', 'component-edit', !checked.ok && /重算不符|分量/.test(checked.reasons.join(' ')), {
    expectedReject: true, reasons: checked.reasons,
  });
}

// ---- Tamper case 3: fabricate the hooded Y supplement on the covered seat ----
{
  const { mark: _old, ...content } = coveredOrder;
  const tampered = {
    ...content,
    secondRead: { axis: 1, value: -1, q: [1, -2], u: [-1, -1], omega: 0 },
  };
  tampered.mark = mark(tampered);
  writeFileSync(resolve(fraudDir, 'covered-supplement.json'), JSON.stringify(tampered, null, 2));
  const checked = verifyReadingOrder(tampered);
  record('fraud', 'covered-y-supplement', !checked.ok && /罩住的 Y|补读/.test(checked.reasons.join(' ')), {
    expectedReject: true, reasons: checked.reasons,
  });
}

const allOk =
  results.genuine.every(r => r.ok) &&
  results.workOrders.every(r => r.ok) &&
  results.fraud.every(r => r.ok);
writeFileSync(resolve(out, 'integrity.json'), JSON.stringify({ allOk, results }, null, 2) + '\n');
writeFileSync(resolve(fraudDir, 'integrity-results.json'), JSON.stringify(results.fraud, null, 2) + '\n');
console.log(`\nINTEGRITY ${allOk ? 'ALL_OK' : 'HAS_FAILURE'}`);
process.exit(allOk ? 0 : 1);
