import { mark, pack, restore } from './archive.mjs';
import { CATCHER_LIMIT, SEATS, judgeAxes, measure } from './catcher.mjs';

export const READING_ORDER_SCHEMA = 'Inertia Dial/ReadingOrder/1';
export const READING_RECEIPT_SCHEMA = 'Inertia Dial/ReadingReceipt/1';

const numEq = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9;
const pairEq = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 2 && numEq(a[0], b[0]) && numEq(a[1], b[1]);

function readingSnapshot(r) {
  return { axis: r.axis, value: r.relative, q: [...r.q], u: [...r.u], omega: r.omega };
}

// Page 1 (ordinary page): a REAL X read on the actual seat, bundled with the
// genuine source motion archive (the departing piece + its source track).
export function createFirstReadOrder({ log, siteId, reading, createdAt = new Date().toISOString() }) {
  const spec = SEATS[siteId];
  if (!spec) throw new RangeError('Unknown catcher seat.');
  if (!reading || reading.axis !== 0) throw new RangeError('The saved first read must be the real X-axis read.');
  if (reading.relative === null) throw new RangeError('A hooded X channel cannot produce a first read.');
  const content = {
    schema: READING_ORDER_SCHEMA,
    kind: 'first-read',
    id: `RO-${mark({ createdAt, siteId, value: reading.relative, q: reading.q })}`,
    createdAt,
    limit: CATCHER_LIMIT,
    seat: { id: spec.id, label: spec.label, omega: spec.omega, blockedAxis: spec.blockedAxis },
    source: pack(log),
    firstRead: readingSnapshot(reading),
  };
  return { ...content, mark: mark(content) };
}

// Re-verify a first-read order against the embedded source track and the real
// seat physics. A seat swap that reuses the old value, an edited component, or
// a substituted read for a hooded axis is rejected.
export function verifyReadingOrder(record) {
  const reasons = [];
  if (!record || typeof record !== 'object') return { ok: false, reasons: ['空的夹座原单。'] };
  if (record.schema !== READING_ORDER_SCHEMA) return { ok: false, reasons: ['不是夹座首读原单。'] };

  const { mark: key, ...content } = record;
  if (mark(content) !== key) reasons.push('原单自标记不符：文件内容被改动（标记不能为篡改背书）。');

  const seatId = record.seat?.id;
  const spec = SEATS[seatId];
  if (!spec) {
    reasons.push(`未知实夹座：${String(seatId)}。`);
  } else {
    if (!numEq(record.seat.omega, spec.omega)) {
      reasons.push(`夹座角速度与实夹座不符：单上 ${record.seat.omega}，实夹座 ${spec.omega} rad/拍（疑似换座后沿用首读）。`);
    }
    if (record.seat.blockedAxis !== spec.blockedAxis) {
      reasons.push('夹座罩轴配置与实夹座不符。');
    }
    const fr = record.firstRead;
    if (!fr || fr.axis !== 0 || fr.value === null || !Number.isFinite(fr.value)) {
      reasons.push('首读必须是真实的 X 向数值。');
    } else if (spec.blockedAxis === 0) {
      reasons.push('X 轴在该夹座被罩，不可能开出数值首读。');
    }
    // A first-read order must not already carry a smuggled supplemental read.
    for (const keyName of ['secondRead', 'supplement', 'hoodedRead', 'yRead']) {
      const extra = record[keyName];
      if (extra && extra.value !== null && extra.value !== undefined) {
        if (spec && spec.blockedAxis === 1 && extra.axis === 1) {
          reasons.push('罩住的 Y 通道不得用补读数值顶替：罩读未知必须保持待补。');
        } else {
          reasons.push(`首读原单夹带了未在第二页实读的附加读数（${keyName}）。`);
        }
      }
    }
  }

  let log = null;
  if (record.source) {
    try {
      log = restore(record.source);
    } catch (error) {
      reasons.push(`出件源轨原件校验失败：${error.message}`);
    }
  } else {
    reasons.push('原单缺少出件源轨原件。');
  }

  if (log && spec && record.firstRead && Number.isFinite(record.firstRead.value)) {
    const recomputed = measure(log, spec.id, 0);
    if (recomputed.relative === null) {
      reasons.push('按实夹座重算，X 为罩读未知，与已开出的首读矛盾。');
    } else {
      if (!numEq(recomputed.relative, record.firstRead.value)) {
        reasons.push(`首读分量与实夹座/出件/源轨重算不符：单上 X=${record.firstRead.value}，实读 X=${recomputed.relative}（改一分量或换座沿用都会在此被拒）。`);
      }
      if (!pairEq(recomputed.q, record.firstRead.q)) reasons.push('首读绑定的本盘接点 q 与源轨到口位置不符。');
      if (!pairEq(recomputed.u, record.firstRead.u)) reasons.push('首读绑定的口部本地速度 u=R(−t)v 与源轨不符。');
      if (!numEq(recomputed.omega, record.firstRead.omega)) reasons.push('首读绑定的夹座角速度与实夹座不符。');
    }
  }

  return { ok: reasons.length === 0, reasons, log };
}

