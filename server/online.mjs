import {randomUUID,timingSafeEqual} from 'node:crypto';
import {WebSocketServer,WebSocket} from 'ws';
import {OnlineWorld} from './world.mjs';
import {ownedOnlineSettings} from './owned-config.mjs';
const LEASE_MS=65000;
export class FirestoreWorldStore {
 constructor(db,world='friends-v1'){this.db=db;this.ref=db.collection('onlineWorlds').doc(world);this.owner=randomUUID();}
 async load(){
  return this.db.runTransaction(async tx=>{
   const snap=await tx.get(this.ref),r=snap.data()||{},t=Date.now();
   if(r.owner&&r.owner!==this.owner&&r.leaseUntil>t)throw Error('기존 게임 서버에서 월드를 사용 중입니다.');
   tx.set(this.ref,{owner:this.owner,leaseUntil:t+LEASE_MS},{merge:true});
   return r.stateJson?JSON.parse(r.stateJson):null;
  });
 }
 async save(state){
  const json=JSON.stringify(state);
  if(Buffer.byteLength(json)>800000)throw Error('World state limit reached');
  await this.db.runTransaction(async tx=>{
   const r=(await tx.get(this.ref)).data();
   if(!r||r.owner!==this.owner)throw Error('World lease lost');
   tx.set(this.ref,{stateJson:json,owner:this.owner,leaseUntil:Date.now()+LEASE_MS},{merge:true});
  });
 }
 async renew(){
  await this.db.runTransaction(async tx=>{const r=(await tx.get(this.ref)).data();if(r?.owner!==this.owner)throw Error('World lease lost');tx.update(this.ref,{leaseUntil:Date.now()+LEASE_MS});});
 }
 async release(){await this.db.runTransaction(async tx=>{const r=(await tx.get(this.ref)).data();if(r?.owner===this.owner)tx.update(this.ref,{leaseUntil:0});});}
}
const compare=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const originAllowed=(request,origins)=>{
 if(!request.headers.origin)return false;
 try{const origin=new URL(request.headers.origin);return origins.length?origins.includes(origin.origin):origin.host===request.headers.host&&['http:','https:'].includes(origin.protocol);}catch{return false;}
};
export function attachOnline(server,{store,verifyToken,code,origins=[],maxPlayers=5,clock,random,logger=console}){
 if(typeof code!=='string'||code.length<8)throw Error('ONLINE_ROOM_CODE must be at least 8 characters');
 const wss=new WebSocketServer({noServer:true,maxPayload:16384,perMessageDeflate:false});
 let world=null,initializing=null,lastAttempt=0,error='',busy=false,closed=false;
 const getWorld=async()=>{
  if(world&&!world.failed){
   if(store.renew){try{await world.enqueue(()=>store.renew());}catch{world.failed=true;for(const c of world.clients.values())c.close?.();}}
   if(!world.failed)return world;
  }
  if(initializing)return initializing;
  if(Date.now()-lastAttempt<3000)throw Error('월드 연결 준비 중입니다. 잠시 후 재시도하세요.');
  lastAttempt=Date.now();
  initializing=(async()=>{try{world=await new OnlineWorld(store,{maxPlayers,clock,random}).start();error='';return world;}catch(e){error='월드 저장소 연결 실패 또는 다른 서버가 운영 중입니다.';logger.error('Online world startup failed:',e.message);throw Error(error);}finally{initializing=null;}})();
  return initializing;
 };
 const status=()=>({enabled:true,ready:!!world&&!world.failed,online:world?.clients.size||0,maxPlayers,error});
 server.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/online/socket'){socket.destroy();return;}
  if(!originAllowed(req,origins)||wss.clients.size>=20){socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');socket.destroy();return;}
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
 });
 wss.on('connection',ws=>{
  let account=null,joined=false,authenticating=false,activeWorld=null,alive=true,lastWindow=Date.now(),count=0;
  const conn={send:o=>{if(ws.readyState===WebSocket.OPEN){if(ws.bufferedAmount>512000){ws.close(1013,'slow connection');return;}ws.send(JSON.stringify(o));}},close:(code=1000,reason='reconnect')=>ws.close(code,reason)};
  const authTimer=setTimeout(()=>{if(!joined)ws.close(1008,'authentication timeout');},15000);
  ws.on('pong',()=>{alive=true;}); ws.isAlive=()=>alive;ws.markPing=()=>{alive=false;};
  ws.on('message',async raw=>{
   if(Date.now()-lastWindow>1000){lastWindow=Date.now();count=0;}
   if(++count>20){ws.close(1008,'rate limit');return;}
   try{
    const m=JSON.parse(raw.toString());
    if(!joined){
     if(authenticating||m.type!=='join'||typeof m.token!=='string'||m.token.length>8192||!compare(m.code,code))throw Error('로그인 및 방 코드가 필요합니다.');
     authenticating=true;
     try{
      let claims;try{claims=await verifyToken(m.token);}catch{throw Error('Google 계정 인증에 실패했습니다.');}if(!claims?.uid||ws.readyState!==WebSocket.OPEN)throw Error('인증에 실패했습니다.');
      account=claims.uid;activeWorld=await getWorld();if(ws.readyState!==WebSocket.OPEN)return;
      await activeWorld.enqueue(async()=>{if(ws.readyState!==WebSocket.OPEN)return;await activeWorld.join(account,conn,{name:m.name,cls:m.cls});joined=true;clearTimeout(authTimer);});
     }finally{authenticating=false;}return;
    }
    if(activeWorld.clients.get(account)!==conn)throw Error('이전 접속입니다.');
    await activeWorld.enqueue(async()=>{if(activeWorld.clients.get(account)!==conn)return;await activeWorld.handle(account,m);activeWorld.broadcast();});
   }catch(e){conn.send({type:'error',message:e?.message||'요청 처리 실패'});}
  });
  ws.on('error',()=>{});ws.on('close',()=>{clearTimeout(authTimer);if(!closed&&activeWorld&&account)activeWorld.enqueue(async()=>{activeWorld.disconnect(account,conn);activeWorld.rememberBosses();await activeWorld.commit();activeWorld.broadcast();}).catch(()=>{});});
 });
 const tick=setInterval(()=>{
  if(closed||busy||!world||world.failed||!world.clients.size)return;
  busy=true;world.enqueue(()=>world.tick()).catch(e=>logger.error('World tick:',e.message)).finally(()=>{busy=false;});
 },100);tick.unref();
 const heartbeat=setInterval(()=>{
  for(const ws of wss.clients){if(!ws.isAlive?.()){ws.terminate();continue;}ws.markPing?.();ws.ping();}
  if(world&&!world.failed&&world.clients.size&&store.renew)world.enqueue(()=>store.renew()).catch(e=>{world.failed=true;for(const c of world.clients.values())c.close?.();logger.error('Online lease:',e.message);});
 },20000);heartbeat.unref();
 return {status,close:async()=>{
  closed=true;clearInterval(tick);clearInterval(heartbeat);
  for(const ws of wss.clients)ws.terminate();
  if(world&&!world.failed){await world.enqueue(async()=>{world.rememberBosses();await world.commit();await store.release?.();}).catch(()=>{});}
  wss.close();
 }};
}
export async function enableOnline(server,config){
 const {initializeApp,applicationDefault}=await import('firebase-admin/app');
 const {getAuth}=await import('firebase-admin/auth');
 const {getFirestore}=await import('firebase-admin/firestore');
 const {project,database,allowed:allow,code}=ownedOnlineSettings(process.env,config);
 const app=initializeApp({credential:applicationDefault(),projectId:project},'lineage-online');
 const db=getFirestore(app,database);
 const verifyToken=async token=>{
  const c=await getAuth(app).verifyIdToken(token,true);
  if(c.email_verified!==true||!c.email||(allow.length&&!allow.includes(c.email.toLowerCase())))throw Error('허용된 Google 계정으로 로그인하세요.');
  return {uid:c.uid};
 };
 return attachOnline(server,{store:new FirestoreWorldStore(db),verifyToken,code,origins:(process.env.ONLINE_ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean)});
}
