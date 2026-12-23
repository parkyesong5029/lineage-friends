import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
await import('../public/dungeon-rules.js');
await import('../public/classic-navigation.js');
export const catalog=JSON.parse(fs.readFileSync(new URL('./online-catalog.json',import.meta.url)));
const {ITEMS,MAPS,CLASSES,SPELLS,MOB_SPR_KEY}=catalog;
const context=vm.createContext({window:{}});
vm.runInContext(fs.readFileSync(new URL('../public/maps/maps_meta.js',import.meta.url),'utf8'),context);
const maps=context.window.L163_MAPS;
const alias={ant_d3:'ant_d1',ant_d4:'ant_d2'};
const own=(obj,key)=>Object.hasOwn(obj,key);
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const direction=(dx,dy)=>[2,3,4,5,6,7,0,1][(Math.round(Math.atan2(dx+dy,dx-dy)/(Math.PI/4))+8)%8];
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const BAG_TYPES=100,BAG_WEIGHT=500;
const itemBase=k=>typeof k==='string'?k.replace(/\+[1-9][0-9]?$/,''):'';
const itemSpec=k=>{const base=itemBase(k);if(!own(ITEMS,base))return null;const it=ITEMS[base];if(k!==base&&it.type!=='equip')return null;return it;};
const enchant=k=>Number(typeof k==='string'&&k.match(/\+([1-9][0-9]?)$/)?.[1])||0;
const variant=(k,n)=>itemBase(k)+(n>0?'+'+n:'');
const itemLabel=k=>(enchant(k)?'+'+enchant(k)+' ':'')+(itemSpec(k)?.name||k);