// Page 2: the operator performs the real Y read in the loaded page; this
// function recomputes Y from the verified source/seat and reaches the
// accept/reject judgment. A hooded Y stays pending and can never be signed.
export function evaluateSecondRead(order, liveRead) {
  const checked = verifyReadingOrder(order);
  if (!checked.ok) return { ok: false, reasons: checked.reasons, pending: false };
  const spec = SEATS[order.seat.id];
  if (!liveRead || liveRead.axis !== 1) {
    return { ok: false, pending: false, reasons: ['第二页必须实际读取 Y 轴。'] };
  }
  if (liveRead.site !== spec.id) {
    return { ok: false, pending: false, reasons: [`第二读夹座（${liveRead.site}）与首读实夹座（${spec.id}）不一致，换座沿用首读不予交接。`] };
  }
  const log = checked.log;
  const yRead = measure(log, spec.id, 1);
  if (yRead.relative === null) {
    return { ok: true, pending: true, reasons: ['Y 向被罩：罩读未知，保持待补，不能填或签。'], x: order.firstRead.value, y: null };
  }
  if (!numEq(yRead.relative, liveRead.relative)) {
    return { ok: false, pending: false, reasons: [`页面实读 Y=${liveRead.relative} 与源轨重算 Y=${yRead.relative} 不一致。`] };
  }
  const verdict = judgeAxes(order.firstRead.value, yRead.relative, order.limit ?? CATCHER_LIMIT);
  return {
    ok: true,
    pending: false,
    x: order.firstRead.value,
    y: yRead.relative,
    q: yRead.q,
    u: yRead.u,
    verdict,
    reasons: verdict.accepted ? [] : [verdict.reason],
  };
}

// Build the signed acceptance receipt for a passing X->Y handoff.
export function makeReadingReceipt(order, now = new Date().toISOString()) {
  const checked = verifyReadingOrder(order);
  if (!checked.ok) throw new Error(checked.reasons.join(' '));
  const yRead = measure(checked.log, order.seat.id, 1);
  if (yRead.relative === null) throw new Error('罩读 Y 仍为未知，不能签收回执。');
  const evaluation = evaluateSecondRead(order, yRead);
  if (!evaluation.ok || evaluation.pending || !evaluation.verdict.accepted) {
    throw new Error(evaluation.reasons.join(' ') || '两向读数未达到接收条件。');
  }
  const content = {
    schema: READING_RECEIPT_SCHEMA,
    kind: 'reading-receipt',
    orderMark: order.mark,
    createdAt: order.createdAt,
    signedAt: now,
    limit: order.limit ?? CATCHER_LIMIT,
    seat: order.seat,
    sourceMark: order.source?.mark ?? null,
    order,
    reads: {
      x: order.firstRead,
      y: { axis: 1, value: evaluation.y, q: evaluation.q, u: evaluation.u, omega: order.seat.omega },
    },
    verdict: evaluation.verdict.accepted ? 'accept' : 'reject',
    judgment: evaluation.verdict.reason,
    statement: '同一短件在同一姿态夹座的到口处先真读 X 并保存原单，另一页加载后真读 Y；两向绝对值均不超过 1.25 才签收。',
  };
  return { ...content, mark: mark(content) };
}

export function verifyReadingReceipt(receipt) {
  const reasons = [];
  if (!receipt || receipt.schema !== READING_RECEIPT_SCHEMA) return { ok: false, reasons: ['不是夹座判定回执。'] };
  const { mark: key, ...content } = receipt;
  if (mark(content) !== key) reasons.push('回执标记不符，内容被改动。');
  const spec = SEATS[receipt.seat?.id];
  if (!spec) {
    reasons.push('回执夹座未知。');
  } else if (spec.blockedAxis === 1 && receipt.reads?.y?.value !== null && receipt.reads?.y?.value !== undefined) {
    reasons.push('罩住 Y 的夹座出现数值 Y 补读，拒绝。');
  }

  const sourceArchive = receipt.order?.source;
  if (sourceArchive && spec) {
    try {
      const log = restore(sourceArchive);
      const rx = measure(log, spec.id, 0);
      const ry = measure(log, spec.id, 1);
      if (receipt.reads?.x?.value !== rx.relative) reasons.push('回执 X 与源轨实读不符。');
      if (ry.relative === null) {
        if (receipt.reads?.y?.value !== null) reasons.push('罩读 Y 被填成数值，拒绝。');
      } else if (!numEq(receipt.reads?.y?.value, ry.relative)) {
        reasons.push('回执 Y 与源轨实读不符。');
      }
      const verdict = judgeAxes(receipt.reads?.x?.value, receipt.reads?.y?.value, receipt.limit);
      const expectedVerdict = verdict.accepted ? 'accept' : 'reject';
      if (receipt.verdict !== expectedVerdict) reasons.push('判定结论与两向读数不符。');
    } catch (error) {
      reasons.push(`回执源轨校验失败：${error.message}`);
    }
  } else {
    reasons.push('回执缺少可重放的源轨原件。');
  }
  return { ok: reasons.length === 0, reasons };
}

// Loader entry used by the catcher page: accepts a first-read order or a
// signed receipt and returns a uniform verification result.
export function verifyReadingDocument(doc) {
  if (doc?.schema === READING_ORDER_SCHEMA) return verifyReadingOrder(doc);
  if (doc?.schema === READING_RECEIPT_SCHEMA) return verifyReadingReceipt(doc);
  return { ok: false, reasons: ['无法识别的夹座交接文件。'] };
}
