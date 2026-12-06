import { local } from './dial.mjs';

// Three local catcher seats. All share the same pose and the same mouth
// contact q on the dial; only the seat's own angular velocity differs.
// omega is given in rad per beat (the model's beat time unit). The covered
// seat has its Y channel physically hooded, so that axis can never read a
// number from the real instrument.
export const CATCHER_LIMIT = 1.25;
export const SEATS = Object.freeze({
  fixed: Object.freeze({ id: 'fixed', label: '固定夹座', omega: 0, blockedAxis: null }),
  rotor: Object.freeze({ id: 'rotor', label: '实转夹座', omega: 0.5, blockedAxis: null }),
  covered: Object.freeze({ id: 'covered', label: '罩覆夹座', omega: 0, blockedAxis: 1 }),
});

// Real relative mouth velocity: u - omega * (-q_y, q_x)
// = (u_x + omega*q_y, u_y - omega*q_x).
export function relativeVelocity(u, q, omega) {
  return [u[0] + omega * q[1], u[1] - omega * q[0]];
}

export function measure(state, site, axis) {
  const spec = SEATS[site];
  if (!spec) throw new RangeError('Choose a local receiver seat.');
  if (![0, 1].includes(axis)) throw new RangeError('Choose a local receiver axis.');
  const { position: q, velocity: u } = local(state);
  const pair = relativeVelocity(u, q, spec.omega);
  const blocked = spec.blockedAxis === axis;
  return {
    site,
    seat: spec.id,
    label: spec.label,
    rate: spec.omega,
    omega: spec.omega,
    blockedAxis: spec.blockedAxis,
    axis,
    q,
    u,
    pair,
    relative: blocked ? null : pair[axis],
  };
}

export function judgeAxes(x, y, limit = CATCHER_LIMIT) {
  if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
    return { decidable: false, accepted: false, reason: '有罩读未知分量，保持待补，不能判定接收。' };
  }
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const accepted = ax <= limit && ay <= limit;
  const worst = Math.max(ax, ay);
  return {
    decidable: true,
    accepted,
    limit,
    absX: ax,
    absY: ay,
    worst,
    reason: accepted
      ? `两向绝对值 ${ax}、${ay} 均 ≤ ${limit}，可以接收。`
      : `两向绝对值 ${ax}、${ay} 中存在 > ${limit} 的分量，不能接收。`,
  };
}
