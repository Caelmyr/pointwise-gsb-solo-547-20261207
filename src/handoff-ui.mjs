import { csv, pack, restore } from './archive.mjs';
import { local } from './dial.mjs';
import { advance, start } from './journal.mjs';
import { atLatch, available } from './orders.mjs';
import { NORMAL_CAPS, fullSequence, solveOrders } from './plan.mjs';
import { buildWorkOrderReceipt } from './handoff-record.mjs';
import { paint } from './view.mjs';

const el = id => document.getElementById(id);
const text = (tag, value) => Object.assign(document.createElement(tag), { textContent: value });
const pair = v => `(${v.join(', ')})`;
const params = new URLSearchParams(location.search);
const routeId = params.get('route');

const solved = solveOrders(NORMAL_CAPS);
const plan = routeId === 'fastest' ? solved.fastest : routeId === 'frugal' ? solved.frugal : null;
const routeName = routeId === 'fastest' ? '最快' : routeId === 'frugal' ? '最省推' : '未知名';

let log = start('glide');
let rawRecord = null;
const buttons = [...document.querySelectorAll('button[data-command]')];

function download(name, source, type) {
  const anchor = document.createElement('a');
  anchor.href = type ? URL.createObjectURL(new Blob([source], { type })) : source;
  anchor.download = name;
  anchor.click();
  if (type) setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

const COMMAND_LABELS_EN = { north: 'North', east: 'East', south: 'South', west: 'West', wait: 'Drift' };

function expectedRemaining() {
  if (!plan || !rawRecord) return [];
  const expected = fullSequence(plan);
  return expected.slice(log.strokes.length);
}

function renderExpect() {
  if (!plan) {
    el('ho-expect-text').textContent = `URL 路线参数无效（route=${String(routeId)}）。本页只受理普通档的 fastest / frugal 两条已解办法，签收将被拒绝。`;
    return;
  }
  const head = `${routeName}办法：${plan.sequence}（追加 ${plan.beats} 拍 / ${plan.pushes} 推）。`;
  if (!rawRecord) {
    el('ho-expect-text').textContent = `${head} 请先加载第一追加推原件；加载后这里列出检查点之后仍需真实点击的指令。`;
    return;
  }
  const remaining = expectedRemaining();
  const checkpointCommands = log.strokes.map(r => r.command);
  const recordCommands = rawRecord.strokes.map(r => r.command);
  const checkpointOk = JSON.stringify(checkpointCommands.slice(0, recordCommands.length)) === JSON.stringify(recordCommands);
  let text = `${head} 原件检查点 ${rawRecord.strokes.length} 拍${checkpointOk ? '与工单前缀相符' : '与工单前缀不符'}；`;
  if (remaining.length) {
    const clicks = remaining.map(c => COMMAND_LABELS_EN[c] ?? c).join(' → ');
    text += `检查点后请用实控依次点击：${clicks}。`;
  } else {
    text += '指令已全部点完，可核对首次到盘并签收。';
  }
  el('ho-expect-text').textContent = text;
}

function render() {
  const motion = local(log);
  paint(el('dial'), log.p, log.t, [[1, 0], ...log.strokes.map(row => row.p)]);
  el('t').textContent = String(log.t);
  el('world').textContent = pair(log.p);
  el('local').textContent = pair(motion.position);
  el('v').textContent = pair(log.v);
  el('latch').textContent = atLatch(log) ? 'Puck is at the dial latch (1, −2).' : 'Target latch (1, −2) in dial coordinates.';
  const offered = available(log);
  for (const button of buttons) button.disabled = !offered.includes(button.dataset.command);
  el('journal').replaceChildren(...log.strokes.map(row => {
    const tr = document.createElement('tr');
    tr.append(...[row.t, row.command, pair(row.impulse), pair(row.p), pair(row.q)].map(value => text('td', value)));
    return tr;
  }));
  renderExpect();
  window.__handoff = { get log() { return log; }, get record() { return rawRecord; }, routeId };
}

el('ho-route').textContent = plan
  ? `390px 交接页 · 路线「${routeName}」（?route=${routeId}）· 普通档上限 5 拍 / 5 推`
  : `390px 交接页 · 无效路线参数 route=${String(routeId)}`;
el('ho-route').className = `ho-route ${plan ? 'ok' : 'bad'}`;

for (const button of buttons) button.onclick = () => {
  try {
    log = advance(log, button.dataset.command);
    el('status').textContent = `Moved to tick ${log.t}.`;
    el('ho-sign-status').textContent = '';
    render();
  } catch (error) {
    el('status').textContent = error.message;
  }
};

el('ho-open').onchange = async event => {
  try {
    const file = event.target.files[0];
    const record = JSON.parse(await file.text());
    const restored = restore(record); // verifies mark, replay vectors and card
    rawRecord = record;
    log = restored;
    el('ho-verify').textContent =
      `原件校验通过：schema=${record.schema}，mark=${record.mark}，源卡=${log.card}，${log.t} 个真实节拍；已从检查点恢复世界/盘轴状态。`;
    el('ho-verify').className = 'ho-verify ok';
    el('status').textContent = `Loaded checkpoint ${log.t} recorded ticks.`;
    el('ho-sign-status').textContent = '';
    render();
  } catch (error) {
    rawRecord = null;
    el('ho-verify').textContent = `原件被拒绝：${error.message}`;
    el('ho-verify').className = 'ho-verify bad';
  }
  event.target.value = '';
};

el('ho-csv').onclick = () => download('handoff-motion.csv', csv(log), 'text/csv');
el('ho-save').onclick = () => download('handoff-record.json', JSON.stringify(pack(log), null, 2), 'application/json');

el('ho-sign').onclick = () => {
  try {
    if (!rawRecord) throw new Error('尚未加载第一追加推原件，不能签收。');
    const receipt = buildWorkOrderReceipt({ routeId, record: rawRecord, log });
    download(`signoff-${routeId}.json`, JSON.stringify(receipt, null, 2), 'application/json');
    el('ho-sign-status').textContent =
      `已签收并导出回执 signoff-${routeId}.json：追加 ${receipt.continuation.appendedBeats} 拍 / 真实非空推 ${receipt.continuation.realPushes}，` +
      `首次真到 (1, −2) 在 tick ${receipt.continuation.firstArrivalTick}，检查点 mark=${receipt.checkpoint.mark}。`;
  } catch (error) {
    el('ho-sign-status').textContent = `签收被拒：${error.message}`;
  }
};

render();
