// Isolated local browser only: no real character data or external sign-in.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.TEST_URL||'http://127.0.0.1:8917';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const viewport of [{width:1280,height:800},{width:844,height:390}]){
   const ctx=await browser.newContext({viewport,hasTouch:viewport.width<1000,isMobile:viewport.width<1000,serviceWorkers:'block'});
   await ctx.route(/^https:\/\//,r=>r.abort());
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(url+'/');await page.waitForFunction(()=>window.__l163Bridge);
   const balance=()=>page.evaluate(()=>__l163Bridge.getState().player.adena);
   const create=async(name,profile,cls)=>{
    await page.locator('#cr-name').fill(name);await page.locator('.cr-p[data-p="'+profile+'"]').click();
    await page.locator('.cr-c[data-c="'+cls+'"]').click();await page.locator('#btn-cr-go').click();
    assert.equal(await balance(),100000);
   };
   const open=async()=>{await page.locator('[data-win="win-chars"]').click();await page.locator('#chars-list').waitFor({state:'visible'});};
   await create('First','archive','knight');
   // Supply an old/spent balance in the isolated test save to exercise restoring without granting again.
   await page.evaluate(()=>{const s=__l163Bridge.getState();s.player.adena=23456;s.warehouse.push({uid:"settlement-test-item",itemId:"pot_red",qty:2});__l163Bridge.getState();__l163Bridge.applyState(s);});
   await page.reload();await page.waitForFunction(()=>window.__l163Bridge?.getState()?.player?.name==='First');
   assert.equal(await balance(),23456);
   await open();await page.locator('#chars-list > div').nth(1).locator('.b-new').click();await create('Second','semi','elf');
   await open();await page.locator('#chars-list > div').nth(2).locator('.b-new').click();await create('Third','fun','wizard');
   await open();await page.locator('#chars-list > div').nth(0).locator('.b-go').click();assert.equal(await balance(),23456);
   // Delete an actual slot through the UI (only synthetic characters in this browser context).
   await open();page.once('dialog',d=>d.accept());await page.locator('#chars-list > div').nth(1).locator('.b-del').click();
   await page.locator('#chars-list > div').nth(1).locator('.b-new').click();await create('Recreated','archive','prince');
   await page.reload();await page.waitForFunction(()=>window.__l163Bridge?.getState()?.player?.name==='Recreated');assert.equal(await balance(),100000);
   await open();await page.locator('#chars-list > div').nth(0).locator('.b-go').click();assert.equal(await balance(),23456);
   assert.equal(await page.evaluate(()=>__l163Bridge.getState().warehouse.find(x=>x.uid==="settlement-test-item")?.qty),2);
   assert.equal(errors.length,0,errors.join('\n'));console.log(viewport,'all presets, fresh slot, delete/recreate, old balance and reload: PASS');await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
