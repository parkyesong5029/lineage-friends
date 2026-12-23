import {test,after,before} from 'node:test';
import assert from 'node:assert/strict';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {initializeApp,deleteApp,setLogLevel} from 'firebase/app';
import {getAuth,connectAuthEmulator,signInWithCredential,signOut,GoogleAuthProvider} from 'firebase/auth';
import {getDatabase,connectDatabaseEmulator,goOffline,goOnline} from 'firebase/database';
import {setTimeout as wait} from 'node:timers/promises';
import {content} from '../tools/content.mjs';
import {json} from '../tools/rules.mjs';
import {FriendsWorld} from '../src/world.mjs';
import {HOME} from '../src/realm.mjs';
const ns='demo-friends-soak';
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
async function connect(id,create=true){
  const app=initializeApp({projectId:ns,apiKey:'fake-api-key',databaseURL:'https://'+ns+'.firebaseio.com'},crypto.randomUUID());
  const auth=getAuth(app);connectAuthEmulator(auth,'http://127.0.0.1:19099',{disableWarnings:true});
  const db=getDatabase(app);connectDatabaseEmulator(db,host,19000);
  const events=[],c={app,auth,db,events};clients.push(c);
  const token=JSON.stringify({sub:'soak'+id,email:'soak'+id+'@example.test',email_verified:true});
  await signInWithCredential(auth,GoogleAuthProvider.credential(token));
  const world=c.world=new FriendsWorld(db,auth.currentUser.uid,maps,(type,payload)=>events.push({type,payload}));
  const saved=await world.load();
  if(create){assert.equal(saved,null);await world.create('검증'+id,id%2?'elf':'knight');}
  else assert.equal(saved.name,'검증'+id);
  await world.join();
  await within(()=>world.ready&&world.zone,'join');
  return world;
}
test('One hour of active sessions in the isolated emulator, followed by disconnect, resume and sign-in', {timeout:3780000},async()=>{
  const team=await Promise.all(Array.from({length:5},(_,i)=>connect(i+1)));
  const seen=()=>team.every(w=>w.ready&&Object.keys(w.peers).length===4);
  await within(seen,'all five');
  const start=Date.now(),duration=3600000;
  console.log('Connected at',new Date().toISOString());
  for(const w of team)await w.use('buy_potions');
  const saved=team.map(w=>({...w.p.pos}));
  let round=0,last=-1;
  do{
    const who=round%team.length,w=team[who],p=saved[who];
    const next=p.x===w.p.pos.x?p.x+1:p.x;
    w.walk(next,p.y);
    await within(()=>w.p.pos.x===next&&team.every(t=>t===w||t.peers[w.uid]?.x===next),'movement visible to all');
    await within(seen,'all connected');
    const minute=Math.floor((Date.now()-start)/60000);
    if(minute%5===0&&last!==minute){
      console.log('Minutes',minute,'peers',Object.keys(w.peers).length,'moves',round+1);
      last=minute;
    }
    round++;
    await wait(Math.max(0,Math.min(10000,start+duration-Date.now())));
  }while(Date.now()-start<duration);
  await team[0].say('reconnect');
  await within(()=>clients.slice(1).every(c=>c.events.some(e=>e.type==='chat'&&e.payload.text==='reconnect')),'chat');
  const savedTeam=team.map(w=>structuredClone(w.p));
  goOffline(team[0].db);
  await within(()=>!team[1].peers[team[0].uid]&&!team[0].online,'disconnect');
  goOnline(team[0].db);
  await within(seen,'connected after an hour');
  await Promise.all(team.map(w=>w.leave()));
  const restored=await Promise.all(Array.from({length:5},(_,i)=>connect(i+1,false)));
  for(const [i,w] of restored.entries()){
    assert.deepEqual(w.p.pos,savedTeam[i].pos);
    assert.deepEqual(w.p.wallet,savedTeam[i].wallet);
    assert.equal(w.p.wallet.coins,99970);
  }
  console.log('Verified seconds',Math.floor((Date.now()-start)/1000), 'saved accounts',restored.length);
});
