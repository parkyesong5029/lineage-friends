import {direction,nextStep,tileOpen,travelMs} from './realm.mjs';

// Render on a local clock. Receiving several updates in one frame, closing a
// popup or resuming a sleeping tab must not turn elapsed wall time into speed.
export const FRAME_LIMIT_MS=34;
export class Motion{
  constructor(row,clock){
    this.x=row.x;this.y=row.y;this.d=row.d;
    this.tx=row.x;this.ty=row.y;
    this.frame=clock;this.queue=[];this.segment=null;
    this.phase=0;this.lastMove=-Infinity;
  }
  aim(row){
    if(this.tx===row.x&&this.ty===row.y)return;
    this.tx=row.x;this.ty=row.y;
    // Keep turns in order. If a suspended peer has a large backlog, plan
    // a fresh legal route from the next footfall instead of replaying it.
    if(this.queue.length>=4)this.queue.length=0;
    this.queue.push({x:row.x,y:row.y});
  }
  begin(map,lead){
    while(this.queue.length){
      const q=this.queue[0];
      const dx=q.x-this.x,dy=q.y-this.y;
      if(!dx&&!dy){this.queue.shift();continue;}
      const near=Math.max(Math.abs(dx),Math.abs(dy))===1&&tileOpen(map,q.x,q.y)
        &&tileOpen(map,q.x,this.y)&&tileOpen(map,this.x,q.y);
      const end=near?q:nextStep(map,this,q.x,q.y);
      if(!end){this.queue.shift();continue;}
      if(q.x===end.x&&q.y===end.y)this.queue.shift();
      const mx=end.x-this.x,my=end.y-this.y;
      this.d=direction(mx,my);
      this.segment={x:this.x,y:this.y,dx:mx,dy:my,elapsed:0,ms:travelMs(mx,my)+2+lead};
      return;
    }
  }
  continueRoute(map,row,guide,lead){
    this.begin(map,lead);
    // Continue the on-screen stride through a delayed retry, at most one
    // legal tile past the latest input. No extra authority or writes.
    if(this.segment||!guide||this.predicted||this.x!==row.x||this.y!==row.y||
      (row.x===guide.x&&row.y===guide.y))return;
    const tile=nextStep(map,row,guide.x,guide.y);
    if(!tile)return;
    this.predicted={x:row.x,y:row.y,guide};
    this.aim(tile);
    this.begin(map,0);
  }
  sample(row,map,clock,local,guide=null){
    const dt=Math.min(FRAME_LIMIT_MS,Math.max(0,clock-this.frame));
    this.frame=clock;
    if(!local)guide=null;
    const predicted=this.predicted;
    if(!predicted||predicted.guide!==guide||predicted.x!==row.x||predicted.y!==row.y){
      this.predicted=null;
      this.aim(row);
    }
    let left=dt;
    if(!this.segment)this.continueRoute(map,row,guide,clock-this.lastMove>90?(local?16:36):0);
    while(this.segment&&left>0){
      const s=this.segment,used=Math.min(left,s.ms-s.elapsed);
      s.elapsed+=used;left-=used;
      const progress=s.elapsed/s.ms;
      this.x=s.x+s.dx*progress;this.y=s.y+s.dy*progress;
      this.phase=(this.phase+used/460)%1;
      this.lastMove=clock;
      if(s.elapsed<s.ms)break;
      this.x=s.x+s.dx;this.y=s.y+s.dy;
      this.segment=null;
      this.continueRoute(map,row,guide,0);
    }
    return {
      x:this.x,y:this.y,d:this.segment?this.d:row.d,phase:this.phase,
      moving:!!this.segment||clock-this.lastMove<65
    };
  }
}
