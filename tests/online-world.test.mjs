import test from 'node:test';
import assert from 'node:assert/strict';
import {OnlineWorld,MemoryStore,catalog,blocked} from '../server/world.mjs';
const mock=()=>({events:[],send(o){this.events.push(o);},close(){}});
async function fixture(){
 const store=new MemoryStore();let now=10000;const world=await new OnlineWorld(store,{clock:()=>now,random:()=>.25}).start();
 for(let i=1;i<=5;i++)await world.join('p'+i,mock(),{name:'Player'+i,cls:'knight'});
 return {world,store,time:()=>now,advance:n=>now+=n};
}
test('five fresh players, sixth rejected; no solo state import',async()=>{
 const {world}=await fixture();assert.equal(world.clients.size,5);assert.equal(world.snapshot('p1').players.length,4);
 await assert.rejects(()=>world.join('p6',mock(),{name:'Player6',cls:'elf'}),/정원/);
 assert.equal(world.player('p1').inventory.pot_red,5);assert.equal(world.player('p1').adena,100000);
});
test('two-party trade revision and atomic persistence, malicious quantities rejected',async()=>{
 const {world:w,store}=await fixture();const a=w.player('p1'),b=w.player('p2');
 await w.handle('p1',{type:'tradeRequest',target:b.id});const tr=w.tradeFor('p1');
 await w.handle('p2',{type:'tradeAccept',id:tr.id});
 await assert.rejects(()=>w.handle('p1',{type:'tradeOffer',id:tr.id,rev:0,items:[{id:'pot_red',qty:-1}]}),/오류/);
 await assert.rejects(()=>w.handle('p1',{type:'tradeOffer',id:tr.id,rev:0,items:[{id:'pot_red',qty:6}]}),/부족/);
 await assert.rejects(()=>w.handle('p3',{type:'tradeConfirm',id:tr.id,rev:0}),/유효하지/);
 await w.handle('p1',{type:'tradeOffer',id:tr.id,rev:0,items:[{id:'pot_red',qty:2}]});
 await w.handle('p1',{type:'tradeConfirm',id:tr.id,rev:1});assert.equal(a.inventory.pot_red,5);
 await w.handle('p2',{type:'tradeOffer',id:tr.id,rev:1,items:[{id:'adena',qty:35}]});assert.deepEqual(tr.ready,{});
 await assert.rejects(()=>w.handle('p1',{type:'tradeConfirm',id:tr.id,rev:1}),/최신/);
 await w.handle('p1',{type:'tradeConfirm',id:tr.id,rev:2});await w.handle('p2',{type:'tradeConfirm',id:tr.id,rev:2});
 assert.equal(a.inventory.pot_red,3);assert.equal(b.inventory.pot_red,7);assert.equal(a.adena,100035);assert.equal(b.adena,99965);assert.equal(w.tradeFor('p1'),undefined);
 await assert.rejects(()=>w.handle('p2',{type:'tradeConfirm',id:tr.id,rev:2}),/유효하지/);
 const reopened=await new OnlineWorld(store).start();assert.equal(reopened.player('p1').adena,100035);assert.equal(reopened.player('p2').inventory.pot_red,7);
});
test('trade cancelled by disconnect and map change, offers never deducted',async()=>{
 const {world:w}=await fixture();const a=w.player('p1'),b=w.player('p2');
 await w.handle('p1',{type:'tradeRequest',target:b.id});let tr=w.tradeFor('p1');
 await w.handle('p2',{type:'tradeAccept',id:tr.id});await w.handle('p1',{type:'tradeOffer',id:tr.id,rev:0,items:[{id:'pot_red',qty:2}]});
 w.disconnect('p2',w.clients.get('p2'));assert.equal(w.tradeFor('p1'),undefined);assert.equal(a.inventory.pot_red,5);
 await w.join('p2',mock());await w.handle('p1',{type:'tradeRequest',target:b.id});await w.handle('p1',{type:'use',item:'scr_map_ti_field'});assert.equal(a.map,'ti_field');assert.equal(w.tradeFor('p1'),undefined);
 await assert.rejects(()=>w.handle('p1',{type:'tradeRequest',target:b.id}),/가까이/);
});
test('shared bosses one kill, restart-safe deadline, independent captain',async()=>{
 const {world:w,store,time,advance}=await fixture();
 const a=w.player('p1'),b=w.player('p2');
 for(const p of [a,b]){w.add(p,'scr_gd7',1);w.add(p,'scr_ad4',1);}
 await w.handle('p1',{type:'use',item:'scr_gd7'});await w.handle('p2',{type:'use',item:'scr_gd7'});
 const room=w.room('gludio_d7'),dk=room.mobs.get('boss');
 assert.equal(dk.hp,20000);assert.equal(w.snapshot('p1').mobs.filter(m=>m.isBoss).length,1);assert.equal(w.snapshot('p2').mobs.find(m=>m.isBoss).hp,20000);
 const pos={x:dk.x,y:dk.y};Object.assign(a,pos);Object.assign(b,pos);dk.hp=1;
 await w.handle('p1',{type:'attack',target:'boss'});await assert.rejects(()=>w.handle('p2',{type:'attack',target:'boss'}),/공격 대상/);
 const deadline=w.state.bosses.gludio_d7.deadline;assert.ok(deadline>=time()+14400000&&deadline<=time()+21600000);assert.equal(room.mobs.has('boss'),false);
 const cp=w.state.drops.gludio_d7.find(x=>x.item==='adena');await w.handle('p1',{type:'pickup',id:cp.id});await assert.rejects(()=>w.handle('p2',{type:'pickup',id:cp.id}),/가까운/);
 await w.handle('p2',{type:'use',item:'scr_ad4'});const cap=w.room('ant_d4').mobs.get('boss');assert.equal(cap.hp,3500);
 Object.assign(b,{x:cap.x,y:cap.y});cap.hp=1;advance(1001);await w.handle('p2',{type:'attack',target:'boss'});const deadline2=w.state.bosses.ant_d4.deadline;assert.ok(deadline2>=time()+7200000&&deadline2<=time()+14400000);
 const restart=await new OnlineWorld(store,{clock:time,random:()=>.25}).start();await restart.join('p1',mock());await restart.join('p2',mock());assert.equal(restart.room('gludio_d7').mobs.has('boss'),false);assert.equal(restart.room('ant_d4').mobs.has('boss'),false);
 assert.equal(restart.state.bosses.gludio_d7.deadline,deadline);assert.equal(restart.state.bosses.ant_d4.deadline,deadline2);
 advance(deadline2-time());restart.refill('ant_d4');assert.equal(restart.room('ant_d4').mobs.get('boss').hp,3500);restart.refill('gludio_d7');assert.equal(restart.room('gludio_d7').mobs.has('boss'),false);
 advance(deadline-time());restart.refill('gludio_d7');restart.refill('gludio_d7');assert.equal(restart.snapshot('p1').mobs.filter(x=>x.isBoss).length,1);
});
test('no client position or inventory injection; map scroll consumed and all 11 counts match',async()=>{
 const {world:w}=await fixture();await assert.rejects(()=>w.handle('p1',{type:'grant',item:'adena',qty:999}),/지원하지/);
 await assert.rejects(()=>w.handle('p1',{type:'move',x:9999,y:9999}),/이동/);
 for(const [map,m] of Object.entries(catalog.MAPS).filter(([,m])=>m.floorRule)){
  const r=w.room(map);assert.equal([...r.mobs.values()].filter(x=>!x.isBoss).length,m.maxMobs);
  for(const mob of r.mobs.values())assert.equal(blocked(map,mob.x,mob.y),false,map);
 }
 await assert.rejects(()=>w.handle('p1',{type:'use',item:'scr_gd7',target:'gludio_d7'}),/보유/);
});

