import {test} from 'node:test';
import assert from 'node:assert/strict';
import {content} from '../tools/content.mjs';
import {Motion,FRAME_LIMIT_MS} from '../src/motion.mjs';
import {travelMs,tileOpen} from '../src/realm.mjs';
import {iso} from '../src/classic.mjs';

const {maps}=await content();
const map=maps.ti_village,origin={x:18,y:22,d:4};
const distance=(a,b)=>Math.hypot(...iso(a.x-b.x,a.y-b.y));
const limit=(a,b,ms)=>assert.ok(distance(a,b)<=Math.min(FRAME_LIMIT_MS,ms)*.1501+1e-6,'displacement cap');
test('All eight headings have the same projected speed, including a two-to-one change of tile width',()=>{
  const speeds=[];
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    if(dx===0&&dy===0)continue;
    const end={x:18+dx,y:22+dy,d:0},dt=travelMs(dx,dy);
    speeds.push(1000*distance(origin,end)/dt);
    const m=new Motion(origin,0);
    let prev=origin;
    for(let t=16;t<=480;t+=16){
      const p=m.sample(end,map,t,true);
      limit(p,prev,16);prev=p;
    }
    assert.equal(prev.x,end.x);assert.equal(prev.y,end.y);
  }
  assert.ok(Math.max(...speeds)-Math.min(...speeds)<.5);
});
test('Batched remote positions and a two-second frame gap never snap or accelerate to catch up',()=>{
  for(const local of [false,true]){
    const m=new Motion(origin,0);
    let prev=origin,t=0;
    const sample=(end,dt)=>{
      const p=m.sample(end,map,t+=dt,local);
      limit(p,prev,dt);prev=p;
      assert.equal(tileOpen(map,Math.round(p.x),Math.round(p.y)),true);
    };
    for(const y of [23,24,25,26])sample({x:18,y,d:4},8);
    sample({x:18,y:28,d:4},2000);
    assert.ok(prev.y<23);
    for(let i=0;i<130;i++)sample({x:18,y:28,d:4},16);
    assert.equal(prev.y,28);assert.equal(prev.moving,false);
    sample({x:18,y:22,d:0},17);
    assert.ok(prev.y>27);
    for(let i=0;i<110;i++)sample(origin,16);
    assert.equal(prev.y,22);assert.equal(prev.moving,false);
  }
});
test('Skipped cells follow a navigable path round the warehouse roof',()=>{
  const a={x:21,y:17,d:1};
  const b={x:28,y:13,d:1};
  assert.ok(tileOpen(map,a.x,a.y)&&tileOpen(map,b.x,b.y));
  assert.ok(!tileOpen(map,22,17));
  const m=new Motion(a,0);
  let prev=a;
  for(let t=16;t<10000;t+=16){
    const p=m.sample(b,map,t,false);
    limit(prev,p,16);
    assert.ok(tileOpen(map,Math.round(p.x),Math.round(p.y)));
    prev=p;
    if(!p.moving)break;
  }
  assert.equal(prev.x,b.x);assert.equal(prev.y,b.y);
});
test('An unbroken route has no stationary frames when the arrival time varies by one frame',()=>{
  for(const local of [true,false]){
    const m=new Motion(origin,0);
    let prev=origin;
    for(let t=16;t<8*225;t+=16){
      const y=23+Math.floor((t-1)/225);
      const p=m.sample({x:18,y,d:4},map,t,local);
      limit(prev,p,16);assert.ok(p.y>prev.y);prev=p;
    }
  }
});
test('A rejected movement receipt followed by a 200 ms retry does not pause the camera',()=>{
  const m=new Motion(origin,0),guide={x:18,y:30},arrivals=[0,226,452,878,1104,1330,1556,1782];
  let prev=origin;
  for(let t=16;t<=1904;t+=16){
    const row={x:18,y:22+arrivals.filter(ms=>ms<=t).length,d:4};
    const p=m.sample(row,map,t,true,guide);
    limit(prev,p,16);assert.ok(p.y<=row.y+1&&p.y<=30);
    if(t<=1792)assert.ok(p.y>prev.y,'a continuous waypoint must not stall at '+t);
    prev=p;
  }
  assert.equal(prev.y,30);
});
test('During a longer stall, prediction stops after one legal tile and never advances a peer',()=>{
  const guide={x:18,y:30},row={x:18,y:23,d:4};
  for(const local of [true,false]){
    const m=new Motion(origin,0);
    let prev=origin;
    for(let t=16;t<=1504;t+=16){
      const p=m.sample(row,map,t,local,guide);limit(prev,p,16);prev=p;
    }
    assert.equal(prev.y,local?24:23);
    for(let t=1520;t<2100;t+=16){
      const p=m.sample(row,map,t,local,null);limit(prev,p,16);prev=p;
    }
    assert.equal(prev.y,23);
  }
});
