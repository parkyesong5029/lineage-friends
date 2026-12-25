import {initializeApp} from 'firebase/app';
import {
  getAuth,GoogleAuthProvider,signInWithPopup,signInWithRedirect,getRedirectResult,
  onAuthStateChanged,signOut,connectAuthEmulator,signInWithCredential,
  setPersistence,browserSessionPersistence
} from 'firebase/auth';
import {getDatabase,connectDatabaseEmulator} from 'firebase/database';
import {projectConfig} from './config.mjs';
import {FriendsWorld} from './world.mjs';
import {HOME,classes,prices,equipment,bag,level,activeHp,respawn,closeEnough,atEntry,travelMs,ATTACK_MS,tileOpen,atVault,maxHp,maxMp,range,BUFF_MS,classStats,calcAC,attackCooldown,BRAVE_BONUS} from './realm.mjs';
import {Classic,GameSound} from './classic.mjs';
import {Board} from './board.mjs';
import {bindJoystick} from './joystick.mjs';
import {installUILayout,bindPanelDrag} from './ui-layout.mjs';

const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)];
const show=(id,visible=true)=>{$(id).hidden=!visible;};
const put=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=String(v);};
function el(tag,txt,cls){
  const item=document.createElement(tag);
  if(txt!==undefined)item.textContent=txt;
  if(cls)item.className=cls;
  return item;
}
const art=new Classic(),sounds=new GameSound(),board=new Board($('world'),$('mini'),art);
const fmt=n=>n.toLocaleString('ko-KR');
let auth,db,world,maps,kind='knight',authVersion=0,toastTimer=0,pending=0,prevBag='',prevPeers='',pendingEnchant='',tradeRevision=null;
try{
  const choice=sessionStorage.getItem('friends-creation-class');
  if(Object.hasOwn(classes,choice))kind=choice;
}catch{}
let activePanel='',moveVector=null,holdTimer=null,joystick=null,uiLayout=null,bagFilter='all',shopFilter='all',lastAutoPotAt=0;
let autoPotionPct=0;
try{
  const saved=Number(localStorage.getItem('friends-auto-potion-pct'));
  if([0,50,70,85].includes(saved))autoPotionPct=saved;
}catch{}
const potionOps={
  potions:['potion','빨간 물약을 사용했습니다.'],
  orangePotions:['orange','주홍 물약을 사용했습니다.'],
  clearPotions:['clear','맑은 물약을 사용했습니다.'],
  mpPotions:['mpPotion','파란 물약을 사용했습니다.'],
  greenPotions:['haste','3분간 공격 속도가 증가합니다. (헤이스트)'],
  bravePotions:['brave','3분간 공격력이 +'+BRAVE_BONUS+' 증가합니다. (용기)']
};
const itemDesc={
  coins:'화폐 · 상점 거래 및 교환에 사용',
  potions:'HP 55 회복 · F5 단축키',
  orangePotions:'HP 135 회복 · F6 단축키',
  clearPotions:'HP 295 회복',
  mpPotions:'MP 65 회복 · F10 단축키',
  greenPotions:'3분간 헤이스트(공속) · F7 단축키',
  bravePotions:'3분간 용기(공격 +4) · F8 단축키',
  ore:'전리품 · 마을 상점에 95 A 판매',
  passes:'지역 이동 · F11 단축키',
  bladeScroll:'무기 +1 강화 (최대 +9)',
  armorScroll:'갑옷 +1 강화 (최대 +9)',
  morphScroll:'5분간 외형 변신'
};
const itemCat=id=>(id in potionOps)?'consumable':(id==='passes'||id.endsWith('Scroll'))?'scroll':'etc';
const forUser=err=>{
  const code=err?.code;
  if(code==='auth/popup-closed-by-user'||code==='auth/cancelled-popup-request')return 'Google 계정 선택 창을 닫았습니다.';
  if(code==='auth/unauthorized-domain')return 'Google 로그인 허용 주소를 확인하세요.';
  if(code==='auth/popup-blocked'||code==='auth/web-storage-unsupported'||code==='auth/operation-not-supported-in-this-environment')return '이 브라우저에서 Google 로그인이 차단됐습니다. 주소를 복사해 Chrome 또는 Safari에서 열어 주세요.';
  if(code==='auth/network-request-failed')return 'Google 연결에 실패했습니다. 인터넷 연결을 확인하세요.';
  if(code==='auth/too-many-requests')return '잠시 후 다시 로그인해 주세요.';
  if(/permission.denied/i.test(code||err?.message||''))return '조건이 바뀌어 적용하지 않았습니다. 수량, 위치와 로그인 상태를 확인하세요.';
  return /[가-힣]/.test(err?.message)?err.message:'요청을 완료하지 못했습니다. 잠시 후 다시 시도하세요.';
};
function gateMessage(msg,error=false){
  put('gateMsg',msg);$('gateMsg').classList.toggle('error',error);
}
function log(message,chat=false){
  const node=el('div',message,chat?'say':'');
  $('log').append(node);
  while($('log').childElementCount>60)$('log').firstElementChild.remove();
  $('log').scrollTop=$('log').scrollHeight;
}
function toast(message){
  if(!$('gate').hidden){gateMessage(message);return;}
  log(message);put('toast',message);show('toast');clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>show('toast',false),3400);
}
function status(){
  const online=!!world?.ready;
  $('dot').classList.toggle('off',!online);
  put('save',!online?'연결 끊김 · 재연결 중':(pending||world.inFlight||world.walking)?'저장 중…':'자동 저장됨');
}
async function act(fn,success){
  if(!world?.ready){toast('서버에 연결한 뒤 다시 시도하세요.');return;}
  const version=authVersion;
  pending++;status();
  try{await fn();if(success&&version===authVersion)toast(success);}
  catch(err){if(version===authVersion)toast(forUser(err));}
  finally{if(version===authVersion){pending--;status();}}
}
const button=(txt,fn,cls)=>{const b=el('button',txt,cls);b.type='button';b.onclick=fn;return b;};
function icon(id,w=28){
  const c=el('canvas');c.width=c.height=w;art.icon(c,id);return c;
}
function option(select,title,value){select.append(new Option(title,value));}
function panels(id='',toggle=false){
  if(world?.deal&&id!=='trade')return;
  if(toggle&&activePanel===id)id='';
  if(id)joystick?.reset();
  activePanel=id;
  for(const panel of all('.panel'))panel.hidden=panel.id!==id;
  if(id==='travel')travelInfo();
  if(id==='vault')vaultInfo();
  if(id!=='inventory'&&pendingEnchant){pendingEnchant='';renderGear();}
  if(id==='market')marketInfo();
  if(id&&matchMedia('(max-width:710px)').matches)$('chat').classList.remove('expanded');
  if(id!=='trade')$('world').focus({preventScroll:true});
}
const closePanel=()=>{if(world?.deal)act(()=>world.trade('cancel'));else panels();};
function classesView(){
  $('classes').replaceChildren();
  for(const [k,info] of Object.entries(classes)){
    const b=button('',()=>{
      kind=k;
      try{sessionStorage.setItem('friends-creation-class',k);}catch{}
      classesView();
    });
    b.setAttribute('aria-pressed',String(kind===k));b.setAttribute('aria-label',info.name);
    b.dataset.kind=k;
    const canvas=el('canvas');canvas.width=96;canvas.height=89;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
    art.hero(ctx,k==='knight'?56:48,82,{k,d:4,m:0,moving:false},0,null,k==='knight'?1:1.13);
    b.append(canvas,el('span',info.name));$('classes').append(b);
  }
  put('classTip',classes[kind].tip);
}
function renderPlayer(){
  if(!world?.p)return;
  const {name,kind:k,pos,wallet:w}=world.p,lv=level(w.xp),ac=calcAC(k,lv,w.armor);
  put('charName',name);put('rank','LV '+lv);put('className',classes[k].name);put('armorLevel','AC '+ac);put('hp','HP '+w.hp+' / '+maxHp(lv));put('mp','MP '+w.mp+' / '+maxMp(lv));
  $('hpBar').style.width=w.hp/maxHp(lv)*100+'%';$('mpBar').style.width=w.mp/maxMp(lv)*100+'%';
  put('coins',fmt(w.coins)+' 아데나');
  const start=lv*(lv-1)*50,end=lv*(lv+1)*50,percent=Math.max(0,Math.min(100,(w.xp-start)/(end-start)*100));
  $('xpBar').style.width=percent+'%';
  put('xp',percent.toFixed(1)+'%');
  $('xp').title='EXP '+fmt(w.xp)+' · 다음 레벨까지 '+fmt(Math.max(0,end-w.xp));
  const now=world.time();
  const morphed=w.morph>0&&now<w.morph+300000;
  const hasteSec=w.hasteUntil>0&&now<w.hasteUntil+BUFF_MS?Math.ceil((w.hasteUntil+BUFF_MS-now)/1000):0;
  const braveSec=w.braveUntil>0&&now<w.braveUntil+BUFF_MS?Math.ceil((w.braveUntil+BUFF_MS-now)/1000):0;
  const morphSec=morphed?Math.ceil((w.morph+300000-now)/1000):0;
  put('morphBadge',morphed?'변신 중':'미변신');
  put('morphStatus',morphed?'변신 중 · '+morphSec+'초':'미변신');
  put('statusLevel','LV '+lv+' · '+classes[k].name+' · AC '+ac);
  renderBuffs(k,hasteSec,braveSec,morphSec);
  renderStatusPanel(name,k,lv,w,percent,morphed,ac,hasteSec,braveSec);
  const location=world.displayPos;
  put('coords',location.x+', '+location.y);
  put('zone',world.map.name);
  put('zoneBadge',world.map.safe?'안전 지역':'일반 지역');
  $('zoneBadge').classList.toggle('safe',world.map.safe);
  put('potCount','빨물 '+w.potions);
  put('orangeCount','주홍 '+w.orangePotions);
  put('greenCount','초물 '+w.greenPotions);
  put('braveCount','용기 '+w.bravePotions);
  put('mpPotCount','파물 '+w.mpPotions);
  put('passCount','이동 '+w.passes);
  put('playerInfo',name+' · '+classes[k].name+' Lv.'+lv+' · '+fmt(w.coins)+' 아데나 · 경험치 '+fmt(w.xp));
  put('characterCard',name+' · '+classes[k].name+' · LV '+lv);
  put('gearSummary',w.blade+'검 '+w.armor+'셋');
  put('shopGold',fmt(w.coins)+' A');
  put('shopOreCount',fmt(w.ore));
  status();updateFocus();
  // Keep the bag DOM and selected item stable on position and combat echoes.
  const key=[k,w.blade,w.armor,...Object.keys(bag).map(id=>w[id])].join(':');
  if(key!==prevBag){prevBag=key;renderBag();travelInfo();}
  if(activePanel==='vault')vaultInfo();
  if(activePanel==='market')marketInfo();
  if(w.hp===0&&!world.deal){
    if(atEntry(world.map,pos.x,pos.y))panels('market');else panels('travel');
  }else{
    maybeAutoPotion(w,lv);
  }
}
function maybeAutoPotion(w,lv){
  if(!autoPotionPct||!world?.ready||world.deal||pending||w.hp<=0)return;
  const pct=w.hp/maxHp(lv)*100;
  if(pct>autoPotionPct)return;
  const t=performance.now();
  if(t-lastAutoPotAt<1100)return;
  const choice=w.potions>0?'potion':w.orangePotions>0?'orange':w.clearPotions>0?'clear':null;
  if(!choice)return;
  lastAutoPotAt=t;
  act(()=>world.use(choice));
}
function renderBuffs(k,hasteSec,braveSec,morphSec){
  const bar=$('buffBar');
  const pills=[];
  if(hasteSec>0)pills.push(['헤이 '+hasteSec+'s','buff-haste']);
  if(braveSec>0)pills.push(['용기 '+braveSec+'s','buff-brave']);
  if(morphSec>0)pills.push([(k==='elf'?'다크엘프':'데스나이트')+' '+morphSec+'s','buff-morph']);
  bar.replaceChildren(...pills.map(([txt,cls])=>el('span',txt,'buff-pill '+cls)));
  show('buffBar',pills.length>0);
}
function renderStatusPanel(name,k,lv,w,percent,morphed,ac,hasteSec,braveSec){
  const grid=$('statusDetails');
  grid.replaceChildren();
  const st=classStats(k,lv);
  const baseStats=[
    ['STR',String(st.str)],
    ['DEX',String(st.dex)],
    ['CON',String(st.con)],
    ['WIS',String(st.wis)],
    ['INT',String(st.int)],
    ['CHA',String(st.cha)]
  ];
  for(const [lbl,val] of baseStats){
    const cell=el('div',undefined,'stat-cell');
    cell.append(el('span',lbl,'stat-label'),el('b',val,'stat-val'));
    grid.append(cell);
  }
  const brave=braveSec>0?BRAVE_BONUS:0;
  const melee=(k==='knight'?17:14)+w.blade*3+Math.floor(lv/3)+brave;
  const magic=(k==='wizard'?32:20)+w.blade*3+Math.floor(lv/3)+brave;
  const cd=(attackCooldown(w,world.time())/1000).toFixed(2)+'s';
  const derived=$('statusDerived');
  derived.replaceChildren();
  for(const [lbl,val] of [
    ['AC / 방어',ac+' (감소 '+w.armor*2+')'],
    ['근접/활 피해',melee+(brave?' (+'+brave+')':'')],
    ['마법 피해',String(magic)],
    ['공격 주기',cd+(hasteSec?' (헤이)':'')],
    ['HP / MP',w.hp+'/'+maxHp(lv)+' · '+w.mp+'/'+maxMp(lv)],
    ['사거리 / EXP',range(k,false).toFixed(1)+'칸 · '+percent.toFixed(1)+'%']
  ]){
    const cell=el('div',undefined,'derived-cell');
    cell.append(el('span',lbl),el('b',val));
    derived.append(cell);
  }
  const mGrid=$('morphGrid');
  mGrid.replaceChildren();
  const morphName=k==='elf'?'다크엘프':'데스나이트';
  const morphKey=k==='elf'?'darkelf':'deathknight';
  const card=el('button',undefined,'morph-card'+(morphed?' active':''));
  card.type='button';
  card.disabled=!w.morphScroll;
  const preview=el('canvas');preview.width=56;preview.height=56;
  const ctx=preview.getContext('2d');ctx.imageSmoothingEnabled=false;
  art.draw(ctx,morphKey,28,50,4,0.8,false,0,null,false);
  const meta=el('div',undefined,'item-meta');
  meta.append(el('b',morphName+' (변신)'),el('small','주문서 보유: '+fmt(w.morphScroll)+'장 · 5분 지속'));
  card.append(preview,meta);
  card.onclick=()=>{
    if(!world?.p?.wallet.morphScroll)return toast('변신 주문서가 없습니다.');
    act(()=>world.use('morph'),'5분간 변신합니다.');
  };
  mGrid.append(card);
}
function renderGear(){
  const {wallet:w,kind:k}=world.p;
  if(pendingEnchant&&!w[pendingEnchant])pendingEnchant='';
  const target=equipment[pendingEnchant];
  $('equipped').replaceChildren();$('enchant').replaceChildren();
  show('enchant',!!target);
  const weapon={knight:'wp_longsword',prince:'wp_rapier',elf:'wp_elven_bow',wizard:'wp_mana_staff'}[k];
  const slots=[
    ['blade',weapon,'무기','+'+w.blade+' '+classes[k].weapon,true],
    [null,null,'투구','비어 있음',false],
    [null,null,'티셔츠','비어 있음',false],
    ['armor','armor','갑옷','+'+w.armor+' 갑옷',true],
    [null,null,'망토','비어 있음',false],
    [null,null,'방패','비어 있음',false],
    [null,null,'장갑','비어 있음',false],
    [null,null,'부츠','비어 있음',false],
    [null,null,'반지','비어 있음',false]
  ];
  for(const [slot,key,slotLabel,txt,active] of slots){
    const match=active&&slot===target;
    const row=match?button('',()=>{
      if(equipment[pendingEnchant]!==slot)return;
      pendingEnchant='';renderGear();
      act(()=>world.use(slot),'장비 강화 완료');
    },'equipment eq-slot gold'):el('div',undefined,'equipment eq-slot'+(active?'':' eq-empty'));
    if(active)row.append(icon(key,22));
    const meta=el('div',undefined,'eq-meta');
    meta.append(el('small',slotLabel),el('span',txt));
    row.append(meta);
    if(match)row.append(el('em','강화'));
    $('equipped').append(row);
  }
  if(target)$('enchant').append(el('span','위에서 강화할 장비를 누르세요.'),
    button('취소',()=>{pendingEnchant='';renderGear();},'wide'));
}
function filterBag(){
  let shown=0;
  for(const row of all('#items [data-category]')){
    row.hidden=bagFilter!=='all'&&row.dataset.category!==bagFilter;
    if(!row.hidden)shown++;
  }
  show('emptyBag',!shown);
  for(const btn of all('#bagFilters [data-filter]')){
    const on=btn.dataset.filter===bagFilter;
    btn.classList.toggle('gold',on);btn.setAttribute('aria-pressed',String(on));
  }
}
function renderBag(){
  const {wallet:w}=world.p;
  $('items').replaceChildren();$('offerItem').replaceChildren();
  renderGear();
  let kinds=0;
  for(const [id,label] of Object.entries(bag)){
    if(!w[id])continue;
    kinds++;
    option($('offerItem'),label+' × '+fmt(w[id]),id);
    const row=el('div',undefined,'row bag-row');
    row.dataset.category=itemCat(id);
    const meta=el('div',undefined,'item-meta');
    meta.append(el('b',label+' × '+fmt(w[id])),el('small',itemDesc[id]||''));
    row.append(icon(id),meta);
    if(id!=='coins'&&id!=='ore'){
      row.append(button('사용',()=>{
        if(id==='passes')return panels('travel');
        if(id in equipment){
          if(w[equipment[id]]>=9)return toast('최대 강화 단계입니다.');
          pendingEnchant=id;renderGear();
          $('inventory').scrollTop=0;
          $('equipped').querySelector('button')?.focus({preventScroll:true});
          return;
        }
        if(id in potionOps){
          const [op,msg]=potionOps[id];
          return act(()=>world.use(op),msg);
        }
        act(()=>world.use('morph'),'5분간 변신합니다.');
      },'gold'));
    }
    $('items').append(row);
  }
  put('invSummary','보유 '+kinds+'종');
  filterBag();
}
function vaultInfo(){
  if(!world?.p)return;
  const {wallet,box,pos}=world.p,id=$('vaultItem').value;
  const nearby=atVault(world.map,pos.x,pos.y),npc=world.map.npcs.find(n=>n.role==='ware');
  put('vaultWhere',nearby?'창고지기와 거래할 수 있습니다.':npc?'창고지기 ('+npc.x+', '+npc.y+') 근처에서 이용하세요.':'창고지기가 있는 마을로 이동하세요.');
  put('vaultInfo','가방 '+fmt(wallet[id])+'   ·   창고 '+fmt(box[id]));
  show('findVault',!nearby&&!!npc);
  $('deposit').disabled=!nearby||!wallet[id];
  $('withdraw').disabled=!nearby||!box[id];
}
function filterShop(){
  const sellOnly=shopFilter==='sell';
  show('shop',!sellOnly);
  show('shopSellBox',shopFilter==='all'||sellOnly);
  for(const row of all('#shop [data-category]')){
    const id=row.dataset.item;
    const match=shopFilter==='all'
      ||(shopFilter==='equip'&&(id==='bladeScroll'||id==='armorScroll'))
      ||row.dataset.category===shopFilter;
    row.hidden=!match;
  }
  for(const btn of all('#shopFilters [data-shop-filter]')){
    const on=btn.dataset.shopFilter===shopFilter;
    btn.classList.toggle('gold',on);btn.setAttribute('aria-pressed',String(on));
  }
}
function renderShopSell(wallet,nearby){
  const list=$('shopSellList');
  list.replaceChildren();
  for(const [id,cost] of Object.entries(prices)){
    const qty=wallet[id]||0;
    if(!qty)continue;
    const row=el('div',undefined,'row shop-row');
    const meta=el('div',undefined,'item-meta');
    meta.append(el('b',bag[id]+' 판매'),el('small','보유 '+fmt(qty)+'개 · 구매가 동일 '+fmt(cost)+' A'));
    const btn=button('판매',()=>act(()=>world.use('sell_'+id),bag[id]+' 1개 판매 · +'+fmt(cost)+' A'),'gold');
    btn.disabled=!nearby;
    row.append(icon(id),meta,btn);
    list.append(row);
  }
}
function marketInfo(){
  if(!world?.p)return;
  const {pos,wallet}=world.p;
  const nearby=atEntry(world.map,pos.x,pos.y);
  put('marketWhere',nearby?'잡화 구입·동일가 판매와 무료 회복을 이용할 수 있습니다.':world.map.safe?'마을 입구나 잡화 상인 근처에서 이용하세요.':'마을에서 상점을 이용할 수 있습니다.');
  show('findShop',!nearby&&world.map.safe);
  for(const b of all('#shop button'))b.disabled=!nearby;
  $('sell').disabled=!nearby||!wallet.ore;
  $('restore').disabled=!nearby;
  renderShopSell(wallet,nearby);
  filterShop();
}
function renderPeers(){
  const list=Object.entries(world.peers);
  put('count','같은 지역 '+(list.length+1)+'명');
  const key=list.map(([id,v])=>[id,v.sid,v.n,level(v.q),v.x,v.y,closeEnough(world.p.pos,v)].join(':')).join(',');
  if(key===prevPeers)return;
  prevPeers=key;$('people').replaceChildren();
  for(const [id,v] of list){
    const row=el('div',undefined,'row'),near=closeEnough(world.p.pos,v);
    const name=button(v.n+' · '+v.x+','+v.y,()=>{
      const friend=world.peers[id];
      if(!friend)return;
      panels();
      if(closeEnough(world.p.pos,friend))return toast('이미 교환할 수 있는 거리입니다.');
      world.walk(friend.x,friend.y);toast(friend.n+' 님이 있던 위치로 이동합니다.');
    },'text peer');
    name.title=classes[v.k].name+' Lv.'+level(v.q)+' · 클릭하면 이 좌표로 이동';
    row.append(name,button('교환',()=>act(()=>world.invite(id))));
    row.lastElementChild.title=near?'교환 요청':'두 칸 이내로 다가가세요.';
    $('people').append(row);
  }
}
function renderDeal(d){
  if(!d){
    if(activePanel==='trade')panels();tradeRevision=null;return;
  }
  $('inviteDialog').close();
  const mine=d.a===world.uid?'a':'b',other=mine==='a'?'b':'a';
  const title=world.peers[d[other]]?.n||'친구';
  const locked=d.phase===(mine==='a'?'lockA':'lockB');
  const accepted=d.phase!=='request';
  const changed=tradeRevision!==null&&tradeRevision!==d.rev;
  tradeRevision=d.rev;
  put('tradeTitle',title+' 님과 교환');
  put('tradeInfo',!accepted?(mine==='b'?'교환 요청을 받았습니다.':'상대가 수락하기를 기다리는 중입니다.'):
    locked?'확인했습니다. 상대의 확인을 기다립니다.':d.phase!=='offer'?'상대가 최종 확인했습니다.':changed?'새 제안입니다. 내용과 수량을 확인하세요.':'교환할 물품과 수량을 정하세요.');
  const format=side=>Object.entries(bag).filter(([k])=>d[side+'_'+k]).map(([k,v])=>v+' × '+fmt(d[side+'_'+k])).join(', ')||'없음';
  put('mine',format(mine));put('theirs',format(other));
  show('accept',!accepted&&mine==='b');show('offers',accepted);
  $('confirmTrade').disabled=locked;
  put('confirmTrade',locked?'확인 완료':'최종 확인');
  panels('trade');
}
function updateFocus(){
  const id=world.selected,spec=world.map.mobs[id];
  const hp=spec?activeHp(spec,world.mobs[id],world.time()):0;
  show('target',!!hp);
  if(hp)put('target',spec.name+' · '+fmt(hp)+' / '+fmt(spec.hp));else world.selected=null;
}
function travelInfo(){
  if(!world?.p)return;
  put('passes','이동 주문서 '+world.p.wallet.passes+'장 보유 · 이동 시 1장 사용');
  put('mapTitle',world.map.name);
  const spec=world.map.mobs.boss,row=world.mobs.boss;
  put('boss',spec?(activeHp(spec,row,world.time())?spec.name+' 출현 중':spec.name+' 재출현까지 '+Math.ceil((respawn(spec,row)-world.time())/60000)+'분'):'');
}
function onWorld(type,payload){
  if(type==='entered'){
    show('gate',false);show('game');show('toast',false);
    art.skin(world.p.kind);sounds.setZone(world.p.pos.z);
    $('log').replaceChildren();
    log(world.p.name+' 님이 친구 월드에 접속했습니다.');
    log('바닥 클릭으로 이동 · 친구 클릭으로 교환 · /누구');
    prevBag='';prevPeers='';$('people').replaceChildren();
    renderPlayer();renderPeers();
    if(world.deal)renderDeal(world.deal);else panels();
    resize();uiLayout?.refresh();$('world').focus();
  }else if(type==='player'){renderPlayer();renderPeers();}
  else if(type==='connection'||type==='saving'||type==='progress'){
    status();
    if(type==='connection'&&!world?.ready)joystick?.reset();
    if(type==='progress'&&world?.p){
      const pos=world.displayPos;
      put('coords',pos.x+', '+pos.y);
    }
  }
  else if(type==='map'){
    joystick?.reset();
    board.setMap(world).catch(()=>toast('지도를 불러오지 못했습니다. 새로고침해 주세요.'));
    sounds.setZone(payload);put('zone',world.map.name);put('zoneBadge',world.map.safe?'안전 지역':'일반 지역');$('zoneBadge').classList.toggle('safe',world.map.safe);updateFocus();
    for(const opt of $('destination').options)opt.disabled=opt.value===payload;
    if($('destination').selectedOptions[0]?.disabled)$('destination').value=payload===HOME?'ti_field':HOME;
    travelInfo();prevPeers='?';renderPeers();
  }else if(type==='peers')renderPeers();
  else if(type==='mobs')updateFocus();
  else if(type==='chat'){
    const prefix=payload.privateMessage?(payload.sent?'[귓말 보냄] ':'[귓말] '):'';
    log(prefix+payload.n+'  '+payload.text,true);
    if(payload.privateMessage&&!payload.sent&&!$('chat').classList.contains('expanded'))$('chatToggle').classList.add('gold');
  }
  else if(type==='deal'){if(payload)uiLayout?.cancel();renderDeal(payload);}
  else if(type==='attack')board.attack(payload);
  else if(type==='used'){
    const sound={potion:'eat',blade:'enwep',armor:'enwep',warp:'tel'}[payload];
    if(sound)sounds.effect(sound);
    if(payload==='warp')panels();
  }
  else if(type==='struck'){
    sounds.effect(payload?'ebolt':world.p.kind==='elf'?'bow':'sword');
    for(const id of ['attack','cast']){
      const meter=$(id).querySelector('.cooldown');
      meter?.animate([{transform:'scaleX(0)',opacity:1},{transform:'scaleX(1)',opacity:.6}],{duration:ATTACK_MS});
    }
  }
  else if(type==='visit')panels(payload);
  else if(type==='notice')toast(payload);
  else if(type==='displaced')lobby('resume',payload);
}
function lobby(mode,msg){
  joystick?.reset();uiLayout?.cancel();show('mapPanel',false);
  show('gate');show('game',false);
  show('classes',mode==='new'||mode==='login');
  show('creation',mode==='new');show('continueBox',mode==='resume');
  show('switch',!!auth?.currentUser);show('grant',mode==='new'||mode==='login');
  show('login',mode==='login');show('retry',mode==='error');
  $('login').disabled=mode!=='login';
  put('network',__LOCAL__?'로컬 테스트':'Google 계정 연동');
  if(mode==='resume'&&world?.p)put('resumeLabel',world.p.name+' · Lv.'+level(world.p.wallet.xp)+' · '+fmt(world.p.wallet.coins)+' 아데나');
  show('mobileTip',mode==='login'&&/KAKAOTALK|NAVER\(|FBAN|FBAV|Instagram|Line\/|; wv\)/i.test(navigator.userAgent));
  put('subtitle',mode==='new'?'직업을 선택하고 새 캐릭터의 이름을 정하세요.':'같은 링크, 각자의 Google 계정으로 함께 플레이하세요.');
  gateMessage(msg||'',mode==='error');
  if(__LOCAL__)show('testUsers',mode==='login');
  if(mode!=='login')$('chat').classList.remove('expanded');
}
async function identify(user){
  const n=++authVersion;
  world?.reset();world=null;
  if($('resetDialog').open)$('resetDialog').close();
  pending=0;pendingEnchant='';show('enchant',false);
  stopKeys();$('name').value='';$('chatText').value='';$('log').replaceChildren();
  sounds.bgm?.pause();
  if(!user){lobby('login','계정별로 멀티 캐릭터가 자동 저장됩니다.');return;}
  lobby('busy','캐릭터를 불러오는 중입니다.');
  const client=new FriendsWorld(db,user.uid,maps,(...args)=>{if(n===authVersion)onWorld(...args);});
  world=client;
  try{
    const p=await client.load();
    if(n!==authVersion)return;
    if(p)await client.join();else lobby('new','정착금은 캐릭터를 처음 만들 때 한 번 지급됩니다.');
  }catch(e){if(n===authVersion)lobby('error',forUser(e));}
}
async function logout(){
  ++authVersion;
  await world?.leave();sounds.bgm?.pause();
  await signOut(auth);
}
async function login(){
  const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
  $('login').disabled=true;
  try{
    if(!__LOCAL__&&matchMedia('(pointer:coarse)').matches&&location.hostname.endsWith('.firebaseapp.com'))await signInWithRedirect(auth,provider);
    else await signInWithPopup(auth,provider);
  }catch(e){
    if(e.code==='auth/popup-blocked'&&!__LOCAL__&&location.hostname.endsWith('.firebaseapp.com'))await signInWithRedirect(auth,provider);
    else gateMessage(forUser(e),true);
  }finally{$('login').disabled=false;}
}
function resize(){
  const {width,height}=$('world').getBoundingClientRect();
  board.resize(width,height,Math.min(2,devicePixelRatio||1));
  placeHud();
}
function placeHud(){
  const canvas=$('world').getBoundingClientRect();
  board.hudBoxes=all('.top-left,#joystick,#touchActions,#mapPanel,#hud [data-ui-custom]').filter(node=>node.getClientRects().length).map(node=>{
    const {x,y,width:w,height:h}=node.getBoundingClientRect();
    return {x:x-canvas.x+w/2,y:y-canvas.y+h/2,w:w+6,h:h+6};
  });
}
function gameLoop(t){
  requestAnimationFrame(gameLoop);
  if(!world?.open||$('game').hidden||document.hidden)return;
  // Keep 60 Hz displays at their native cadence, cap faster panels.
  const interval=1000/60;
  if(t+.5<(gameLoop.due||0))return;
  gameLoop.due=Math.max(t-interval/2,gameLoop.due||t)+interval;
  board.draw(world.time(),performance.now());
  if(autoPotionPct&&world.p&&t-(gameLoop.autoPot||0)>=250){
    gameLoop.autoPot=t;maybeAutoPotion(world.p.wallet,level(world.p.wallet.xp));
  }
  if((activePanel==='travel'||!$('mapPanel').hidden)&&t-(gameLoop.radar||0)>1000){travelInfo();gameLoop.radar=t;}
}
function warp(zone){
  act(()=>world.use('warp',zone));
}
function hit(magic){
  joystick?.reset();
  const w=world;
  if(!w?.ready)return;
  if(!w.selected){
    const p=w.p.pos;
    w.selected=Object.entries(w.map.mobs)
      .filter(([id,spec])=>activeHp(spec,w.mobs[id],w.time()))
      .sort(([,a],[,b])=>Math.hypot(p.x-a.x,p.y-a.y)-Math.hypot(p.x-b.x,p.y-b.y))[0]?.[0];
    if(!w.selected){toast('이 지역에는 공격할 대상이 없습니다.');return;}
  }
  updateFocus();
  w.approach(w.selected,magic,!magic);
}
function tap(x,y){
  if(!world?.ready||world.deal)return;
  const p=board.pick(x,y);if(!p)return;
  if(innerWidth<711)panels();
  if(p.kind==='mob'){world.selected=p.id;hit(false);}
  else if(p.kind==='player')act(()=>world.invite(p.id));
  else if(p.kind==='npc'){
    if(p.id==='guard')toast('지도에서 이동할 지역을 선택하고 주문서를 사용하세요.');
    else if(p.id==='ware')world.visit('vault');
    else if(p.id==='shop'||p.id==='heal')world.visit('market');
    else panels('travel');
  }
  else{
    world.stop();world.selected=null;updateFocus();
    if(!tileOpen(world.map,p.x,p.y))return toast('이동할 수 없는 지형입니다.');
    world.walk(p.x,p.y);
  }
}
const arrows={ArrowUp:[-1,-1],ArrowRight:[1,-1],ArrowDown:[1,1],ArrowLeft:[-1,1],
  KeyW:[-1,-1],KeyD:[1,-1],KeyS:[1,1],KeyA:[-1,1]};