test('classic typed exchange command finds exactly a nearby named player',async()=>{
 const {world:w}=await fixture();
 await assert.rejects(()=>w.handle('p1',{type:'say',text:'/교환'}),/가까운 상대/);
 await w.handle('p1',{type:'say',text:'/교환 Player2'});
 assert.equal(w.tradeFor('p1').b,'p2');
});

test('trade exceeding receiver capacity leaves both bags and currency intact',async()=>{
 const {world:w}=await fixture(),a=w.player('p1'),b=w.player('p2');
 // Fill the receiver bag to a near-limit using valid heavy inventory.
 w.add(b,'pot_red',485);
 await w.handle('p1',{type:'tradeRequest',target:b.id});const tr=w.tradeFor('p1');await w.handle('p2',{type:'tradeAccept',id:tr.id});
 w.add(a,'wp_dark_knight',1);
 await w.handle('p1',{type:'tradeOffer',id:tr.id,rev:0,items:[{id:'wp_dark_knight',qty:1}]});
 await w.handle('p2',{type:'tradeOffer',id:tr.id,rev:1,items:[{id:'adena',qty:10}]});
 await w.handle('p1',{type:'tradeConfirm',id:tr.id,rev:2});await assert.rejects(()=>w.handle('p2',{type:'tradeConfirm',id:tr.id,rev:2}),/한도/);
 assert.equal(a.inventory.wp_dark_knight,1);assert.equal(b.inventory.wp_dark_knight,undefined);assert.equal(a.adena,100000);assert.equal(b.adena,100000);
});
test('who, loc and private whisper target only the addressed character',async()=>{
 const {world:w}=await fixture();const a=w.clients.get('p1'),b=w.clients.get('p2'),c=w.clients.get('p3');
 await w.handle('p1',{type:'say',text:'/who'});assert.match(a.events.at(-1).message,/현재 5명/);
 await w.handle('p1',{type:'say',text:'/loc'});assert.match(a.events.at(-1).message,/말하는 섬/);
 const before=c.events.length;await w.handle('p1',{type:'say',text:'/귓말 Player2 hello'});
 assert.match(b.events.at(-1).message,/hello/);assert.equal(c.events.length,before);
});
test('scroll selected first, compatible target, item enhancement survives trade and restart',async()=>{
 const {world:w,store}=await fixture();
 const a=w.player('p1'),b=w.player('p2');w.add(a,'scr_dai',1);w.add(a,'scr_bzel',1);
 const weapon=a.equip.weapon;
 await assert.rejects(()=>w.handle('p1',{type:'enchant',scroll:'scr_bzel',location:'equip',target:'weapon'}),/강화할 수 없는/);
 assert.equal(a.inventory.scr_bzel,1);
 await w.handle('p1',{type:'enchant',scroll:'scr_dai',location:'equip',target:'weapon'});
 assert.equal(a.equip.weapon,weapon+'+1');assert.equal(a.inventory.scr_dai,undefined);
 await w.handle('p1',{type:'unequip',slot:'weapon'});assert.equal(a.inventory[weapon+'+1'],1);
 await w.handle('p1',{type:'tradeRequest',target:b.id});const tr=w.tradeFor('p1');await w.handle('p2',{type:'tradeAccept',id:tr.id});
 await w.handle('p1',{type:'tradeOffer',id:tr.id,rev:0,items:[{id:weapon+'+1',qty:1}]});
 await w.handle('p1',{type:'tradeConfirm',id:tr.id,rev:1});await w.handle('p2',{type:'tradeConfirm',id:tr.id,rev:1});
 assert.equal(a.inventory[weapon+'+1'],undefined);assert.equal(b.inventory[weapon+'+1'],1);
 const after=await new OnlineWorld(store).start();assert.equal(after.player('p2').inventory[weapon+'+1'],1);
});
test('level 52 elf morph uses dark elf, other class Death Knight; lower level scroll retained',async()=>{
 const {world:w}=await fixture();const p=w.player('p1');p.cls='elf';p.lv=51;w.add(p,'scr_morph',1);
 await assert.rejects(()=>w.handle('p1',{type:'use',item:'scr_morph'}),/52레벨/);assert.equal(p.inventory.scr_morph,1);
 p.lv=52;await w.handle('p1',{type:'use',item:'scr_morph'});assert.equal(w.snapshot('p1').self.morphId,'darkelf');
 const q=w.player('p2');q.lv=52;w.add(q,'scr_morph',1);await w.handle('p2',{type:'use',item:'scr_morph'});assert.equal(w.snapshot('p2').self.morphId,'deathknight');
});

