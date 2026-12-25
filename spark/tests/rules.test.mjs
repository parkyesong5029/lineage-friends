import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {setLogLevel} from 'firebase/app';
import {serverTimestamp as stamp,increment} from 'firebase/database';
import {content} from '../tools/content.mjs';
import {json} from '../tools/rules.mjs';
import {newCharacter,initialUpdates,activeHp,HOME,avatar} from '../src/realm.mjs';
import {takeSeat,spend,step,path,attack,storeItem,requestDeal,changeDeal} from '../src/actions.mjs';
setLogLevel('error');
const wait=(ms=4)=>new Promise(r=>setTimeout(r,ms));
const {maps,rulesData}=await content();
let env;
const ns='demo-friends-rules';
const google={email_verified:true,firebase:{sign_in_provider:'google.com',identities:{}}};
const uuid=()=>crypto.randomUUID();
const db=(uid,token=google)=>env.authenticatedContext(uid,token).database();
const read=async (conn,k)=>(await conn.ref(k).once('value')).val();
const write=(conn,updates)=>conn.ref().update(updates);
const readChar=(conn,uid)=>read(conn,'characters/'+uid);
async function create(uid,kind='knight'){
  const client=db(uid);
  const p=newCharacter(uid,kind,uuid(),uuid(),stamp());
  await assertSucceeds(write(client,initialUpdates(uid,p)));
  const row=await readChar(client,uid);
  await assertSucceeds(write(client,takeSeat(uid,row,p.session,stamp())));
  return {uid,client,p:row};
}
before(async()=>{
  env=await initializeTestEnvironment({projectId:ns,database:{host:'127.0.0.1',port:19000,rules:json}});
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async ctx=>ctx.database().ref('catalog/v1').set(rulesData));
});
after(async()=>env?.cleanup());
test('Only verified Google accounts may create a private character, with exact starting funds',async()=>{
  const a=await create('First');
  assert.equal(a.p.wallet.coins,100000);
  await assertFails(db('Other').ref('characters/First').once('value'));
  await assertFails(a.client.ref('characters').once('value'));
  await assertFails(env.unauthenticatedContext().database().ref('zones/'+HOME+'/live').once('value'));
  await assertFails(a.client.ref('catalog/v1').set({}));
  for(const claims of [{...google,email_verified:false},{...google,firebase:{sign_in_provider:'password',identities:{}}}]){
    const p=newCharacter('Blocked','elf',uuid(),uuid(),stamp());
    await assertFails(write(db('Blocked',claims),initialUpdates('Blocked',p)));
  }
  const p=newCharacter('Bad','elf',uuid(),uuid(),stamp());p.wallet.coins++;
  await assertFails(write(db('Bad'),initialUpdates('Bad',p)));
  await assertFails(write(db('Clone'),initialUpdates('Clone',newCharacter('FIRST','elf',uuid(),uuid(),stamp()))));
  await assertFails(a.client.ref('characters/First/wallet/coins').set(500000));
  await assertFails(a.client.ref('characters/First').remove());
  await assertFails(a.client.ref('characters/First/wallet').remove());
  await assertFails(a.client.ref('characters/First/extra').set(true));
});
test('A second tab replaces the first. A late disconnect cannot erase the new presence',async()=>{
  const {client,p,uid}=await create('Replace');
  await wait();await assertSucceeds(write(client,spend(uid,p,'buy_potions',stamp())));
  const other=db(uid),fresh=await readChar(other,uid),session=uuid();
  assert.equal(fresh.wallet.coins,99970);
  await assertSucceeds(write(other,takeSeat(uid,fresh,session,stamp())));
  await assertFails(client.ref(path(uid,p)).set(avatar(p,stamp())));
  await assertSucceeds(client.ref(path(uid,p)).remove());
  assert.deepEqual(Object.keys(await read(other,'zones/'+HOME+'/live/'+uid)),[session]);
  await assertFails(write(other,initialUpdates(uid,newCharacter(uid,'wizard',uuid(),uuid(),stamp()))));
  const reset=newCharacter('ResetOK','elf',uuid(),uuid(),stamp(),fresh.cid);
  await assertSucceeds(write(other,initialUpdates(uid,reset,{...fresh,session})));
  assert.equal((await readChar(other,uid)).wallet.coins,100000);
});
test('Map movement, warp and shop validate prices, inventory, map and wall collisions',async()=>{
  const {client,p,uid}=await create('Walker');
  await wait(200);
  await assertFails(write(client,step(uid,p,{x:26},stamp())));
  await assertSucceeds(write(client,step(uid,p,{x:p.pos.x+1},stamp())));
  const now=await readChar(client,uid);
  const forged=spend(uid,now,'buy_potions',stamp());
  forged['characters/'+uid+'/wallet'].coins++;
  await assertFails(write(client,forged));
  await assertSucceeds(write(client,spend(uid,now,'warp',stamp(),'ti_field',maps.ti_field.spawn)));
  const after=await readChar(client,uid);
  assert.equal(after.wallet.passes,2);
  await assertFails(client.ref('zones/'+HOME+'/live').once('value'));
  await assertFails(write(client,spend(uid,after,'buy_potions',stamp())));
  await assertFails(write(client,spend(uid,after,'warp',stamp(),'missing_zone',maps.ti_field.spawn)));
  await assertSucceeds(write(client,spend(uid,after,'warp',stamp(),HOME)));
});
const admin=async (k,v)=>env.withSecurityRulesDisabled(ctx=>ctx.database().ref(k).set(v));
test('Simultaneous exchanges require both parties, matching revisions and both wallet writes',async()=>{
  const a=await create('TradeA'),b=await create('TradeB'),id=uuid(),k='deals/'+id;
  const offer=requestDeal(id,a.uid,a.p,b.uid,b.p.session,stamp());
  await assertSucceeds(write(a.client,offer));
  await assertFails(write(a.client,spend(a.uid,a.p,'buy_potions',stamp())));
  await assertFails(db('Outsider').ref(k).once('value'));
  const deal=()=>read(a.client,k);
  const submit=async (actor,action,items)=>write(actor.client,changeDeal(id,await deal(),actor.uid,action,stamp(),items,increment));
  await assertFails(submit(a,'accept'));
  await assertSucceeds(submit(b,'accept'));
  await assertFails(submit(a,'offer',{potions:6}));
  await assertFails(submit(a,'offer',{coins:100001}));
  await assertSucceeds(submit(a,'offer',{potions:2}));
  await assertSucceeds(submit(a,'confirm'));
  const stale=changeDeal(id,await deal(),b.uid,'confirm',stamp(),{},increment);
  await assertSucceeds(submit(b,'offer',{coins:10}));
  await assertFails(write(b.client,stale));
  assert.equal((await deal()).phase,'offer');
  await assertSucceeds(submit(a,'confirm'));
  const finish=changeDeal(id,await deal(),b.uid,'confirm',stamp(),{},increment);
  const partial={...finish};delete partial['characters/TradeB/wallet/coins'];
  await assertFails(write(b.client,partial));
  await assertFails(write(a.client,finish));
  const results=await Promise.allSettled([write(b.client,finish),write(b.client,finish)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1,JSON.stringify(results));
  const pa=await readChar(a.client,a.uid),pb=await readChar(b.client,b.uid);
  assert.deepEqual([pa.wallet.coins,pa.wallet.potions,pb.wallet.coins,pb.wallet.potions],[100010,3,99990,7]);
  assert.equal((await deal()).phase,'done');
  assert.equal(await read(a.client,'links/'+a.uid),null);
});
test('A disconnect invalidates final confirmation and cancellation leaves both inventories intact',async()=>{
  const a=await create('LostA'),b=await create('LostB'),id=uuid(),k='deals/'+id;
  await write(a.client,requestDeal(id,a.uid,a.p,b.uid,b.p.session,stamp()));
  const submit=async (actor,action,items)=>write(actor.client,changeDeal(id,await read(a.client,k),actor.uid,action,stamp(),items,increment));
  await submit(b,'accept');await submit(a,'offer',{coins:300});await submit(a,'confirm');
  await b.client.ref(path(b.uid,b.p)).remove();
  await assertFails(submit(b,'confirm'));await assertSucceeds(submit(a,'cancel'));
  assert.equal((await readChar(a.client,a.uid)).wallet.coins,100000);
  assert.equal((await readChar(b.client,b.uid)).wallet.coins,100000);
});
test('Simultaneous monster kills have only one winner and the same monster stays dead on reconnect',async()=>{
  const a=await create('ElfA','elf'),b=await create('ElfB','elf');
  const zone='ti_field',id='m0',spec=maps[zone].mobs[id],key='zones/'+zone+'/mobs/'+id;
  const row={hp:1,at:1,by:a.uid};
  await admin(key,row);
  for(const player of [a,b]){
    const pos={x:spec.x,y:spec.y,z:zone,d:0,t:1};
    player.p.pos=pos;
    await admin('characters/'+player.uid+'/wallet/at',1);
    await admin('characters/'+player.uid+'/pos',pos);
  }
  const hit=who=>attack(who.uid,who.p,id,spec,row,false,Date.now(),stamp());
  const edited=hit(a);edited['characters/'+a.uid+'/wallet'].coins+=999;
  await assertFails(write(a.client,edited));
  await assertFails(a.client.ref(key).set({hp:0,at:stamp(),by:a.uid}));
  const results=await Promise.allSettled([write(a.client,hit(a)),write(b.client,hit(b))]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1,JSON.stringify(results));
  const state=await read(db(a.uid),key);
  assert.equal(activeHp(spec,state,Date.now()),0);
  assert.equal((await readChar(a.client,a.uid)).wallet.coins+(await readChar(b.client,b.uid)).wallet.coins,200000+spec.gold);
});
test('Shop scroll purchase, single-use enchantment and 52-level morph',async()=>{
  const {uid,client,p}=await create('Upgrade','elf');
  await wait();await write(client,spend(uid,p,'buy_bladeScroll',stamp()));
  const before=await readChar(client,uid);
  assert.equal(before.wallet.bladeScroll,1);
  await wait();await assertSucceeds(write(client,spend(uid,before,'blade',stamp())));
  await assertFails(write(client,spend(uid,before,'blade',stamp())));
  const w=await readChar(client,uid);assert.equal(w.wallet.blade,1);
  await write(client,spend(uid,w,'buy_morphScroll',stamp()));
  await assertFails(write(client,spend(uid,await readChar(client,uid),'morph',stamp())));
  await admin('characters/'+uid+'/wallet/xp',132600);
  await admin('characters/'+uid+'/wallet/lv',52);
  await assertSucceeds(write(client,spend(uid,await readChar(client,uid),'morph',stamp())));
  assert.ok((await readChar(client,uid)).wallet.morph>0);
});
test('The vault is private, conserves items and requires a reachable warehouse keeper',async()=>{
  const {client,p,uid}=await create('Vault1');
  const other=await create('Vault2');
  await assertFails(other.client.ref('characters/'+uid+'/box').once('value'));
  await assertFails(other.client.ref('characters/'+uid+'/box/coins').set(100));
  const p0={...p,pos:{...p.pos,x:20,y:22,t:1}};
  await admin('characters/'+uid+'/pos',p0.pos);
  const changes=storeItem(uid,p0,'coins',3200,false,stamp());
  const noPayment={...changes};delete noPayment['characters/'+uid+'/wallet'];
  await assertFails(write(client,noPayment));
  const extra=structuredClone(changes);extra['characters/'+uid+'/box'].coins++;
  await assertFails(write(client,extra));
  await assertSucceeds(write(client,changes));
  const stored=await readChar(db(uid),uid);
  assert.equal(stored.wallet.coins,96800);assert.equal(stored.box.coins,3200);
  assert.equal((await readChar(other.client,other.uid)).box.coins,0);
  await assertFails(write(client,changes));
  await assertSucceeds(write(client,storeItem(uid,stored,'coins',3200,true,stamp())));
  const again=await readChar(client,uid);
  assert.equal(again.wallet.coins,100000);assert.equal(again.box.coins,0);
  assert.throws(()=>storeItem(uid,again,'coins',1,true,stamp()));
  await admin('characters/'+uid+'/pos',{...p.pos,z:'ti_field',...maps.ti_field.spawn});
  await assertFails(write(client,storeItem(uid,again,'potions',2,false,stamp())));
});
test('Both warehouse keepers stand on reachable floor. The previous roof cannot be entered',async()=>{
  const {client,p,uid}=await create('Town');
  for(const z of ['ti_village','gludin']){
    const m=maps[z],keeper=m.npcs.find(n=>n.role==='ware');
    assert.equal(m.walls[keeper.y][keeper.x],'0');
    assert.equal(rulesData[z].vault[keeper.x+'_'+keeper.y],true);
    assert.ok(globalThis.ClassicNavigation.route({x:m.spawn.x+.5,y:m.spawn.y+.5,tx:keeper.x+.5,ty:keeper.y+.5,size:40,
      blocked:(x,y)=>m.walls[Math.floor(y)]?.[Math.floor(x)]!=='0'}).length);
  }
  assert.equal(maps[HOME].walls[17][22],'1');
  const pos={...p.pos,x:21,y:17,t:1};
  const start=Object.entries(rulesData[HOME].open).map(([k])=>k.split('_').map(Number))
    .find(([x,y])=>Math.max(Math.abs(x-22),Math.abs(y-17))===1);
  assert.ok(start);
  [pos.x,pos.y]=start;
  await admin('characters/'+uid+'/pos',pos);
  await assertFails(write(client,step(uid,{...p,pos},{x:22,y:17},stamp())));
});

test('A diagonal cannot cut across a blocked corner, and the server checks movement cooldown',async()=>{
  const {client,p,uid}=await create('Corner');
  const z='gludio_d3',tiles=rulesData[z].open,ok=(x,y)=>!!tiles[x+'_'+y];
  const points=Object.keys(tiles).map(k=>k.split('_').map(Number));
  const [x,y]=points.find(([x,y])=>ok(x+1,y+1)&&ok(x+1,y)&&!ok(x,y+1));
  const position={x,y,z,d:4,t:1};
  await admin('characters/'+uid+'/pos',position);
  const current={...p,pos:position};
  await assertFails(write(client,step(uid,current,{x:x+1,y:y+1},stamp())));
  await assertSucceeds(write(client,step(uid,current,{x:x+1},stamp())));
  const after=await readChar(client,uid);
  // Put the clock just inside the forbidden interval, independent of host load.
  await admin('characters/'+uid+'/pos/t',Date.now()+50);
  await assertFails(write(client,step(uid,after,{y:y+1},stamp())));
  await admin('characters/'+uid+'/pos/t',1);
  await assertSucceeds(write(client,step(uid,after,{y:y+1},stamp())));
});
test('The database rejects both bows and spells across actual dungeon walls but allows clear shots',async()=>{
  for(const [z,magic] of [['gludio_d1',false],['ant_d1',true]]){
    const {uid,client,p}=await create(magic?'WallWizard':'WallElf',magic?'wizard':'elf');
    const data=rulesData[z],tiles=Object.keys(data.open);
    const within=(mob,k)=>{const [x,y]=k.split('_').map(Number);return Math.hypot(x-mob.x,y-mob.y)<=5;};
    const [id,target]=Object.entries(data.mobs).find(([,m])=>tiles.some(k=>!m.reach[k]&&within(m,k)));
    const blocked=tiles.find(k=>!target.reach[k]&&within(target,k));
    const clear=tiles.find(k=>target.reach[k]===2);
    assert.ok(blocked&&clear);
    const prepare=async k=>{
      const [x,y]=k.split('_').map(Number);
      p.pos={x,y,z,d:1,t:1};p.wallet.at=1;
      await admin('characters/'+uid+'/pos',p.pos);
      await admin('characters/'+uid+'/wallet/at',1);
      return attack(uid,p,id,target,null,magic,Date.now(),stamp());
    };
    await assertFails(write(client,await prepare(blocked)));
    assert.equal((await readChar(client,uid)).wallet.mp,40);
    assert.equal(await read(client,'zones/'+z+'/mobs/'+id),null);
    await assertSucceeds(write(client,await prepare(clear)));
    const after=await readChar(client,uid);
    assert.equal(after.wallet.mp,magic?36:40);
    assert.equal(after.wallet.hp,120-target.attack);
    const row=await read(client,'zones/'+z+'/mobs/'+id);
    assert.equal(row.hp,target.hp-(magic?32:14));
    await assertFails(write(client,attack(uid,after,id,target,row,magic,Date.now(),stamp())));
  }
});
test('A level grants exact HP and MP, a training target stops at level five and sales conserve balances',async()=>{
  const {uid,client,p}=await create('Practice');
  const z=HOME,id='m2',target=maps[z].mobs[id],base='characters/'+uid;
  assert.equal(target.passive,true);
  const strikeOnce=async(xp,lv)=>{
    const t=Date.now()-1200;
    p.pos={z,x:target.x,y:target.y,d:4,t};
    p.wallet={...p.wallet,xp,lv,at:t,hp:35,mp:10,ore:1};
    await admin(base,p);
    const row={at:t,tick:Math.floor(t/1000)*1000,by:uid,hp:1};
    await admin('zones/'+z+'/mobs/'+id,row);
    const changes=attack(uid,p,id,target,row,true,Date.now(),stamp());
    const wrong=structuredClone(changes);wrong[base+'/wallet'].lv++;
    await assertFails(write(client,wrong));
    await assertSucceeds(write(client,changes));
    return (await readChar(client,uid)).wallet;
  };
  const levelUp=await strikeOnce(99,1);
  assert.deepEqual([levelUp.lv,levelUp.xp,levelUp.hp,levelUp.mp],[2,99+target.xp,128,42]);
  const capped=await strikeOnce(1000,5);
  assert.deepEqual([capped.lv,capped.xp,capped.hp,capped.mp,capped.coins],[5,1000,35,6,100000]);
  await admin(base+'/pos',{z,...maps[z].spawn,t:1,d:2});
  const me=await readChar(client,uid);
  await assertSucceeds(write(client,spend(uid,me,'sell',stamp())));
  const after=await readChar(client,uid);
  assert.equal(after.wallet.coins,100095);
  assert.equal(after.wallet.ore,0);
  await assertFails(write(client,spend(uid,after,'sell',stamp())));
});

test('Only the intended recipient can read a whisper. Commands cannot leak to the public feed',async()=>{
  const a=await create('Sender'),b=await create('Recipient'),c=await create('Spectator');
  const z='zones/'+HOME+'/',k=z+'inbox/'+b.uid+'/'+a.uid;
  const payload={text:'one to one',t:stamp(),n:a.p.name};
  await assertSucceeds(a.client.ref(k).set(payload));
  await assertFails(c.client.ref(k).once('value'));
  await assertFails(a.client.ref(z+'inbox').once('value'));
  assert.equal((await read(b.client,k)).text,payload.text);
  await assertFails(c.client.ref(k).set(payload));
  await assertFails(a.client.ref(z+'chat/'+a.uid).set({...payload,text:'/귓말 Recipient message'}));
  await assertFails(a.client.ref(z+'inbox/Nobody/'+a.uid).set(payload));
  await assertSucceeds(a.client.ref(k).remove());
  assert.equal(await read(b.client,k),null);
  await admin('characters/'+b.uid+'/wallet/hp',0);
  await assertFails(write(a.client,requestDeal(uuid(),a.uid,a.p,b.uid,b.p.session,stamp())));
});

test('Classic potions, buy10 bulk purchases, haste/brave buffs, tampering rejection, and legacy saves',async()=>{
  const a=await create('ClassicUser');
  const readMe=()=>readChar(a.client,a.uid);
  // Bulk x10 purchase of orange potions (110 * 10 = 1100 A)
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,await readMe(),'buy10_orangePotions',stamp())));
  let me=await readMe();
  assert.equal(me.wallet.orangePotions,10);
  assert.equal(me.wallet.coins,100000-1100);
  // Tampered buy10 paying only x1 price must fail
  await wait();
  const badBuy=spend(a.uid,me,'buy10_orangePotions',stamp());
  badBuy['characters/'+a.uid+'/wallet'].coins=me.wallet.coins-110;
  await assertFails(write(a.client,badBuy));
  // Buy green & brave potions
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,me,'buy_greenPotions',stamp())));
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,await readMe(),'buy_bravePotions',stamp())));
  me=await readMe();
  assert.equal(me.wallet.greenPotions,1);
  assert.equal(me.wallet.bravePotions,1);
  // Tampered haste without consuming green potion must fail
  await wait();
  const badHaste=spend(a.uid,me,'haste',stamp());
  badHaste['characters/'+a.uid+'/wallet'].greenPotions=1;
  await assertFails(write(a.client,badHaste));
  // Legitimate haste & brave buffs persist server timestamps
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,me,'haste',stamp())));
  me=await readMe();
  assert.equal(me.wallet.greenPotions,0);
  assert.ok(me.wallet.hasteUntil>0);
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,me,'brave',stamp())));
  me=await readMe();
  assert.equal(me.wallet.bravePotions,0);
  assert.ok(me.wallet.braveUntil>0);
  // Legacy save compatibility: strip new optional fields and verify buy/use still succeeds
  for(const f of ['orangePotions','clearPotions','mpPotions','greenPotions','bravePotions','hasteUntil','braveUntil']){
    await admin('characters/'+a.uid+'/wallet/'+f,null);
    if(!f.endsWith('Until'))await admin('characters/'+a.uid+'/box/'+f,null);
  }
  await wait();
  const legacy=await readMe();
  await assertSucceeds(write(a.client,spend(a.uid,legacy,'buy_mpPotions',stamp())));
  me=await readMe();
  assert.equal(me.wallet.mpPotions,1);
});

