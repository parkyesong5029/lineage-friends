// Browser regression for actual solo map and combat paths. Uses a disposable context only.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const url=process.env.TEST_URL||'http://127.0.0.1:18917';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const viewport of [{width:1280,height:800},{width:844,height:390}]){
   const c=await browser.newContext({viewport,isMobile:viewport.width<1000,hasTouch:viewport.width<1000,serviceWorkers:'block'});const page=await c.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));await c.route(/^https:\/\//,r=>r.abort());
   await page.route(url+'/',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync(path.resolve(__dirname,'../public/index.html'),'utf8').replace('window.__l163Bridge = {',`window.__terrainTest={state:()=>state,maps:MAPS,enter:enterMap,region:collisionRegion,wall:rawWallAt,body:isWallAt,los:hasLineOfSight,move:moveWithWalls,follow:followPath,tick,cast:castSpell,damage:dealDamage,getDerived,setTarget:id=>targetId=id,mobs:()=>mobs,setMobs:arr=>mobs=arr,projectiles:()=>projectiles,dropProjectile:o=>projectiles.push(o)};window.__l163Bridge = {`)}));
   await page.goto(url+'/');await page.waitForFunction(()=>window.__terrainTest);await page.locator('#cr-name').fill('TerrainQA');await page.locator('.cr-c[data-c="wizard"]').click();await page.locator('#btn-cr-go').click();
   const results=await page.evaluate(()=>{
    const t=__terrainTest,n=ClassicNavigation,verified=[];
    function check(ok,msg){if(!ok)throw Error(msg);}
    function pair(map){const r=t.region(map);for(const [x,y] of r.cells)for(const [dx,dy] of [[2,0],[0,2],[-2,0],[0,-2]])if(r.contains(x+dx,y+dy)&&t.wall(map,x+dx/2,y+dy/2)&&!t.los(map,x,y,x+dx,y+dy))return [[x,y],[x+dx,y+dy]];for(const [x,y] of r.cells)for(const [xx,yy] of r.cells)if(Math.hypot(x-xx,y-yy)>0&&Math.hypot(x-xx,y-yy)<5&&!t.los(map,x,y,xx,yy))return [[x,y],[xx,yy]];return null;}
    for(const map of Object.keys(t.maps)){
     const def=t.maps[map];check(t.region(map).contains(...def.spawn),map+' spawn');
     for(const npc of def.npcs||[])check(t.region(map).contains(npc.x,npc.y),map+' NPC');
     const s=t.state();s.mapId=map;t.enter(map);
     check(t.region(map).contains(s.player.x,s.player.y),map+' entry');
     check(t.mobs().every(m=>!t.body(map,m.x,m.y)&&t.region(map).contains(m.x,m.y)),map+' mobs');
     if(def.floorRule)check(t.mobs().filter(m=>!m.isBoss).length===def.maxMobs,map+' exact spawn count');
    }
    for(const map of ['ti_village','gludio_d1','ant_d2']){
     const s=t.state();s.mapId=map;t.enter(map);const p=s.player,r=t.region(map),wall=(x,y)=>t.wall(map,x,y),ab=pair(map);check(ab,map+' wall pair');const [a,b]=ab;
     const [x,y]=a;Object.assign(p,{x,y,tx:x,ty:y,atkCd:0,swingAnim:0,hp:t.getDerived().maxHp,mp:t.getDerived().maxMp});
     const template=t.mobs().find(m=>!m.isBoss)||t.mobs()[0];check(template,map+' template');
     const mob={...template,id:'wall-qa',x:b[0],y:b[1],homeX:b[0],homeY:b[1],hp:1000,maxHp:1000,passive:false,aggro:true,attack_type:'ranged',atk:50,min_atk:50,max_atk:50,atkCd:0,stunTimer:0,hp_regen_per_sec:0};
     t.setMobs([mob]);t.setTarget(mob.id);
     const hp=p.hp,mp=p.mp;check(!t.los(map,...a,...b)&&!t.los(map,...b,...a),map+' symmetric sight');
     t.damage(mob,1);check(mob.hp===1000,map+' melee wall');
     t.cast('sp_ebolt');check(p.mp===mp&&mob.hp===1000,map+' spell wall');
     t.tick(.05);check(mob.hp===1000,map+' player wall attack');
     // The selected enemy may legally see the player after they round a corner; isolate stationary cross-wall damage next.
     Object.assign(p,{x,y,tx:x,ty:y,hp});Object.assign(mob,{x:b[0],y:b[1],atkCd:0});t.setTarget(null);
     t.tick(.05);check(p.hp===hp&&mob.hp===1000,map+' stationary monster wall attack');
     Object.assign(p,{x,y,tx:x,ty:y,atkCd:1});Object.assign(mob,{x:b[0],y:b[1],atkCd:1});
     t.setTarget(null);t.dropProjectile({x,y,tx:b[0],ty:b[1],targetId:mob.id,color:'#fff',speed:100,mult:1,delay:0,isArrow:true,dir8:4});
     t.tick(.05);check(mob.hp===1000&&t.projectiles().length===0,map+' swept projectile');
     const walker={x,y};t.move(map,walker,...b,false);
     check(n.clearSegment(wall,x,y,walker.x,walker.y)&&!t.body(map,walker.x,walker.y)&&Math.hypot(walker.x-b[0],walker.y-b[1])>.3,map+' swept movement');
     // The live route follower must walk around the obstruction rather than crossing it.
     const routeWalker={x,y};let steps=0;
     for(;steps<1800&&Math.hypot(routeWalker.x-b[0],routeWalker.y-b[1])>.04;steps++){
      const ox=routeWalker.x,oy=routeWalker.y;
      t.follow(map,routeWalker,...b,3.1,.05);
      check(n.clearSegment(wall,ox,oy,routeWalker.x,routeWalker.y)&&!t.body(map,routeWalker.x,routeWalker.y),map+' route step');
     }
     check(steps<1800,map+' route around wall');
     const free=r.cells.find(([xx,yy])=>Math.hypot(xx-p.x,yy-p.y)>.5&&Math.hypot(xx-p.x,yy-p.y)<2&&t.los(map,p.x,p.y,xx,yy));check(free,map+' open positive control');
     [mob.x,mob.y]=free;mob.hp=1000;t.damage(mob,1);check(mob.hp<1000,map+' open attack');
     verified.push({map,steps});
    }
    return {maps:Object.keys(t.maps).length,verified};
   });
   assert.equal(results.maps,19);assert.equal(results.verified.length,3);assert.equal(errors.length,0,errors.join('\n'));console.log(viewport,results,'terrain/combat: PASS');await c.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
