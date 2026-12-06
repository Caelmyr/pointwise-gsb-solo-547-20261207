import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latch,oldMark,puck,rim } from '../src/stock.mjs';
import { local,plus,rotate,tick } from '../src/dial.mjs';
import { advance,restorePath,start } from '../src/journal.mjs';
import { atLatch,available } from '../src/orders.mjs';
import { measure } from '../src/catcher.mjs';
import { csv,mark,pack,restore } from '../src/archive.mjs';
const short=()=>restorePath('glide',['wait','north','north','south']);
const low=()=>restorePath('glide',['wait','north','wait','wait','north']);

test('stock / both real cards have the same old position',()=>{assert.deepEqual(puck('glide').p,puck('slip').p);});
test('stock / old dial records only geometry and orientation',()=>{assert.deepEqual(oldMark(),{radius:4,position:[1,0],turn:0});});
test('stock / the real initial velocities are distinct',()=>{assert.deepEqual([puck('glide').v,puck('slip').v],[[1,0],[0,1]]);});
test('stock / the circular rim and latch are fixed in their domains',()=>{assert.equal(rim,4);assert.deepEqual(latch,[1,-2]);});
test('stock / malformed launcher keys are refused',()=>{assert.throws(()=>puck('toString'),RangeError);});

test('dial / local impulse rotates before world momentum changes',()=>{const {after,impulse}=tick(tick(start('glide'),'wait').after,'north');assert.deepEqual([impulse,after.p,after.v],[[-1,0],[2,0],[0,0]]);});
test('dial / drift advances the rotating frame',()=>{const state=tick(start('glide'),'wait').after;assert.equal(state.t,1);assert.deepEqual(local(state).position,[0,-2]);});
test('dial / four quarter turns and the matching inverse give exact axes',()=>{for(let t=-8;t<9;t++){assert.deepEqual(rotate(rotate([2,-1],t),-t),[2,-1]);assert.deepEqual(rotate([2,-1],t),rotate([2,-1],t+4));}});
test('dial / true rim escape leaves the original state intact',()=>{const state={p:[3,0],v:[1,0],t:0};assert.throws(()=>tick(state,'east'),/physical rim/);assert.deepEqual(state,{p:[3,0],v:[1,0],t:0});});
test('dial / vector arithmetic has no axis cross term',()=>{assert.deepEqual(plus([7,-3],[-5,8]),[2,5]);});

test('journal / first drifts separate the equal old cards',()=>{assert.deepEqual(['glide','slip'].map(card=>advance(start(card),'wait').strokes[0].q),[[0,-2],[1,-1]]);});
test('journal / append preserves actual earlier strokes',()=>{const first=advance(start('glide'),'wait');const second=advance(first,'north');assert.equal(first.strokes.length,1);assert.deepEqual(second.strokes[0],first.strokes[0]);assert.deepEqual(second.strokes[1].impulse,[-1,0]);});
test('journal / actual rest still records an empty stroke and new frame',()=>{const state=low();assert.deepEqual(state.strokes.slice(1,4).map(row=>row.q),[[-2,0],[0,2],[2,0]]);});
test('journal / restore rejects excess stroke counts',()=>{assert.throws(()=>restorePath('glide',Array(161).fill('wait')),/number/);});
test('journal / unrecognized controls cannot enter the journal',()=>{assert.throws(()=>restorePath('glide',['wait','backward']),/direction/);});

test('orders / only true local arrival satisfies the latch',()=>{assert.equal(atLatch(short()),true);assert.equal(atLatch({t:1,p:[1,-2],v:[0,0]}),false);});
test('orders / actions offer exact boundary contact but block escape',()=>{assert.deepEqual(available({t:0,p:[3,0],v:[1,0]}),['west','wait']);});
test('orders / availability is evaluated at the live dial angle',()=>{assert.deepEqual(available({t:1,p:[3,0],v:[1,0]}),['north','wait']);});
test('orders / low push and short paths reach the same dial latch',()=>{assert.equal(atLatch(low()),true);assert.deepEqual(local(low()).position,local(short()).position);});
test('orders / the baseline does not report premature arrival',()=>{assert.deepEqual(short().strokes.map(row=>atLatch({t:row.t,p:row.p,v:row.v})),[false,false,false,true]);});

test('catcher / actual local rotation changes velocity of the same puck',()=>{assert.deepEqual([0,1].map(axis=>measure(short(),'rotor',axis).relative),[-2,-1.5]);});
test('catcher / fixed receiver reads the transformed puck vector',()=>{assert.deepEqual([0,1].map(axis=>measure(short(),'fixed',axis).relative),[-1,-1]);});
test('catcher / equal departure position can have different rotor velocity',()=>{assert.deepEqual([0,1].map(axis=>measure(low(),'rotor',axis).relative),[0,-.5]);});
test('catcher / cover produces null along the hidden axis only',()=>{assert.deepEqual([0,1].map(axis=>measure(short(),'covered',axis).relative),[-1,null]);});
test('catcher / invalid receiver and axis do not invent readings',()=>{assert.throws(()=>measure(short(),'prototype',0),RangeError);assert.throws(()=>measure(short(),'fixed',2),RangeError);});

test('archive / genuine saved bytes resume exact world and dial state',()=>{const path=advance(start('glide'),'wait');const reopened=restore(JSON.parse(JSON.stringify(pack(path))));assert.deepEqual(advance(reopened,'north'),advance(path,'north'));});
test('archive / recomputed mark cannot authorize a world velocity edit',()=>{const {mark:_,...raw}=pack(short());raw.strokes[2].v[0]=9;assert.throws(()=>restore({...raw,mark:mark(raw)}),/vectors disagree/);});
test('archive / source swap cannot reuse the original recorded drift',()=>{const {mark:_,...raw}=pack(short());raw.card='slip';assert.throws(()=>restore({...raw,mark:mark(raw)}),/vectors disagree/);});
test('archive / changed mark is rejected',()=>{assert.throws(()=>restore({...pack(short()),mark:'invalid'}),/Invalid dial archive/);});
test('archive / native CSV retains both velocity vectors at the actual arrival',()=>{const lines=csv(low()).trim().split('\n');assert.equal(lines.length,6);assert.equal(lines.at(-1),'5,north,0,1,2,1,0,1,1,-2,1,0');});