const OPT_WALLET=['orangePotions','clearPotions','mpPotions','greenPotions','bravePotions','hasteUntil','braveUntil'];
const OPT_BOX=['orangePotions','clearPotions','mpPotions','greenPotions','bravePotions'];
const stripKeys=(obj,keys)=>Object.fromEntries(Object.entries(obj).filter(([k])=>!keys.includes(k)));
const stripDeal=d=>stripKeys(d,['a','b'].flatMap(s=>OPT_BOX.map(k=>s+'_'+k)));

test('Old client active session (omitting new fields) can create, buy, heal, and use warehouse under new rules',async()=>{
  const uid='LegacyTab';
  const client=db(uid);
  const raw=newCharacter(uid,'knight',uuid(),uuid(),stamp());
  raw.wallet=stripKeys(raw.wallet,OPT_WALLET);
  raw.box=stripKeys(raw.box,OPT_BOX);
  await assertSucceeds(write(client,initialUpdates(uid,raw)));
  let me=await readChar(client,uid);
  await assertSucceeds(write(client,takeSeat(uid,me,raw.session,stamp())));
  // Old client buys red potion omitting all new fields
  await wait();
  const buyUpd=spend(uid,await readChar(client,uid),'buy_potions',stamp());
  buyUpd['characters/'+uid+'/wallet']=stripKeys(buyUpd['characters/'+uid+'/wallet'],OPT_WALLET);
  await assertSucceeds(write(client,buyUpd));
  // Old client uses potion when damaged, omitting all new fields
  await admin('characters/'+uid+'/wallet/hp',50);
  await wait();
  const potUpd=spend(uid,await readChar(client,uid),'potion',stamp());
  potUpd['characters/'+uid+'/wallet']=stripKeys(potUpd['characters/'+uid+'/wallet'],OPT_WALLET);
  await assertSucceeds(write(client,potUpd));
  // Old client deposits to warehouse omitting all new fields
  const keeper=maps[HOME].npcs.find(n=>n.role==='ware');
  const wx=Math.floor(keeper.x),wy=Math.floor(keeper.y);
  await admin('characters/'+uid+'/pos/x',wx);
  await admin('characters/'+uid+'/pos/y',wy);
  await wait();
  const storeUpd=storeItem(uid,await readChar(client,uid),'coins',500,false,stamp());
  storeUpd['characters/'+uid+'/wallet']=stripKeys(storeUpd['characters/'+uid+'/wallet'],OPT_WALLET);
  storeUpd['characters/'+uid+'/box']=stripKeys(storeUpd['characters/'+uid+'/box'],OPT_BOX);
  await assertSucceeds(write(client,storeUpd));
  me=await readChar(client,uid);
  assert.equal(me.box.coins,500);
  assert.equal(me.wallet.coins,100000-30-500);
});