test('initial settlement funds are granted only on character creation, never on reconnect or restart',async()=>{
 const store=new MemoryStore(),w=await new OnlineWorld(store).start();
 for(const [i,cls] of ['knight','elf','wizard','prince'].entries()){
  await w.join('fresh'+i,mock(),{name:'Fresh'+i,cls});
  assert.equal(w.player('fresh'+i).adena,100000);
 }
 const original=w.player('fresh0');original.adena=12345;await w.commit();
 w.disconnect('fresh0',w.clients.get('fresh0'));
 await w.join('fresh0',mock(),{name:'Ignored',cls:'elf'});
 assert.equal(w.player('fresh0').adena,12345);assert.equal(w.player('fresh0').name,'Fresh0');
 const reopened=await new OnlineWorld(store).start();await reopened.join('fresh0',mock());
 assert.equal(reopened.player('fresh0').adena,12345);
});
test('a replacement connection stops the previous route and suppresses automatic reconnect',async()=>{
 const {world:w}=await fixture();
 let closed;
 const old=w.clients.get('p1');
 old.close=(code,reason)=>{closed={code,reason};};
 const p=w.player('p1');p.moving=true;w.moves.set('p1',[[p.x+1,p.y]]);
 const fresh=mock();await w.join('p1',fresh);
 assert.deepEqual(closed,{code:4001,reason:'replaced'});
 w.disconnect('p1',old);assert.equal(w.clients.get('p1'),fresh);
 assert.equal(w.moves.has('p1'),false);assert.equal(p.moving,false);
});
test('moving cancels a pending offer and attacking faces the target on both clients',async()=>{
 const {world:w}=await fixture(),p=w.player('p1'),b=w.player('p2');
 await w.handle('p1',{type:'tradeRequest',target:b.id});
 await w.handle('p1',{type:'move',x:p.x+1,y:p.y});
 assert.equal(w.tradeFor('p1'),undefined);
 const mob={id:'adjacent',name:'Target',x:p.x+1,y:p.y,hp:999,maxHp:999,passive:true};
 w.room(p.map).mobs.set(mob.id,mob);p.dir=0;p.moving=true;
 await w.handle('p1',{type:'attack',target:mob.id});
 assert.equal(p.dir,3);assert.equal(p.moving,false);assert.equal(w.moves.has('p1'),false);
 const seen=w.snapshot('p2').players.find(other=>other.id===p.id);
 assert.equal(seen.dir,p.dir);assert.equal(seen.attackProgress,0);
});
