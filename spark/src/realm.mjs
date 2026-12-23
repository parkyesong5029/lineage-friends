// Shared constants used by the client, the rules compiler and the emulator tests.
export const HOME='ti_village', SIZE=40, ENTRY={x:19,y:20}, GOLD=100000;
export const classes={
  knight:{name:'기사',color:'#ef915f',weapon:'장검',tip:'검과 방패로 가까운 적을 상대합니다.'},
  elf:{name:'요정',color:'#83ce96',weapon:'장궁',tip:'활로 멀리 있는 적을 공격합니다.'},
  wizard:{name:'마법사',color:'#9bbfff',weapon:'지팡이',tip:'마력으로 강력한 원거리 주문을 사용합니다.'},
  prince:{name:'군주',color:'#e7bf5a',weapon:'왕실검',tip:'왕실검과 망토를 갖춘 근접 전사입니다.'}
};
export const bag={coins:'아데나',potions:'빨간 물약',ore:'정령석',passes:'이동 주문서',bladeScroll:'무기 주문서',armorScroll:'갑옷 주문서',morphScroll:'변신 주문서'};
export const prices={potions:30,passes:180,bladeScroll:6000,armorScroll:4200,morphScroll:1000};
export const equipment={bladeScroll:'blade',armorScroll:'armor'};
export const seed={coins:GOLD,potions:5,ore:0,passes:3,bladeScroll:0,armorScroll:0,morphScroll:0,blade:0,armor:0,hp:120,mp:40,xp:0,lv:1,morph:0};
export const limit={coins:1_000_000_000,potions:9999,ore:9999,passes:9999,bladeScroll:9999,armorScroll:9999,morphScroll:9999,blade:9,armor:9,hp:36000,mp:9000,xp:1_000_000_000,lv:4472,morph:9999999999999};
export const level=xp=>Math.floor((1+Math.sqrt(1+.08*xp))/2);
export const maxHp=lv=>120+8*(lv-1),maxMp=lv=>40+2*(lv-1);
export const XP52=52*51*50;
// Pace inputs locally. Realtime Database still enforces 170 ms per legal tile.
export const STEP_MS=200, ATTACK_MS=950;
// A horizontal isometric edge is twice as long on screen as a vertical
// one. Use the projected distance for both input and animation (150 px/s).
export const travelMs=(dx,dy)=>Math.max(STEP_MS,Math.round(STEP_MS*Math.hypot(dx-dy,(dx+dy)/2)));
export const TRADE_TTL=120000;
export const key=(x,y)=>x+'_'+y;
export function hash(text){
  let h=123456789;
  for(const c of text)h=Math.imul(h^c.charCodeAt(0),16777619);
  return h>>>0;
}
export const tileOpen=(map,x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&map.walls[y]?.[x]==='0';
export function direction(dx,dy){
  return ([2,3,4,5,6,7,0,1])[(Math.round(Math.atan2(dx+dy,dx-dy)/(Math.PI/4))+8)%8];
}
export function nextStep(map,start,x,y){
  if(!tileOpen(map,x,y))return null;
  const path=globalThis.ClassicNavigation.route({x:start.x+.5,y:start.y+.5,tx:x+.5,ty:y+.5,size:SIZE,
    blocked:(x,y)=>!tileOpen(map,Math.floor(x),Math.floor(y))});
  if(!path.length)return null;
  const dx=path[0][0]-start.x-.5,dy=path[0][1]-start.y-.5;
  const d=Math.max(Math.abs(dx),Math.abs(dy));
  const mx=Math.round(dx/d),my=Math.round(dy/d);
  const legal=(a,b)=>tileOpen(map,start.x+a,start.y+b)&&tileOpen(map,start.x+a,start.y)&&tileOpen(map,start.x,start.y+b);
  if(legal(mx,my))return {x:start.x+mx,y:start.y+my,d:direction(mx,my)};
  if(mx&&legal(mx,0))return {x:start.x+mx,y:start.y,d:direction(mx,0)};
  if(my&&legal(0,my))return {x:start.x,y:start.y+my,d:direction(0,my)};
  return null;
}
export function hasSight(map,a,b){
  return globalThis.ClassicNavigation.sight((x,y)=>!tileOpen(map,Math.floor(x),Math.floor(y)),a.x+.5,a.y+.5,b.x+.5,b.y+.5);
}
export function atEntry(map,x,y){
  return map.safe&&((Math.abs(x-map.spawn.x)<=2&&Math.abs(y-map.spawn.y)<=2)
    ||map.npcs.some(n=>['shop','heal'].includes(n.role)&&Math.hypot(n.x-x,n.y-y)<4&&hasSight(map,n,{x,y})));
}
export const atVault=(map,x,y)=>map.safe&&map.npcs.some(n=>n.role==='ware'&&Math.hypot(n.x-x,n.y-y)<4&&hasSight(map,n,{x,y}));
export const closeEnough=(a,b)=>a&&b&&Math.abs(a.x-b.x)<=2&&Math.abs(a.y-b.y)<=2;
export const fullOffer=()=>Object.fromEntries(Object.keys(bag).map(k=>[k,0]));
export const validName=name=>typeof name==='string'&&/^[가-힣A-Za-z0-9_]{1,12}$/.test(name);
export function newCharacter(name,kind,cid,session,ts,previous='-'){
  if(!validName(name)||!Object.hasOwn(classes,kind))throw Error('이름은 한글·영문·숫자·밑줄 1~12자로 입력하세요.');
  const h=hash(cid);
  return {name,kind,cid,previous,session,born:ts,pos:{x:ENTRY.x+h%3-1,y:ENTRY.y+Math.floor(h/3)%3-1,z:HOME,d:4,t:ts},
    box:{...fullOffer(),at:ts},wallet:{...seed,at:ts,op:'create',ref:'-',actor:session}};
}
export function initialUpdates(uid,char,old){
  const out={['characters/'+uid]:char,['names/'+char.name.toLowerCase()]:uid};
  if(old&&old.name.toLowerCase()!==char.name.toLowerCase())out['names/'+old.name.toLowerCase()]=null;
  if(old)out['zones/'+old.pos.z+'/live/'+uid+'/'+old.session]=null;
  return out;
}
export function avatar(p,time){
  const {x,y,d}=p.pos;
  return {n:p.name,k:p.kind,x,y,d,h:p.wallet.hp,q:p.wallet.xp,m:p.wallet.morph,t:time};
}
export const respawn=(spec,row)=>row.at+spec.cooldown+(row.at%(spec.spread+1));
export const combatTick=now=>Math.floor((now-100)/1000)*1000;
export function activeHp(spec,row,now){
  if(!row||(!row.hp&&respawn(spec,row)<=now))return spec.hp;
  if(!row.hp||!spec.regen)return row.hp;
  return Math.min(spec.hp,row.hp+Math.max(0,combatTick(now)-(row.tick??row.at))*spec.regen/1000);
}
export const range=(kind,magic=false)=>magic?5:(kind==='elf'?5.2:1.9);
export function strike(p,spec,row,magic,now){
  const w=p.wallet;
  const hp=activeHp(spec,row,now);
  if(!hp||!w.hp)throw Error('지금은 공격할 수 없습니다.');
  if(magic&&w.mp<4)throw Error('마력이 부족합니다. 마을에서 회복하세요.');
  const damage=(magic?(p.kind==='wizard'?32:20):(p.kind==='knight'?17:14))+w.blade*3+Math.floor(w.lv/3);
  const remain=Math.max(0,hp-damage);
  const counter=remain?Math.max(0,spec.attack-w.armor*2):0;
  return {hp:remain,damage:Math.min(damage,hp),counter,loot:remain?0:spec.gold,xp:remain||(spec.passive&&w.lv>=5)?0:spec.xp};
}
