import { latch,rim } from './stock.mjs';
import { rotate } from './dial.mjs';
export function paint(canvas,world,t,history=[]) {
  const ctx=canvas.getContext('2d');
  const center=156,unit=32;
  const X=x=>center+x*unit,Y=y=>center-y*unit;
  const line=(a,b,color,w=1)=>{
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(X(a[0]),Y(a[1]));ctx.lineTo(X(b[0]),Y(b[1]));ctx.stroke();
  };
  const spot=(p,size,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(X(p[0]),Y(p[1]),size,0,Math.PI*2);ctx.fill();};
  ctx.fillStyle='#112d31';ctx.fillRect(0,0,312,312);
  spot([0,0],rim*unit,'#244b48');spot([0,0],rim*unit-1,'#163937');
  for(let i=-3;i<=3;i++) {
    const side=Math.sqrt(rim**2-i*i);
    line([i,-side],[i,side],'#305755');line([-side,i],[side,i],'#305755');
  }
  for(const v of [[1,0],[0,1],[-1,0],[0,-1]])line(rotate(v,t).map(x=>x*.3),rotate(v,t).map(x=>x*3.72),'#84a899',1.2);
  ctx.font='bold 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#a2c7a5';
  for(const [loc,caption] of [[[0,3.47],'N'],[[3.47,0],'E'],[[0,-3.47],'S'],[[-3.47,0],'W']]){const p=rotate(loc,t);ctx.fillText(caption,X(p[0]),Y(p[1]));}
  for(let i=1;i<history.length;i++)line(history[i-1],history[i],'#dcad61',2);
  spot(rotate(latch,t),8,'#db855e');spot(rotate(latch,t),4,'#163937');
  spot(world,10,'#f6d686');spot(world,4,'#fff0b5');
}
