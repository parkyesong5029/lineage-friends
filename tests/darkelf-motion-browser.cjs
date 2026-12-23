/* Run with CHROMIUM_PATH=path/to/chromium node tests/darkelf-motion-browser.cjs.
   It runs an isolated local server and test-only authentication. No external login or assets uploaded. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'../public');

(async()=>{
 const {attachOnline}=await import('../server/online.mjs');
 const {OnlineWorld,MemoryStore,blocked}=await import('../server/world.mjs');
 const store=new MemoryStore(),seed=await new OnlineWorld(store).start();
 seed.state.players['test-elf']=seed.create('검증요정','elf');
 seed.state.players['test-elf'].lv=52;
 seed.state.players['test-elf'].inventory.scr_morph=1;
 await seed.commit();
 const monsters=JSON.parse(fs.readFileSync(path.join(root,'data/monsters.json'),'utf8'));
 const spawns=JSON.parse(fs.readFileSync(path.join(root,'data/spawn_table.json'),'utf8'));
 let transport;
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/online/status'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(transport.status()));}
  if(u.pathname==='/dungeon-data.js'){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end('window.GLUDIO_DATA='+JSON.stringify({monsters,spawns})+';');}
  const f=path.resolve(root,u.pathname==='/'?'index.html':u.pathname==='/online'?'online.html':u.pathname.slice(1));
  if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end();}
  const types={'.html':'text/html','.js':'text/javascript','.webp':'image/webp','.png':'image/png','.mp3':'audio/mpeg'};
  res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
 });
 transport=attachOnline(server,{store,code:'test-only-room',verifyToken:async token=>{if(!['test-elf','test-friend'].includes(token))throw Error('bad token');return{uid:token};}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 let browser;
 const contexts=[],errors=[];
 async function context(viewport,token){
  const c=await browser.newContext({viewport,isMobile:viewport.width<1000,hasTouch:viewport.width<1000,serviceWorkers:'block'}); contexts.push(c);
  await c.route(/^https:\/\//,r=>r.abort());
  if(token){
   await c.route('https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:'export const initializeApp=x=>x;'}));
   await c.route('https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:`export const getAuth=()=>({});export class GoogleAuthProvider{};export const signInWithPopup=async()=>{};export const signOut=async()=>{};export const onAuthStateChanged=(a,cb)=>cb({getIdToken:async()=> '${token}'});`}));
  }
  const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));return p;
 }
 async function probe(p){
  await p.waitForFunction(()=>window.DarkElfAssets?.drawMorph);
  await p.evaluate(()=>{
   const old=DarkElfAssets.drawMorph;window.motionLog=[];
   DarkElfAssets.drawMorph=function(ctx,atlas,coords,dir,x,y,scale,mode,phase,flash){
    const oldDraw=ctx.drawImage,calls=[];
    ctx.drawImage=function(img,...args){calls.push(args);return oldDraw.call(this,img,...args);};
    try{const result=old.apply(this,arguments);if(result&&calls[0]){const a=calls[0];motionLog.push({dir,mode,phase,frame:a.slice(0,4).join(','),foot:a[5]+a[7]-Math.round(y)});if(motionLog.length>500)motionLog.shift();}return result;}
    finally{ctx.drawImage=oldDraw;}
   };
  });
 }
 async function waitWalk(p,min=2){
  await p.waitForFunction(n=>new Set(motionLog.filter(x=>x.mode==='walk').map(x=>x.frame)).size>=n,min);
  assert.equal(await p.evaluate(()=>motionLog.every(x=>x.foot===0)),true,'all drawn feet must be at world baseline');
 }
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  // Test each individual mode and direction using the actual shipped sprite sheet.
  const p=await context({width:1280,height:800});await p.goto(url+'/');await p.waitForFunction(()=>window.L163_ASSETS&&window.DarkElfAssets);
  const verify=()=>p.evaluate(async()=>{
   const coords=L163_ASSETS.sprites.coords,image=new Image();image.src=L163_ASSETS.sprites.url;await image.decode();
   const recorded=[],canvas=document.createElement('canvas');canvas.width=canvas.height=200;const ctx=canvas.getContext('2d');
   const orig=ctx.drawImage;
   ctx.drawImage=function(img,...args){recorded.push(args);return orig.call(this,img,...args);};
   const modes={};for(let dir=0;dir<8;dir++)for(const [mode,n] of [['walk',4],['attack',8],['idle',7]]){
    const frames=new Set();
    for(let i=0;i<n;i++){
     if(!DarkElfAssets.drawMorph(ctx,image,coords,dir,100,120,1.12,mode,i/n))throw Error('failed mode');
     const r=recorded.at(-1);if(r[5]+r[7]!==120)throw Error('feet float: '+dir+' '+mode);
     frames.add(r.slice(0,4).join(','));
    }
    (modes[mode]??=[]).push(frames.size);
   }
   return modes;
  });
  const fallback=await verify();assert.deepEqual(fallback.walk,Array(8).fill(2));assert.deepEqual(fallback.attack,Array(8).fill(4));assert.deepEqual(fallback.idle,Array(8).fill(1));
  await probe(p);await p.locator('#cr-name').fill('모션검증');await p.locator('[data-c="elf"]').click();await p.locator('[data-p="semi"]').click();await p.locator('#btn-cr-go').click();
  await p.locator('[data-win="win-gm"]').click();await p.locator('#gm-52').click();await p.waitForFunction(()=>motionLog.some(x=>x.mode==='idle'));
  await p.evaluate(()=>motionLog.length=0);
  await p.keyboard.down('ArrowRight');await p.waitForTimeout(700);await p.keyboard.up('ArrowRight');await waitWalk(p);
  await p.waitForFunction(()=>motionLog.at(-1)?.mode==='idle');
  if(process.env.DARKELF_TEST_FILE){
   const json=fs.readFileSync(process.env.DARKELF_TEST_FILE,'utf8');await p.evaluate(t=>DarkElfAssets.loadText(t,true),json);
   const authentic=await verify();assert.deepEqual(authentic.walk,Array(8).fill(4));assert.deepEqual(authentic.attack,Array(8).fill(8));assert.deepEqual(authentic.idle,Array(8).fill(7));
   await p.evaluate(()=>motionLog.length=0);
   await p.keyboard.down('ArrowLeft');await p.waitForTimeout(900);await p.keyboard.up('ArrowLeft');await waitWalk(p,4);await p.waitForFunction(()=>motionLog.at(-1)?.mode==='idle');
  }
  console.log('solo keyboard, all eight directions, fallback walk/attack, ground baseline, and optional real 1125 frames: PASS');
  // Verify the same morph is animated both on its own online canvas and on a remote mobile client.
  const elf=await context({width:1280,height:800},'test-elf'),friend=await context({width:844,height:390},'test-friend');
  for(const [player,name] of [[elf,'검증요정'],[friend,'검증친구']]){
   await player.goto(url+'/online');await player.locator('#name').fill(name);await player.locator('#code').fill('test-only-room');await probe(player);await player.locator('#connect').click();await player.waitForFunction(()=>document.querySelector('#join').hidden);
  }
  await elf.locator('#bag').selectOption('scr_morph');await elf.locator('#use').click();
  for(const player of [elf,friend])await player.waitForFunction(()=>motionLog.some(x=>x.mode==='idle'));
  // Choose a free destination in the spawn's neighboring cells.
  const {map,x,y}=store.state.players['test-elf'];
  const dirs=[['ArrowRight',2,-2],['ArrowLeft',-2,2],['ArrowDown',2,2],['ArrowUp',-2,-2]];
  const dest=dirs.find(([,dx,dy])=>!blocked(map,x+dx,y+dy));assert.ok(dest,'walkable destination');
  await elf.locator('#world').focus();await elf.keyboard.press(dest[0]);
  await Promise.all([waitWalk(elf),waitWalk(friend)]);
  await Promise.all([elf.waitForFunction(()=>motionLog.at(-1)?.mode==='idle'),friend.waitForFunction(()=>motionLog.at(-1)?.mode==='idle')]);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('online self and remote mobile Dark Elf render walking frames and return to grounded idle: PASS');
 }finally{await Promise.all(contexts.map(c=>c.close()));await browser?.close();await transport.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