test('In-flight legacy deals (omitting new item keys) can be cancelled or completed under new rules',async()=>{
  const a=await create('OldTraderA'),b=await create('OldTraderB');
  // Seed legacy-shaped characters (no new optional fields)
  for(const u of [a,b]){
    for(const f of OPT_WALLET)await admin('characters/'+u.uid+'/wallet/'+f,null);
    for(const f of OPT_BOX)await admin('characters/'+u.uid+'/box/'+f,null);
  }
  const pa=await readChar(a.client,a.uid),pb=await readChar(b.client,b.uid);
  // 1. Cancel an in-flight legacy deal
  const id1=uuid();
  const req1=requestDeal(id1,a.uid,pa,b.uid,pb.session,stamp());
  req1['deals/'+id1]=stripDeal(req1['deals/'+id1]);
  await assertSucceeds(write(a.client,req1));
  await wait();
  const d1=await read(a.client,'deals/'+id1);
  const cancel1=changeDeal(id1,d1,a.uid,'cancel',stamp(),{},increment);
  cancel1['deals/'+id1]=stripDeal(cancel1['deals/'+id1]);
  await assertSucceeds(write(a.client,cancel1));
  assert.equal(await read(a.client,'links/'+a.uid),null);
  // 2. Complete an in-flight legacy deal end-to-end with legacy deal payloads
  const id2=uuid();
  const req2=requestDeal(id2,a.uid,pa,b.uid,pb.session,stamp());
  req2['deals/'+id2]=stripDeal(req2['deals/'+id2]);
  await assertSucceeds(write(a.client,req2));
  await wait();
  const acc2=changeDeal(id2,await read(b.client,'deals/'+id2),b.uid,'accept',stamp(),{},increment);
  acc2['deals/'+id2]=stripDeal(acc2['deals/'+id2]);
  await assertSucceeds(write(b.client,acc2));
  await wait();
  const off2=changeDeal(id2,await read(a.client,'deals/'+id2),a.uid,'offer',stamp(),{coins:100},increment);
  off2['deals/'+id2]=stripDeal(off2['deals/'+id2]);
  await assertSucceeds(write(a.client,off2));
  await wait();
  const lock2=changeDeal(id2,await read(a.client,'deals/'+id2),a.uid,'confirm',stamp(),{},increment);
  lock2['deals/'+id2]=stripDeal(lock2['deals/'+id2]);
  await assertSucceeds(write(a.client,lock2));
  await wait();
  const fin2=changeDeal(id2,await read(b.client,'deals/'+id2),b.uid,'confirm',stamp(),{},increment);
  fin2['deals/'+id2]=stripDeal(fin2['deals/'+id2]);
  await assertSucceeds(write(b.client,fin2));
  assert.equal((await readChar(a.client,a.uid)).wallet.coins,99900);
  assert.equal((await readChar(b.client,b.uid)).wallet.coins,100100);
});


