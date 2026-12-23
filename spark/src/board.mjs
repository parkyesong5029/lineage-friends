import {SIZE,activeHp,avatar,tileOpen,maxHp,level} from './realm.mjs';
import {Motion} from './motion.mjs';
import {HALF,RISE,iso,line,ellipse} from './classic.mjs';
const lerp=(a,b,t)=>a+(b-a)*t;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const seats=[];
for(let x=-3;x<=3;x++)for(let y=-2;y<=2;y++){
  const dx=x*13,dy=y*16;
  seats.push({dx,dy,dist:dx*dx+1.3*dy*dy});
}
seats.sort((a,b)=>a.dist-b.dist);
// Keep the database tile, movement and hit range exact. For a crowd at the
// same spot, offset only the drawn sprites, staying on nearby walkable ground.
export function arrangeCrowd(actors,map,anchor){
  const occupied=map.npcs.map(n=>iso(n.x,n.y)),positions=new Map();
  for(const person of actors){
    const [x,y]=iso(person.x,person.y);
    const near=occupied.filter(([u,v])=>Math.abs(x-u)<70&&Math.abs(y-v)<80);
    let best=seats[0],score=Infinity;
    if(!person.moving&&person.id!==anchor)for(const seat of seats){
      const {dx,dy,dist}=seat;
      if(dist>=score)break;
      const tx=Math.round(person.x+(dx/HALF+dy/RISE)/2),ty=Math.round(person.y+(dy/RISE-dx/HALF)/2);
      if(dist&&!tileOpen(map,tx,ty))continue;
      let total=dist;
      for(const [u,v] of near){
        const rx=Math.max(0,1-Math.abs(x+dx-u)/26),ry=Math.max(0,1-Math.abs(y+dy-v)/43);
        total+=5000*rx*ry;
      }
      if(total<score){best=seat;score=total;}
    }
    occupied.push([x+best.dx,y+best.dy]);
    positions.set(person.id,best);
  }
  return positions;
}
// For each plausible text row, find the nearest horizontal gap around the
// actor. A short landscape viewport may have room only to the left or right.
export function labelPosition(label,width,height,w,h,boxes){
  const lo=width/2+3,hi=w-lo;
  if(lo>hi)return;
  const anchor=clamp(Math.round(label.x),lo,hi),base=Math.round(label.y);
  const below=Math.round(label.foot+20),stride=height+1;
  const rows=[base,base-stride,below];
  for(let i=1;i<=8;i++)rows.push(base-(i+1)*stride,below+i*stride);
  if(!label.npc)rows.push(base+stride,below-stride,base+2*stride);
  let best;
  for(const y of rows){
    if(y<15||y>h-11)continue;
    const penalty=y>=below?34+y-below:y>base?48:base-y;
    if(best&&best.cost<=penalty)continue;
    const cross=boxes.filter(b=>Math.abs(b.y-y)<(height+b.h)/2+1);
    let left=anchor,right=anchor;
    // An obstruction may extend beyond the preceding one. Iterate until
    // both candidates are outside the entire connected set of intervals.
    for(let pass=0;pass<=cross.length;pass++){
      const oldL=left,oldR=right;
      for(const b of cross){
        const r=(width+b.w)/2+1;
        if(Math.abs(b.x-left)<r)left=Math.floor(b.x-r);
        if(Math.abs(b.x-right)<r)right=Math.ceil(b.x+r);
      }
      if(left===oldL&&right===oldR)break;
    }
    for(const x of [left,right]){
      if(x<lo||x>hi)continue;
      const cost=penalty+Math.abs(x-label.x)*1.2;
      if(!best||cost<best.cost)best={x,y,cost};
    }
    if(best?.cost===0)break;
  }
  return best;
}
export class Board{
  constructor(canvas,mini,art){
    this.canvas=canvas;this.c=canvas.getContext('2d');this.mini=mini;this.art=art;
    this.motion=new Map();this.swings=new Map();this.hits=[];this.sparks=[];
    this.zoom=1;this.world=null;this.terrain=null;
  }
  async setMap(world){
    this.world=world;this.motion.clear();this.swings.clear();this.sparks=[];this.hits=[];this.crowdKey=null;
    const map=world.map;
    this.terrain=null;
    this.c.clearRect(0,0,this.canvas.width,this.canvas.height);
    const terrain=await this.art.map(map.art);
    if(this.world===world&&map===this.world.map)this.terrain=terrain;
  }
  attack({id,by,at}){
    this.swings.set(by,{id,at});
    this.sparks.push({id,by,at});
  }
  screen(x,y){
    const [px,py]=iso(x,y);
    return [this.ox+px*this.scale,this.oy+py*this.scale];
  }
  pick(x,y){
    if(!this.scale)return null;
    const nearest=this.hits.map(h=>({...h,r:Math.hypot((x-h.x)*1.1,y-h.y)}))
      .filter(h=>h.r<Math.max(19,25*this.scale)).sort((a,b)=>a.r-b.r)[0];
    if(nearest)return nearest;
    const dx=(x-this.ox)/this.scale/HALF,dy=(y-this.oy)/this.scale/RISE;
    return {kind:'ground',x:Math.round((dx+dy)/2),y:Math.round((dy-dx)/2)};
  }
  resize(w,h,dpr=1){
    const iw=Math.round(w*dpr),ih=Math.round(h*dpr);
    if(this.canvas.width!==iw||this.canvas.height!==ih){this.canvas.width=iw;this.canvas.height=ih;}
    this.w=w;this.h=h;this.dpr=dpr;
  }
  smooth(id,row,t){
    let point=this.motion.get(id);
    if(!point){point=new Motion(row,t);this.motion.set(id,point);}
    const local=id===this.world.uid,goal=local&&this.world.goal;
    const guide=goal?.started&&!goal.intent&&this.world.ready?goal:null;
    return {...row,id,...point.sample(row,this.world.map,t,local,guide)};
  }
  draw(now,clock=now){
    const {c,w,h,world:world}=this;
    if(!this.terrain||!world?.p||!w||!h)return;
    const pose=world.displayPos??world.p.pos;
    const self=this.smooth(world.uid,avatar({...world.p,pos:pose},now),clock);
    const avatars=[self,...Object.entries(world.peers).map(([id,v])=>this.smooth(id,v,clock))];
    const live=new Set(avatars.map(a=>a.id));
    for(const id of this.motion.keys())if(!live.has(id))this.motion.delete(id);
    for(const [id,row] of this.swings)if(!live.has(id)||now-row.at>500)this.swings.delete(id);
    // Anchor the local player. Crowd separation may offset other sprites,
    // but cannot push the camera or the local feet away from the path.
    avatars.sort((a,b)=>a===self?-1:b===self?1:a.id.localeCompare(b.id));
    const crowdKey=avatars.map(a=>a.id+':'+(a.moving?'moving':a.x+','+a.y)).join('/');
    if(crowdKey!==this.crowdKey){
      this.crowdKey=crowdKey;this.seating=arrangeCrowd(avatars,world.map,world.uid);
    }
    for(const a of avatars){
      const target=this.seating.get(a.id),motion=this.motion.get(a.id);
      const step=clamp(clock-(motion.updated??clock),0,34)*.085;
      const approach=(v,to)=>v==null?to:v+clamp(to-v,-step,step);
      a.dx=motion.dx=approach(motion.dx,target.dx);
      a.dy=motion.dy=approach(motion.dy,target.dy);
      motion.updated=clock;
    }
    c.setTransform(this.dpr,0,0,this.dpr,0,0);
    c.imageSmoothingEnabled=false;
    c.fillStyle='#060709';c.fillRect(0,0,w,h);
    this.scale=clamp(Math.min(w/900,h/540),.79,1.35)*this.zoom;
    const [cx,cy]=iso(self.x,self.y);
    this.ox=Math.round(w*.5-cx*this.scale);this.oy=Math.round(h*.52-cy*this.scale);
    const scale=this.scale;
    this.art.backdrop(c,this.terrain,this.ox,this.oy,scale);
    const ring=(x,y,color,rx,ry,stroke=2)=>{
      c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.lineWidth=stroke;c.strokeStyle=color;c.stroke();
    };
    if(world.goal){
      const [x,y]=this.screen(world.goal.x,world.goal.y);
      const r=scale*(17+3*Math.sin(now/135));ring(x,y,'#fff6bc',r,r/2);ring(x,y,'#d9a64b',r-4,r/2-2);
    }
    const entities=avatars.map(a=>({...a,type:'player'}));
    for(const [id,npc] of world.map.npcs.entries())entities.push({...npc,type:'npc',id:'npc'+id});
    for(const [id,spec] of Object.entries(world.map.mobs)){
      const row=world.mobs[id];
      const hp=activeHp(spec,row,now);
      if(hp)entities.push({id,type:'mob',x:spec.x,y:spec.y,n:spec.name,spec,hp,row});
    }
    const depth=a=>(a.x+a.y)*RISE+(a.dy||0);
    const visible=entities.sort((a,b)=>depth(a)-depth(b));
    this.hits=[];const labels=[],bodies=[];
    for(const a of visible){
      let [x,y]=this.screen(a.x,a.y);x+=scale*(a.dx||0);y+=scale*(a.dy||0);
      if(x< -90||x>w+90||y< -20||y>h+130)continue;
      const mine=a.id===world.uid,isMob=a.type==='mob',selected=world.selected===a.id;
      if(!isMob)bodies.push({x,y:y-27*scale,w:31*scale,h:54*scale});
      if(a.type==='npc'){
        this.art.npc(c,x,y,a,scale);
        const name=w<710?({guard:'경비병',ware:'창고지기',shop:'상인',heal:'여관',ferry:'선착장'})[a.role]||a.name:a.name;
        labels.push({name,x,y:y-66*scale,foot:y,color:'#f0d79b',npc:a.role,priority:4});
        this.hits.push({kind:'npc',id:a.role,x,y:y-21*scale});
        continue;
      }
      if(selected||mine)ring(x,y,mine?'#ffee8d':'#ff9f62',(mine?20:24)*scale,(mine?9:11)*scale,2);
      if(!mine)this.hits.push({kind:a.type,id:a.id,x,y:y-(isMob?14:23)*scale});
      if(isMob){
        this.art.mob(c,x,y,a,scale,now);
        if(selected||a.spec.boss||a.hp!==a.spec.hp){
          labels.push({name:a.n,x,y:y-(a.spec.boss?84:63)*scale,foot:y,color:selected?'#ffe1a6':'#ffbea0',
            hp:a.hp/a.spec.hp,bad:true,priority:selected?1:3});
        }
      }else{
        const swing=this.swings.get(a.id),t=swing?(now-swing.at)/450:0;
        this.art.hero(c,x,y,a,now,t>=0&&t<1&&swing?t:null,scale);
        labels.push({name:(mine?'◆ ':'')+a.n,x,y:y-72*scale,foot:y,color:mine?'#ffe5a1':'#c1ffdc',
          hp:a.h/maxHp(level(a.q)),priority:mine?0:2});
      }
    }
    this.sparks=this.sparks.filter(e=>now-e.at<480);
    for(const spark of this.sparks){
      const a=avatars.find(p=>p.id===spark.by),m=world.map.mobs[spark.id];
      if(!m||!a)continue;
      const [x,y]=this.screen(m.x,m.y),[baseX,baseY]=this.screen(a.x,a.y);
      const sx=baseX+scale*a.dx,sy=baseY+scale*a.dy;
      const f=clamp((now-spark.at)/480,0,1),q=Math.min(1,f*2);
      const dx=lerp(sx,x,q),dy=lerp(sy-22*scale,y-15*scale,q);
      line(c,'#ffdd86',2,lerp(sx,x,Math.max(0,q-.14)),lerp(sy-22*scale,y-15*scale,Math.max(0,q-.14)),dx,dy);
      for(let i=0;i<8;i++){const theta=i*Math.PI/4,r=(1-f)*23;
        line(c,i%2?'#ffdb83':'#fff6c1',2,dx+Math.cos(theta)*r*.46,dy+Math.sin(theta)*r*.46,dx+Math.cos(theta)*r,dy+Math.sin(theta)*r);
      }
    }
    this.names(labels,bodies);
    if(this.mini&&this.mini.offsetWidth&&(!this.lastRadar||now-this.lastRadar>=110)){
      this.radar(world,avatars);this.lastRadar=now;
    }
  }
  names(labels,bodies){
    const {c,w,h}=this,placed=[],blocks=[...bodies,...(this.hudBoxes||[])];
    c.font='bold 12px "Malgun Gothic",sans-serif';
    c.lineWidth=3.5;c.textAlign='center';c.lineJoin='round';
    for(const l of labels.sort((a,b)=>a.priority-b.priority)){
      if(l.x<0||l.x>w||l.foot<0||l.foot>h+15)continue;
      const width=Math.max(l.npc?0:38,c.measureText(l.name).width)+5,height=l.npc?17:23;
      const point=labelPosition(l,width,height,w,h,blocks);
      if(!point||(l.npc&&point.cost>95))continue;
      const {x,y}=point;
      blocks.push({x,y,w:width,h:height});
      placed.push({l,x,y});
      if(l.npc)this.hits.push({kind:'npc',id:l.npc,x,y:y-5});
      if(Math.abs(l.x-x)>18||y<l.y-27||y>l.foot+38){
        const low=y>l.foot;
        const ax=l.x,ay=low?l.foot+4:l.y+14;
        const bx=clamp(ax,x-width/2+4,x+width/2-4),by=low?y-13:y+9;
        c.save();c.globalAlpha=.58;
        line(c,'#16120b',2.5,ax,ay,bx,by);line(c,l.color,1,ax,ay,bx,by);
        c.restore();
      }
    }
    for(const {l,x,y} of placed){
      c.strokeStyle=l.npc?'#100e0b':'#101d24';c.strokeText(l.name,x,y);
      c.fillStyle=l.color;c.fillText(l.name,x,y);
      if(!l.npc){
        c.fillStyle='#141d21e8';c.fillRect(x-18,y+4,36,5);
        c.fillStyle=l.bad?'#ef7f63':'#84d193';c.fillRect(x-17,y+5,34*l.hp,3);
      }
    }
  }
  radar(world,people){
    const c=this.mini.getContext('2d'),s=this.mini.width/SIZE;
    c.fillStyle='#12232a';c.fillRect(0,0,this.mini.width,this.mini.height);
    c.fillStyle='#516353';
    for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++)if(tileOpen(world.map,x,y))c.fillRect(s*x,s*y,s,s);
    c.fillStyle='#b79b65';c.fillRect(s*(world.map.spawn.x-2),s*(world.map.spawn.y-2),s*5,s*5);
    for(const [id,m] of Object.entries(world.map.mobs))if(activeHp(m,world.mobs[id],world.time()))ellipse(c,m.boss?'#fc5656':'#f5a178',s*m.x+s/2,s*m.y+s/2,m.boss?4:2,m.boss?4:2);
    for(const a of people)ellipse(c,a.id===world.uid?'#ffe294':'#76ffd7',s*a.x+s/2,s*a.y+s/2,3.4,3.4);
  }
}
