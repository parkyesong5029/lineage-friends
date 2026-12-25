import {get,ref,update,remove,onValue,onChildAdded,onChildChanged,onDisconnect,increment,
  serverTimestamp as stamp,query,orderByChild,limitToLast} from 'firebase/database';
import {Input} from './input.mjs';
import {HOME,ATTACK_MS,STEP_MS,TRADE_TTL,avatar,closeEnough,initialUpdates,newCharacter,
  atEntry,hasSight,range,activeHp,XP52,prices,atVault,maxHp,maxMp,respawn,normalizeWallet,normalizeBox,attackCooldown} from './realm.mjs';
import {takeSeat,spend,step,path,attack,requestDeal,changeDeal,storeItem} from './actions.mjs';
const uuid=()=>crypto.randomUUID();
const deny=msg=>{throw Error(msg);};
const normalizePlayer=p=>p?{...p,wallet:normalizeWallet(p.wallet),box:normalizeBox(p.box)}:p;
export class FriendsWorld{
  constructor(db,uid,maps,emit=()=>{}){
    this.db=db;this.uid=uid;this.maps=maps;this.session=uuid();this.emit=emit;
    this.p=null;this.peers={};this.mobs={};this.open=false;this.online=false;this.offset=0;
    this.recovering=false;this.connectionId=0;
    this.whispers=new Set();this.input=new Input(this);
    this.clean=[];this.mapClean=[];this.queue=Promise.resolve();this.generation=0;
  }
  node(k){return ref(this.db,k);}
  time(){return Date.now()+this.offset;}
  get walking(){return this.input.active;}
  get goal(){return this.input.goal;}
  get displayPos(){return this.input.preview??this.p.pos;}
  stop(){this.input.stop();}
  get map(){return this.maps[this.p?.pos.z||HOME];}
  get ready(){return this.online&&!this.recovering&&this.open&&this.p?.session===this.session;}
  async send(updates){
    const wallet=updates['characters/'+this.uid+'/wallet'];
    if(wallet){
      this.input.strikeAt=performance.now()+ATTACK_MS;
      if(wallet.op==='warp')this.input.stepAt=performance.now()+STEP_MS;
    }
    this.inFlight=(this.inFlight||0)+1;this.emit('saving',true);
    try{await update(ref(this.db),updates);}
    finally{this.inFlight--;this.emit('saving',this.inFlight>0);}
  }
  report(message){this.emit('notice',message);}
  async load(){
    this.p=normalizePlayer((await get(this.node('characters/'+this.uid))).val());
    return this.p;
  }
  async create(name,kind,replacing=null){
    if(this.p&&(!replacing||this.p.cid!==replacing))deny('현재 캐릭터를 확인하세요.');
    const next=newCharacter(name.normalize('NFC').trim(),kind,uuid(),this.session,stamp(),this.p?.cid);
    await this.send(initialUpdates(this.uid,next,this.p));
    await this.load();
  }
  // Repeated clicks must not submit a stale wallet, or queue actions while offline.
  run(fn,stable=false){
    const generation=this.generation,connectionId=this.connectionId;
    // Trades, warps and vault changes need a settled position. Ordinary
    // movement, combat feedback and chat do not wait on this queue.
    if(stable){this.stop();this.input.barriers++;}
    const task=this.queue.then(async()=>{
      if(stable)await this.input.settle();
      if(!this.ready||generation!==this.generation||connectionId!==this.connectionId)deny('연결을 확인하고 다시 시도하세요.');
      return fn();
    }).finally(()=>{
      if(stable){this.input.barriers--;this.input.wake();}
    });
    this.queue=task.catch(()=>{});
    return task;
  }
  async join(){
    if(this.open)return;
    if(!this.p)deny('캐릭터를 생성하세요.');
    const gen=++this.generation;
    this.clean.push(onValue(this.node('.info/serverTimeOffset'),s=>{this.offset=s.val()||0;}));
    this.clean.push(onValue(this.node('.info/connected'),s=>{
      const was=this.online;
      this.online=s.val()===true;
      if(!this.open)return;
      if(!this.online){
        this.connectionId++;this.stop();this.recovering=true;
        this.whispers.clear();
        clearTimeout(this.dealTimer);clearTimeout(this.retry);
        this.emit('connection',false);
      }else if(!was){
        this.recovering=true;
        this.restore(gen,this.connectionId);
      }
    }));
    const p=this.p;
    await this.guardDisconnect({...p,session:this.session});
    if(this.generation!==gen)return;
    await this.send(takeSeat(this.uid,p,this.session,stamp()));
    if(this.generation!==gen)return;
    this.open=true;this.recovering=false;this.input.sync(p);
    this.p={...p,session:this.session};
    this.clean.push(onValue(this.node('characters/'+this.uid),s=>{
      const p=normalizePlayer(s.val());
      if(!p||p.session!==this.session){this.displaced();return;}
      const settled=this.p?.wallet.ref!==p.wallet.ref&&p.wallet.op==='trade';
      this.p=p;
      if(this.zone!==p.pos.z)this.listenMap(p.pos.z);
      this.emit('player',p);
      if(settled){this.input.strikeAt=performance.now()+ATTACK_MS;this.report('교환 내역이 가방에 반영됐습니다.');}
    },()=>this.displaced('Google 계정을 다시 확인하세요.')));
    this.clean.push(onValue(this.node('links/'+this.uid),s=>this.watchDeal(s.val())));
    this.emit('entered',this.p);
  }
  async guardDisconnect(p){
    // Each connection may remove only its own unique per-session presence.
    await onDisconnect(this.node(path(this.uid,p))).remove();
  }
  async restore(gen,connectionId,retries=0){
    // A transport connection is not a playable session until both the
    // authoritative character and its onDisconnect registration are back.
    const active=()=>this.open&&this.online&&gen===this.generation&&connectionId===this.connectionId;
    if(!active())return;
    try{
      await this.queue;await this.input.settle();
      if(!active())return;
      const saved=(await get(this.node('characters/'+this.uid))).val();
      if(!active())return;
      if(!saved||saved.session!==this.session){this.displaced();return;}
      await this.guardDisconnect(saved);
      if(!active())return;
      await this.send({[path(this.uid,saved)]:avatar(saved,stamp())});
      if(!active())return;
      this.input.sync(saved);this.recovering=false;this.checkDeal();
      this.emit('connection',true);this.report('다시 연결됐습니다.');
    }catch{
      if(!active())return;
      if(retries>=4){this.displaced('연결 복구에 실패했습니다. 캐릭터를 다시 불러와 주세요.');return;}
      this.retry=setTimeout(()=>this.restore(gen,connectionId,retries+1),750*2**retries);
    }
  }
  displaced(message='다른 기기에서 이 캐릭터로 접속했습니다.'){
    if(!this.open)return;
    this.reset();
    this.emit('displaced',message);
  }
  reset(){
    this.generation++;this.open=false;this.zone=null;this.stop();this.selected=null;clearTimeout(this.respawnTimer);
    clearTimeout(this.retry);this.recovering=false;
    for(const off of [...this.clean,...this.mapClean])off();
    this.clean=[];this.mapClean=[];this.watchDeal(null);this.peers={};this.mobs={};
  }
  async leave(){
    if(!this.open){this.reset();return;}
    this.stop();
    if(this.online){await this.queue;await this.input.settle();}
    if(this.ready&&this.deal)await this.trade('cancel').catch(()=>{});
    const p=this.p;
    this.reset();
    if(this.online&&p.session===this.session){
      const paths=[path(this.uid,p),...this.whispers];
      await Promise.all(paths.map(k=>remove(this.node(k)).catch(()=>{})));
    }
    this.whispers.clear();
  }
  listenMap(zone){
    clearTimeout(this.respawnTimer);
    for(const off of this.mapClean)off();
    this.zone=zone;this.mobs={};this.peers={};this.stop();this.selected=null;
    const room='zones/'+zone+'/';
    const fail=()=>{if(this.zone===zone&&this.open)this.report('이 지역의 연결을 다시 확인하세요.');};
    const recent=query(this.node(room+'chat'),orderByChild('t'),limitToLast(24));
    const inbox=query(this.node(room+'inbox/'+this.uid),orderByChild('t'),limitToLast(24));
    const chat=(s,privateMessage=false)=>{
      const row=s.val();
      if(row&&s.key!==this.uid&&this.time()-row.t<15000&&this.zone===zone)
        this.emit('chat',{...row,uid:s.key,privateMessage});
    };
    this.mapClean=[
      onValue(this.node(room+'live'),s=>{
        const peers={};
        for(const [id,list] of Object.entries(s.val()||{})){
          if(id===this.uid)continue;
          const [sid,pose]=Object.entries(list).sort((a,b)=>b[1].t-a[1].t)[0]||[];
          if(pose)peers[id]={...pose,sid};
        }
        this.peers=peers;this.emit('peers',peers);
        this.checkDeal();
      },fail),
      onValue(this.node(room+'mobs'),s=>{
        const next=s.val()||{};
        for(const [id,row] of Object.entries(next)){
          // Local strikes are animated at dispatch. A corrected server
          // timestamp for that same strike must not play the swing twice.
          if(row.by!==this.uid&&row.at!==this.mobs[id]?.at&&Math.abs(this.time()-row.at)<900)
            this.emit('attack',{id,...row,at:this.time()});
        }
        this.mobs=next;this.emit('mobs',next);
        const boss=this.map.mobs.boss;
        clearTimeout(this.respawnTimer);
        if(boss&&next.boss?.hp===0){
          const delay=respawn(boss,next.boss)-this.time();
          if(delay>0)this.respawnTimer=setTimeout(()=>{
            if(this.zone===zone&&activeHp(boss,this.mobs.boss,this.time())>0)this.report(boss.announcement||boss.name+' 출현!');
          },delay+30);
        }
      },fail),
      onChildAdded(recent,s=>chat(s),fail),onChildChanged(recent,s=>chat(s),fail),
      onChildAdded(inbox,s=>chat(s,true),fail),onChildChanged(inbox,s=>chat(s,true),fail)
    ];
    this.emit('map',zone);
  }
  say(text){
    text=text.trim().slice(0,90);
    if(!text||!this.ready)return;
    if(['/위치','/loc'].includes(text)){this.report(this.map.name+' ('+this.p.pos.x+', '+this.p.pos.y+')');return;}
    if(['/누구','/who'].includes(text)){this.report([this.p.name,...Object.values(this.peers).map(v=>v.n)].join(', '));return;}
    if(text.startsWith('/')){
      const cmd=text.match(/^\/(교환|귓말|w)\s+(\S+)(?:\s+(.+))?$/u);
      if(!cmd)deny('명령어는 /누구, /위치, /교환 이름, /귓말 이름 내용 형식으로 입력하세요.');
      const [,verb,name,body]=cmd;
      const id=Object.keys(this.peers).find(id=>this.peers[id].n===name);
      if(!id)deny('이 지역에 있는 친구의 이름을 입력하세요.');
      if(verb==='교환'&&!body)return this.invite(id);
      if(verb==='교환'||!body)deny('/교환 이름 또는 /귓말 이름 내용 형식으로 입력하세요.');
      const zone=this.zone,recipient=this.peers[id];
      return this.run(async()=>{
        const k='zones/'+zone+'/inbox/'+id+'/'+this.uid;
        if(!this.whispers.has(k)){
          await onDisconnect(this.node(k)).remove();
          this.whispers.add(k);
        }
        if(!this.ready||this.zone!==zone||this.peers[id]?.sid!==recipient.sid)deny('친구의 접속 상태가 바뀌었습니다.');
        await this.send({[k]:{n:this.p.name,text:body,t:stamp()}});
        if(this.open&&this.zone===zone)this.emit('chat',{text:body,n:name,uid:this.uid,privateMessage:true,sent:true});
      });
    }
    const zone=this.zone,n=this.p.name;
    return this.send({['zones/'+zone+'/chat/'+this.uid]:{text,t:stamp(),n}}).then(()=>{
      if(this.open&&this.zone===zone)this.emit('chat',{text,n,uid:this.uid});
    });
  }
  walk(x,y,intent=null){
    if(!this.ready||(this.deal&&intent))return;
    if(this.deal){
      this.trade('cancel').then(()=>{if(this.ready&&!this.deal)this.input.start(x,y,intent);}).catch(()=>{});
      return;
    }
    this.input.start(x,y,intent);
  }
  approach(id,magic=false,repeat=false){
    if(!this.ready||this.deal)return;
    const mob=this.map.mobs[id],w=this.p.wallet;
    if(!mob||!activeHp(mob,this.mobs[id],this.time()))return this.report('공격할 대상을 선택하세요.');
    if(!w.hp)return this.report('마을에서 체력을 회복하세요.');
    if(magic&&w.mp<4)return this.report('마력이 부족합니다. 마을에서 회복하세요.');
    this.selected=id;
    this.walk(mob.x,mob.y,{id,magic,repeat:!!repeat});
  }
  inRange(spec,magic){
    const {kind,pos}=this.p;
    return Math.hypot(pos.x-spec.x,pos.y-spec.y)<=range(kind,magic)&&hasSight(this.map,pos,spec);
  }
  visit(service){
    if(!this.ready||this.deal)return;
    const isVault=service==='vault';
    const npc=this.map.npcs.find(n=>n.role===(isVault?'ware':'shop'));
    if(!npc)return this.report('마을에서 이용할 수 있습니다.');
    this.walk(Math.floor(npc.x),Math.floor(npc.y),{service});
  }
  async move(tile){
    await this.send(step(this.uid,this.p,tile,stamp()));
  }
  use(op,destination){
    return this.run(async()=>{
      const p=this.p;
      if(this.deal)deny('교환을 마치거나 취소해 주세요.');
      if(op==='warp'){
        if(!Object.hasOwn(this.maps,destination))deny('이동할 지역을 선택하세요.');
        if(destination!==HOME&&p.wallet.passes<1)deny('이동 주문서가 부족합니다. 말하는 섬 마을로는 무료 귀환할 수 있습니다.');
        await this.guardDisconnect({...p,pos:{...p.pos,z:destination}});
      }
      if(op==='restore'||op==='sell'||op.startsWith('sell_')||op.startsWith('buy_')||op.startsWith('buy10_')){
        if(!atEntry(this.map,p.pos.x,p.pos.y))deny('마을 입구나 상점 근처에서 이용할 수 있습니다.');
      }
      if((op==='potion'||op==='orange'||op==='clear')&&p.wallet.hp>=maxHp(p.wallet.lv))deny('이미 체력이 가득 찼습니다.');
      if((op==='potion'||op==='orange'||op==='clear'||op==='mpPotion'||op==='haste'||op==='brave')&&!p.wallet.hp)deny('마을에서 체력을 회복하세요.');
      if(op==='potion'&&!p.wallet.potions)deny('가방에 빨간 물약이 없습니다.');
      if(op==='orange'&&!p.wallet.orangePotions)deny('가방에 주홍 물약이 없습니다.');
      if(op==='clear'&&!p.wallet.clearPotions)deny('가방에 맑은 물약이 없습니다.');
      if(op==='mpPotion'&&p.wallet.mp>=maxMp(p.wallet.lv))deny('이미 마력이 가득 찼습니다.');
      if(op==='mpPotion'&&!p.wallet.mpPotions)deny('가방에 파란 물약이 없습니다.');
      if(op==='haste'&&!p.wallet.greenPotions)deny('가방에 초록 물약이 없습니다.');
      if(op==='brave'&&!p.wallet.bravePotions)deny('가방에 용기의 물약이 없습니다.');
      if(op==='sell'&&!p.wallet.ore)deny('판매할 정령석이 없습니다.');
      if(op.startsWith('sell_')){
        const key=op.slice(5);
        if(!Object.hasOwn(prices,key)||!p.wallet[key])deny('판매할 아이템이 없습니다.');
      }
      if(op.startsWith('buy10_')&&p.wallet.coins<prices[op.slice(6)]*10)deny('아데나가 부족합니다.');
      if(op.startsWith('buy_')&&p.wallet.coins<prices[op.slice(4)])deny('아데나가 부족합니다.');
      if(op==='morph'&&p.wallet.xp<XP52)deny('52레벨부터 변신할 수 있습니다.');
      if((op==='blade'||op==='armor')&&p.wallet[op]>=9)deny('최대 강화 단계입니다.');
      const changes=spend(this.uid,p,op,stamp(),destination,this.maps[destination]?.spawn);
      const saving=this.send(changes);
      this.emit('used',op);
      await saving;
    },op==='warp');
  }
  vault(item,qty,withdraw=false){
    return this.run(async()=>{
      if(this.deal)deny('교환 중에는 창고를 이용할 수 없습니다.');
      if(!atVault(this.map,this.p.pos.x,this.p.pos.y))deny('창고지기 근처로 이동하세요.');
      await this.send(storeItem(this.uid,this.p,item,qty,withdraw,stamp()));
    },true);
  }
  async strike(id,magic=false){
    const p=this.p,spec=this.map.mobs[id],mob=this.mobs[id],now=this.time();
    if(this.deal)deny('교환 중에는 공격할 수 없습니다.');
    if(!spec||!activeHp(spec,mob,now))deny('공격할 대상을 선택하세요.');
    if(!this.inRange(spec,magic))deny('대상에 더 가까이 이동하세요.');
    const updates=attack(this.uid,p,id,spec,mob,magic,now,stamp());
    this.emit('attack',{id,by:this.uid,at:now});
    this.emit('struck',magic);
    const session=this.generation,connection=this.connectionId;
    await this.send(updates);
    if(!this.ready||session!==this.generation||connection!==this.connectionId)return;
    if(!updates['zones/'+p.pos.z+'/mobs/'+id].hp){
      const wallet=updates['characters/'+this.uid+'/wallet'];
      this.report(spec.name+' 처치 · '+spec.gold.toLocaleString()+' 아데나 · 경험치 '+(wallet.xp-p.wallet.xp));
      if(wallet.lv>p.wallet.lv)this.report('레벨 '+wallet.lv+' 달성!');
    }
  }
  invite(id){
    return this.run(async()=>{
      const peer=this.peers[id];
      if(!peer||!closeEnough(this.p.pos,peer))deny('교환할 친구에게 두 칸 이내로 다가가세요.');
      if(!peer.h||!this.p.wallet.hp)deny('체력을 회복한 뒤 교환하세요.');
      if(this.deal)deny('진행 중인 교환이 있습니다.');
      await this.send(requestDeal(uuid(),this.uid,this.p,id,peer.sid,stamp()));
    },true);
  }
  watchDeal(id){
    if(id===this.dealId)return;
    this.dealOff?.();this.dealOff=null;clearTimeout(this.dealTimer);
    this.dealId=id;this.deal=null;
    this.emit('deal',null);
    if(!id)return;
    this.dealOff=onValue(this.node('deals/'+id),s=>{
      const d=s.val();
      if(!d||this.dealId!==id)return;
      if(d.phase==='done'||d.phase==='void'){this.watchDeal(null);return;}
      this.deal=d;this.stop();this.emit('deal',d);
      this.checkDeal();
    },()=>this.watchDeal(null));
  }
  checkDeal(){
    clearTimeout(this.dealTimer);
    const d=this.deal;
    if(!d||!this.ready)return;
    const side=d.a===this.uid?'b':'a';
    const peer=this.peers[d[side]];
    const valid=this.zone===d.z&&peer?.sid===d['s'+side]&&this.session===d[d.a===this.uid?'sa':'sb']&&closeEnough(this.p.pos,peer);
    this.dealTimer=setTimeout(()=>{
      if(this.deal===d)this.trade('cancel').catch(()=>{});
    },valid?Math.max(0,d.at+TRADE_TTL-this.time()+100):600);
  }
  trade(action,amounts){
    const d=this.deal,id=this.dealId;
    return this.run(async()=>{
      if(!d||this.dealId!==id||this.deal?.rev!==d.rev)deny('교환 내용이 변경됐습니다.');
      await this.send(changeDeal(id,d,this.uid,action,stamp(),amounts,increment));
    },true);
  }
}
