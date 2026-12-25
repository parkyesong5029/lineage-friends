import {ENTRY,HOME,avatar,bag,prices,equipment,hash,fullOffer,strike,direction,maxHp,maxMp,level,combatTick,limit,normalizeWallet,normalizeBox} from './realm.mjs';
export function spawnPos(cid){
  const h=hash(cid);
  return {x:ENTRY.x+h%3-1,y:ENTRY.y+Math.floor(h/3)%3-1};
}
export const path=(uid,p)=>'zones/'+p.pos.z+'/live/'+uid+'/'+p.session;
export function takeSeat(uid,p,session,ts){
  const next={...p,session};
  const out={['characters/'+uid+'/session']:session,[path(uid,next)]:avatar(next,ts)};
  if(p.session!==session)out[path(uid,p)]=null;
  return out;
}
export function step(uid,p,next,ts){
  const pos={...p.pos,...next,t:ts};
  return {['characters/'+uid+'/pos']:pos,[path(uid,p)]:avatar({...p,pos},ts)};
}
export function spend(uid,p,op,ts,ref='-',spawn){
  const w={...normalizeWallet(p.wallet),op,ref,at:ts,actor:p.session};
  const next={...p,wallet:w};
  const out={};
  if(op.startsWith('buy10_')){
    const key=op.slice(6);
    if(!Object.hasOwn(prices,key))throw Error('판매하지 않는 상품입니다.');
    w.coins-=prices[key]*10;w[key]+=10;
  }else if(op.startsWith('buy_')){
    const key=op.slice(4);
    if(!Object.hasOwn(prices,key))throw Error('판매하지 않는 상품입니다.');
    w.coins-=prices[key];w[key]++;
  }else if(op.startsWith('sell_')){
    const key=op.slice(5);
    if(!Object.hasOwn(prices,key))throw Error('판매할 수 없는 상품입니다.');
    w[key]--;w.coins+=prices[key];
  }else if(op==='sell'){w.ore--;w.coins+=95;}
  else if(op==='potion'){w.hp=Math.min(w.hp+55,maxHp(w.lv));w.potions--;}
  else if(op==='orange'){w.hp=Math.min(w.hp+135,maxHp(w.lv));w.orangePotions--;}
  else if(op==='clear'){w.hp=Math.min(w.hp+295,maxHp(w.lv));w.clearPotions--;}
  else if(op==='mpPotion'){w.mp=Math.min(w.mp+65,maxMp(w.lv));w.mpPotions--;}
  else if(op==='haste'){w.hasteUntil=ts;w.greenPotions--;}
  else if(op==='brave'){w.braveUntil=ts;w.bravePotions--;}
  else if(op==='restore'){w.hp=maxHp(w.lv);w.mp=maxMp(w.lv);}
  else if(op==='warp'){
    if(ref===p.pos.z)throw Error('현재 지역입니다.');
    if(ref!==HOME)w.passes--;
    next.pos={...(ref===HOME?spawnPos(p.cid):spawn),z:ref,d:4,t:ts};
    out['characters/'+uid+'/pos']=next.pos;
    out[path(uid,p)]=null;
  }else if(op==='morph'){
    w.morphScroll--;w.morph=ts;
  }else if(Object.values(equipment).includes(op)){
    w[op+'Scroll']--;w[op]++;
  }else throw Error('알 수 없는 동작입니다.');
  out['characters/'+uid+'/wallet']=w;
  out[path(uid,next)]=avatar(next,ts);
  return out;
}
export function storeItem(uid,p,item,qty,withdraw,ts){
  if(!Object.hasOwn(bag,item)||!Number.isSafeInteger(qty)||qty<1)throw Error('수량을 확인하세요.');
  const amount=withdraw?-qty:qty;
  const curBox=normalizeBox(p.box),curWallet=normalizeWallet(p.wallet);
  const box={...curBox,[item]:curBox[item]+amount,at:ts};
  const wallet={...curWallet,[item]:curWallet[item]-amount,at:ts,op:'store',ref:item,actor:p.session};
  if(box[item]<0||wallet[item]<0)throw Error('보유 수량이 부족합니다.');
  if(box[item]>limit[item]||wallet[item]>limit[item])throw Error('보관 한도를 초과합니다.');
  return {['characters/'+uid+'/box']:box,['characters/'+uid+'/wallet']:wallet};
}
export function attack(uid,p,id,spec,row,magic,now,ts){
  const curWallet=normalizeWallet(p.wallet);
  const hit=strike({...p,wallet:curWallet},spec,row,magic,now);
  const after={...curWallet,op:magic?'cast':'strike',ref:id,at:ts,actor:p.session};
  after.coins+=hit.loot;after.xp+=hit.xp;if(hit.loot)after.ore++;
  if(magic)after.mp-=4;
  after.hp=Math.max(0,after.hp-hit.counter);
  after.lv=level(after.xp);
  if(after.lv>curWallet.lv){after.hp=maxHp(after.lv);after.mp=maxMp(after.lv);}
  const pos={...p.pos,d:direction(spec.x-p.pos.x,spec.y-p.pos.y),t:ts};
  return {['characters/'+uid+'/pos']:pos,['characters/'+uid+'/wallet']:after,
    [path(uid,p)]:avatar({...p,pos,wallet:after},ts),
    ['zones/'+p.pos.z+'/mobs/'+id]:{at:ts,by:uid,hp:hit.hp,tick:Math.max(row?.tick||0,combatTick(now))}};
}
export function requestDeal(id,uid,p,other,sid,ts){
  const deal={a:uid,b:other,sa:p.session,sb:sid,z:p.pos.z,phase:'request',rev:0,at:ts};
  for(const k of Object.keys(bag))deal['a_'+k]=deal['b_'+k]=0;
  return {['deals/'+id]:deal,['links/'+uid]:id,['links/'+other]:id};
}
export function changeDeal(id,d,uid,action,ts,amounts={},increment){
  const mine=d.a===uid?'a':'b';
  const next={...d,rev:d.rev+1,at:ts};
  const out={['deals/'+id]:next};
  if(action==='cancel')next.phase='void';
  else if(action==='accept')next.phase='offer';
  else if(action==='offer'){
    next.phase='offer';
    for(const [k,v] of Object.entries({...fullOffer(),...amounts})){
      if(!Object.hasOwn(bag,k)||!Number.isSafeInteger(v)||v<0||v>1000000)throw Error('교환 수량을 확인하세요.');
      next[mine+'_'+k]=v;
    }
  }else if(action==='confirm'){
    if(d.phase==='offer')next.phase=mine==='a'?'lockA':'lockB';
    else if(d.phase===(mine==='a'?'lockB':'lockA')){
      next.phase='done';
      for(const side of ['a','b']){
        const base='characters/'+d[side]+'/wallet/';
        for(const k of Object.keys(bag)){
          // Legacy deal records omit newly introduced item keys. Missing quantities are zero.
          const diff=(d[(side==='a'?'b':'a')+'_'+k]??0)-(d[side+'_'+k]??0);
          if(diff)out[base+k]=increment(diff);
        }
        out[base+'op']='trade';out[base+'ref']=id;out[base+'at']=ts;out[base+'actor']=d['s'+mine];
      }
    }else throw Error('상대의 확인을 기다리고 있습니다.');
  }else throw Error('교환 동작을 확인하세요.');
  if(next.phase==='done'||next.phase==='void'){
    out['links/'+d.a]=null;out['links/'+d.b]=null;
  }
  return out;
}
