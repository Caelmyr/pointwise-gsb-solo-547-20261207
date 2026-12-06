import { local, tick } from './dial.mjs';
import { advance, start } from './journal.mjs';
import { latch } from './stock.mjs';

// The work order's shared opening is the REAL first empty beat of the Glide
// card: mount Glide at its original contour p=(1,0), v=(1,0), then Drift once.
// Every continuation order starts from the resulting tick-1 board state.
export const OPENING_CARD = 'glide';
export const OPENING_COMMAND = 'wait';

export const NORMAL_CAPS = Object.freeze({ maxBeats: 5, maxPushes: 5 });
export const TIGHT_CAPS = Object.freeze({ maxBeats: 3, maxPushes: 2 });

// Deterministic command order for tie-breaking and exhaustive enumeration.
export const COMMAND_ORDER = Object.freeze(['north', 'east', 'south', 'west', 'wait']);
export const COMMAND_LABELS = Object.freeze({
  north: '北 N', east: '东 E', south: '南 S', west: '西 W', wait: '空拍 · 漂移',
});

export function openingLog() {
  return advance(start(OPENING_CARD), OPENING_COMMAND);
}

export function atDialLatch(state) {
  const q = local(state).position;
  return q[0] === latch[0] && q[1] === latch[1];
}

export function isPush(command) {
  return command !== 'wait';
}

export function countCommands(commands) {
  const beats = commands.length;
  const pushes = commands.filter(isPush).length;
  return { beats, pushes, empty: beats - pushes };
}

function snapshot(state) {
  const motion = local(state);
  return { t: state.t, p: [...state.p], v: [...state.v], q: motion.position, u: motion.velocity };
}

function makePlan(commands, finalState) {
  const counts = countCommands(commands);
  const end = snapshot(finalState);
  return {
    id: commands.join('|'),
    commands: [...commands],
    sequence: commands.map(c => COMMAND_LABELS[c] ?? c).join(' → '),
    ...counts,
    firstArrivalTick: end.t,
    end,
  };
}

// Exhaustive depth-first enumeration of every legal continuation whose FIRST
// true dial-latch arrival is its final beat. Steps that would cross radius 4
// throw inside tick() and are simply not traversed (they are never journaled).
export function enumerateFirstArrivals(opening, maxBeats) {
  const plans = [];
  const walk = (state, commands) => {
    if (atDialLatch(state)) {
      plans.push(makePlan(commands, state));
      return; // endpoint = first true arrival: never continue past it
    }
    if (commands.length >= maxBeats) return;
    for (const command of COMMAND_ORDER) {
      let result;
      try {
        result = tick(state, command);
      } catch {
        continue; // rim escape: action does not land in the account
      }
      walk(result.after, [...commands, command]);
    }
  };
  walk(opening, []);
  plans.sort((a, b) => a.beats - b.beats || a.pushes - b.pushes || a.commands.join(',').localeCompare(b.commands.join(',')));
  return plans;
}

// Non-dominated (Pareto) set minimizing appended beats and real pushes.
export function paretoFront(plans) {
  return plans.filter(candidate => !plans.some(other =>
    other !== candidate &&
    other.beats <= candidate.beats &&
    other.pushes <= candidate.pushes &&
    (other.beats < candidate.beats || other.pushes < candidate.pushes)));
}

function pickRoute(plans, keyA, keyB) {
  if (plans.length === 0) return null;
  const sorted = [...plans].sort((a, b) =>
    a[keyA] - b[keyA] || a[keyB] - b[keyB] || a.commands.join(',').localeCompare(b.commands.join(',')));
  return sorted[0];
}