test('New client completes a legacy-shaped trade with a new potion without lost inventory',async()=>{
  const a=await create('MixedTraderA'),b=await create('MixedTraderB');
  await wait();
  await assertSucceeds(write(b.client,spend(b.uid,await readChar(b.client,b.uid),'buy_orangePotions',stamp())));
  const id=uuid(),k='deals/'+id;
  const request=requestDeal(id,a.uid,await readChar(a.client,a.uid),b.uid,b.p.session,stamp());
  request[k]=stripDeal(request[k]);
  await assertSucceeds(write(a.client,request));
  const submit=async(actor,action,amounts={})=>{await wait();return write(actor.client,changeDeal(id,await read(actor.client,k),actor.uid,action,stamp(),amounts,increment));};
  await assertSucceeds(submit(b,'accept'));
  await assertSucceeds(submit(b,'offer',{orangePotions:1}));
  await assertSucceeds(submit(a,'confirm'));
  await wait();
  const final=changeDeal(id,await read(b.client,k),b.uid,'confirm',stamp(),{},increment);
  const legacyFinal={...final};delete legacyFinal['characters/'+a.uid+'/wallet/orangePotions'];delete legacyFinal['characters/'+b.uid+'/wallet/orangePotions'];
  await assertFails(write(b.client,legacyFinal));
  await assertSucceeds(write(b.client,final));
  assert.equal((await readChar(a.client,a.uid)).wallet.orangePotions,1);
  assert.equal((await readChar(b.client,b.uid)).wallet.orangePotions,0);
  assert.equal((await read(a.client,k)).phase,'done');
});

