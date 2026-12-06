import { csv,pack,restore } from './archive.mjs';
import { judgeAxes, measure, SEATS } from './catcher.mjs';
import { local } from './dial.mjs';
import { advance,start } from './journal.mjs';
import { atLatch,available } from './orders.mjs';
import { createFirstReadOrder } from './reading.mjs';
import { oldMark } from './stock.mjs';
import { paint } from './view.mjs';
import { initOrdersPanel } from './panel-orders.mjs';
const el=id=>document.getElementById(id);
const text=(tag,value)=>Object.assign(document.createElement(tag),{textContent:value});
const pair=v=>`(${v.join(', ')})`;
let log=start('glide');
let lastReading=null;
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
  // Any new stroke invalidates a read taken against an earlier board state.
  lastReading=null;
  el('save-x-order').disabled=true;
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
  const site=el('site').value,axis=Number(el('axis').value);
  const r=measure(log,site,axis);
  lastReading=r;
  el('value').value=r.relative===null?'Covered · pending':`Relative ${r.axis===0?'X':'Y'}: ${r.relative}  (q=${pair(r.q)}, u=${pair(r.u)}, ω=${r.omega})`;
  el('save-x-order').disabled=!(axis===0&&r.relative!==null);
  el('catcher-bind').textContent=`实读绑定：夹座 ${r.label}（ω=${r.omega}）｜到口接点 q=${pair(r.q)}｜口部本地速度 u=${pair(r.u)}（u=R(−t)v）｜相对速度 u−ω(−q_y,q_x)。`;
};
el('reads-all').onclick=()=>{
  const body=el('catcher-matrix');
  const rows=Object.values(SEATS).map(spec=>{
    const rx=measure(log,spec.id,0),ry=measure(log,spec.id,1);
    const xCell=text('td',rx.relative===null?'待补（罩）':String(rx.relative));
    const yCell=text('td',ry.relative===null?'待补（罩）':String(ry.relative));
    let verdict;
    if(rx.relative===null||ry.relative===null){
      verdict=text('td','未知 · 待补');verdict.className='cm-pending';
    }else{
      const j=judgeAxes(rx.relative,ry.relative);
      verdict=text('td',j.accepted?'可接（均 ≤ 1.25）':'不可接（超 1.25）');
      verdict.className=j.accepted?'cm-ok':'cm-bad';
    }
    const tr=document.createElement('tr');
    tr.append(text('td',spec.label),text('td',String(spec.omega)),xCell,yCell,verdict);
    return tr;
  });
  body.replaceChildren(...rows);
  el('catcher-bind').textContent=`当前出件 Tick ${log.t}、盘位 q=${pair(local(log).position)}：三套夹座同姿态、同接点，仅角速度/罩轴不同。`;
};
el('save-x-order').onclick=()=>{
  try{
    if(!lastReading||lastReading.axis!==0||lastReading.relative===null)throw new Error('请先在真实 Read 控件上读出 X 向数值，再保存首读原单。');
    const order=createFirstReadOrder({log,siteId:lastReading.site,reading:lastReading});
    download(`reading-x-first-${lastReading.site}.json`,JSON.stringify(order,null,2),'application/json');
    el('catcher-bind').textContent=`X 首读原单已单独保存：${order.id}，夹座=${lastReading.label}，X=${lastReading.relative}，源轨标记=${order.source.mark}。请用 390px 夹座交接页加载并实读 Y。`;
  }catch(error){el('value').value=error.message;}
};
render();
initOrdersPanel();
