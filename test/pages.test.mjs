import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('..', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');

test('pages / ordinary page keeps the original controls and adds the order panel', async () => {
  const html = await read('index.html');
  for (const id of ['dial', 'old', 'png', 'card', 'load', 't', 'world', 'local', 'v',
    'csv', 'save', 'open', 'journal', 'site', 'axis', 'read', 'value',
    'wo-tier', 'wo-solve', 'wo-issue', 'wo-opening', 'wo-plans', 'wo-reason',
    'wo-run-fastest', 'wo-run-frugal', 'wo-handoff-fastest', 'wo-handoff-frugal',
    'reads-all', 'save-x-order', 'catcher-matrix', 'wo-catcher-handoff']) {
    assert.ok(html.includes(`id="${id}"`), `index.html missing #${id}`);
  }
  assert.ok(html.includes('src="src/ui.mjs"'));
  assert.ok(html.includes('handoff.html?route=fastest'));
  assert.ok(html.includes('handoff.html?route=frugal'));
  assert.ok(html.includes('href="catcher.html"'));
});

test('pages / 390px handoff page loads the original archive and drives real controls', async () => {
  const html = await read('handoff.html');
  for (const id of ['ho-open', 'dial', 'ho-route', 'ho-verify', 't', 'world', 'local', 'v',
    'journal', 'ho-expect-text', 'ho-csv', 'ho-save', 'ho-sign', 'ho-sign-status']) {
    assert.ok(html.includes(`id="${id}"`), `handoff.html missing #${id}`);
  }
  assert.ok(html.includes('src="src/handoff-ui.mjs"'));
  assert.match(html, /width=device-width/);
  assert.match(html, /narrow-shell/);
  for (const command of ['north', 'west', 'wait', 'east', 'south']) {
    assert.ok(html.includes(`data-command="${command}"`));
  }
});

test('pages / catcher handoff page performs the X->Y reading protocol', async () => {
  const html = await read('catcher.html');
  for (const id of ['ch-open', 'ch-verify', 'ch-bind', 'ch-site', 'ch-axis', 'ch-read',
    'ch-value', 'ch-judge', 'ch-sign', 'ch-verdict', 'ch-status']) {
    assert.ok(html.includes(`id="${id}"`), `catcher.html missing #${id}`);
  }
  assert.ok(html.includes('src="src/catcher-page.mjs"'));
  assert.ok(html.includes('covered'));
});

test('pages / new modules are syntax-valid ESM and importable', async () => {
  await import('../src/plan.mjs');
  await import('../src/reading.mjs');
  await import('../src/handoff-record.mjs');
  await import('../src/panel-orders.mjs');
});
