import { csv,pack,restore } from './archive.mjs';
import { measure } from './catcher.mjs';
import { local } from './dial.mjs';
import { advance,start } from './journal.mjs';
import { atLatch,available } from './orders.mjs';
import { oldMark } from './stock.mjs';
import { paint } from './view.mjs';
const el=id=>document.getElementById(id);
const text=(tag,value)=>Object.assign(document.createElement(tag),{textContent:value});
const pair=v=>`(${v.join(', ')})`;
let log=start('glide');
const buttons=[...document.querySelectorAll('button[data-command]')];
function render() {
  const motion=local(log);
  paint(el('dial'),log.p,log.t,[[1,0],...log.strokes.map(row=>row.p)]);
  el('t').value=String(log.t);
  el('world').value=pair(log.p);el('local').value=pair(motion.position);el('v').value=pair(log.v);
  el('latch').textContent=atLatch(log)?'Puck is at the dial latch (1, −2).':'Target latch (1, −2) in dial coordinates.';
  const offered=available(log);
  for(const button of buttons)button.disabled=!offered.includes(button.dataset.command);
  el('journal').replaceChildren(...log.strokes.map(row=>{
    const tr=document.createElement('tr');tr.append(...[row.t,row.command,pair(row.impulse),pair(row.p),pair(row.q)].map(value=>text('td',value)));return tr;
  }));
  el('value').value='';
}
function download(name,source,type) {
  const anchor=document.createElement('a');anchor.href=type?URL.createObjectURL(new Blob([source],{type})):source;
  anchor.download=name;anchor.click();if(type)setTimeout(()=>URL.revokeObjectURL(anchor.href),1000);
}
for(const button of buttons)button.onclick=()=>{
  try {log=advance(log,button.dataset.command);el('status').textContent=`Moved to tick ${log.t}.`;render();}
  catch(error){el('status').textContent=error.message;}
};
el('load').onclick=()=>{log=start(el('card').value);el('status').textContent='Puck mounted.';render();};
el('old').onclick=()=>{
  const entry=oldMark(), canvas=document.createElement('canvas');canvas.width=312;canvas.height=312;
  paint(canvas,entry.position,entry.turn);download('dial-old.png',canvas.toDataURL());
};
el('png').onclick=()=>download('dial-current.png',el('dial').toDataURL());
el('csv').onclick=()=>download('dial-motion.csv',csv(log),'text/csv');
el('save').onclick=()=>download('dial-record.json',JSON.stringify(pack(log),null,2),'application/json');
el('open').onchange=async event=>{
  try {log=restore(JSON.parse(await event.target.files[0].text()));el('card').value=log.card;el('status').textContent=`Reopened ${log.t} recorded ticks.`;render();}
  catch(error){el('status').textContent=error.message;}
  event.target.value='';
};
el('read').onclick=()=>{
  const r=measure(log,el('site').value,Number(el('axis').value));
  el('value').value=r.relative===null?'Covered · pending':`Relative ${r.axis===0?'X':'Y'}: ${r.relative}`;
};
render();
