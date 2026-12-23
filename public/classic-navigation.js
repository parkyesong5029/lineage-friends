/* Shared collision and path planner for the browser and server.
   Terrain uses full tile footprints; collision is swept along every movement segment. */
(function () {
  'use strict';
  const BODY_RADIUS=.30, SIGHT_RADIUS=.035, EPS=1e-7;
  const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  // These two town bitmaps contain baked-in buildings. Their original floor
  // masks only block the foundations, which would let feet appear on a roof.
  // Trace the visible silhouettes in source pixels. Never open a blocked cell.
  const buildings={
    ti_village:[
      [[990,681],[1184,548],[1254,626],[1236,646],[1236,725],[1106,805],[996,755]],
      [[808,777],[1016,694],[1074,780],[1060,875],[880,935],[808,903]],
      [[1105,143],[1242,101],[1390,157],[1370,251],[1267,300],[1126,244]],
      [[428,452],[654,323],[788,352],[759,445],[635,454],[555,497],[449,483]]
    ],
    gludin:[
      [[485,333],[683,195],[740,270],[730,370],[610,453],[505,426]],
      [[710,133],[939,42],[980,138],[971,221],[790,293],[715,253]],
      [[993,120],[1065,1],[1356,144],[1338,239],[1212,306],[1008,209]],
      [[845,773],[1172,614],[1257,718],[1239,819],[992,940],[851,879]],
      [[1187,647],[1397,531],[1462,643],[1451,743],[1270,794],[1200,758]],
      [[1517,472],[1589,428],[1593,389],[2000,238],[2031,270],[2031,572],[1728,714],[1546,618]]
    ]
  };
  const covered=new Map();
  function buildingAt(map,meta,x,y){
    if(!meta||!Object.hasOwn(buildings,map))return false;
    if(!covered.has(map)){
      const mask=new Set();
      const inside=(sx,sy,polygon)=>{
        let hit=false;
        for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
          const [ax,ay]=polygon[i],[bx,by]=polygon[j];
          if((ay>sy)!==(by>sy)&&sx<ax+(sy-ay)*(bx-ax)/(by-ay))hit=!hit;
        }
        return hit;
      };
      for(let b=0;b<meta.n;b++)for(let a=0;a<meta.n;a++){
        const sx=meta.ox+(a-b)*meta.tileW/2,sy=meta.oy+(a+b)*meta.tileH/2;
        if(buildings[map].some(p=>inside(sx,sy,p)))mask.add(b*meta.n+a);
      }
      covered.set(map,mask);
    }
    return covered.get(map).has(Math.floor(y)*meta.n+Math.floor(x));
  }
  function segmentIntersects(x,y,tx,ty,left,top,right,bottom){
    let lo=0,hi=1;
    for(const [p,d,min,max] of [[x,tx-x,left,right],[y,ty-y,top,bottom]]){
      if(Math.abs(d)<EPS){if(p<min||p>max)return false;continue;}
      const a=(min-p)/d,b=(max-p)/d;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));if(lo>hi+EPS)return false;
    }
    return true;
  }
  function clearSegment(blocked,x,y,tx,ty,radius=BODY_RADIUS){
    if(![x,y,tx,ty,radius].every(Number.isFinite)||radius<0||Math.abs(tx-x)>100||Math.abs(ty-y)>100)return false;
    // Supercover with a conservative square footprint: even touching a blocked corner is denied.
    const l=Math.floor(Math.min(x,tx)-radius-EPS),r=Math.floor(Math.max(x,tx)+radius+EPS);
    const t=Math.floor(Math.min(y,ty)-radius-EPS),b=Math.floor(Math.max(y,ty)+radius+EPS);
    for(let cy=t;cy<=b;cy++)for(let cx=l;cx<=r;cx++){
      if(blocked(cx+.5,cy+.5)&&segmentIntersects(x,y,tx,ty,cx-radius,cy-radius,cx+1+radius,cy+1+radius))return false;
    }
    return true;
  }
  const clearPoint=(blocked,x,y,radius=BODY_RADIUS)=>clearSegment(blocked,x,y,x,y,radius);
  const sight=(blocked,x,y,tx,ty)=>clearSegment(blocked,x,y,tx,ty,SIGHT_RADIUS);
  function sweep(blocked,x,y,tx,ty,{radius=BODY_RADIUS,slide=false}={}){
    if(!clearPoint(blocked,x,y,radius)||![tx,ty].every(Number.isFinite))return [x,y];
    const straight=(ex,ey)=>{
      if(clearSegment(blocked,x,y,ex,ey,radius))return [ex,ey];
      let lo=0,hi=1;
      for(let i=0;i<18;i++){
        const mid=(lo+hi)/2;
        if(clearSegment(blocked,x,y,x+(ex-x)*mid,y+(ey-y)*mid,radius))lo=mid;else hi=mid;
      }
      return [x+(ex-x)*lo,y+(ey-y)*lo];
    };
    const direct=straight(tx,ty);
    if(!slide||Math.hypot(direct[0]-tx,direct[1]-ty)<EPS)return direct;
    // Slide only along a separate, continuously clear axis; never cut across a corner.
    const candidates=[direct,straight(tx,y),straight(x,ty)];
    return candidates.sort((a,b)=>Math.hypot(a[0]-tx,a[1]-ty)-Math.hypot(b[0]-tx,b[1]-ty))[0];
  }
  function route({x,y,tx,ty,size=40,blocked,radius=BODY_RADIUS}){
    if(![x,y,tx,ty].every(Number.isFinite))return [];
    const sx=Math.floor(x),sy=Math.floor(y),gx=Math.floor(tx),gy=Math.floor(ty);
    const inside=(a,b)=>a>=0&&b>=0&&a<size&&b<size;
    if(!inside(sx,sy)||!inside(gx,gy)||blocked(gx+.5,gy+.5)||!clearPoint(blocked,x,y,radius))return [];
    if(!clearPoint(blocked,tx,ty,radius)){tx=gx+.5;ty=gy+.5;}
    if(!clearPoint(blocked,tx,ty,radius))return [];
    if(clearSegment(blocked,x,y,tx,ty,radius))return Math.hypot(x-tx,y-ty)>EPS?[[tx,ty]]:[];
    const id=(a,b)=>b*size+a,src=id(sx,sy),goal=id(gx,gy);
    const costs=new Float64Array(size*size);costs.fill(Infinity);costs[src]=0;
    const parent=new Int32Array(size*size);parent.fill(-1);
    const done=new Uint8Array(size*size),open=[src],h=k=>Math.hypot(k%size-gx,Math.floor(k/size)-gy);
    while(open.length){
      let bi=0;for(let i=1;i<open.length;i++)if(costs[open[i]]+h(open[i])<costs[open[bi]]+h(open[bi]))bi=i;
      const k=open.splice(bi,1)[0];if(done[k])continue;done[k]=1;
      if(k===goal){
        let path=[];for(let n=k;n!==src;n=parent[n])path.push([n%size+.5,Math.floor(n/size)+.5]);path.reverse();
        path.unshift([sx+.5,sy+.5]);path.push([tx,ty]);
        // String-pull through verified free segments for natural movement, retaining corners only when necessary.
        const smooth=[];let cx=x,cy=y;
        while(path.length){
          let best=-1;for(let i=path.length-1;i>=0;i--)if(clearSegment(blocked,cx,cy,path[i][0],path[i][1],radius)){best=i;break;}
          if(best<0)return [];const [nx,ny]=path[best];path=path.slice(best+1);
          if(Math.hypot(nx-cx,ny-cy)>EPS)smooth.push([nx,ny]);cx=nx;cy=ny;
        }
        return smooth;
      }
      const a=k%size,b=Math.floor(k/size);
      for(const [dx,dy] of dirs){
        const nx=a+dx,ny=b+dy,q=id(nx,ny);
        if(!inside(nx,ny)||done[q]||!clearSegment(blocked,a+.5,b+.5,nx+.5,ny+.5,radius))continue;
        const cost=costs[k]+Math.hypot(dx,dy);if(cost>=costs[q])continue;
        costs[q]=cost;parent[q]=k;open.push(q);
      }
    }
    return [];
  }
  function region({size=40,blocked,radius=BODY_RADIUS}){
    const visited=new Set(),components=[];
    const id=(x,y)=>y*size+x;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      if(visited.has(id(x,y))||!clearPoint(blocked,x+.5,y+.5,radius))continue;
      const cells=[[x,y]];visited.add(id(x,y));
      for(const [cx,cy] of cells)for(const [dx,dy] of dirs.slice(0,4)){
        const nx=cx+dx,ny=cy+dy,k=id(nx,ny);
        if(nx<0||ny<0||nx>=size||ny>=size||visited.has(k)||!clearSegment(blocked,cx+.5,cy+.5,nx+.5,ny+.5,radius))continue;
        visited.add(k);cells.push([nx,ny]);
      }
      components.push(cells);
    }
    const cells=(components.sort((a,b)=>b.length-a.length)[0]||[]).map(([x,y])=>[x+.5,y+.5]);
    const members=new Set(cells.map(([x,y])=>id(Math.floor(x),Math.floor(y))));
    const contains=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&y>=0&&x<size&&y<size&&members.has(id(Math.floor(x),Math.floor(y)))&&clearPoint(blocked,x,y,radius);
    const nearest=(x,y)=>contains(x,y)?[x,y]:cells.reduce((best,p)=>!best||Math.hypot(p[0]-x,p[1]-y)<Math.hypot(best[0]-x,best[1]-y)?p:best,null);
    return {cells,contains,nearest};
  }
  globalThis.ClassicNavigation=Object.freeze({BODY_RADIUS,SIGHT_RADIUS,clearSegment,clearPoint,sight,sweep,route,region,buildingAt});
})();
