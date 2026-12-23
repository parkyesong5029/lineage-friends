const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const url=process.env.TEST_URL||'http://127.0.0.1:8917';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  for(const viewport of [{width:1280,height:800},{width:844,height:390}]){
   const context=await browser.newContext({viewport,hasTouch:viewport.width<1000,isMobile:viewport.width<1000,serviceWorkers:'block'});
   const page=await context.newPage(), errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   // Local test-only hooks are inserted into the existing closure, not shipped in the game.
   await page.route(url+'/',async route=>{
     const html=fs.readFileSync(path.resolve(__dirname,'../public/index.html'),'utf8').replace('window.__l163Bridge = {',`window.__testClassic={get:()=>state,realReady:()=>!!(Real.data&&RealMaps.imgs[state.mapId]),map:()=>MAPS[state.mapId],mobs:()=>mobs,drops:()=>drops,enter:enterMap,kill:killEntity,spawn:spawnMob,pick:pickupNearest,fire:()=>tick(.05),npc:interactNpc,route:()=>walkRoute,create:createState,switchSlot:switchCharSlot,chat:execChat,armor:getDerived,clear:()=>{mobs=[];},setTarget:(id)=>{targetId=id},addDrop:(o)=>drops.push(o),setPos:(x,y)=>{state.player.x=x;state.player.y=y;state.player.tx=x;state.player.ty=y;}};
     window.__l163Bridge = {`);
     await route.fulfill({status:200,contentType:'text/html',body:html});
   });
   // Do not sign in or sync a test save to another person's Firebase.
   await page.route(/^https:\/\//,r=>r.abort());
   await page.goto(url+'/');await page.waitForFunction(()=>!!window.__testClassic);
   await page.waitForFunction(()=>__testClassic.realReady());
   assert.ok(await page.locator('#modal-create').isVisible());
   await page.locator('#cr-name').fill('복원검증');
   await page.locator('#btn-cr-go').click();
   await page.waitForFunction(()=>document.querySelector('#modal-create').classList.contains('hidden'));
   const initial=await page.evaluate(()=>({s:__testClassic.get(), body:document.body.className}));
   assert.equal(initial.s.player.rules,'archive');assert.equal(initial.s.rates.exp,1);assert.equal(initial.s.autoPotPct,0);assert.equal(initial.s.aiEnabled,false);assert.match(initial.body,/archive-rules/);
   assert.equal(await page.locator('#btn-auto').isVisible(),false);
   assert.equal(await page.locator('[data-win="win-gm"]').isVisible(),false);
   assert.equal(initial.s.inventory.some(x=>x.itemId==='scr_dai'),false);
   const results=await page.evaluate(()=>{
     const t=__testClassic,p=t.get().player,before=p.adena;
     t.chat('.아데나 1000000');const gmBlocked=p.adena===before;
     const mob=t.mobs().find(m=>m.passive);t.kill(mob);
     const crowNoDrop=t.drops().length===0; const gainedExp=p.exp>0;
     t.addDrop({id:'test_drop',kind:'adena',amount:10,x:p.x,y:p.y,life:45});
     t.fire(); const notAuto=t.drops().length===1&&p.adena===before;t.pick();const manual=t.drops().length===0&&p.adena===before+10;
     const ar=t.create('궁수','elf','archive'), old=t.create('old','knight','semi');
     const original=t.get(); original.accountSlots[1]={mapId:old.mapId,player:old.player,inventory:old.inventory,preset:old.preset,rates:old.rates,autoPotPct:old.autoPotPct,aiEnabled:old.aiEnabled};
     t.switchSlot(1);const sandbox=t.get().rates.exp===5&&!document.body.classList.contains('archive-rules');t.switchSlot(0);
     const restored=t.get().rates.exp===1&&document.body.classList.contains('archive-rules');
     const sc=t.get();
     sc.accountSlots[2]={mapId:ar.mapId,player:ar.player,inventory:ar.inventory,preset:ar.preset,rates:ar.rates,autoPotPct:ar.autoPotPct,aiEnabled:ar.aiEnabled};
     t.switchSlot(2);
     const m=t.mobs().find(e=>e.passive), elf=t.get().player;
     t.setPos(m.x,m.y);t.setTarget(m.id);elf.atkCd=0;t.fire();
     const arrowSpent=t.get().inventory.find(x=>x.itemId==='arrow').qty===99;
     t.get().inventory=t.get().inventory.filter(x=>x.itemId!=='arrow');
     elf.atkCd=0;t.setTarget(m.id);t.fire();
     const arrowEmpty=!t.get().inventory.some(x=>x.itemId==='arrow');
     t.switchSlot(0);
     return {gmBlocked,crowNoDrop,gainedExp,notAuto,manual,archerAmmo:ar.inventory.find(x=>x.itemId==='arrow')?.qty,sandbox,restored,arrowSpent,arrowEmpty};
   });
   for(const k of ['gmBlocked','crowNoDrop','gainedExp','notAuto','manual','sandbox','restored','arrowSpent','arrowEmpty']) assert.equal(results[k],true,k);
   assert.equal(results.archerAmmo,100);
   await page.reload();await page.waitForFunction(()=>window.__testClassic?.get()?.player?.name==='복원검증');
   assert.equal(await page.evaluate(()=>__testClassic.get().player.rules),'archive');
   assert.equal(await page.locator('#btn-auto').isVisible(),false);
   assert.equal(errors.length,0,errors.join('\n'));
   await page.waitForFunction(()=>__testClassic.realReady());
   await page.screenshot({path:'/tmp/lineage-'+viewport.width+'.png'});
   console.log(viewport, results,'reload OK, JS errors:',errors.length);
   await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
