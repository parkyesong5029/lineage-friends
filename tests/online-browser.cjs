const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');const fs=require('node:fs');const path=require('node:path');
(async()=>{
 const {attachOnline}=await import('../server/online.mjs');
 const {MemoryStore}=await import('../server/world.mjs');
 const root=path.resolve(__dirname,'../public');
 let transport;
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');if(u.pathname==='/online/status'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(transport.status()));}
  const f=path.resolve(root,u.pathname==='/online'?'online.html':u.pathname.slice(1));
  if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}
  const types={'.html':'text/html','.js':'text/javascript','.webp':'image/webp','.png':'image/png'};res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
 });
 transport=attachOnline(server,{store:new MemoryStore(),code:'test-only-123',verifyToken:async token=>{if(!/^test-\d+$/.test(token))throw Error('bad token');return{uid:token};}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const contexts=[],pages=[],errors=[];
 async function connect(i){
  const ctx=await browser.newContext({viewport:i===2?{width:844,height:390}:{width:1280,height:800},isMobile:i===2,hasTouch:i===2,serviceWorkers:'block'});contexts.push(ctx);
  await ctx.route('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:'export const initializeApp=x=>x;'}));
  await ctx.route('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:`export const getAuth=()=>({});export class GoogleAuthProvider{};export const signInWithPopup=async()=>{};export const signOut=async()=>{};export const onAuthStateChanged=(a,cb)=>cb({getIdToken:async()=> 'test-${i}'});`}));
  const page=await ctx.newPage();pages.push(page);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+'/online');await page.locator('#name').fill('검증'+i);await page.locator('#code').fill('test-only-123');await page.locator('#connect').click();return page;
 }
 try{
  for(let i=1;i<=5;i++){const p=await connect(i);await p.waitForFunction(()=>document.querySelector('#join').hidden);}
  for(const p of pages)await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('5/5'));
  // Inspect actual canvas drawing, not just membership counters: every client draws the other four distinct names.
  for(let i=0;i<5;i++){
   await pages[i].evaluate(()=>{const orig=CanvasRenderingContext2D.prototype.fillText;window.__drawnNames=new Set();window.__drawnPositions={};CanvasRenderingContext2D.prototype.fillText=function(text,...args){if(/^검증[1-5]$/.test(text)){window.__drawnNames.add(text);window.__drawnPositions[text]=args.slice(0,2);}return orig.call(this,text,...args);};});
   await pages[i].waitForFunction(()=>window.__drawnNames.size===5);
   const names=await pages[i].evaluate(()=>Array.from(window.__drawnNames).sort());
   assert.deepEqual(names,['검증1','검증2','검증3','검증4','검증5']);
   assert.equal(await pages[i].locator('#players .row').count(),4);
  }
  const sixth=await connect(6);await sixth.waitForFunction(()=>document.querySelector('#joinMsg').innerText.includes('정원'));
  for(const p of pages.slice(0,5))assert.match(await p.locator('#adena').textContent(),/^100,000A/);
  const a=pages[0],b=pages[1];await a.locator('#players .row').filter({hasText:'검증2'}).getByRole('button',{name:'교환'}).click();
  await b.locator('#tradeAccept').click();
  await a.locator('#offerItem').selectOption('pot_red');await a.locator('#offerQty').fill('2');await a.locator('#offerSet').click();
  await b.waitForFunction(()=>document.querySelector('#tradeSummary').textContent.includes('×2'));
  await a.locator('#confirmTrade').click();
  await b.locator('#offerItem').selectOption('adena');await b.locator('#offerQty').fill('10');await b.locator('#offerSet').click();
  await a.waitForFunction(()=>document.querySelector('#tradeSummary').textContent.includes('아데나 ×10'));
  await a.locator('#confirmTrade').click();await b.locator('#confirmTrade').click();
  await a.waitForFunction(()=>document.querySelector('#adena').textContent.startsWith('100,010A'));
  await b.waitForFunction(()=>document.querySelector('#adena').textContent.startsWith('99,990A'));
  assert.match(await a.locator('#bag').innerText(),/×3/);assert.match(await b.locator('#bag').innerText(),/×7/);
  // A move issued by one client must visibly change that character's position in a different client.
  const before=await b.evaluate(()=>window.__drawnPositions['검증1']);
  await a.keyboard.press('ArrowRight');
  await b.waitForFunction(old=>{const pos=window.__drawnPositions['검증1'];return pos&&Math.hypot(pos[0]-old[0],pos[1]-old[1])>10;},before);
  await b.reload();await b.locator('#name').fill('검증2');await b.locator('#code').fill('test-only-123');await b.locator('#connect').click();
  await b.waitForFunction(()=>document.querySelector('#join').hidden&&document.querySelector('#adena').textContent.startsWith('99,990A'));
  // Actual rendered map pixels are not the black fallback.
  const render=await a.evaluate(()=>{const c=document.querySelector('#world'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let colored=0;for(let i=0;i<d.length;i+=400)if(d[i]>30||d[i+1]>30||d[i+2]>30)colored++;return colored;});assert.ok(render>100);
  assert.equal(errors.length,0,errors.join('\n'));await a.screenshot({path:path.join(require('node:os').tmpdir(),'lineage-online-pc.png')});await b.screenshot({path:path.join(require('node:os').tmpdir(),'lineage-online-mobile.png')});
  console.log('five simultaneous actual browser sessions, sixth rejected, consent revision reset, item/adena exchange, reconnect, PC/mobile canvas: PASS');
 }finally{await Promise.all(contexts.map(c=>c.close()));await browser.close();await transport.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
