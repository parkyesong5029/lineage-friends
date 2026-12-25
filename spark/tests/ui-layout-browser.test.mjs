import test from 'node:test';
import assert from 'node:assert/strict';
import {access,readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
const root=fileURLToPath(new URL('../',import.meta.url));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const read=f=>readFile(f,'utf8');
async function available(){
  for(const p of [process.env.CHROME_BIN,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/opt/google/chrome/chrome','/usr/lib/chromium/chromium'].filter(Boolean)){
    try{await access(p);return p;}catch{}
  }
  return null;
}
async function poll(fn,ms=10000){
  const deadline=Date.now()+ms;
  do{try{const r=await fn();if(r)return r;}catch{}await delay(70);}while(Date.now()<deadline);
  throw Error('Browser smoke check timed out');
}
async function connect(url){
  const socket=new WebSocket(url),pending=new Map();let seq=0;
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  socket.onmessage=e=>{const p=JSON.parse(e.data);if(!p.id||!pending.has(p.id))return;const {resolve,reject}=pending.get(p.id);pending.delete(p.id);if(p.error)reject(Error(JSON.stringify(p.error)));else resolve(p.result);};
  return {socket,send(method,params={}){const id=++seq;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});}};
}
test('browser: actual solo and multi layout markup supports drag, scale, save, cancel and restore',{timeout:60000},async t=>{
  const chrome=await available();
  if(!chrome)return t.skip('Chrome binary unavailable');
  let html,solo,tw,css,layout;
  try{[html,solo,tw,css,layout]=await Promise.all([read(join(root,'.work/local/index.html')),read(join(root,'.work/local/solo.html')),read(join(root,'.work/local/tw.min.js')),read(join(root,'src/style.css')),read(join(root,'src/ui-layout.mjs'))]);}
  catch{return t.skip('Local build required');}
  const fixture=(body,mode)=>body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace('</head>',mode==='solo'?'<script src="/tw.min.js"></script></head>':'</head>').replace('</body>',`<script type="module">import {installUILayout} from "/ui-layout.mjs";
  if('${mode}'==='multi'){document.querySelector('#gate').hidden=true;document.querySelector('#game').hidden=false;document.querySelector('#game').classList.add('pad-on');for(const [id,v] of Object.entries({zone:'말하는 섬 마을',rank:'LV 1',charName:'테스트',hp:'HP 120 / 120',mp:'MP 40 / 40',coins:'100,000 아데나',xp:'0.0%',potCount:'빨물 5',save:'자동 저장됨'})){document.getElementById(id).textContent=v;}}
  else {document.querySelector('#touch-pad').classList.remove('hidden');document.querySelector('#modal-create').classList.add('hidden');}
  installUILayout({mode:'${mode}'});window.__layoutReady=true;</script></body>`);
  const routes={'/multi':fixture(html,'multi'),'/solo':fixture(solo,'solo'),'/style.css':css,'/tw.min.js':tw,'/ui-layout.mjs':layout};
  const server=createServer((req,res)=>{const path=new URL(req.url,'http://localhost').pathname;const value=routes[path];if(value===undefined){res.writeHead(404);return res.end();}res.setHeader('Content-Type',path.endsWith('.css')?'text/css':/\.m?js$/.test(path)?'text/javascript':'text/html; charset=utf-8');res.end(value);});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const dir=await mkdtemp(join(tmpdir(),'lineage-ui-browser-'));
  const child=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let devtools='',startup='';
  child.stderr.on('data',b=>{startup+=(b.toString());devtools=startup.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1]||'';});
  t.after(async()=>{child.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true}).catch(()=>{});});
  const ws=await poll(()=>devtools,25000);
  const endpoint=new URL(ws);
  const targets=await (await fetch('http://'+endpoint.host+'/json/list')).json();
  const c=await connect(targets.find(x=>x.type==='page').webSocketDebuggerUrl);t.after(()=>c.socket.close());
  const send=(method,params)=>c.send(method,params);
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  const go=async path=>{await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+path});await poll(()=>evaluate('window.__layoutReady===true'));await delay(200);};
  const click=sel=>evaluate('document.querySelector('+JSON.stringify(sel)+').click()');
  const rect=sel=>evaluate('(()=>{const r=document.querySelector('+JSON.stringify(sel)+').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()');
  await send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await go('/multi');
  assert.equal(await evaluate('document.querySelectorAll("#attack").length'),1);
  assert.equal(await evaluate('document.querySelector("#topRight")===null'),true);
  const old=await rect('#joystick');assert.ok(old.w>50);
  await click('.menu-grid [data-ui-settings]');
  assert.equal(await evaluate('document.querySelector("#ui-layout-editor").open'),true);
  await evaluate('(()=>{const s=document.querySelector("#ui-scale-input");s.value="150";s.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await delay(100);
  // Drag the stage's actual joystick rectangle using real browser pointer input.
  const b=await rect('.ui-rect[aria-label="이동 패드 이동"]');
  const x=b.x+b.w/2,y=b.y+b.h/2;
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+35,y:y-22,button:'left',buttons:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+35,y:y-22,button:'left',buttons:0,clickCount:1});
  await delay(100);
  await click('[data-ui-save]');await delay(100);
  const updated=await rect('#joystick');assert.ok(updated.w>old.w*1.35);assert.ok(updated.x>old.x+5);
  const stored=await evaluate('JSON.parse(localStorage.getItem("lineage.ui.layout.v1"))');
  assert.equal(stored.landscape.pad.scale,1.5);
  await go('/multi');
  assert.ok(Math.abs((await rect('#joystick')).w-updated.w)<3);
  await click('.menu-grid [data-ui-settings]');
  await click('[data-reset-all]');await click('[data-ui-cancel]');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("lineage.ui.layout.v1")).landscape.pad.scale'),1.5);
  await go('/solo');
  assert.ok((await rect('#joy-base')).w>100);
  await click('#hud-menu-row [data-ui-settings]');assert.equal(await evaluate('document.querySelector("#ui-layout-editor").open'),true);
  await click('[data-reset-all]');await click('[data-ui-save]');await delay(100);
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("lineage.ui.layout.v1")).landscape===undefined'),true);
  await go('/multi');assert.ok(Math.abs((await rect('#joystick')).w-old.w)<3);
});
