export const rim=4;
export const latch=Object.freeze([1,-2]);
export function puck(card) {
  if(card!=='glide'&&card!=='slip')throw new RangeError('Unknown puck card.');
  return {card,t:0,p:[1,0],v:card==='glide'?[1,0]:[0,1]};
}
export function oldMark() {
  return {radius:rim,position:[1,0],turn:0};
}