const bagWeight=p=>Object.entries(p.inventory).reduce((sum,[id,n])=>sum+(itemSpec(id)?.wt||0)*n,0);
const now=()=>Date.now();
const uid=()=>randomUUID();
const ensure=(ok,msg)=>{if(!ok)throw Error(msg);};
const publicEntity=(e,t=now())=>({id:e.id,name:e.name,x:e.x,y:e.y,hp:Math.ceil(e.hp),maxHp:e.maxHp,dir:e.dir??4,moving:!!e.moving,attackProgress:e.lastAttack&&t-e.lastAttack>=0&&t-e.lastAttack<=450?(t-e.lastAttack)/450:null,cls:e.cls,morphId:e.buffs?.morph>t?e.morphId:undefined,monsterId:e.monsterId,isBoss:!!e.isBoss,sprite:e.sprite,level:e.lv});
const nav=globalThis.ClassicNavigation,regions=new Map();
export function rawBlocked(map,x,y){
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<2||y<2||x>=38||y>=38)return true;
 const meta=maps[alias[map]||map];
 return !own(MAPS,map)||meta?.walls?.[Math.floor(y)]?.[Math.floor(x)]!=='0'||nav.buildingAt(map,meta,x,y);
}
const tileBlocked=map=>(x,y)=>rawBlocked(map,x,y);
export function blocked(map,x,y){return !nav.clearPoint(tileBlocked(map),x,y);}
export function los(map,a,b){return nav.sight(tileBlocked(map),a.x,a.y,b.x,b.y);}
export function regionFor(map){
 if(!regions.has(map))regions.set(map,nav.region({size:40,blocked:tileBlocked(map)}));
 return regions.get(map);
}
// Match the solo client: move invalid entry/NPC anchors onto existing connected floor.
for(const [id,map] of Object.entries(MAPS)){
 const region=regionFor(id),spawn=region.nearest(...map.spawn);
 if(!spawn)throw Error('No walkable map: '+id);map.spawn=spawn;
 for(const npc of (map.npcs||[])){const pos=region.nearest(npc.x,npc.y);if(pos)[npc.x,npc.y]=pos;}
}
class WorldError extends Error{}
export class OnlineWorld {
 constructor(store,{clock=now,random=Math.random,maxPlayers=5}={}){this.store=store;this.clock=clock;this.random=random;this.maxPlayers=maxPlayers;this.clients=new Map();this.moves=new Map();this.trades=new Map();this.rooms=new Map();this.mobPlans=new WeakMap();this.queue=Promise.resolve();this.failed=false;this.lastSave=clock();this.lastTick=clock();}
 async start(){
  const saved=await this.store.load();
  this.state=saved||{version:1,players:{},dead:{},bosses:{},drops:{},zoneKills:{}};
  ensure(this.state.version===1,'지원하지 않는 온라인 저장 버전');
  for(const k of ['players','dead','bosses','drops','zoneKills'])this.state[k]??={};
  this.lastSave=this.clock();return this;
 }
 enqueue(fn){const p=this.queue.then(()=>{ensure(!this.failed,'저장 서버 연결이 끊겼습니다. 재접속하세요.');return fn();});this.queue=p.catch(()=>{});return p;}
 async commit(){
  this.rememberBosses();
  try{await this.store.save(structuredClone(this.state));this.lastSave=this.clock();}
  catch(e){this.failed=true;for(const c of this.clients.values()){c.send({type:'error',message:'서버 저장 실패. 진행을 중지합니다.'});c.close?.();}throw new WorldError('저장 서버 오류');}
 }
 player(id){const p=own(this.state.players,id)&&this.state.players[id];ensure(p,'캐릭터가 없습니다.');return p;}
 create(name,cls){
  ensure(typeof name==='string'&&/^[\p{L}\p{N} _-]{1,16}$/u.test(name),'캐릭터 이름 1~16자(한글/영문/숫자)');
  ensure(own(CLASSES,cls),'클래스를 선택하세요.');
  ensure(!Object.values(this.state.players).some(p=>p.name.toLowerCase()===name.toLowerCase()),'이미 사용 중인 이름입니다.');
  const c=CLASSES[cls],base=MAPS.ti_village.spawn;
  const p={id:uid(),name,cls,lv:1,exp:0,map:'ti_village',x:base[0],y:base[1],dir:4,maxHp:120,maxMp:40,hp:120,mp:40,adena:100000,inventory:{pot_red:5,scr_ret:3,scr_map_ti_field:3,scr_map_gludin:1},equip:{weapon:c.starterWep},lastAttack:0,buffs:{},spells:cls==='wizard'?['sp_ebolt','sp_heal','sp_light']:[]};
  if(cls==='elf')p.inventory.arrow=100;
  return p;
 }
 async join(account,connection,{name,cls}={}){
  ensure(typeof account==='string'&&account.length<=128&&account.length>0&&!['__proto__','constructor','prototype'].includes(account),'잘못된 계정');
  if(!this.clients.has(account))ensure(this.clients.size<this.maxPlayers,'5명 정원이 찼습니다.');
  if(!own(this.state.players,account)){
   ensure(Object.keys(this.state.players).length<100,'등록할 수 있는 캐릭터 수를 초과했습니다.');
   this.state.players[account]=this.create(name?.trim(),cls);await this.commit();
  }
  const old=this.clients.get(account);
  if(old&&old!==connection){
   this.cancelFor(account,'재접속');
   old.close?.(4001,'replaced');
  }
  this.moves.delete(account);
  this.player(account).moving=false;
  this.clients.set(account,connection);
  const p=this.player(account);if(!own(MAPS,p.map))p.map='ti_village';[p.x,p.y]=regionFor(p.map).nearest(p.x,p.y)||MAPS[p.map].spawn;
  this.separatePlayer(account);
  this.room(p.map);
  connection.send({type:'welcome',playerId:p.id,items:Object.fromEntries(Object.entries(ITEMS).map(([k,v])=>[k,{name:v.name,type:v.type,slot:v.slot,price:v.price,wt:v.wt,warpTo:v.warpTo,dropOnly:!!v.dropOnly,icon:v.icon,action:v.action,scrollType:v.scrollType,cursed:v.cursed,blessed:v.blessed}])),maps:Object.fromEntries(Object.entries(MAPS).map(([k,v])=>[k,{name:v.name,safe:v.safe,spawn:v.spawn,npcs:v.npcs||[],art:alias[k]||k}])),maxPlayers:this.maxPlayers});
  const b=this.room(p.map).mobs.get('boss');if(b)connection.send({type:'notice',message:b.name+' 출현 중'});
  this.broadcast();return p;
 }
 separatePlayer(account){
  const p=this.player(account),others=[...this.clients.keys()].filter(k=>k!==account&&this.player(k).map===p.map).map(k=>this.player(k));
  if(!others.some(q=>distance(p,q)<.7))return;
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1],[2,0],[-2,0],[0,2],[0,-2]]){
   const x=p.x+dx,y=p.y+dy;
   if(regionFor(p.map).contains(x,y)&&!others.some(q=>distance(q,{x,y})<.7)){p.x=x;p.y=y;return;}
  }
 }
 disconnect(account,conn){if(this.clients.get(account)!==conn)return;this.clients.delete(account);this.moves.delete(account);this.cancelFor(account,'상대방 연결 종료');}
 msg(account,message){this.clients.get(account)?.send({type:'notice',message});}
 floorMsg(map,message){for(const [a,c] of this.clients)if(this.player(a).map===map)c.send({type:'notice',message});}
 position(map,occupied=[],avoid=null){
  const region=regionFor(map),cells=region.cells.map(([x,y])=>({x,y})).filter(p=>(!avoid||distance(p,avoid)>3.5)&&!occupied.some(q=>Math.floor(q.x)===Math.floor(p.x)&&Math.floor(q.y)===Math.floor(p.y)));
  return cells[Math.floor(this.random()*cells.length)]||{x:MAPS[map].spawn[0],y:MAPS[map].spawn[1]};
 }
 room(id){if(!this.rooms.has(id)){this.rooms.set(id,{mobs:new Map()});this.refill(id);}return this.rooms.get(id);}
 slots(id){
  const def=MAPS[id];
  if(def.floorRule)return globalThis.DungeonRules.slots(def.floorRule).map(s=>({...s,tpl:def.mobs.find(m=>m.monsterId===s.monster_id)}));
  return Array.from({length:def.maxMobs},(_,i)=>({key:'normal:'+i,respawn_sec:30,tpl:def.mobs[i%def.mobs.length]})).filter(s=>s.tpl);
 }
 bossRule(id){const m=MAPS[id];return m.floorRule?.boss_spawn||(m.boss?{max_alive:1,respawn_min_sec:14400,respawn_max_sec:14400,broadcast_message:m.name+'에 '+m.boss.name+'이 출현했습니다.'}:null);}
 refill(id){
  const room=this.rooms.get(id),m=MAPS[id],t=this.clock();
  const dead=this.state.dead[id]??={};
  const avoid={x:m.spawn[0],y:m.spawn[1]};
  const create=(tpl,key,seconds,isBoss=false)=>{
   const pos=this.position(id,[...room.mobs.values()],avoid);
   const x={...tpl,id:key,slot:key,respawnSec:seconds,isBoss,hp:tpl.hp,maxHp:tpl.hp,dir:4,lastAtk:0,lastRegen:t,sprite:MOB_SPR_KEY[tpl.name]||'skeleton',...pos};
   room.mobs.set(key,x);return x;
  };
  for(const s of this.slots(id))if(!room.mobs.has(s.key)&&!(dead[s.key]>t)){delete dead[s.key];create(s.tpl,s.key,s.respawn_sec);}
  const rule=this.bossRule(id);
  if(rule&&m.boss&&!room.mobs.has('boss')&&(m.floorRule||this.state.bosses[id]||((this.state.zoneKills[id]||0)>=m.bossKills))){
   const snap=this.state.bosses[id];
   if(!snap||!(snap.deadline>t)){
    const b=create(m.boss,'boss',0,true);
    const wasAlive=!!snap?.alive;
    if(wasAlive){b.hp=clamp(snap.hp+Math.max(0,t-snap.at)*(b.hp_regen_per_sec||0)/1000,1,b.maxHp);if(regionFor(id).contains(snap.x,snap.y)){b.x=snap.x;b.y=snap.y;}}
    this.state.bosses[id]={alive:true,hp:b.hp,x:b.x,y:b.y,at:t};
    if(!wasAlive)this.floorMsg(id,rule.broadcast_message);
   }
  }
  const drops=this.state.drops[id]??=[];this.state.drops[id]=drops.filter(d=>d.until>t);
 }
 rememberBosses(){for(const [map,r] of this.rooms){const b=r.mobs.get('boss');if(b)this.state.bosses[map]={alive:true,hp:b.hp,x:b.x,y:b.y,at:this.clock()};}}
 quantity(p,k){return own(p.inventory,k)?p.inventory[k]:0;}
 canAdd(p,k,n){
  if(k==='adena'){ensure(Number.isSafeInteger(p.adena+n),'아데나 한도 초과');return;}
  ensure(itemSpec(k)&&int(n,1,1000000),'잘못된 아이템');
  ensure((own(p.inventory,k)||Object.keys(p.inventory).length<BAG_TYPES)&&bagWeight(p)+(itemSpec(k).wt||0)*n<=BAG_WEIGHT,'가방 종류 또는 무게 한도 초과');
 }
 add(p,k,n){this.canAdd(p,k,n);if(k==='adena'){p.adena+=n;return;}p.inventory[k]=this.quantity(p,k)+n;}
 remove(p,k,n){if(k==='adena'){ensure(p.adena>=n,'아데나 부족');p.adena-=n;return;}ensure(this.quantity(p,k)>=n,'보유 수량 부족');const qty=p.inventory[k]-n;if(qty)p.inventory[k]=qty;else delete p.inventory[k];}
 tradeFor(a){return [...this.trades.values()].find(t=>t.a===a||t.b===a);}
 cancelFor(a,why){const t=this.tradeFor(a);if(t){this.trades.delete(t.id);this.msg(t.a,'교환 취소: '+why);this.msg(t.b,'교환 취소: '+why);}}
 nearby(a,b){const p=this.player(a),q=this.player(b);return this.clients.has(a)&&this.clients.has(b)&&p.map===q.map&&distance(p,q)<=4&&los(p.map,p,q);}
 tradeCheck(t){ensure(t&&this.nearby(t.a,t.b),'상대가 가까운 곳에 있어야 합니다.');}
 getTrade(a,id){const t=this.trades.get(id);ensure(t&&(t.a===a||t.b===a),'유효하지 않은 교환');return t;}
 validateOffer(a,items){
  ensure(Array.isArray(items)&&items.length<=12,'한 번에 최대 12개 품목');
  const out={};const p=this.player(a);
  for(const v of items){ensure(v&&typeof v.id==='string'&&(v.id==='adena'||itemSpec(v.id))&&!own(out,v.id)&&int(v.qty,1,1000000),'아이템 또는 수량 오류');ensure(v.id==='adena'||(!itemSpec(v.id).noTrade&&!itemSpec(v.id).bound&&!itemSpec(v.id).ticket),'교환할 수 없는 아이템');ensure((v.id==='adena'?p.adena:this.quantity(p,v.id))>=v.qty,'교환할 아이템이 부족합니다.');out[v.id]=v.qty;}return out;
 }
 async handle(a,m){
  ensure(this.clients.has(a)&&m&&typeof m==='object'&&typeof m.type==='string','잘못된 요청');
  const p=this.player(a),r=this.room(p.map),t=this.clock();
  if(m.type==='move'){
   ensure(Number.isFinite(m.x)&&Number.isFinite(m.y)&&!rawBlocked(p.map,m.x,m.y)&&regionFor(p.map).contains(Math.floor(m.x)+.5,Math.floor(m.y)+.5),'이동할 수 없습니다.');
   const route=nav.route({x:p.x,y:p.y,tx:m.x,ty:m.y,size:40,blocked:tileBlocked(p.map)});
   ensure(route.length||distance(p,{x:m.x,y:m.y})<.15,'이동 경로가 없습니다.');
   if(route.length)this.cancelFor(a,'이동');
   this.moves.set(a,route);return;
  }
  if(m.type==='stop'){this.moves.delete(a);p.moving=false;return;}
  if(m.type==='say'){
   ensure(typeof m.text==='string'&&m.text.length<=100,'메시지 100자 이내');
   const match=m.text.trim().match(/^\/교환(?:\s+(.+))?$/);
   if(match){const near=[...this.clients.keys()].filter(k=>k!==a&&this.nearby(a,k)&&(!match[1]||this.player(k).name===match[1]));ensure(near.length===1,'가까운 상대를 선택하거나 /교환 캐릭터이름 을 입력하세요.');return this.handle(a,{type:'tradeRequest',target:this.player(near[0]).id});}
   const line=m.text.trim();
   if(['/who','/누구'].includes(line)){this.msg(a,'현재 '+this.clients.size+'명: '+[...this.clients.keys()].map(k=>this.player(k).name).join(', '));return;}
   if(['/loc','/위치'].includes(line)){const base=MAPS[p.map].baseCoord||[0,0];this.msg(a,MAPS[p.map].name+' ('+Math.floor(base[0]+p.x)+', '+Math.floor(base[1]+p.y)+')');return;}
   const whisper=line.match(/^\/귓말\s+(\S+)\s+(.+)$/);
   if(whisper){const other=[...this.clients.keys()].find(k=>this.player(k).name===whisper[1]);ensure(other&&other!==a,'접속 중인 다른 캐릭터 이름을 입력하세요.');this.msg(other,'[귓말] '+p.name+': '+whisper[2]);this.msg(a,'[귓말 → '+this.player(other).name+'] '+whisper[2]);return;}
   this.floorMsg(p.map,p.name+': '+m.text);return;
  }
  if(m.type==='tradeRequest'){
   const other=[...this.clients.keys()].find(k=>this.player(k).id===m.target);ensure(other&&other!==a&&this.nearby(a,other),'상대와 가까이 이동하세요.');
   ensure(!this.tradeFor(a)&&!this.tradeFor(other),'이미 교환 중입니다.');
   const tr={id:uid(),a,b:other,accepted:false,rev:0,offers:{[a]:{},[other]:{}},ready:{},expires:t+60000};this.trades.set(tr.id,tr);this.msg(other,p.name+' 님이 교환을 요청했습니다.');return;
  }
  if(m.type==='tradeCancel'){this.getTrade(a,m.id);this.cancelFor(a,'요청');return;}
  if(m.type==='tradeAccept'){
   const tr=this.getTrade(a,m.id);this.tradeCheck(tr);ensure(tr.b===a&&!tr.accepted,'받는 사람만 수락할 수 있습니다.');tr.accepted=true;tr.expires=t+120000;return;
  }
  if(m.type==='tradeOffer'){
   const tr=this.getTrade(a,m.id);this.tradeCheck(tr);ensure(tr.accepted&&m.rev===tr.rev,'교환 내용이 변경되었습니다.');tr.offers[a]=this.validateOffer(a,m.items);tr.rev++;tr.ready={};tr.expires=t+120000;return;
  }
  if(m.type==='tradeConfirm'){
   const tr=this.getTrade(a,m.id);this.tradeCheck(tr);ensure(tr.accepted&&m.rev===tr.rev,'최신 교환 내용을 다시 확인하세요.');
   ensure(Object.keys(tr.offers[tr.a]).length+Object.keys(tr.offers[tr.b]).length>0,'교환품을 선택하세요.');
   tr.ready[a]=tr.rev;tr.expires=t+120000;
   if(tr.ready[tr.a]===tr.rev&&tr.ready[tr.b]===tr.rev){
    const pa=this.player(tr.a),pb=this.player(tr.b);
    // Revalidate both offers immediately before any deductions, then save both accounts atomically.
    try{this.validateOffer(tr.a,Object.entries(tr.offers[tr.a]).map(([id,qty])=>({id,qty})));this.validateOffer(tr.b,Object.entries(tr.offers[tr.b]).map(([id,qty])=>({id,qty})));}
    catch(e){tr.ready={};tr.rev++;throw e;}
    const nextA=structuredClone(pa),nextB=structuredClone(pb);
    try{
     for(const [k,n] of Object.entries(tr.offers[tr.a]))this.remove(nextA,k,n);
     for(const [k,n] of Object.entries(tr.offers[tr.b]))this.remove(nextB,k,n);
     for(const [k,n] of Object.entries(tr.offers[tr.a]))this.add(nextB,k,n);
     for(const [k,n] of Object.entries(tr.offers[tr.b]))this.add(nextA,k,n);
    }catch(e){tr.ready={};tr.rev++;throw e;}
    pa.inventory=nextA.inventory;pa.adena=nextA.adena;pb.inventory=nextB.inventory;pb.adena=nextB.adena;
    this.rememberBosses();await this.commit();this.trades.delete(tr.id);this.msg(tr.a,'교환 완료');this.msg(tr.b,'교환 완료');
   }return;
  }
  const active=this.tradeFor(a);
  if(active?.accepted && ['buy','sell','equip','unequip','pickup','use','enchant','attack','spell'].includes(m.type)){active.ready={};}
  if(m.type==='buy'||m.type==='sell'){
   ensure(MAPS[p.map].safe&&MAPS[p.map].npcs.some(n=>n.role==='shop'&&distance(n,p)<4&&los(p.map,n,p)),'상점 NPC 근처에서 이용하세요.');
   ensure(typeof m.item==='string'&&itemSpec(m.item)&&int(m.qty,1,100),'아이템 또는 수량 오류');
   const i=itemSpec(m.item);ensure(Number.isFinite(i.price)&&i.price>=0,'거래 불가 아이템');
   if(m.type==='buy'){ensure(enchant(m.item)===0&&!i.dropOnly&&!i.mythic&&!i.ticket,'구매할 수 없는 아이템');this.canAdd(p,m.item,m.qty);this.remove(p,'adena',i.price*m.qty);this.add(p,m.item,m.qty);}
   else{const gain=Math.max(1,Math.floor(i.price*.3))*m.qty;this.canAdd(p,'adena',gain);this.remove(p,m.item,m.qty);this.add(p,'adena',gain);}
   await this.commit();return;
  }
  if(m.type==='enchant'){
   const sc=itemSpec(m.scroll);ensure(sc?.scrollType&&this.quantity(p,m.scroll)>0,'보유한 강화 주문서를 선택하세요.');
   const equipped=m.location==='equip';ensure(equipped||m.location==='bag','잘못된 강화 대상');
   const key=equipped&&own(p.equip,m.target)?p.equip[m.target]:m.target,it=itemSpec(key),n=enchant(key);
   ensure(it?.type==='equip'&&(!equipped?this.quantity(p,key)>0:own(p.equip,m.target))&&((it.slot==='weapon')===sc.scrollType.endsWith('dai'))&&(!sc.cursed||n>0)&&n<99,'이 주문서로 강화할 수 없는 장비입니다.');
   const next=structuredClone(p);this.remove(next,m.scroll,1);
   const safe=it.safe||0,rate=n<safe?100:Math.min(95,Math.max(10,(it.slot==='weapon'?38:35)-(n-safe)*9));
   const before=itemLabel(key);let result=null;
   if(sc.cursed)result=variant(key,n-1);
   else if(this.random()*100<rate){let step=1;if(sc.blessed){const r=this.random();step=n<=2?(r<.25?3:r<.72?2:1):n<=5?(r<.45?2:1):(r<.22?2:1);}result=variant(key,Math.min(99,n+step));}
   if(equipped){if(result)next.equip[m.target]=result;else delete next.equip[m.target];}
   else {this.remove(next,key,1);if(result)this.add(next,result,1);}
   p.inventory=next.inventory;p.equip=next.equip;await this.commit();this.msg(a,result?before+' → '+itemLabel(result)+' 강화 적용':before+' 증발');return;
  }
  if(m.type==='equip'){
   const i=itemSpec(m.item);ensure(i?.type==='equip'&&(!i.cls||i.cls.includes(p.cls)),'착용할 수 없습니다.');
   const next=structuredClone(p);this.remove(next,m.item,1);if(next.equip[i.slot])this.add(next,next.equip[i.slot],1);next.equip[i.slot]=m.item;p.inventory=next.inventory;p.equip=next.equip;await this.commit();return;
  }
  if(m.type==='unequip'){
   ensure(typeof m.slot==='string'&&own(p.equip,m.slot),'빈 장비 슬롯');this.add(p,p.equip[m.slot],1);delete p.equip[m.slot];await this.commit();return;
  }
  if(m.type==='pickup'){
   const drops=this.state.drops[p.map]||[],index=drops.findIndex(d=>d.id===m.id);
   ensure(index>=0&&distance(p,drops[index])<=2&&los(p.map,p,drops[index])&&drops[index].until>t,'가까운 아이템만 줍습니다.');
   const d=drops[index];this.add(p,d.item,d.qty);drops.splice(index,1);await this.commit();return;
  }
  if(m.type==='use'){
   const i=itemSpec(m.item);ensure(i&&this.quantity(p,m.item)>0,'보유하지 않은 아이템');
   let dest=i.warpTo;
   if(i.action==='ret')dest=/^(gludio|desert|ant_|gludin)/.test(p.map)?'gludin':'ti_village';
   if(i.action==='blessed_tel'||(i.action==='tel'&&itemSpec(p.equip.ring)?.teleportControl)){ensure(own(MAPS,m.target)&&MAPS[p.map].canTel,'이동 불가');dest=m.target;}
   if(dest){ensure(own(MAPS,dest),'이동 불가');this.remove(p,m.item,1);this.rememberBosses();this.cancelFor(a,'지역 이동');this.moves.delete(a);p.map=dest;[p.x,p.y]=MAPS[dest].spawn;this.separatePlayer(a);this.room(dest);}
   else if(i.action==='tel'){ensure(MAPS[p.map].canTel,'순간이동 불가');this.remove(p,m.item,1);this.cancelFor(a,'순간이동');Object.assign(p,this.position(p.map));this.moves.delete(a);}
   else if(i.healHp||i.healMp){this.remove(p,m.item,1);p.hp=Math.min(p.maxHp,p.hp+(i.healHp||0));p.mp=Math.min(p.maxMp,p.mp+(i.healMp||0));}
   else if(i.buff){this.remove(p,m.item,1);p.buffs[i.buff]=t+(i.dur||180)*1000;}
   else if(i.action==='morph'){
    const req=p.cls==='elf'?'darkelf':'deathknight';ensure(p.lv>=52||itemBase(p.equip.ring)==='ar_rng_morph','52레벨 또는 변신 조종 반지가 필요합니다.');
    this.remove(p,m.item,1);p.morphId=req;p.buffs.morph=t+300000;this.msg(a,(req==='darkelf'?'다크엘프':'데스나이트')+' 변신!');
   }
   else if(i.type==='book'){const sp=SPELLS[i.spellId];ensure(sp&&(!sp.cls||sp.cls.includes(p.cls))&&!p.spells.includes(i.spellId),'학습할 수 없는 마법');this.remove(p,m.item,1);p.spells.push(i.spellId);}
   else throw Error('온라인 모드에서 아직 사용하지 않는 아이템입니다.');
   await this.commit();return;
  }
  if(m.type==='attack'||m.type==='spell'){
   ensure(t-p.lastAttack>=(p.buffs.haste>t?650:950),'공격 대기 중');
   const mob=r.mobs.get(m.target),weapon=itemSpec(p.equip.weapon);let range=p.cls==='elf'?5.2:1.9;let power=1;
   if(m.type==='spell'){const sp=SPELLS[m.spell];ensure(sp&&p.spells.includes(m.spell)&&p.mp>=sp.mp,'시전할 수 없습니다.');range=5;if(sp.kind==='heal'){ensure(t-p.lastAttack>=1000,'공격 대기 중');p.mp-=sp.mp;p.hp=Math.min(p.maxHp,p.hp+sp.power);p.lastAttack=t;return;}ensure(['dmg','aoe'].includes(sp.kind),'아직 지원하지 않는 온라인 마법');power=sp.mult||1;ensure(mob&&distance(p,mob)<=range&&los(p.map,p,mob),'공격 대상과 거리 확인');p.mp-=sp.mp;}
   ensure(mob&&distance(p,mob)<=range&&los(p.map,p,mob),'공격 대상과 거리 확인');
   if(m.type==='attack'&&p.cls==='elf'){this.remove(p,'arrow',1);}
   p.lastAttack=t;this.moves.delete(a);p.moving=false;
   if(mob.x!==p.x||mob.y!==p.y)p.dir=direction(mob.x-p.x,mob.y-p.y);
   const raw=3+Math.floor(this.random()*(weapon?.sDmg||4))+Math.floor(p.lv/3)+enchant(p.equip.weapon);
   const dmg=Math.max(1,Math.floor(raw*power-(mob.def||0)*.35));
   mob.hp-=dmg;
   if(mob.hp<=0){await this.kill(a,p.map,mob);}else if(mob.isBoss)this.rememberBosses();
   return;
  }
  throw Error('지원하지 않는 동작');
 }
 async kill(a,map,mob){
  const room=this.rooms.get(map);if(!room.mobs.delete(mob.id))return;
  const p=this.player(a),t=this.clock(),drops=this.state.drops[map]??=[];
  const exp=mob.passive&&p.lv>=5?0:mob.exp||1;p.exp+=exp;
  while(p.exp>=p.lv*100){p.exp-=p.lv*100;p.lv++;p.maxHp+=8;p.maxMp+=2;p.hp=p.maxHp;p.mp=p.maxMp;}
  if(mob.isBoss){const rule=this.bossRule(map);this.state.bosses[map]={alive:false,deadline:globalThis.DungeonRules.bossDeath(rule,t,this.random)};this.state.zoneKills[map]=0;this.floorMsg(map,mob.name+' 처치!');}
  else {this.state.dead[map][mob.slot]=t+mob.respawnSec*1000;this.state.zoneKills[map]=(this.state.zoneKills[map]||0)+1;}
  if(!mob.passive){const add=(item,qty)=>drops.push({id:uid(),item,qty,x:mob.x,y:mob.y,until:t+60000});const ad=mob.adena||[1,10];add('adena',Math.floor(ad[0]+this.random()*(ad[1]-ad[0]+1)));for(const [item,ch] of mob.drops||[])if(own(ITEMS,item)&&this.random()<ch)add(item,1);}
  this.rememberBosses();await this.commit();
 }
 async tick(){
  const t=this.clock(),dt=clamp((t-this.lastTick)/1000,0,.3);this.lastTick=t;
  for(const a of this.clients.keys())this.player(a).moving=false;
  for(const [a,path] of this.moves){
   if(!this.clients.has(a)||!path.length){this.moves.delete(a);continue;}
   const p=this.player(a);let remaining=dt*(p.buffs.haste>t?4.5:3.1);
   // Spend any unused movement budget after a waypoint, avoiding a tick pause at corners.
   while(path.length&&remaining>1e-6){
    const [x,y]=path[0],ox=p.x,oy=p.y,dist=Math.hypot(x-ox,y-oy);
    if(dist<.015){path.shift();continue;}
    const step=Math.min(dist,remaining),nx=ox+(x-ox)*step/dist,ny=oy+(y-oy)*step/dist;
    [p.x,p.y]=nav.sweep(tileBlocked(p.map),ox,oy,nx,ny);
    const advanced=Math.hypot(p.x-ox,p.y-oy);
    if(advanced>.0001){p.moving=true;p.dir=direction(p.x-ox,p.y-oy);}
    remaining-=advanced;
    if(advanced+1e-5<step){this.moves.delete(a);break;}
    if(step>=dist-.001)path.shift();else break;
   }
  }
  for(const tr of [...this.trades.values()])if(tr.expires<t||!this.nearby(tr.a,tr.b))this.cancelFor(tr.a,'시간 만료 또는 거리 초과');
  const activeMaps=new Set([...this.clients.keys()].map(a=>this.player(a).map));
  for(const map of activeMaps){const room=this.room(map);if(!room.lastRefill||t-room.lastRefill>500){this.refill(map);room.lastRefill=t;}
   const players=[...this.clients.keys()].filter(a=>this.player(a).map===map);
   for(const mob of room.mobs.values()){
    if(mob.passive)continue;
    if(mob.hp_regen_per_sec){mob.hp=Math.min(mob.maxHp,mob.hp+mob.hp_regen_per_sec*Math.max(0,t-mob.lastRegen)/1000);mob.lastRegen=t;}
     mob.moving=false;
     const visible=players.map(a=>({a,p:this.player(a)})).filter(x=>distance(mob,x.p)<(mob.isBoss?8:4.5)&&los(map,mob,x.p)).sort((a,b)=>distance(mob,a.p)-distance(mob,b.p))[0];
     if(visible)mob.aggroAccount=visible.a;
     const remembered=players.includes(mob.aggroAccount)?{a:mob.aggroAccount,p:this.player(mob.aggroAccount)}:null;
     const target=visible||(remembered&&distance(mob,remembered.p)<(mob.isBoss?14:10.5)?remembered:null);
     if(!target){mob.aggroAccount=null;continue;}const q=target.p,dist=distance(mob,q),range=mob.attack_type==='ranged'?5:1.3;
     if(dist>range||!los(map,mob,q)){
      const blocked=tileBlocked(map),key=map+':'+Math.round(q.x*4)+':'+Math.round(q.y*4);let plan=this.mobPlans.get(mob);
      if(nav.clearSegment(blocked,mob.x,mob.y,q.x,q.y)){plan={key,path:[[q.x,q.y]],at:t};this.mobPlans.set(mob,plan);}
      else if(!plan||plan.key!==key||(!plan.path.length&&t-plan.at>500)||(plan.path.length&&!nav.clearSegment(blocked,mob.x,mob.y,...plan.path[0]))){
       plan={key,path:nav.route({x:mob.x,y:mob.y,tx:q.x,ty:q.y,size:40,blocked}),at:t};this.mobPlans.set(mob,plan);
      }
      while(plan.path.length&&Math.hypot(plan.path[0][0]-mob.x,plan.path[0][1]-mob.y)<.015)plan.path.shift();
      if(plan.path.length){
       const [x,y]=plan.path[0],ox=mob.x,oy=mob.y,dx=x-ox,dy=y-oy,d=Math.hypot(dx,dy),step=Math.min(d,dt*1.7);
       if(d){[mob.x,mob.y]=nav.sweep(blocked,ox,oy,ox+dx*step/d,oy+dy*step/d);mob.moving=Math.hypot(mob.x-ox,mob.y-oy)>.0001;if(mob.moving)mob.dir=direction(mob.x-ox,mob.y-oy);}
      }
     }
     else if(t-mob.lastAtk>1300&&los(map,mob,q)){mob.lastAtk=t;mob.lastAttack=t;mob.dir=direction(q.x-mob.x,q.y-mob.y);const magic=mob.magic_min_atk&&this.random()<.3;const min=magic?mob.magic_min_atk:mob.min_atk||mob.atk||1,max=magic?mob.magic_max_atk:mob.max_atk||mob.atk||1;
     const def=Object.values(q.equip).reduce((n,k)=>n+(itemSpec(k)?.ac||0)+enchant(k),0);
     q.hp-=Math.max(1,globalThis.DungeonRules.attack(min,max,this.random)-Math.floor(def*.6));
     if(q.hp<=0){this.cancelFor(target.a,'사망');this.moves.delete(target.a);q.hp=q.maxHp;q.mp=q.maxMp;q.map=/^(gludio|desert|ant_|gludin)/.test(map)?'gludin':'ti_village';[q.x,q.y]=MAPS[q.map].spawn;this.separatePlayer(target.a);this.room(q.map);this.msg(target.a,'사망하여 마을에서 부활했습니다.');await this.commit();}
    }
   }
  }
  if(this.clients.size&&t-this.lastSave>15000){this.rememberBosses();await this.commit();}
  this.broadcast();
 }
 snapshot(a){
  const p=this.player(a),r=this.room(p.map),tr=this.tradeFor(a),other=tr&&(tr.a===a?tr.b:tr.a);
  const self={...publicEntity(p,this.clock()),map:p.map,exp:p.exp,mp:p.mp,maxMp:p.maxMp,inventory:p.inventory,equip:p.equip,adena:p.adena,spells:p.spells,bagWeight:Math.round(bagWeight(p)*10)/10,bagWeightMax:BAG_WEIGHT};
  return {type:'state',self,players:[...this.clients.keys()].filter(k=>k!==a&&this.player(k).map===p.map).map(k=>publicEntity(this.player(k),this.clock())),online:this.clients.size,mobs:[...r.mobs.values()].map(e=>publicEntity(e,this.clock())),drops:(this.state.drops[p.map]||[]).filter(d=>d.until>this.clock()),boss:this.state.bosses[p.map]?.deadline||null,trade:tr?{id:tr.id,rev:tr.rev,accepted:tr.accepted,incoming:tr.b===a,other:this.player(other).name,mine:tr.offers[a],theirs:tr.offers[other],confirmed:tr.ready[a]===tr.rev,otherConfirmed:tr.ready[other]===tr.rev}:null};
 }
 broadcast(){for(const [a,c] of this.clients)c.send(this.snapshot(a));}
}
export class MemoryStore {constructor(initial=null){this.state=initial;}async load(){return structuredClone(this.state);}async save(s){this.state=structuredClone(s);}}
