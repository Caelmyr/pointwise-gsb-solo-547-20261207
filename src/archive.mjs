import { restorePath } from './journal.mjs';
const schema='Inertia Dial/1';
export function mark(input) {
  let h=2166136261;
  for(const c of JSON.stringify(input))h=Math.imul(h^c.charCodeAt(0),16777619);
  return (h>>>0).toString(16).padStart(8,'0');
}
export function pack(log) {
  const contents={schema,card:log.card,strokes:structuredClone(log.strokes)};
  return {...contents,mark:mark(contents)};
}
export function restore(record) {
  const {mark:key,...content}=record;
  if(content.schema!==schema||mark(content)!==key||!Array.isArray(content.strokes))throw new Error('Invalid dial archive.');
  const restored=restorePath(content.card,content.strokes.map(row=>row.command));
  if(JSON.stringify(restored.strokes)!==JSON.stringify(content.strokes))throw new Error('Recorded vectors disagree with the real dial strokes.');
  return restored;
}
export function csv(log) {
  const lines=log.strokes.map(r=>[r.t,r.command,...r.impulse,...r.p,...r.v,...r.q,...r.u].join(','));
  return ['tick,command,world_push_x,world_push_y,world_pos_x,world_pos_y,world_vx,world_vy,dial_pos_x,dial_pos_y,dial_ux,dial_uy',...lines].join('\n')+'\n';
}
