const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const URL=process.env.TEST_URL||'http://127.0.0.1:8917';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const viewport of [{width:1280,height:800},{width:844,height:390}]){
   const ctx=await browser.newContext({viewport,isMobile:viewport.width<1000,hasTouch:viewport.width<1000,serviceWorkers:'block'});
   const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route(/^https:\/\//,r=>r.abort());
   // The test harness pauses the gameplay loop so exact spawn/kill checks are deterministic.
   await page.route(URL+'/',async r=>{
    const s=fs.readFileSync(path.resolve(__dirname,'../public/index.html'),'utf8')
    .replace('requestAnimationFrame(loop);\n    }','if(!window.__pauseDungeon)requestAnimationFrame(loop);\n    }')
    .replace('window.__l163Bridge = {',`window.__dungeonTest={state:()=>state,map:()=>MAPS[state.mapId],allMaps:()=>MAPS,mobs:()=>mobs,spawn:spawnMob,refill:()=>refillDungeon(MAPS[state.mapId]),kill:killEntity,add:addItem,use:useItem,enter:enterMap,count:countItem,tick,save,ready:()=>!!Real.data,wall:isWallAt,npc:interactNpc,items:()=>ITEMS};window.__l163Bridge = {`);
    await r.fulfill({status:200,contentType:'text/html',body:s});
   });
   await page.goto(URL+'/');await page.waitForFunction(()=>window.__dungeonTest?.ready());
   await page.locator('#cr-name').fill('던전 검증');await page.locator('#btn-cr-go').click();
   await page.evaluate(()=>{window.__pauseDungeon=true;});
   assert.equal(await page.locator('#map-jump').count(),0);
   const counts=await page.evaluate(()=>{
    const t=__dungeonTest,s=t.state();const res=[];
    if(Object.values(t.allMaps()).some(m=>m.portals?.length))throw Error('portal remains');
    if(t.enter('gludio_d1')!==false||s.mapId!=='ti_village')throw Error('unpaid travel allowed');
    if(t.use('scr_gd1')!==false||s.mapId!=='ti_village')throw Error('travel without scroll');
    for(let i=1;i<=7;i++){
     const id='scr_gd'+i;t.add(id,1);
     if(!t.use(id)||t.count(id)!==0||s.mapId!=='gludio_d'+i)throw Error('scroll failed '+id);
     const ms=t.mobs(), counts={};for(const m of ms.filter(m=>!m.isBoss)){
       counts[m.monsterId]=(counts[m.monsterId]||0)+1;
       if(t.wall(s.mapId,m.x,m.y))throw Error('spawn in wall');
     }
     if(new Set(ms.map(m=>m.id)).size!==ms.length)throw Error('duplicate monster id');
     if(new Set(ms.map(m=>Math.floor(m.x)+':'+Math.floor(m.y))).size!==ms.length)throw Error('duplicate spawn tile');
     res.push({counts,boss:ms.filter(m=>m.isBoss).length});
    }
    const b=t.mobs().find(m=>m.isBoss);
    if(b.hp!==20000||b.exp!==20260||b.min_atk!==450||b.max_atk!==650||b.magic_min_atk!==600||b.magic_max_atk!==900||b.hp_regen_per_sec!==100||b.mr!==100||b.ac!==-70)throw Error('boss stats');
    t.spawn(true,true);if(t.mobs().filter(m=>m.isBoss).length!==1)throw Error('boss duplicate');
    t.kill(b);const deadline=s.bossRespawnAt.gludio_d7,now=Date.now();
    if(deadline-now<14398000||deadline-now>21600000)throw Error('bad boss deadline');
    t.spawn(true,true);if(t.mobs().some(m=>m.isBoss))throw Error('boss cooldown bypassed');
    const m=t.mobs().find(m=>m.monsterId==='king_bugbear'),slot=m.spawnSlot;
    t.kill(m);if(t.mobs().find(x=>x.spawnSlot===slot))throw Error('removed slot still present');
    const death=s.dungeonDead.gludio_d7[slot];if(death-Date.now()<59000||death-Date.now()>60000)throw Error('normal cooldown invalid');
    t.refill();if(t.mobs().find(x=>x.spawnSlot===slot))throw Error('normal cooldown ignored');
    t.add('scr_ret',1);t.use('scr_ret');if(s.mapId!=='gludin')throw Error('return failed');
    t.add('scr_gd7',1);t.use('scr_gd7');if(t.mobs().some(m=>m.isBoss)||t.mobs().some(x=>x.spawnSlot===slot))throw Error('reentry reset cooldown');
    const sa=[];
    for(let i=1;i<=4;i++){
     const id='scr_ad'+i;t.add(id,1);
     if(!t.use(id)||t.count(id)!==0||s.mapId!=='ant_d'+i)throw Error('Sa scroll failed '+id);
     const counts={};const ms=t.mobs();
     for(const m of ms.filter(m=>!m.isBoss)){
       counts[m.monsterId]=(counts[m.monsterId]||0)+1;
       if(t.wall(s.mapId,m.x,m.y))throw Error('Sa spawn in wall');
     }
     if(new Set(ms.map(m=>m.id)).size!==ms.length)throw Error('duplicate Sa id');
     sa.push({counts,boss:ms.filter(m=>m.isBoss).length});
    }
    const captain=t.mobs().find(m=>m.isBoss);
    if(captain.monsterId!=='dark_knight_captain'||captain.hp!==3500||captain.exp!==3200||captain.min_atk!==55||captain.max_atk!==80||captain.hp_regen_per_sec!==20||captain.ac!==-30||captain.mr!==40)throw Error('captain stats');
    t.spawn(true,true);if(t.mobs().filter(m=>m.isBoss).length!==1)throw Error('captain duplicate');
    // Leave living captain, visit DK during cooldown, return without changing captain identity.
    captain.hp=2000;
    t.add('scr_gd7',1);t.use('scr_gd7');
    if(t.mobs().some(m=>m.isBoss)||s.bossRespawnAt.gludio_d7!==deadline)throw Error('captain corrupted DK');
    t.add('scr_ad4',1);t.use('scr_ad4');
    const restored=t.mobs().find(m=>m.isBoss);
    if(restored.monsterId!=='dark_knight_captain'||restored.hp<2000||restored.hp>2100)throw Error('captain snapshot reset');
    t.kill(restored);const captainDeadline=s.bossRespawnAt.ant_d4;
    if(captainDeadline-Date.now()<7198000||captainDeadline-Date.now()>14400000)throw Error('captain deadline invalid');
    t.spawn(true,true);if(t.mobs().some(m=>m.isBoss))throw Error('captain cooldown bypassed');
    t.add('scr_gd7',1);t.use('scr_gd7');
    t.save();return {res,sa,deadline,slot,death,captainDeadline};

   });
   const spec=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../public/data/spawn_table.json'),'utf8'));
   for(let i=0;i<7;i++){assert.deepEqual(counts.res[i].counts,Object.fromEntries(spec.dungeons[0].floors[i].spawns.map(m=>[m.monster_id,m.count])));assert.equal(counts.res[i].boss,i===6?1:0);}
   for(let i=0;i<4;i++){assert.deepEqual(counts.sa[i].counts,Object.fromEntries(spec.dungeons[1].floors[i].spawns.map(m=>[m.monster_id,m.count])));assert.equal(counts.sa[i].boss,i===3?1:0);}
   await page.reload();await page.waitForFunction(()=>window.__dungeonTest?.state()?.mapId==='gludio_d7');
   const r=await page.evaluate(({deadline,slot,death,captainDeadline})=>{
    window.__pauseDungeon=true;const t=__dungeonTest,s=t.state();
    if(s.bossRespawnAt.gludio_d7!==deadline||s.dungeonDead.gludio_d7[slot]!==death)throw Error('deadline lost on reload');
    if(t.mobs().some(m=>m.isBoss||m.spawnSlot===slot))throw Error('premature spawn on reload');
    s.bossRespawnAt.gludio_d7=Date.now()-1;s.dungeonDead.gludio_d7[slot]=Date.now()-1;
    t.refill();t.refill();const boss=t.mobs().filter(m=>m.isBoss).length,normal=t.mobs().filter(m=>m.spawnSlot===slot).length;
    const msg=document.body.innerText.includes('본던 7층 어딘가에서 데스나이트의 강력한 기운이 느껴집니다.');
    if(s.bossRespawnAt.ant_d4!==captainDeadline)throw Error('captain deadline lost');
    t.add('scr_ad4',1);t.use('scr_ad4');
    if(t.mobs().some(m=>m.isBoss))throw Error('captain prematurely spawned');
    s.bossRespawnAt.ant_d4=Date.now()-1;t.refill();t.refill();
    const captain=t.mobs().filter(m=>m.monsterId==='dark_knight_captain').length;
    const captainMsg=document.body.innerText.includes('사던 4층에 흑기사대장이 출현했습니다.');
    if(t.mobs().some(m=>m.monsterId==='death_knight'))throw Error('wrong boss restored');
    t.add('scr_gd7',1);t.use('scr_gd7');
    if(t.mobs().filter(m=>m.monsterId==='death_knight').length!==1)throw Error('DK snapshot lost');
    t.add('scr_btel',1);t.use('scr_btel');
    return {boss,normal,msg,captain,captainMsg};
   },counts);
   assert.deepEqual(r,{boss:1,normal:1,msg:true,captain:1,captainMsg:true});
   await page.locator('dialog select').selectOption('ti_village');await page.locator('dialog button').filter({hasText:'이동 (1개 소비)'}).click();
   assert.equal(await page.evaluate(()=>__dungeonTest.state().mapId),'ti_village');
   assert.equal(await page.evaluate(()=>__dungeonTest.count('scr_btel')),0);
   assert.equal(errors.length,0,errors.join('\n'));
   console.log(viewport,'all 11 floor counts, separate boss 4–6h/2–4h, exact per-mob cooldown, reload, scroll selection passed');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