function stopKeys(){clearTimeout(holdTimer);moveVector=null;}
function keyStep(){
  if(!moveVector||!world?.ready||world.deal)return stopKeys();
  const p=world.p.pos,[x,y]=moveVector;
  if(tileOpen(world.map,p.x+x,p.y+y))world.walk(p.x+x,p.y+y);
  else return stopKeys();
  holdTimer=setTimeout(keyStep,travelMs(x,y));
}
function shortcuts(e){
  if(e.defaultPrevented||!world?.ready||e.metaKey||e.altKey||uiLayout?.editing||$('resetDialog').open||$('inviteDialog').open)return;
  if(e.ctrlKey){
    if(!e.target.matches('input,select,textarea')&&(e.code==='KeyS'||e.code==='KeyA')&&!world.deal){e.preventDefault();panels(e.code==='KeyS'?'magicPanel':'statsPanel',true);}
    return;
  }
  if(e.code==='Escape'){
    if(document.activeElement===$('chatText')){$('chatText').blur();$('chat').classList.remove('expanded');}
    else if(activePanel)closePanel();else show('mapPanel',false);
    return;
  }
  if(e.target.matches('input,select,textarea,summary'))return;
  if(e.code in arrows){
    e.preventDefault();
    if(!e.repeat){joystick?.reset();stopKeys();moveVector=arrows[e.code];keyStep();}
    return;
  }
  if(e.code==='Enter'&&e.target.tagName==='BUTTON')return;
  const fn={Space:()=>hit(false),F5:()=>$('pot').click(),F6:()=>$('potOrange').click(),F7:()=>$('potGreen').click(),F8:()=>$('potBrave').click(),F9:()=>hit(true),F10:()=>$('potMp').click(),Digit1:()=>$('pot').click(),Digit5:()=>hit(true),
    F11:()=>panels('travel',true),Digit7:()=>panels('travel',true),F12:()=>$('quickReturn').click(),Digit8:()=>$('quickReturn').click(),
    KeyI:()=>panels('inventory',true),Tab:document.activeElement===$('world')?()=>panels('inventory',true):null,
    KeyC:()=>panels('statsPanel',true),KeyM:()=>panels('magicPanel',true),Enter:()=>{$('chat').classList.add('expanded');$('chatText').focus();}}[e.code];
  if(fn&&!world.deal){e.preventDefault();if(!e.repeat)fn();}
}
function initControls(){
  const base=$('joystick'),knob=$('joystickKnob');
  joystick=bindJoystick(base,knob,{
    start(){stopKeys();if(world?.ready&&!world.deal){if(activePanel)panels();world.stop();world.selected=null;updateFocus();}},
    change(dir){if(!world?.ready||world.deal||activePanel||$('resetDialog').open||$('inviteDialog').open)return joystick.reset();
      if(dir)world.input.steer(...dir);else world.stop();},
    stop(){if(world?.input.goal?.steer)world.stop();}
  });
  for(const c of all('[data-icon]'))art.icon(c,c.dataset.icon);
  for(const id of ['attack','cast'])$(id).append(el('i',undefined,'cooldown'));
  for(const [k,v] of Object.entries(classes))option($('newKind'),v.name,k);
  for(const [id,label] of Object.entries(bag))option($('vaultItem'),label,id);
  $('vaultItem').onchange=vaultInfo;
  $('findVault').onclick=()=>{panels();world.visit('vault');};
  $('findShop').onclick=()=>{panels();world.visit('market');};
  for(const [id,out] of [['deposit',false],['withdraw',true]]){
    $(id).onclick=()=>{
      const item=$('vaultItem').value,qty=$('vaultQty').valueAsNumber;
      act(()=>world.vault(item,qty,out),bag[item]+' '+fmt(qty)+(out?' 찾기 완료':' 맡기기 완료'));
    };
  }
  for(const [id,map] of Object.entries(maps))option($('destination'),map.name,id);
  for(const [id,cost] of Object.entries(prices)){
    const row=el('div',undefined,'row shop-row');
    row.dataset.item=id;
    row.dataset.category=itemCat(id);
    const meta=el('div',undefined,'item-meta');
    meta.append(el('b',bag[id]),el('small',itemDesc[id]||''));
    row.append(icon(id),meta,button(fmt(cost)+'A',()=>{
      act(()=>world.use('buy_'+id),bag[id]+' 1개 구입');
    },'gold shop-buy'),button('x10',()=>{
      act(()=>world.use('buy10_'+id),bag[id]+' 10개 구입');
    },'shop-buy10'));
    $('shop').append(row);
  }
  filterShop();
  classesView();
  $('login').onclick=()=>login().catch(e=>gateMessage(forUser(e),true));
  $('logout').onclick=$('switch').onclick=()=>logout().catch(e=>toast(forUser(e)));
  $('retry').onclick=()=>location.reload();
  $('resume').onclick=()=>identify(auth.currentUser);
  $('creation').onsubmit=async e=>{
    e.preventDefault();
    const w=world,n=authVersion;
    if(!w||w.p||$('create').disabled)return;
    $('create').disabled=true;
    gateMessage('Google 계정에 캐릭터를 저장하고 있습니다.');
    try{
      await w.create($('name').value,kind);
      if(authVersion===n)await w.join();
    }catch(err){
      if(authVersion!==n)return;
      if(w.p)lobby('error',forUser(err));
      else if(/permission.denied/i.test(err.code||err.message||'')){
        if(await w.load().catch(()=>null))lobby('resume','이미 이 계정에 캐릭터가 있습니다.');
        else gateMessage('이미 사용한 이름이거나 생성할 수 없는 이름입니다.',true);
      }else gateMessage(forUser(err),true);
    }finally{$('create').disabled=false;}
  };
  for(const btn of all('.invite'))btn.onclick=()=>{
    joystick?.reset();stopKeys();world?.stop();
    $('inviteDialog').showModal();
  };
  $('inviteClose').onclick=()=>$('inviteDialog').close();
  for(const btn of all('.copy'))btn.onclick=async()=>{
    const link=__LOCAL__?location.origin+'/':$('inviteURL').href;
    try{await navigator.clipboard.writeText(link);toast('친구 초대 링크를 복사했습니다.');}
    catch{toast(link);}
  };
  for(const btn of all('[data-panel]'))btn.onclick=()=>{
    panels(btn.dataset.panel,true);
    if(activePanel==='inventory')sounds.effect('inv_open');
  };
  for(const btn of all('.close'))btn.onclick=closePanel;
  for(const btn of all('#bagFilters [data-filter]'))btn.onclick=()=>{bagFilter=btn.dataset.filter;filterBag();};
  for(const btn of all('#shopFilters [data-shop-filter]'))btn.onclick=()=>{shopFilter=btn.dataset.shopFilter;filterShop();};
  for(const btn of all('[data-map-toggle]'))btn.onclick=()=>{
    if(!world?.ready||world.deal)return;
    show('mapPanel',$('mapPanel').hidden);travelInfo();placeHud();
  };
  for(const panel of all('.panel'))bindPanelDrag(panel,$('scene'));
  $('sound').onclick=()=>{const on=sounds.toggle();put('sound',on?'🔊':'🔇');$('sound').setAttribute('aria-pressed',String(on));};
  const coarse=matchMedia('(any-pointer:coarse)');
  let padOverride=null;
  const updatePad=()=>{
    const on=padOverride??coarse.matches;
    if(!on)joystick?.reset();
    $('game').classList.toggle('pad-on',on);
    $('padToggle').setAttribute('aria-pressed',String(on));placeHud();uiLayout?.refresh();
  };
  $('padToggle').onclick=()=>{padOverride=!$('game').classList.contains('pad-on');updatePad();};
  $('autoPotionPct').value=String(autoPotionPct);
  $('autoPotionPct').onchange=()=>{
    autoPotionPct=Number($('autoPotionPct').value)||0;
    try{localStorage.setItem('friends-auto-potion-pct',String(autoPotionPct));}catch{}
    toast(autoPotionPct?'자동 물약 기준: HP '+autoPotionPct+'% 이하':'자동 물약을 껐습니다.');
    if(world?.p)maybeAutoPotion(world.p.wallet,level(world.p.wallet.xp));
  };
  coarse.addEventListener('change',updatePad);updatePad();
  $('fullscreen').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else toast('이 브라우저에서는 전체화면을 지원하지 않습니다.');}
    catch{toast('전체화면을 사용할 수 없습니다.');}
  };
  for(const btn of all('[data-action]'))btn.onclick=()=>{
    if(!world?.ready||world.deal)return;
    if(activePanel)panels();
    $(btn.dataset.action).click();
  };
  $('quickReturn').onclick=()=>{if(world?.ready&&!world.deal){panels('travel');$('return').focus({preventScroll:true});}};
  $('interact').onclick=()=>{
    if(!world?.ready||world.deal)return;
    joystick?.reset();const p=world.p.pos;
    const npcs=world.map.npcs.filter(n=>Math.hypot(n.x-p.x,n.y-p.y)<4.8).sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y));
    const npc=npcs[0];if(!npc)return toast('가까이에 대화할 NPC가 없습니다.');
    if(npc.role==='ware')world.visit('vault');else if(npc.role==='shop'||npc.role==='heal')world.visit('market');else panels('travel');
  };
  uiLayout=installUILayout({mode:'multi',beforeOpen(){
    if(!world?.ready||world.deal)return false;
    joystick?.reset();stopKeys();world.stop();panels();return true;
  },afterChange:placeHud});
  $('zoomIn').onclick=()=>{board.zoom=Math.min(1.6,board.zoom+.15);};
  $('zoomOut').onclick=()=>{board.zoom=Math.max(.65,board.zoom-.15);};
  const canvasPointers=new Set();
  $('world').onpointerdown=e=>{if(e.button===0&&!joystick?.active)canvasPointers.add(e.pointerId);};
  $('world').onpointerup=e=>{
    const startedHere=canvasPointers.delete(e.pointerId);
    if(!startedHere||e.button!==0||joystick?.active)return;
    const r=e.currentTarget.getBoundingClientRect();
    tap(e.clientX-r.left,e.clientY-r.top);
  };
  window.addEventListener('pointerup',e=>canvasPointers.delete(e.pointerId));
  window.addEventListener('pointercancel',e=>canvasPointers.delete(e.pointerId));
  $('world').oncontextmenu=e=>e.preventDefault();
  $('attack').onclick=()=>{if(!world?.deal)hit(false);};
  $('cast').onclick=()=>{if(!world?.deal)hit(true);};
  $('pot').onclick=()=>{if(!world?.deal)act(()=>world.use('potion'),'빨간 물약을 사용했습니다.');};
  $('potOrange').onclick=()=>{if(!world?.deal)act(()=>world.use('orange'),'주홍 물약을 사용했습니다.');};
  $('potGreen').onclick=()=>{if(!world?.deal)act(()=>world.use('haste'),'3분간 공격 속도가 증가합니다. (헤이스트)');};
  $('potBrave').onclick=()=>{if(!world?.deal)act(()=>world.use('brave'),'3분간 공격력이 +'+BRAVE_BONUS+' 증가합니다. (용기)');};
  $('potMp').onclick=()=>{if(!world?.deal)act(()=>world.use('mpPotion'),'파란 물약을 사용했습니다.');};
  $('sell').onclick=()=>act(()=>world.use('sell'),'정령석을 판매했습니다.');
  $('restore').onclick=()=>act(()=>world.use('restore'),'체력과 마력을 회복했습니다.');
  $('warp').onclick=()=>warp($('destination').value);
  $('return').onclick=()=>warp(HOME);
  $('privateElf').onclick=()=>globalThis.DarkElfAssets.choose();
  window.addEventListener('darkelf-asset-loaded',()=>toast('이 기기에 다크엘프 그래픽을 적용했습니다.'));
  window.addEventListener('darkelf-asset-notice',e=>toast(e.detail));
  $('chatToggle').onclick=()=>{
    if(world?.deal)return;
    joystick?.reset();
    $('chatToggle').classList.remove('gold');
    panels();
    if($('chat').classList.toggle('expanded')||matchMedia('(min-width: 711px), (orientation: landscape) and (min-width: 540px)').matches)$('chatText').focus();
  };
  $('say').onsubmit=e=>{
    e.preventDefault();const text=$('chatText').value.trim();
    if(!text)return;
    const w=world;
    act(async()=>{
      await w.say(text);
      if(w===world&&$('chatText').value.trim()===text)$('chatText').value='';
    });
  };
  $('accept').onclick=()=>act(()=>world.trade('accept'));
  $('cancelTrade').onclick=closePanel;
  $('offerSet').onclick=()=>{
    const d=world.deal;if(!d)return;
    const prefix=world.uid===d.a?'a_':'b_';
    const offer=Object.fromEntries(Object.keys(bag).map(k=>[k,d[prefix+k]]));
    const id=$('offerItem').value,qty=$('offerQty').valueAsNumber;
    if(!Object.hasOwn(offer,id)||!Number.isSafeInteger(qty)||qty<0||qty>world.p.wallet[id])return toast('보유 수량을 확인해 주세요.');
    offer[id]=qty;
    act(()=>world.trade('offer',offer));
  };
  $('confirmTrade').onclick=()=>act(()=>world.trade('confirm'));
  $('replace').onclick=()=>{
    if(!world.ready||world.deal||pending)return;
    joystick?.reset();stopKeys();world.stop();
    $('resetForm').reset();put('resetError','');
    put('resetExplanation',world.p.name+'의 레벨, 가방과 창고의 물품이 사라집니다. 새 캐릭터로 교체하면 되돌릴 수 없습니다. 솔로 저장에는 영향이 없습니다.');
    $('resetDialog').showModal();
  };
  $('resetClose').onclick=()=>$('resetDialog').close();
  $('resetForm').onsubmit=async e=>{
    e.preventDefault();
    const w=world,n=authVersion;
    if(!w?.ready||w.deal||w.p.name!==$('oldName').value.trim()){
      put('resetError','현재 캐릭터 이름과 접속 상태를 확인하세요.');return;
    }
    const old=w.p.cid,name=$('newName').value,k=$('newKind').value;
    $('resetDialog').close();lobby('busy','캐릭터를 교체하는 중입니다.');
    try{
      await w.leave();
      if(n!==authVersion)return;
      await w.create(name,k,old);
      if(n===authVersion)await w.join();
    }catch(err){
      if(n!==authVersion)return;
      await identify(auth.currentUser);
      toast('교체하지 못했습니다. '+forUser(err));
    }
  };
  document.addEventListener('keydown',shortcuts);
  document.addEventListener('keyup',e=>{if(moveVector===arrows[e.code])stopKeys();});
  window.addEventListener('blur',()=>{joystick?.reset();stopKeys();});
  new ResizeObserver(resize).observe($('scene'));
  const hudWatcher=new ResizeObserver(placeHud);
  for(const part of all('.top-left,#joystick,#touchActions,#mapPanel,#hud > section'))hudWatcher.observe(part);
  new ResizeObserver(()=>{
    document.documentElement.style.setProperty('--hud-height',$('hud').offsetHeight+'px');
  }).observe($('hud'));
  const fitKeyboard=()=>{
    const v=window.visualViewport;
    const keyboard=v&&Math.abs(v.scale-1)<.05&&document.activeElement?.matches('input,select');
    document.documentElement.style.setProperty('--view-height',keyboard?Math.round(v.height)+'px':'100dvh');
    if(keyboard&&$('gate').hidden&&document.activeElement===$('chatText'))$('chat').classList.add('expanded');
  };
  window.visualViewport?.addEventListener('resize',fitKeyboard);
  document.addEventListener('focusin',e=>{if(e.target.matches('input,select,textarea'))joystick?.reset();fitKeyboard();});
  document.addEventListener('focusout',()=>requestAnimationFrame(fitKeyboard));
  document.addEventListener('visibilitychange',()=>{if(document.hidden){joystick?.reset();stopKeys();world?.stop();}});
  window.addEventListener('pagehide',()=>joystick?.reset());
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
}
async function boot(){
  if(!__LOCAL__&&'serviceWorker' in navigator){
    navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
  }
  const [options,data]=await Promise.all([projectConfig(),fetch('/world-data.json?v=VERSION').then(r=>{
    if(!r.ok)throw Error('월드 데이터를 읽을 수 없습니다.');return r.json();
  }),art.init()]);
  maps=data;
  const app=initializeApp(options);
  auth=getAuth(app);db=getDatabase(app);
  if(__LOCAL__){
    connectAuthEmulator(auth,'http://127.0.0.1:19099',{disableWarnings:true});
    connectDatabaseEmulator(db,'127.0.0.1',19000);
    await setPersistence(auth,browserSessionPersistence);
    for(let i=1;i<=8;i++)$('testUsers').append(button('테스트 '+i,async()=>{
      const token=JSON.stringify({sub:'browser'+i,email:'browser'+i+'@example.test',email_verified:true});
      try{await signInWithCredential(auth,GoogleAuthProvider.credential(token));}
      catch(err){gateMessage(err.code||'테스트 연결 실패',true);}
    }));
  }
  initControls();
  let authError;
  if(!__LOCAL__)try{await getRedirectResult(auth);}catch(err){authError=err;}
  onAuthStateChanged(auth,async user=>{
    await identify(user);
    if(!user&&authError){gateMessage(forUser(authError),true);authError=null;}
  },err=>lobby('error',forUser(err)));
  requestAnimationFrame(gameLoop);
}
boot().catch(err=>lobby('error',forUser(err)));
