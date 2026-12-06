import { puck } from './stock.mjs';
import { local,tick } from './dial.mjs';
export function start(source) {
  return {...puck(source),strokes:[]};
}
export function advance(log,command) {
  const {after,impulse}=tick(log,command);
  const motion=local(after);
  const entry={t:after.t,command,impulse,p:after.p,v:after.v,q:motion.position,u:motion.velocity};
  return {...after,strokes:[...log.strokes,entry]};
}
export function restorePath(source,entries) {
  if(!Array.isArray(entries)||entries.length>160)throw new Error('Invalid number of dial strokes.');
  return entries.reduce((path,command)=>advance(path,command),start(source));
}
