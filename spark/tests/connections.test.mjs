import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {initializeApp,deleteApp,setLogLevel} from 'firebase/app';
import {getAuth,connectAuthEmulator,signInWithCredential,signOut,GoogleAuthProvider} from 'firebase/auth';
import {getDatabase,connectDatabaseEmulator,goOffline,goOnline} from 'firebase/database';
import {setTimeout as wait} from 'node:timers/promises';
import {content} from '../tools/content.mjs';
import {json} from '../tools/rules.mjs';
import {delayedDatabase} from './latency.mjs';
import {FriendsWorld} from '../src/world.mjs';
import {HOME,atVault,atEntry,hasSight,range,activeHp} from '../src/realm.mjs';
const ns='demo-friends-spark';
const host='127.0.0.1';
setLogLevel('error');
const {maps,rulesData}=await content();
const clients=[];
let env;
const within=async (fn,label,timeout=9000)=>{
  const start=Date.now();
  while(!fn()){
    if(Date.now()-start>timeout)throw Error('timeout: '+label);
    await wait(30);
  }
};
before(async()=>{
  env=await initializeTestEnvironment({projectId:ns,database:{host,port:19000,rules:json}});
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async ctx=>ctx.database().ref('catalog/v1').set(rulesData));
});
after(async()=>{
  await Promise.all(clients.map(async c=>{c.world?.reset();await signOut(c.auth);goOffline(c.db);await deleteApp(c.app);}));
  await env?.cleanup();
});
async function connect(id,create=true,port=19000){
  const app=initializeApp({projectId:ns,apiKey:'fake-api-key',databaseURL:'https://'+ns+'.firebaseio.com'},crypto.randomUUID());
  const auth=getAuth(app);connectAuthEmulator(auth,'http://127.0.0.1:19099',{disableWarnings:true});
  const db=getDatabase(app);connectDatabaseEmulator(db,host,port);
  const events=[],c={app,auth,db,events};clients.push(c);
  const token=JSON.stringify({sub:'tester'+id,email:'tester'+id+'@example.test',email_verified:true});
  await signInWithCredential(auth,GoogleAuthProvider.credential(token));
  const world=c.world=new FriendsWorld(db,auth.currentUser.uid,maps,(type,payload)=>events.push({type,payload}));
  const saved=await world.load();
  if(create){assert.equal(saved,null);await world.create('검증'+id,id%2?'elf':'knight');}
  else assert.equal(saved.name,'검증'+id);
  await world.join();
  await within(()=>world.ready&&world.zone,'join');
  return world;
}
test('Independent Google emulator sessions, live movement, chat, exchange, warp, reconnect and replacement',async()=>{
  const all=await Promise.all(Array.from({length:8},(_,i)=>connect(i+1)));
  const [a,b]=all;
  await within(()=>all.every(w=>Object.keys(w.peers).length===7),'all eight see each other');
  for(const w of all){assert.equal(w.p.wallet.coins,100000);assert.ok(w.peers[a.uid]||w===a);}
  await a.say('안녕');
  await within(()=>clients[1].events.some(e=>e.type==='chat'&&e.payload.text==='안녕'),'chat');
  await a.say('/귓말 '+b.p.name+' 비공개 확인');
  await within(()=>clients[1].events.some(e=>e.type==='chat'&&e.payload.privateMessage&&e.payload.text==='비공개 확인'),'whisper');
  assert.equal(clients.slice(2).some(c=>c.events.some(e=>e.type==='chat'&&e.payload.text.includes('비공개'))),false);
  assert.throws(()=>a.say('/오타 검증2 전달금지'),/명령어/);
  await a.invite(b.uid);
  await within(()=>b.deal?.phase==='request','new trade');
  await b.trade('accept');await within(()=>a.deal?.phase==='offer','trade accepted');
  await a.trade('offer',{potions:2});await within(()=>b.deal?.a_potions===2,'potions');
  await b.trade('offer',{coins:10});await within(()=>a.deal?.b_coins===10,'coins');
  await a.trade('confirm');await within(()=>b.deal?.phase==='lockA','lock A');
  await b.trade('confirm');
  await within(()=>a.p.wallet.coins===100010&&!a.deal,'exchange receipt');
  assert.equal(b.p.wallet.coins,99990);
  assert.equal(b.p.wallet.potions,7);
  const x=a.p.pos.x+1;
  a.walk(x,a.p.pos.y);
  await within(()=>b.peers[a.uid].x===x,'remote movement');
  await a.use('warp','ti_field');
  await within(()=>a.zone==='ti_field'&&!b.peers[a.uid]&&Object.keys(a.peers).length===0,'different maps');
  await a.use('warp',HOME);
  await within(()=>b.peers[a.uid],'back in town');
  goOffline(b.db);
  await within(()=>!a.peers[b.uid]&&!b.online,'stale presence removed');
  await assert.rejects(b.use('buy_potions'),/연결/);
  const beforeReconnect=b.p.wallet.coins;
  const register=b.guardDisconnect.bind(b);
  let resume,guarded=false;
  const pending=new Promise(done=>{resume=done;});
  b.guardDisconnect=async p=>{guarded=true;await pending;return register(p);};
  goOnline(b.db);
  await within(()=>guarded,'onDisconnect is being registered');
  assert.equal(b.ready,false);
  await assert.rejects(b.use('buy_potions'),/연결/);
  resume();
  await within(()=>!!a.peers[b.uid]&&b.ready,'automatic reconnect');
  assert.equal(b.p.wallet.coins,beforeReconnect);
  const again=await connect(2,false);
  await within(()=>!b.open&&a.peers[b.uid]?.sid===again.session,'duplicate client displaced');
  assert.equal(again.p.wallet.coins,99990);assert.equal(again.p.wallet.potions,7);
  assert.equal(Object.keys(a.peers).length,7);
  await again.leave();await within(()=>!a.peers[b.uid],'manual leave');
  await wait(400);assert.equal(b.open,false);
  // End every session, including the displaced one, and hydrate all eight
  // private records again from fresh Auth and Database app instances.
  const saved=all.map(w=>structuredClone(w.p));
  await Promise.all(all.map(w=>w.leave()));
  const restored=await Promise.all(all.map((_,i)=>connect(i+1,false)));
  await within(()=>restored.every(w=>Object.keys(w.peers).length===7),'eight fresh logins');
  for(const [i,w] of restored.entries()){
    assert.equal(w.p.cid,saved[i].cid);
    assert.notEqual(w.p.session,saved[i].session);
    for(const field of ['name','kind','wallet','box','pos'])assert.deepEqual(w.p[field],saved[i][field]);
  }
  assert.equal(restored[0].p.wallet.potions,3);
  assert.equal(restored[1].p.wallet.potions,7);
  await Promise.all(restored.map(w=>w.leave()));
});
test('One tap approaches a target once, broadcasts the strike, and stops in range of town services',async()=>{
  const a=await connect(9),b=await connect(10);
  await within(()=>a.peers[b.uid]&&b.peers[a.uid],'peers');
  const id='m0',target=b.map.mobs[id];
  b.approach(id);
  b.walk(b.p.pos.x,b.p.pos.y);
  await within(()=>!b.walking,'manual input cancels pending strike');
  assert.equal(b.mobs[id],undefined);
  b.approach(id);
  await within(()=>!b.walking&&a.mobs[id]?.by===b.uid,'hit visible to the second account');
  const at=b.p.pos;
  assert.ok(Math.hypot(at.x-target.x,at.y-target.y)<=range(b.p.kind));
  assert.ok(hasSight(b.map,at,target));
  assert.equal(activeHp(target,a.mobs[id],Date.now()),target.hp-17);
  assert.equal(a.peers[b.uid].d,at.d);
  b.visit('vault');
  await within(()=>!b.walking&&atVault(b.map,b.p.pos.x,b.p.pos.y),'vault');
  await b.vault('coins',2024);
  assert.equal(b.p.box.coins,2024);
  b.visit('market');
  await within(()=>!b.walking&&atEntry(b.map,b.p.pos.x,b.p.pos.y),'shop');
  await b.use('buy_potions');
  assert.equal(b.p.wallet.coins,97946);
  assert.equal(a.mobs[id].hp,target.hp-17);
  assert.equal(a.p.wallet.coins,100000);
  await a.leave();await b.leave();
});
test('Movement, redirect and attack stay responsive with delayed receipts, and the server restores each action once',async()=>{
  const w=await connect(11),peer=await connect(12);
  await within(()=>w.peers[peer.uid]&&peer.peers[w.uid],'starting pair');
  w.walk(18,21);await within(()=>!w.walking,'fixed starting tile');
  const events=clients.find(c=>c.world===w).events;
  const remote=clients.find(c=>c.world===peer).events;
  const original=w.send.bind(w);
  const receipts=[];
  let gate,release;
  const pause=()=>{gate=new Promise(resolve=>{release=resolve;});};
  const resume=()=>{release();gate=null;};
  w.send=async batch=>{
    const hold=gate;
    const op=batch['characters/'+w.uid+'/wallet']?.op||'walk';
    receipts.push({op,started:performance.now(),tile:batch['characters/'+w.uid+'/pos']});
    await original(batch);
    if(hold)await hold;
  };
  // Stop completion of every callback. The first three legal positions
  // should reach the other player, without a fourth speculative step.
  pause();
  w.walk(18,29);
  await within(()=>peer.peers[w.uid].y===24,'remote third step without any local receipt',3500);
  assert.equal(w.input.pending.size,3);
  assert.equal(receipts.length,3);
  await wait(300);
  assert.equal(peer.peers[w.uid].y,24);
  w.walk(18,21);
  resume();
  await within(()=>!w.walking&&peer.peers[w.uid].y===21,'redirect uses latest target');
  assert.deepEqual(receipts.map(r=>r.tile.y),[22,23,24,23,22,21]);
  const id='m3',start=w.map.mobs[id].hp;
  const effects=(list,type)=>list.filter(e=>e.type===type&&e.payload?.id===id&&e.payload.by===w.uid).length;
  pause();
  w.approach(id);
  await within(()=>effects(events,'attack')===1&&effects(remote,'attack')===1,'predicted strike and peer');
  assert.equal(w.input.pending.size,1);
  assert.equal(peer.mobs[id].hp,start-14);
  // Repeated taps collapse into a single pending intent, which a ground
  // tap replaces, even while the first attack is still being saved.
  w.approach(id);w.approach(id);w.walk(18,22);
  await within(()=>peer.peers[w.uid].y===22,'step before attack receipt');
  assert.equal(receipts.filter(r=>r.op==='strike').length,1);
  assert.equal(w.input.pending.size,2);
  resume();
  await within(()=>!w.walking,'outstanding writes finished');
  await wait(900);
  assert.equal(effects(events,'attack'),1);assert.equal(effects(remote,'attack'),1);
  assert.equal(w.mobs[id].hp,start-14);
  const last=w.p;
  await w.leave();
  const again=await connect(11,false);
  await within(()=>again.mobs[id]?.hp===start-14,'shared hit survives login');
  assert.deepEqual(again.p.pos,last.pos);assert.deepEqual(again.p.wallet,last.wallet);
  assert.equal(again.p.wallet.coins,100000);
  await again.leave();await peer.leave();
});
test('A failed move recalculates from the restored tile, and disconnect cancels the remaining route',async()=>{
  const w=await connect(13),peer=await connect(14);
  await within(()=>w.peers[peer.uid]&&peer.peers[w.uid],'online pair');
  w.walk(18,21);await within(()=>!w.walking,'approach fixed test tile');
  const move=w.move.bind(w);let rejected=0;
  w.move=async tile=>{
    if(!rejected){
      rejected++;await wait(50);throw Error('temporary stale step');
    }
    await move(tile);
  };
  w.walk(18,22);
  await within(()=>w.input.pending.size===1,'submitted step');
  assert.equal(w.displayPos.y,22);
  await within(()=>w.input.pending.size===0,'initial correction');
  assert.equal(w.p.pos.y,21);
  assert.equal(w.displayPos.y,22,'the rejected echo never pulls the camera backwards');
  await within(()=>!w.walking,'retry completes');
  assert.equal(rejected,1);
  assert.equal(w.p.pos.x,18);assert.equal(w.p.pos.y,22);
  assert.deepEqual(w.displayPos,w.p.pos);
  const start=w.p.pos.y;
  w.walk(18,30);
  await within(()=>peer.peers[w.uid].y===start+1,'first granted step');
  goOffline(w.db);await within(()=>!w.online&&!peer.peers[w.uid],'network loss');
  assert.equal(w.goal,null);
  goOnline(w.db);await within(()=>w.ready&&peer.peers[w.uid],'network restored');
  const y=w.p.pos.y;
  await wait(750);
  assert.equal(w.p.pos.y,y);assert.equal(peer.peers[w.uid].y,y);
  assert.ok(y<30);
  await w.leave();await peer.leave();
});
test('A 450 ms round trip allows overlapping steps and one immediate local cast, confirmed once by the server',async t=>{
  const link=await delayedDatabase(225);
  const [caster,peer]=await Promise.all([connect(15,true,link.port),connect(16)]);
  try{
    await within(()=>caster.peers[peer.uid]&&peer.peers[caster.uid],'delayed joins');
    const actions=clients.find(c=>c.world===caster).events;
    const seen=clients.find(c=>c.world===peer).events;
    caster.walk(18,21);await within(()=>!caster.walking,'initial delayed position');
    const times=[];
    const send=caster.send.bind(caster);
    caster.send=async batch=>{
      const entry={start:performance.now()};
      times.push(entry);
      await send(batch);
      entry.end=performance.now();
    };
    caster.walk(18,29);
    await within(()=>!caster.walking&&peer.peers[caster.uid].y===29,'long waypoint',12000);
    assert.equal(times.length,8);
    const intervals=times.slice(1).map((next,i)=>next.start-times[i].start);
    const avg=a=>Math.round(a.reduce((x,y)=>x+y,0)/a.length);
    const rtt=avg(times.map(x=>x.end-x.start));
    assert.ok(rtt>=420,'the transport must actually be delayed');
    assert.ok(times[1].start<times[0].end,'second predicted tile before first ACK');
    assert.ok(avg(intervals)<315,'cadence must remain faster than the network');
    caster.walk(18,21);await within(()=>!caster.walking&&peer.peers[caster.uid].y===21,'return',12000);
    const id='m3',before=caster.mobs[id]?.hp||caster.map.mobs[id].hp;
    const effects=list=>list.filter(e=>e.type==='attack'&&e.payload.by===caster.uid&&e.payload.id===id);
    const start=performance.now();
    caster.approach(id,true);
    await within(()=>effects(actions).length===1,'instant local cast');
    const drawn=Math.round(performance.now()-start);
    assert.ok(drawn<200);
    assert.equal(effects(seen).length,0);
    assert.equal(caster.p.wallet.mp,36);
    await within(()=>!caster.walking&&effects(seen).length===1,'one server confirmation');
    assert.equal(effects(actions).length,1);
    assert.equal(peer.mobs[id].hp,before-20);
    assert.equal(caster.p.wallet.mp,36);
    const state=structuredClone(caster.p);
    await caster.leave();
    const again=await connect(15,false);
    assert.deepEqual(again.p.pos,state.pos);
    assert.deepEqual(again.p.wallet,state.wallet);
    await again.leave();await peer.leave();
    t.diagnostic('Observed '+rtt+' ms mean receipt, '+avg(intervals)+' ms mean step, local cast within '+drawn+' ms');
  }finally{goOffline(caster.db);link.close();}
});
