const {chromium}=require('playwright');const assert=require('node:assert/strict');
const url=process.env.TEST_URL||'http://127.0.0.1:8917';
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});try{
const ctx=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true,serviceWorkers:'block'});
const page=await ctx.newPage();await page.route(/^https:\/\//,r=>r.abort());await page.goto(url+'/');
await page.waitForFunction(()=>window.DarkElfAssets);assert.equal(await page.evaluate(()=>DarkElfAssets.ready()),false);
const file=process.env.DARKELF_TEST_FILE;
if(file){
 // trigger chooser within direct user action
 const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.evaluate(()=>DarkElfAssets.choose())]);await chooser.setFiles(file);
}else{
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/sPucFgAAAABJRU5ErkJggg==';
 await page.evaluate(async png=>{const coords={};for(let d=0;d<8;d++)for(const [k,n] of [['w',4],['a',8],['i',7]])for(let f=0;f<n;f++)coords['darkelf_'+d+'_'+k+f]=[0,0,1,1,0,0];await DarkElfAssets.loadText(JSON.stringify({schema:1,spriteId:1125,width:1,height:1,png,coords}),true);},png);
}
await page.waitForFunction(()=>DarkElfAssets.ready());
const ok=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=120;const ctx=c.getContext('2d');for(let d=0;d<8;d++)for(const mode of ['idle','walk','attack'])for(const phase of [0,.2,.5,.9])if(!DarkElfAssets.draw(ctx,d,60,80,1,mode,phase))return false;return ctx.getImageData(0,0,120,120).data.some(v=>v>0);});assert.equal(ok,true);
await page.reload();await page.waitForFunction(()=>DarkElfAssets.ready());
await page.evaluate(async()=>{try{await DarkElfAssets.loadText('{"schema":1,"spriteId":3151}',true);throw Error('should reject');}catch(e){if(e.message==='should reject')throw e;}});
assert.equal(await page.evaluate(()=>DarkElfAssets.ready()),true);console.log('darkelf private overlay all directions/modes, persistence and invalid rejection PASS');await ctx.close();
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