test('Hosting-only rollback retains new potion balances when legacy clients perform old operations',async()=>{
  const a=await create('Rollback01');
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,await readChar(a.client,a.uid),'buy10_orangePotions',stamp())));
  const before=await readChar(a.client,a.uid);
  // The prior released client copied the entire wallet and edited old fields only.
  await wait();
  const legacyWallet={...before.wallet,op:'buy_potions',ref:'-',at:stamp(),actor:before.session,coins:before.wallet.coins-30,potions:before.wallet.potions+1};
  await assertSucceeds(write(a.client,{['characters/'+a.uid+'/wallet']:legacyWallet,[path(a.uid,before)]:avatar({...before,wallet:legacyWallet},stamp())}));
  const after=await readChar(a.client,a.uid);
  assert.equal(after.wallet.orangePotions,10);
  assert.equal(after.wallet.potions,before.wallet.potions+1);
  await wait();
  const dropped={...after.wallet,op:'buy_potions',at:stamp(),coins:after.wallet.coins-30,potions:after.wallet.potions+1};delete dropped.orangePotions;
  await assertFails(write(a.client,{['characters/'+a.uid+'/wallet']:dropped,[path(a.uid,after)]:avatar({...after,wallet:dropped},stamp())}));
  assert.equal((await readChar(a.client,a.uid)).wallet.orangePotions,10);
});

