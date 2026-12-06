import { local } from './dial.mjs';
const sites={fixed:{rate:0,blocked:false},rotor:{rate:.5,blocked:false},covered:{rate:0,blocked:true}};
export function measure(state,site,axis) {
  if(!Object.hasOwn(sites,site)||![0,1].includes(axis))throw new RangeError('Choose a local receiver axis.');
  const {rate,blocked}=sites[site];
  const {position:[x,y],velocity:[vx,vy]}=local(state);
  const axes=[vx+rate*y,vy-rate*x];
  return {site,rate,axis,relative:blocked&&axis===1?null:axes[axis]};
}
