import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
const $=id=>document.getElementById(id);
import firebaseConfig from '/firebase-config.js';
const auth=getAuth(initializeApp(firebaseConfig));let user=null,enabled=false,ws=null,data=null,items={},maps={},selected=null,selectedDrop=null,tradeKey='',lastBag='',lastShop='',lastSpell='',lastPlayers='',lastEquip='',userLeave=false,everJoined=false,reconnectTimer=null;
const canvas=$('world'),ctx=canvas.getContext('2d'),assets=window.L163_ASSETS,atlas=new Image();atlas.src=assets.sprites.url;
const images=new Map();let projection=null,hit=[];
const base=id=>typeof id==='string'?id.replace(/\+[1-9][0-9]?$/,''):'';
const itemName=id=>id==='adena'?'아데나':(base(id)!==id?'+'+id.split('+').at(-1)+' ':'')+(items[base(id)]?.name||id);
let enchantScroll=null;
const setText=(id,v)=>$(id).textContent=String(v);
function notice(msg){const line=document.createElement('div');line.textContent=msg;$('log').append(line);while($('log').children.length>30)$('log').firstChild.remove();$('log').scrollTop=$('log').scrollHeight;}
function send(type,extra={}){if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type,...extra}));}
function choose(select,entries){const old=select.value;select.replaceChildren();for(const [value,label] of entries){const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);}if(entries.some(e=>e[0]===old))select.value=old;}
async function check(){
 enabled=false;$('connect').disabled=true;$('login').disabled=true;setText('status','서버 확인 중');
 try{
  const r=await fetch('/online/status',{cache:'no-store'});if(!r.ok)throw Error('status');const s=await r.json();if(typeof s.enabled!=='boolean')throw Error('status');
  enabled=s.enabled;
  setText('status',enabled?'온라인 접속 가능':'온라인 서버 미활성');
  if(!enabled)setText('joinMsg',s.reason==='configuration'?'온라인 서버 설정을 확인해야 합니다. 관리자가 설정을 마칠 때까지 같은 공간에서 친구를 볼 수 없습니다.':'온라인 서버가 꺼져 있습니다. 지금은 솔로만 이용할 수 있으며 같은 링크로 들어가도 서로 보이지 않습니다. 관리자에게 온라인 활성화를 요청하세요.');
  else setText('joinMsg',user?'Google 계정 확인 완료. 친구 방 코드를 입력하세요. 서로 다른 Google 계정을 사용해야 합니다.':'같은 방 코드와 서로 다른 Google 계정으로 접속하세요.');
 }catch{setText('status','서버 연결 실패');setText('joinMsg','공유 월드 서버 상태를 확인할 수 없습니다. 잠시 후 다시 확인하세요.');}
 $('retryStatus').hidden=enabled;$('login').disabled=!enabled;$('connect').disabled=!(user&&enabled);
}
$('retryStatus').onclick=check;
onAuthStateChanged(auth,u=>{user=u;$('login').hidden=!!u;$('logout').hidden=!u;$('connect').disabled=!(u&&enabled);if(u&&enabled)setText('joinMsg','Google 계정 확인 완료. 친구 방 코드를 입력하세요. 서로 다른 Google 계정을 사용해야 합니다.');});
$('login').onclick=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(e=>setText('joinMsg',e.message));
$('logout').onclick=()=>signOut(auth);
$('connect').onclick=()=>connect();
async function connect(){
 if(!user||!enabled||ws?.readyState===WebSocket.OPEN||ws?.readyState===WebSocket.CONNECTING)return;
 userLeave=false;$('connect').disabled=true;setText('joinMsg','온라인 월드에 접속 중...');
 try{
  const token=await user.getIdToken();
  ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/online/socket');
  ws.onopen=()=>send('join',{token,code:$('code').value,name:$('name').value,cls:$('cls').value});
  ws.onmessage=e=>{const m=JSON.parse(e.data);
   if(m.type==='welcome'){items=m.items;maps=m.maps;everJoined=true;$('join').hidden=true;$('leave').hidden=false;setText('status','접속됨');}
   if(m.type==='state'){data=m;renderPanel();}
   if(m.type==='notice')notice(m.message);
   if(m.type==='error'){notice(m.message);setText('joinMsg',m.message);if(!$('join').hidden){userLeave=true;ws.close();$('connect').disabled=false;}}
  };
  ws.onclose=e=>{
   if(e.currentTarget!==ws)return;
   data=null;enchantScroll=null;refreshEnchantTargets();setText('status','연결 끊김');
   $('join').hidden=false;$('leave').hidden=true;$('connect').disabled=!(user&&enabled);
   if(e.code===4001){
    userLeave=true;everJoined=false;clearTimeout(reconnectTimer);
    setText('joinMsg','같은 계정으로 다른 기기에서 접속했습니다. 이 기기에서 이어하려면 다시 접속하세요.');
   }else if(!userLeave){
    setText('joinMsg','연결이 종료되었습니다. 재접속하면 저장된 캐릭터가 복원됩니다.');
    if(everJoined){clearTimeout(reconnectTimer);reconnectTimer=setTimeout(()=>connect(),2500);}
   }
  };
  ws.onerror=()=>{setText('joinMsg','연결 오류. 서버 설정을 확인하세요.');};
 }catch(e){setText('joinMsg',e.message);$('connect').disabled=false;}
}
$('leave').onclick=()=>{userLeave=true;everJoined=false;clearTimeout(reconnectTimer);ws?.close();};
let enchantKey='';
function refreshEnchantTargets(){
 const box=$('enchantRow');box.hidden=!enchantScroll;
 if(!enchantScroll||!data){enchantKey='';return;}
 if(!data.self.inventory[enchantScroll]){enchantScroll=null;box.hidden=true;enchantKey='';return;}
 const sc=items[base(enchantScroll)],entries=[];
 const valid=k=>{const t=items[base(k)];return t?.type==='equip'&&((t.slot==='weapon')===sc.scrollType.endsWith('dai'))&&(!sc.cursed||k!==base(k));};
 for(const [slot,k] of Object.entries(data.self.equip))if(valid(k))entries.push(['equip',slot,'착용 · '+itemName(k)]);
 for(const k of Object.keys(data.self.inventory))if(valid(k))entries.push(['bag',k,'가방 · '+itemName(k)]);
 const key=JSON.stringify([enchantScroll,entries]);if(key===enchantKey)return;enchantKey=key;
 setText('enchantLabel',itemName(enchantScroll)+' · 강화할 장비 클릭 (실패 시 증발 가능)');
 $('enchantTargets').replaceChildren();
 for(const [location,target,label] of entries){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{send('enchant',{scroll:enchantScroll,location,target});enchantScroll=null;refreshEnchantTargets();};$('enchantTargets').append(b);}
 if(!entries.length)$('enchantTargets').textContent='강화 가능한 장비가 없습니다.';
}
$('enchantCancel').onclick=()=>{enchantScroll=null;refreshEnchantTargets();};
function renderPanel(){
 const p=data.self;setText('zone',maps[p.map]?.name||p.map);setText('health',p.name+' · Lv.'+p.level+' · HP '+p.hp+'/'+p.maxHp+' · MP '+p.mp+'/'+p.maxMp);$('hpbar').style.width=Math.max(0,p.hp/p.maxHp*100)+'%';
 setText('status','접속 '+data.online+'/5');setText('onlineCount','('+data.players.length+'명)');setText('adena',p.adena.toLocaleString()+'A · 무게 '+p.bagWeight+'/'+p.bagWeightMax);setText('potion','물약 '+(p.inventory.pot_red||0));setText('scroll','귀환 '+(p.inventory.scr_ret||0));
 const boss=data.mobs.find(m=>m.isBoss);setText('boss',boss?boss.name+' '+boss.hp+'/'+boss.maxHp:data.boss?'보스 재출현까지 '+Math.max(0,Math.ceil((data.boss-Date.now())/60000))+'분':'');
 if(selected&&!data.mobs.some(m=>m.id===selected))selected=null;
 setText('focus',selected?'공격 대상: '+(data.mobs.find(m=>m.id===selected)?.name||''):'맵 클릭: 이동 · 몬스터 클릭: 선택');
 const pk=JSON.stringify(data.players.map(x=>[x.id,x.name,x.level]));if(pk!==lastPlayers){lastPlayers=pk;$('players').replaceChildren();for(const x of data.players){const row=document.createElement('div');row.className='row';const name=document.createElement('span');name.textContent=x.name+' Lv.'+x.level;const b=document.createElement('button');b.textContent='교환';b.onclick=()=>send('tradeRequest',{target:x.id});row.append(name,b);$('players').append(row);}}
 const bk=JSON.stringify(p.inventory);if(bk!==lastBag){lastBag=bk;choose($('bag'),Object.entries(p.inventory).map(([id,q])=>[id,itemName(id)+' ×'+q]));choose($('offerItem'),[['adena','아데나'],...Object.entries(p.inventory).map(([id,q])=>[id,itemName(id)+' ×'+q])]);}
 const ek=JSON.stringify(p.equip);if(ek!==lastEquip){lastEquip=ek;$('equip').replaceChildren();for(const [slot,id] of Object.entries(p.equip)){const row=document.createElement('div');row.className='row small';const s=document.createElement('span');s.textContent=itemName(id);const b=document.createElement('button');b.textContent='해제';b.onclick=()=>send('unequip',{slot});row.append(s,b);$('equip').append(row);}}
 if(enchantScroll)refreshEnchantTargets();
 if(lastShop!==p.map){lastShop=p.map;choose($('shop'),Object.entries(items).filter(([,i])=>!i.dropOnly&&i.price&&i.type!=='material').map(([id,i])=>[id,i.name+' · '+i.price+'A']));choose($('destination'),Object.entries(maps).map(([id,m])=>[id,m.name]));}
 const sk=JSON.stringify(p.spells);if(sk!==lastSpell){lastSpell=sk;choose($('spell'),p.spells.map(x=>[x,({sp_heal:'힐',sp_ebolt:'에너지 볼트',sp_fireball:'파이어볼',sp_light:'라이트',sp_gheal:'그레이터 힐'})[x]||x]));}
 const tr=data.trade;const key=JSON.stringify(tr);if(key!==tradeKey){tradeKey=key;$('trade').hidden=!tr;if(tr){setText('tradeOther','· '+tr.other);$('tradePending').hidden=tr.accepted;$('tradeAccept').hidden=!tr.incoming;$('tradeActive').hidden=!tr.accepted;const fmt=o=>Object.entries(o||{}).map(([k,n])=>itemName(k)+' ×'+n).join(', ')||'없음';setText('tradeSummary','내 제안: '+fmt(tr.mine)+' / 상대 제안: '+fmt(tr.theirs)+(tr.otherConfirmed?' · 상대 확인 완료':''));$('confirmTrade').textContent=tr.confirmed?'확인 완료 · 대기':'최종 확인';$('confirmTrade').disabled=tr.confirmed;}}
}
$('tradeAccept').onclick=()=>send('tradeAccept',{id:data?.trade?.id});
$('tradeCancel1').onclick=$('tradeCancel2').onclick=()=>send('tradeCancel',{id:data?.trade?.id});
$('offerSet').onclick=()=>{const t=data?.trade;if(!t)return;const k=$('offerItem').value,n=Number($('offerQty').value);if(!k||!Number.isSafeInteger(n)||n<0)return;const o={...t.mine};if(n)o[k]=n;else delete o[k];send('tradeOffer',{id:t.id,rev:t.rev,items:Object.entries(o).map(([id,qty])=>({id,qty}))});};
$('confirmTrade').onclick=()=>{const t=data?.trade;if(t)send('tradeConfirm',{id:t.id,rev:t.rev});};
$('use').onclick=()=>{const k=$('bag').value,i=items[base(k)];if(!i)return;if(i.scrollType){enchantScroll=k;refreshEnchantTargets();return;}if(i.action==='blessed_tel'||(i.action==='tel'&&base(data.self.equip.ring)==='ar_rng_tel')){$('teleportRow').hidden=false;return;}send(i.type==='equip'?'equip':'use',{item:k});};
$('bag').ondblclick=()=>$('use').click();
$('teleport').onclick=()=>{send('use',{item:$('bag').value,target:$('destination').value});$('teleportRow').hidden=true;};
$('buy').onclick=()=>send('buy',{item:$('shop').value,qty:1});$('sell').onclick=()=>send('sell',{item:$('bag').value,qty:1});
$('attack').onclick=()=>selected&&send('attack',{target:selected});
$('pickup').onclick=()=>{const d=data?.drops?.slice().sort((a,b)=>Math.hypot(a.x-data.self.x,a.y-data.self.y)-Math.hypot(b.x-data.self.x,b.y-data.self.y))[0];if(d)send('pickup',{id:selectedDrop||d.id});};
$('potion').onclick=()=>send('use',{item:'pot_red'});$('scroll').onclick=()=>send('use',{item:'scr_ret'});
$('cast').onclick=()=>send('spell',{spell:$('spell').value,target:selected});
$('say').onclick=()=>{const v=$('chatText').value.trim();if(v){send('say',{text:v});$('chatText').value='';}};
$('chatText').onkeydown=e=>{if(e.key==='Enter')$('say').click();};
function draw(){
 requestAnimationFrame(draw);const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}ctx.imageSmoothingEnabled=false;ctx.fillStyle='#0b0a08';ctx.fillRect(0,0,w,h);hit=[];projection=null;if(!data)return;
 const p=data.self,meta=window.L163_MAPS[maps[p.map]?.art],tw=60,th=30;const tr=(x,y)=>[w/2+(x-p.x-y+p.y)*tw/2,h/2+(x-p.x+y-p.y)*th/2];projection={w,h,tw,th,p};
 if(meta){let im=images.get(meta.url);if(!im){im=new Image();im.src=meta.url;images.set(meta.url,im);}if(im.complete&&im.naturalWidth){const [x,y]=tr(.5,.5),sc=tw/meta.tileW;ctx.drawImage(im,x-meta.ox*sc,y-meta.oy*sc,meta.w*sc,meta.h*sc);}}
 for(const d of data.drops){const [x,y]=tr(d.x,d.y);ctx.fillStyle='#f8d66e';ctx.fillRect(x-3,y-3,6,6);ctx.font='10px system-ui';ctx.textAlign='center';ctx.fillText(itemName(d.item),x,y-8);hit.push({x,y,drop:d.id});}
 const all=[...data.mobs.map(e=>({...e,kind:'mob'})),...data.players.map(e=>({...e,kind:'player'})),...((maps[p.map]?.npcs||[]).map(n=>({...n,kind:'npc',sprite:n.role==='shop'?'npc_shop':n.role==='ware'?'npc_ware':'npc_guard'}))),{...p,kind:'self'}].sort((a,b)=>a.x+a.y-b.x-b.y);
 for(const e of all){const [x,y]=tr(e.x,e.y),key=e.sprite||e.morphId||e.cls;const dir=((e.dir??4)+1)%8,attacking=e.attackProgress!==null&&e.attackProgress!==undefined;let custom=false;if(key==='darkelf'){ctx.fillStyle='rgba(0,0,0,.45)';ctx.beginPath();ctx.ellipse(x,y+2,13,6.5,0,0,Math.PI*2);ctx.fill();custom=window.DarkElfAssets?.drawMorph(ctx,atlas.complete&&atlas.naturalWidth?atlas:null,assets.sprites.coords,dir,x,y,1.3,attacking?'attack':e.moving?'walk':'idle',attacking?e.attackProgress:e.moving?(performance.now()/450)%1:(performance.now()/1250)%1);}const rc=assets.sprites.coords[key+'_'+dir]||assets.sprites.coords[key+'_4']||assets.sprites.coords[key+'_0']||assets.sprites.coords[key];if(custom){}else if(rc&&atlas.complete&&atlas.naturalWidth){const [sx,sy,sw,sh]=rc;ctx.drawImage(atlas,sx,sy,sw,sh,x-sw*.65,y-sh*1.3,sw*1.3,sh*1.3);}else{ctx.fillStyle=e.kind==='mob'?'#ae5750':'#88a56c';ctx.fillRect(x-7,y-20,14,20);}ctx.font='bold 11px system-ui';ctx.textAlign='center';ctx.strokeStyle='#16110b';ctx.lineWidth=3;ctx.strokeText(e.name,x,y-65);ctx.fillStyle=e.kind==='mob'?'#f1bba5':e.kind==='self'?'#f4d280':'#b2e1b4';ctx.fillText(e.name,x,y-65);if(e.hp!==undefined){ctx.fillStyle='#342322';ctx.fillRect(x-15,y-58,30,3);ctx.fillStyle=e.kind==='mob'?'#c95d49':'#79b85d';ctx.fillRect(x-15,y-58,30*e.hp/e.maxHp,3);}if(e.id===selected){ctx.strokeStyle='#e3cd84';ctx.beginPath();ctx.ellipse(x,y,16,8,0,0,2*Math.PI);ctx.stroke();}if(e.kind==='mob'||e.kind==='player')hit.push({x,y:y-22,entity:e});}
}
canvas.addEventListener('pointerdown',e=>{if(!projection||!data)return;const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;const nearest=hit.slice().reverse().find(v=>Math.hypot(v.x-x,v.y-y)<19);if(nearest?.entity?.kind==='mob'){selected=nearest.entity.id;selectedDrop=null;send('attack',{target:selected});return;}if(nearest?.entity?.kind==='player'){send('tradeRequest',{target:nearest.entity.id});return;}if(nearest?.drop){selectedDrop=nearest.drop;send('pickup',{id:selectedDrop});return;}selectedDrop=null;selected=null;const {w,h,tw,th,p}=projection;const dx=(x-w/2)/(tw/2),dy=(y-h/2)/(th/2);send('move',{x:p.x+(dx+dy)/2,y:p.y+(dy-dx)/2});});
window.addEventListener('keydown',e=>{if(!data||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName))return;if(e.key===' '){e.preventDefault();$('attack').click();}if(e.key==='F4'){e.preventDefault();$('pickup').click();}const spellKey=/^F(9|10|11|12)$/.exec(e.key);if(spellKey){const spell=data.self.spells[Number(spellKey[1])-9];if(spell){e.preventDefault();send('spell',{spell,target:selected});}}const delta={ArrowUp:[-1,-1],ArrowDown:[1,1],ArrowLeft:[-1,1],ArrowRight:[1,-1]}[e.key];if(delta){e.preventDefault();send('move',{x:data.self.x+delta[0]*2,y:data.self.y+delta[1]*2});}});
$('darkelfLoad').onclick=()=>DarkElfAssets.choose();
window.addEventListener('darkelf-asset-loaded',()=>{setText('darkelfLoad','1125 적용됨');notice('52 다크엘프 1125 그래픽 적용');});
window.addEventListener('darkelf-asset-notice',e=>notice(e.detail));
if(DarkElfAssets.ready())setText('darkelfLoad','1125 적용됨');
check();draw();
