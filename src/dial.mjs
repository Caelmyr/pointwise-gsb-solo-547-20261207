import { rim } from './stock.mjs';
export const pushes=Object.freeze({north:Object.freeze([0,1]),east:Object.freeze([1,0]),south:Object.freeze([0,-1]),west:Object.freeze([-1,0]),wait:Object.freeze([0,0])});
export function rotate([x,y],t) {
  return [[x,y],[-y,x],[-x,-y],[y,-x]][((t%4)+4)%4].map(n=>n===0?0:n);
}
export function plus(a,b) {
  return [a[0]+b[0],a[1]+b[1]];
}
export function local(state) {
  return {position:rotate(state.p,-state.t),velocity:rotate(state.v,-state.t)};
}
export function tick(state,command) {
  if(!Object.hasOwn(pushes,command))throw new RangeError('Choose a dial direction or drift.');
  const impulse=rotate(pushes[command],state.t);
  const v=plus(state.v,impulse),p=plus(state.p,v);
  if(p[0]**2+p[1]**2>rim**2)throw new RangeError('The step would leave the physical rim.');
  return {after:{...state,t:state.t+1,p,v},impulse};
}
