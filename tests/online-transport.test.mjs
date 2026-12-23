import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {WebSocket} from 'ws';
import {attachOnline,FirestoreWorldStore} from '../server/online.mjs';
import {MemoryStore} from '../server/world.mjs';
test('server lease excludes second process and fences stale saves',async()=>{
 let dbdata=null;const db={collection:()=>({doc:()=>({})}),async runTransaction(fn){
  return await fn({get:async()=>({data:()=>dbdata}),set:(ref,value,opt)=>{dbdata=opt?.merge?{...(dbdata||{}),...value}:value;},update:(ref,v)=>{dbdata={...dbdata,...v};}});
 }};
 const a=new FirestoreWorldStore(db),b=new FirestoreWorldStore(db);
 assert.equal(await a.load(),null);await assert.rejects(()=>b.load(),/사용 중/);
 const state={version:1,players:{a:{inventory:{pot_red:5}}}};await a.save(state);
 dbdata.leaseUntil=0;assert.deepEqual(await b.load(),state);
 await assert.rejects(()=>a.save({version:1,players:{}}),/lease lost/);
 await b.release();assert.deepEqual(await a.load(),state);
});
test('real websocket rejects wrong origin, forged token and wrong friend code',async()=>{
 let verifies=0;const server=http.createServer((q,r)=>r.end('ok'));
 const transport=attachOnline(server,{store:new MemoryStore(),code:'test-code-123',verifyToken:async token=>{verifies++;if(token!=='valid')throw Error('denied');return{uid:'account-a'};},logger:{error(){}}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='127.0.0.1:'+server.address().port;const wsUrl='ws://'+base+'/online/socket';const origin='http://'+base;
 async function attempt(origin,token,code){
  return new Promise((resolve,reject)=>{
   const ws=new WebSocket(wsUrl,{origin});
   ws.once('open',()=>ws.send(JSON.stringify({type:'join',token,code,name:'Test',cls:'knight'})));
   ws.once('message',raw=>{resolve(JSON.parse(raw));ws.close();});
   ws.once('error',e=>resolve({type:'rejected'}));
   setTimeout(()=>{ws.terminate();reject(Error('timeout'));},3000).unref();
  });
 }
 try{
  assert.equal((await attempt('https://foreign.example','valid','test-code-123')).type,'rejected');
  assert.equal((await attempt(origin,'valid','wrong')).type,'error');assert.equal(verifies,0);
  assert.equal((await attempt(origin,'forged','test-code-123')).type,'error');assert.equal(verifies,1);
  const ok=await attempt(origin,'valid','test-code-123');assert.equal(ok.type,'welcome');assert.equal(verifies,2);
 }finally{await transport.close();await new Promise(r=>server.close(r));}
});
