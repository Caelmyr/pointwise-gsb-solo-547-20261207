import { restore } from './archive.mjs';
import { measure } from './catcher.mjs';
import {
  evaluateSecondRead,
  makeReadingReceipt,
  verifyReadingDocument,
} from './reading.mjs';

const el = id => document.getElementById(id);
const pair = v => `(${v.join(', ')})`;

let doc = null;
let order = null;
let log = null;
let lastRead = null;

function download(name, source, type) {
  const anchor = document.createElement('a');
  anchor.href = type ? URL.createObjectURL(new Blob([source], { type })) : source;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

function setVerdict(text, kind) {
  const box = el('ch-verdict');
  box.textContent = text;
  box.className = `ch-verdict ${kind}`;
}

function resetJudgment() {
  lastRead = null;
  el('ch-judge').disabled = true;
  el('ch-sign').disabled = true;
  setVerdict('完成真实 Y 读之后，点“判定”。', '');
  el('ch-value').value = '';
}

el('ch-read').disabled = true;
el('ch-judge').disabled = true;
el('ch-sign').disabled = true;

el('ch-open').onchange = async event => {
  try {
    const file = event.target.files[0];
    const loaded = JSON.parse(await file.text());
    const checked = verifyReadingDocument(loaded);
    doc = loaded;
    order = null;
    log = null;
    resetJudgment();
    const verifyBox = el('ch-verify');
    if (!checked.ok) {
      verifyBox.textContent = `原单校验拒绝：\n${checked.reasons.map(r => `· ${r}`).join('\n')}`;
      verifyBox.className = 'ho-verify bad';
      el('ch-bind').textContent = '';
      el('ch-read').disabled = true;
      el('ch-judge').disabled = true;
      el('ch-sign').disabled = true;
      el('ch-status').textContent = '首读与实夹座/出件/源轨不符，或罩读被违规补填：禁止继续与签收。';
      window.__catcher = { accepted: false, rejected: checked.reasons };
      return;
    }

    if (loaded.schema === 'Inertia Dial/ReadingReceipt/1') {
      order = loaded.order ?? null;
      log = restore(loaded.order.source);
      verifyBox.textContent = `已签回执校验通过：${loaded.seat.label}，判定 ${loaded.verdict}，mark=${loaded.mark}。`;
      verifyBox.className = 'ho-verify ok';
      el('ch-bind').textContent =
        `回执 X=${loaded.reads.x.value}，Y=${loaded.reads.y.value ?? '待补'}｜${loaded.judgment}`;
      setVerdict(loaded.judgment, loaded.verdict === 'accept' ? 'ok' : 'bad');
      el('ch-read').disabled = true;
      el('ch-judge').disabled = true;
      el('ch-sign').disabled = true;
      window.__catcher = { accepted: loaded.verdict === 'accept', receipt: loaded };
      return;
    }

    // First-read order: restore the source track and bind the seat/axis.
    order = loaded;
    log = checked.log ?? restore(order.source);
    el('ch-site').value = order.seat.id;
    el('ch-axis').value = '1';
    verifyBox.textContent =
      `首读原单校验通过：${order.seat.label}（ω=${order.seat.omega}${order.seat.blockedAxis === 1 ? '，Y 罩住' : ''}）；` +
      `源轨标记 ${order.source.mark}；首读 X=${order.firstRead.value}（q=${pair(order.firstRead.q)}，u=${pair(order.firstRead.u)}）。`;
    verifyBox.className = 'ho-verify ok';
    el('ch-bind').innerHTML =
      `<span>实夹座：<b>${order.seat.label}</b></span>` +
      `<span>出件源轨：<code>${order.source.mark}</code></span>` +
      `<span>首读 X：<b>${order.firstRead.value}</b></span>` +
      `<span>接收限：|X|,|Y| ≤ ${order.limit}</span>`;
    el('ch-read').disabled = false;
    el('ch-status').textContent = order.seat.blockedAxis === 1
      ? '该夹座罩住 Y：请实读 Y 验证“待补”，此单不能判定接收或签收。'
      : '请在下方用真实 Read 控件读取 Y，再判定。';
    setVerdict('等待第二页真实 Y 读。', '');
    window.__catcher = { accepted: false, order };
  } catch (error) {
    el('ch-verify').textContent = `文件无法读取：${error.message}`;
    el('ch-verify').className = 'ho-verify bad';
  }
  event.target.value = '';
};

el('ch-read').onclick = () => {
  if (!log) { el('ch-value').value = '请先加载 X 首读原单。'; return; }
  const site = el('ch-site').value;
  const axis = Number(el('ch-axis').value);
  const r = measure(log, site, axis);
  lastRead = r;
  el('ch-value').value = r.relative === null
    ? 'Covered · pending（罩读未知，保持待补）'
    : `Relative ${r.axis === 0 ? 'X' : 'Y'}: ${r.relative}  (q=${pair(r.q)}, u=${pair(r.u)}, ω=${r.omega})`;
  el('ch-sign').disabled = true;
  el('ch-judge').disabled = !(axis === 1);
  setVerdict(axis === 1 ? 'Y 已实读，点“判定”核对两向阈值。' : '第二页交接必须实读 Y 轴。', '');
  window.__catcherLastRead = r;
};

el('ch-judge').onclick = () => {
  if (!order || !lastRead) return;
  const result = evaluateSecondRead(order, lastRead);
  if (result.pending) {
    setVerdict(result.reasons[0], 'pending');
    el('ch-sign').disabled = true;
    el('ch-status').textContent = '罩读未知保持待补：不能填数值，也不能签收。';
    window.__catcher = { accepted: false, pending: true, reasons: result.reasons };
    return;
  }
  if (!result.ok) {
    setVerdict(`判定拒绝：${result.reasons.join(' ')}`, 'bad');
    el('ch-sign').disabled = true;
    el('ch-status').textContent = '首读绑定被破坏或第二读不符，禁止签收。';
    window.__catcher = { accepted: false, reasons: result.reasons };
    return;
  }
  const j = result.verdict;
  setVerdict(
    `X=${result.x}，Y=${result.y}｜|X|=${j.absX}，|Y|=${j.absY}｜限 ${j.limit}｜${j.reason}`,
    j.accepted ? 'ok' : 'bad');
  el('ch-sign').disabled = !j.accepted;
  el('ch-status').textContent = j.accepted ? '两向均达标，可以签收并导出回执。' : '存在超 1.25 的分量，不能接收/签收。';
  window.__catcher = { accepted: j.accepted, x: result.x, y: result.y, verdict: j };
};

el('ch-sign').onclick = () => {
  try {
    const receipt = makeReadingReceipt(order);
    download(`reading-signoff-${order.seat.id}.json`, JSON.stringify(receipt, null, 2), 'application/json');
    el('ch-status').textContent = `已签收并导出回执 reading-signoff-${order.seat.id}.json（mark=${receipt.mark}）。`;
    setVerdict(`签收完成：${receipt.judgment}`, 'ok');
    window.__catcher = { accepted: true, receipt };
  } catch (error) {
    el('ch-status').textContent = `签收被拒：${error.message}`;
  }
};
