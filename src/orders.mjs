import { latch,rim } from './stock.mjs';
import { local,plus,pushes,rotate } from './dial.mjs';
export function available(state) {
  return Object.entries(pushes).filter(([,impulse])=>{
    const world=plus(state.p,plus(state.v,rotate(impulse,state.t)));
    return world[0]**2+world[1]**2<=rim**2;
  }).map(([command])=>command);
}
export function atLatch(state) {
  return local(state).position.every((value,index)=>value===latch[index]);
}