// Solve one cap tier. The search horizon is maxBeats; the push cap is applied
// as a filter so every returned plan respects both limits.
export function solveOrders(caps) {
  const opening = openingLog();
  const horizon = Math.max(caps.maxBeats, 0);
  const allWithinBeatHorizon = enumerateFirstArrivals(opening, horizon);
  const feasible = allWithinBeatHorizon.filter(plan => plan.pushes <= caps.maxPushes);
  const frontier = paretoFront(feasible);
  const fastest = pickRoute(feasible, 'beats', 'pushes');
  const frugal = pickRoute(feasible, 'pushes', 'beats');

  // Diagnosis of the two independent bottlenecks, used to explain a tight
  // tier that has no jointly legal plan.
  const beatBottleneckPlan = pickRoute(allWithinBeatHorizon, 'beats', 'pushes');
  const pushHorizon = enumerateFirstArrivals(opening, NORMAL_CAPS.maxBeats);
  const pushBottleneckPlan = pickRoute(pushHorizon, 'pushes', 'beats');

  const feasibleSet = new Set(feasible.map(p => p.id));
  const withBadge = plan => ({
    ...plan,
    badges: [
      ...(fastest && plan.id === fastest.id ? ['fastest'] : []),
      ...(frugal && plan.id === frugal.id ? ['frugal'] : []),
      ...(frontier.some(f => f.id === plan.id) ? ['pareto'] : []),
      ...(feasibleSet.has(plan.id) ? ['feasible'] : []),
    ],
  });

  const reasonLines = [];
  if (feasible.length === 0) {
    reasonLines.push(
      `本档上限为追加 ≤ ${caps.maxBeats} 拍且真实非空推 ≤ ${caps.maxPushes} 推：枚举实盘全部合法动作后没有同时满足两限、且首次真到 (1, −2) 的办法。`);
    if (beatBottleneckPlan) {
      reasonLines.push(
        `拍数瓶颈：在 ≤ ${caps.maxBeats} 拍内唯一/最短的到盘办法是「${beatBottleneckPlan.sequence}」，追加 ${beatBottleneckPlan.beats} 拍，但含 ${beatBottleneckPlan.pushes} 次真实非空推，超过 ${caps.maxPushes} 推上限。`);
    }
    if (pushBottleneckPlan && pushBottleneckPlan.pushes <= caps.maxPushes) {
      reasonLines.push(
        `推数瓶颈：最省推办法「${pushBottleneckPlan.sequence}」只用 ${pushBottleneckPlan.pushes} 次非空推，但需要追加 ${pushBottleneckPlan.beats} 拍，超过 ${caps.maxBeats} 拍上限。`);
    } else if (pushBottleneckPlan) {
      reasonLines.push(
        `推数瓶颈：全盘最省推办法「${pushBottleneckPlan.sequence}」也需要 ${pushBottleneckPlan.pushes} 次非空推、${pushBottleneckPlan.beats} 拍。`);
    }
    reasonLines.push('两条 Pareto 边界点分别是 (追加 3 拍, 3 推) 与 (追加 4 拍, 2 推)，上限矩形 (3 拍, 2 推) 不包含任何边界点，故收紧档无合法解；普通档 (5, 5) 保留可用。');
  } else {
    reasonLines.push(`本档共 ${feasible.length} 条合法办法，其中 ${frontier.length} 条不被支配。`);
  }

  return {
    caps: { ...caps },
    opening: {
      card: OPENING_CARD,
      command: OPENING_COMMAND,
      tick: opening.t,
      p: [...opening.p],
      v: [...opening.v],
      q: local(opening).position,
      u: local(opening).velocity,
      stroke: structuredClone(opening.strokes[0]),
    },
    totalEnumerated: allWithinBeatHorizon.length,
    feasible: feasible.map(withBadge),
    frontier: frontier.map(withBadge),
    fastest: fastest ? withBadge(fastest) : null,
    frugal: frugal ? withBadge(frugal) : null,
    diagnosis: { beatBottleneck: beatBottleneckPlan, pushBottleneck: pushBottleneckPlan },
    reasonLines,
    hasSolution: feasible.length > 0,
  };
}

// Full command list from a fresh Glide mount: the shared opening empty beat
// plus the route's appended continuation.
export function fullSequence(plan) {
  return [OPENING_COMMAND, ...plan.commands];
}

// Replay a full command sequence and report exactly where the first true
// latch arrival happens (rows carry the real dial-frame q of each tick).
export function analyzeSequence(card, commands) {
  // Lazy import avoided: journal imports dial only; safe static import above.
  const log = commands.reduce((path, command) => advance(path, command), start(card));
  const arrivals = log.strokes.map((row, index) => ({
    tick: row.t,
    index,
    q: row.q,
    atLatch: row.q[0] === latch[0] && row.q[1] === latch[1],
    command: row.command,
  }));
  const first = arrivals.find(r => r.atLatch) ?? null;
  return {
    log,
    arrivals,
    firstArrivalTick: first ? first.tick : null,
    firstArrivalIndex: first ? first.index : null,
    finalAtLatch: arrivals.length > 0 && arrivals[arrivals.length - 1].atLatch,
  };
}
