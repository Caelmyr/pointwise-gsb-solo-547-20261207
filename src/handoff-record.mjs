import { mark, restore } from './archive.mjs';
import { NORMAL_CAPS, fullSequence, solveOrders } from './plan.mjs';

export const WORK_ORDER_SIGN_SCHEMA = 'Inertia Dial/WorkOrderSign/1';

const eqPair = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 2 && a[0] === b[0] && a[1] === b[1];

// Verify a continuation performed in the 390px handoff page against the
// genuine checkpoint archive saved right after the route's first appended
// push, and against the issued route (fastest / frugal) solved on the board.
//
// `record` is the parsed JSON the handoff page loaded through its real file
// input; `log` is the live journal after the page's real control clicks.
export function verifyRouteCompletion({ routeId, record, log }) {
  const reasons = [];
  const solved = solveOrders(NORMAL_CAPS);
  const plan = routeId === 'fastest' ? solved.fastest : routeId === 'frugal' ? solved.frugal : null;
  if (!plan) return { ok: false, reasons: [`未知或未签发的办法：${String(routeId)}`] };

  if (!record || record.schema !== 'Inertia Dial/1') {
    return { ok: false, reasons: ['加载的文件不是 Inertia Dial 运动原件。'] };
  }

  // The loaded original must itself verify (mark + replayed vectors + card).
  let restoredCheckpoint;
  try {
    restoredCheckpoint = restore(record);
  } catch (error) {
    return { ok: false, reasons: [`原件校验失败：${error.message}`] };
  }

  const checkpointCommands = restoredCheckpoint.strokes.map(row => row.command);
  const expectedFull = fullSequence(plan);
  const expectedCheckpoint = expectedFull.slice(0, 2); // opening empty beat + first appended push

  if (JSON.stringify(checkpointCommands) !== JSON.stringify(expectedCheckpoint)) {
    reasons.push(
      `第一追加推原件前缀不符：原件指令为 [${checkpointCommands.join(', ')}]，` +
      `该办法要求检查点为 [${expectedCheckpoint.join(', ')}]（共同第一空拍后立即落第一推）。`);
  }
  const firstAppendCommand = plan.commands[0];
  if (firstAppendCommand === 'wait') {
    reasons.push('该办法的第一追加动作是空拍，不符合“第一追加推后存原件”的交接点定义。');
  }

  // The live handoff journal must start from exactly that genuine checkpoint.
  const liveCommands = log.strokes.map(row => row.command);
  if (liveCommands.length < checkpointCommands.length ||
      JSON.stringify(liveCommands.slice(0, checkpointCommands.length)) !== JSON.stringify(checkpointCommands)) {
    reasons.push('交接页实控轨迹没有从所加载的第一追加推原件继续。');
  }

  // The actually clicked full sequence must be the issued route method.
  if (JSON.stringify(liveCommands) !== JSON.stringify(expectedFull)) {
    const tail = liveCommands.slice(checkpointCommands.length);
    const wantedTail = plan.commands.slice(1);
    reasons.push(
      `实控序列与签发办法不一致：实跑 [${liveCommands.join(', ')}]；` +
      `本办法应为 [${expectedFull.join(', ')}]，检查点后剩余应点 [${wantedTail.join(', ')}]，实点 [${tail.join(', ')}]。`);
  }

  // First true arrival at dial latch (1,-2), and it must be the final beat.
  const arrivalFlags = log.strokes.map(row => eqPair(row.q, [1, -2]));
  const arrivalIndexes = arrivalFlags.map((flag, i) => (flag ? i : -1)).filter(i => i >= 0);
  const firstArrivalIndex = arrivalIndexes[0] ?? null;
  const finalIndex = log.strokes.length - 1;
  if (firstArrivalIndex === null) {
    reasons.push('整条续跑轨迹从未真到本盘接点 (1, −2)。');
  } else if (firstArrivalIndex !== finalIndex) {
    reasons.push(`首次真到 (1, −2) 发生在第 ${firstArrivalIndex + 1} 拍，早于终点，不符合“以首次真到为终点”。`);
  }

  // Real counts over the appended continuation (everything after the shared
  // opening empty beat), checked against the ordinary 5/5 caps.
  const appended = log.strokes.slice(1);
  const beats = appended.length;
  const pushes = appended.filter(row => row.command !== 'wait').length;
  if (beats > NORMAL_CAPS.maxBeats) reasons.push(`追加 ${beats} 拍超过普通上限 ${NORMAL_CAPS.maxBeats}。`);
  if (pushes > NORMAL_CAPS.maxPushes) reasons.push(`真实非空推 ${pushes} 超过普通上限 ${NORMAL_CAPS.maxPushes}。`);

  if (reasons.length > 0) return { ok: false, reasons };

  const finalRow = log.strokes[finalIndex];
  return {
    ok: true,
    route: { id: routeId, name: routeId === 'fastest' ? '最快' : '最省推', plan },
    counts: { beats, pushes, empty: beats - pushes },
    firstArrivalTick: log.t,
    checkpointMark: record.mark,
    checkpointCommands,
    final: { tick: log.t, p: [...log.p], v: [...log.v], q: [...finalRow.q], u: [...finalRow.u] },
    commands: liveCommands,
  };
}

export function buildWorkOrderReceipt({ routeId, record, log, now = new Date() }) {
  const verification = verifyRouteCompletion({ routeId, record, log });
  if (!verification.ok) throw new Error(verification.reasons.join(' '));
  const content = {
    schema: WORK_ORDER_SIGN_SCHEMA,
    routeId,
    routeName: verification.route.name,
    tier: 'normal',
    caps: { ...NORMAL_CAPS },
    signedAt: now.toISOString(),
    checkpoint: {
      archiveSchema: record.schema,
      mark: verification.checkpointMark,
      commands: verification.checkpointCommands,
      ticks: record.strokes.length,
    },
    continuation: {
      commands: verification.commands,
      appendedBeats: verification.counts.beats,
      realPushes: verification.counts.pushes,
      emptyBeats: verification.counts.empty,
      firstArrivalTick: verification.firstArrivalTick,
      endpoint: verification.final,
    },
    statement: '本续单由 390px 交接页加载第一追加推原件后以真实方向控件跑完，首次真到本盘 (1, −2) 时签收。',
  };
  return { ...content, mark: mark(content) };
}

export function verifyWorkOrderReceipt(receipt) {
  if (!receipt || receipt.schema !== WORK_ORDER_SIGN_SCHEMA) return { ok: false, reasons: ['不是工单签收回执。'] };
  const { mark: key, ...content } = receipt;
  if (mark(content) !== key) return { ok: false, reasons: ['回执标记不符，内容被改动。'] };
  const { continuation } = receipt;
  if (!continuation || !eqPair(continuation.endpoint?.q, [1, -2])) {
    return { ok: false, reasons: ['回执终点不是本盘 (1, −2)。'] };
  }
  if (continuation.appendedBeats > NORMAL_CAPS.maxBeats || continuation.realPushes > NORMAL_CAPS.maxPushes) {
    return { ok: false, reasons: ['回执计数超出普通上限。'] };
  }
  return { ok: true, reasons: [] };
}