test('Equal-price shop selling refunds exact purchase price and rejects tampered payouts',async()=>{
  const a=await create('EqualSell');
  const readMe=()=>readChar(a.client,a.uid);
  // Buy orange potion (110 A) then sell back for exact 110 A
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,await readMe(),'buy_orangePotions',stamp())));
  let me=await readMe();
  assert.equal(me.wallet.coins,100000-110);
  // Tampered refund (+111 instead of +110) must fail
  await wait();
  const badSell=spend(a.uid,me,'sell_orangePotions',stamp());
  badSell['characters/'+a.uid+'/wallet'].coins=me.wallet.coins+111;
  await assertFails(write(a.client,badSell));
  // Valid equal-price sell restores exact starting gold
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,me,'sell_orangePotions',stamp())));
  me=await readMe();
  assert.equal(me.wallet.orangePotions,0);
  assert.equal(me.wallet.coins,100000);
  // Selling with zero stock must fail
  await wait();
  await assertFails(write(a.client,spend(a.uid,me,'sell_orangePotions',stamp())));
  // Buy weapon scroll (6000 A) and sell back for exact 6000 A
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,me,'buy_bladeScroll',stamp())));
  await wait();
  await assertSucceeds(write(a.client,spend(a.uid,await readMe(),'sell_bladeScroll',stamp())));
  me=await readMe();
  assert.equal(me.wallet.bladeScroll,0);
  assert.equal(me.wallet.coins,100000);
});
