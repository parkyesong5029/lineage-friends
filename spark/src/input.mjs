import {STEP_MS,travelMs,activeHp,nextStep,atEntry,atVault,attackCooldown} from './realm.mjs';

// RTDB applies each multi-path update locally before the server replies.
// Let the SDK maintain that single predicted state. The controller below
// only schedules input. It never writes a second, client-only save.
export class Input{
  constructor(world){
    this.world=world;
    this.pending=new Set();
    this.stepAt=0;this.strikeAt=0;this.barriers=0;
    this.goal=null;this.timer=null;this.blocked=false;this.preview=null;
  }
  get active(){return !!this.goal||this.pending.size>0;}
  stop(){
    clearTimeout(this.timer);this.timer=null;
    if(this.goal||this.preview){this.goal=null;this.preview=null;this.world.emit('progress');}
  }
  // Only convert an absolute timestamp when loading a saved character.
  // A late server echo must not restart an existing animation or cooldown.
  sync(p){
    const time=this.world.time(),now=performance.now();
    const due=(ms,at)=>now+Math.max(0,Math.min(ms,ms+at-time));
    this.stepAt=due(STEP_MS,p.pos.t);
    this.strikeAt=due(attackCooldown(p.wallet,time),p.wallet.at);
    this.blocked=false;
  }
  walletSubmitted(wallet){
    // Every wallet update resets the server's strike timestamp. A haste
    // purchase carries a serverTimestamp sentinel until the SDK echo.
    const now=this.world.time();
    const current=wallet.op==='haste'?{...wallet,hasteUntil:now}:wallet;
    this.strikeAt=performance.now()+attackCooldown(current,now);
  }
  start(x,y,intent=null){
    this.goal={x,y,intent,retries:0};
    this.world.emit('progress');
    this.wake();
  }
  steer(dx,dy){
    if(!Number.isInteger(dx)||!Number.isInteger(dy)||Math.abs(dx)>1||Math.abs(dy)>1||(!dx&&!dy)||!this.world.ready||this.world.deal)return this.stop();
    const pos=this.world.p.pos;
    this.goal={x:pos.x+dx,y:pos.y+dy,steer:[dx,dy],intent:null,retries:0};
    this.world.emit('progress');this.wake();
  }
  wake(delay=0){
    clearTimeout(this.timer);this.timer=null;
    if(!this.goal||!this.world.ready||this.barriers||this.blocked)return;
    this.timer=setTimeout(()=>{
      this.timer=null;
      try{this.advance();}
      catch(err){
        this.stop();
        this.world.report(/[가-힣]/.test(err?.message)?err.message:'다시 이동할 곳을 선택하세요.');
      }
    },Math.max(0,Math.ceil(delay)));
  }
  async settle(){
    while(this.pending.size)await Promise.allSettled([...this.pending]);
  }
  advance(){
    const w=this.world,goal=this.goal;
    if(!w.ready||!goal||this.barriers||this.blocked||w.deal)return;
    const {intent}=goal,{pos}=w.p;
    if(goal.steer){const [dx,dy]=goal.steer;goal.x=pos.x+dx;goal.y=pos.y+dy;}
    let strike=false;
    if(intent?.service){
      const nearby=intent.service==='vault'?atVault:atEntry;
      if(nearby(w.map,pos.x,pos.y)){
        if(this.pending.size)return;
        this.stop();w.emit('visit',intent.service);return;
      }
    }else if(intent){
      const spec=w.map.mobs[intent.id];
      if(!spec||!activeHp(spec,w.mobs[intent.id],w.time())||!w.p.wallet.hp){this.stop();return;}
      strike=w.inRange(spec,intent.magic);
    }
    if(!strike&&pos.x===goal.x&&pos.y===goal.y){
      if(!this.pending.size)this.stop();
      return;
    }
    // Keep the action queue bounded even if a socket stalls. Receipt of
    // any earlier write wakes the latest intent, not an obsolete waypoint.
    if(this.pending.size>=3)return;
    // Haste can expire between strikes, so also honor the current wallet's
    // authoritative timestamp under the current (possibly slower) cooldown.
    let due=this.stepAt;
    if(strike){
      const now=w.time(),at=w.p.wallet.at;
      const serverDue=Number.isFinite(at)?performance.now()+Math.max(0,attackCooldown(w.p.wallet,now)+at-now):0;
      due=Math.max(due,this.strikeAt,serverDue);
    }
    const delay=due-performance.now();
    if(delay>0)return this.wake(delay);
    if(strike){
      // Single tap strikes once unless intent.repeat is requested by combat UI.
      if(!intent.repeat)this.goal=null;
      this.preview=null;
      this.submit(goal,()=>w.strike(intent.id,intent.magic),true,STEP_MS);
      if(intent.repeat&&this.goal===goal)this.wake(this.strikeAt-performance.now());
      return;
    }
    const tile=nextStep(w.map,pos,goal.x,goal.y);
    if(goal.steer&&(!tile||tile.x!==goal.x||tile.y!==goal.y)){this.stop();return;}
    if(!tile){this.stop();w.report('길이 막혀 있습니다.');return;}
    // Hold the latest collision-checked destination across a transient
    // rejected acknowledgement. Combat and transactions always use w.p.
    goal.started=true;
    this.preview={...pos,...tile};
    this.submit(goal,()=>w.move(tile),false,travelMs(tile.x-pos.x,tile.y-pos.y));
    this.wake(this.stepAt-performance.now());
  }
  submit(goal,send,strike,duration){
    const w=this.world,gen=w.generation,conn=w.connectionId;
    const current=()=>w.ready&&w.generation===gen&&w.connectionId===conn;
    const start=performance.now();
    this.stepAt=start+duration;
    if(strike)this.strikeAt=start+attackCooldown(w.p?.wallet,w.time());
    const request=send().catch(err=>{
      if(!current())return;
      if(strike){
        if(goal===this.goal)this.stop();
        w.report(/[가-힣]/.test(err?.message)?err.message:'대상이나 전투 상태가 바뀌어 타격이 적용되지 않았습니다.');
        return;
      }
      // The SDK rolls rejected steps back. Drain later steps before
      // routing again from the server position. Never resend a wallet.
      this.blocked=true;
      clearTimeout(this.timer);this.timer=null;
      this.stepAt=Math.max(start+STEP_MS,performance.now()+25);
      if(goal!==this.goal)this.preview=null;
      if(goal===this.goal&&++goal.retries>2){
        this.stop();w.report('위치를 다시 맞췄습니다. 이동할 곳을 다시 선택하세요.');
      }
    }).finally(()=>{
      this.pending.delete(request);
      if(!this.pending.size){
        this.blocked=false;
        if(w.p&&this.preview?.x===w.p.pos.x&&this.preview?.y===w.p.pos.y)this.preview=null;
      }
      if(!current())return;
      if(!this.timer)this.wake();
      w.emit('progress');
    });
    this.pending.add(request);
    w.emit('progress');
  }
}
