// Smoke test the actual root and online entry on desktop/mobile.
// Start the production server with ONLINE_ENABLED absent, then run with TEST_URL.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.TEST_URL||'http://127.0.0.1:8917';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const viewport of [{width:1280,height:800},{width:844,height:390}]){
   const ctx=await browser.newContext({viewport,isMobile:viewport.width<1000,hasTouch:viewport.width<1000,serviceWorkers:'block'});
   await ctx.route(/^https:\/\//,r=>r.abort());
   await ctx.route('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js',r=>r.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:'export const initializeApp=x=>x;'}));
   await ctx.route('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js',r=>r.fulfill({contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:'export const getAuth=()=>({});export class GoogleAuthProvider{};export const signInWithPopup=async()=>{};export const signOut=async()=>{};export const onAuthStateChanged=(a,cb)=>cb(null);'}));
   const page=await ctx.newPage();
   await page.goto(url+'/');
   await page.waitForFunction(()=>document.querySelector('#online-hud-entry').textContent.includes('OFF'));
   assert.match(await page.locator('#solo-mode-badge').textContent(),/솔로/);
   assert.match(await page.locator('#online-entry-note').textContent(),/다른 기기의 유저가 보이지/);
   assert.equal(await page.locator('#btn-cr-go').textContent(),'솔로 월드 접속');
   await page.locator('#online-create-entry').click();
   await page.waitForURL('**/online');
   await page.waitForFunction(()=>document.querySelector('#status').textContent==='온라인 서버 미활성');
   assert.match(await page.locator('#joinMsg').textContent(),/서로 보이지/);
   assert.equal(await page.locator('#connect').isDisabled(),true);
   assert.equal(await page.locator('#login').isDisabled(),true);
   assert.equal(await page.locator('#retryStatus').isVisible(),true);
   // Simulate an administrator enabling the server, not an actual cloud mutation.
   await page.route('**/online/status',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({enabled:true,ready:false,online:0,maxPlayers:5})}));
   await page.locator('#retryStatus').click();
   await page.waitForFunction(()=>document.querySelector('#status').textContent==='온라인 접속 가능');
   assert.equal(await page.locator('#login').isDisabled(),false);
   assert.equal(await page.locator('#connect').isDisabled(),true); // authentication still required
   await page.goto(url+'/');
   await page.waitForFunction(()=>document.querySelector('#online-hud-entry').textContent==='친구 월드 (5인) 접속');
   assert.match(await page.locator('#online-entry-note').textContent(),/서로 다른 Google 계정/);
   console.log(viewport,'root mode clarity, disabled entry, status recovery, login gate: PASS');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
