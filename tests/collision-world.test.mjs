import test from 'node:test';
import assert from 'node:assert/strict';
import {OnlineWorld,MemoryStore,catalog,blocked,rawBlocked,los,regionFor} from '../server/world.mjs';
const n=globalThis.ClassicNavigation;
const make=()=>({send(){},close(){}});
function wallPair(map){
 const region=regionFor(map);
 for(const [x,y] of region.cells)for(const [dx,dy] of [[2,0],[0,2],[-2,0],[0,-2]]){
  const a={x,y},b={x:x+dx,y:y+dy};
  if(region.contains(b.x,b.y)&&rawBlocked(map,x+dx/2,y+dy/2)&&!los(map,a,b))return [a,b];
 }
 return null;
}
test('all 19 terrain maps have safe reachable entry points and NPCs without clearing blocked tiles',()=>{
 assert.equal(Object.keys(catalog.MAPS).length,19);
 for(const [map,def] of Object.entries(catalog.MAPS)){
  const region=regionFor(map),raw=(x,y)=>rawBlocked(map,x,y);
  assert.ok(region.contains(...def.spawn),map);
  for(const npc of def.npcs||[])assert.ok(region.contains(npc.x,npc.y),map+' NPC');
  for(let y=2;y<38;y++)for(let x=2;x<38;x++)if(raw(x+.5,y+.5))assert.ok(blocked(map,x+.5,y+.5),map+' wall');
  // Test many actual wall-adjacent paths and high-speed movement against the raw map.
  const cases=region.cells.filter(([x,y])=>[[1,0],[0,1],[-1,0],[0,-1]].some(([dx,dy])=>raw(x+dx,y+dy))).slice(0,35);
  for(const [x,y] of cases)for(const [dx,dy] of [[2,0],[-2,0],[0,2],[0,-2],[2,2],[-2,-2]]){
   const [tx,ty]=n.sweep(raw,x,y,x+dx,y+dy,{slide:true});
   assert.ok(n.clearPoint(raw,tx,ty),map+' feet');assert.ok(n.clearSegment(raw,x,y,tx,ty),map+' swept');
  }
  const cells=region.cells;
  for(const goal of [cells[0],cells[Math.floor(cells.length/2)],cells.at(-1)]){
   const path=n.route({x:def.spawn[0],y:def.spawn[1],tx:goal[0],ty:goal[1],blocked:raw});
   assert.ok(path.length||Math.hypot(def.spawn[0]-goal[0],def.spawn[1]-goal[1])<.01,map+' connected route');
   const chain=[def.spawn,...path];for(let i=1;i<chain.length;i++)assert.ok(n.clearSegment(raw,...chain[i-1],...chain[i]),map+' route');
  }
 }
});
test('online player attack/spell and ranged monster cannot damage across actual dungeon walls',async()=>{
 let time=10000;const w=await new OnlineWorld(new MemoryStore(),{clock:()=>time,random:()=>.2}).start();
 await w.join('archer',make(),{name:'Archer',cls:'elf'});
 const p=w.player('archer'),map='gludio_d1',pair=wallPair(map);assert.ok(pair);const [a,b]=pair;
 p.map=map;Object.assign(p,a);p.spells=['sp_ebolt'];p.mp=40;p.hp=p.maxHp;
 const room=w.room(map);room.mobs.clear();room.lastRefill=time;const mob={id:'wall-test-monster',name:'Test',hp:100,maxHp:100,attack_type:'ranged',atk:30,min_atk:30,max_atk:30,lastAtk:0,aggroAccount:'archer',...b};room.mobs.set(mob.id,mob);
 const arrow=p.inventory.arrow,mp=p.mp,hp=p.hp;
 assert.ok(!los(map,p,mob)&&!los(map,mob,p));
 await assert.rejects(()=>w.handle('archer',{type:'attack',target:mob.id}),/공격 대상/);
 await assert.rejects(()=>w.handle('archer',{type:'spell',target:mob.id,spell:'sp_ebolt'}),/공격 대상/);
 assert.equal(p.inventory.arrow,arrow);assert.equal(p.mp,mp);assert.equal(mob.hp,100);
 time+=100; await w.tick();assert.equal(p.hp,hp);assert.ok(!blocked(map,mob.x,mob.y));
 assert.ok(n.clearSegment((x,y)=>rawBlocked(map,x,y),b.x,b.y,mob.x,mob.y));
 // Positive control: identical floor, visible ranged target is hittable.
 const nearby=regionFor(map).cells.find(([x,y])=>Math.hypot(x-p.x,y-p.y)>.5&&Math.hypot(x-p.x,y-p.y)<2&&los(map,p,{x,y}));
 assert.ok(nearby);[mob.x,mob.y]=nearby;await w.handle('archer',{type:'attack',target:mob.id});
 assert.ok(mob.hp<100);assert.equal(p.inventory.arrow,arrow-1);
});
