import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex');
const base='https://lineage-friends.firebaseapp.com';
const db='https://lineage-friends-default-rtdb.asia-southeast1.firebasedatabase.app';
const solo='https://firestore.googleapis.com/v1/projects/lineage-friends/databases/(default)/documents';
const open=async(url)=>fetch(url,{signal:AbortSignal.timeout(15000),headers:{'Cache-Control':'no-cache'}});
const index=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
const app=index.match(/src="\/(friends-[a-f0-9]+\.js)"/)[1];
const soloIndex=await readFile(new URL('../dist/solo.html',import.meta.url),'utf8');
const soloApp=soloIndex.match(/src="\/(solo-[a-f0-9]+\.js)"/)[1];
assert.ok(soloIndex.includes('data-ui-settings'));
const style=index.match(/href="(\/style.css\?v=[a-f0-9]+)"/)[1];
assert.ok(!index.includes('id="testUsers"'));
assert.ok(index.includes('href="'+base+'/"'));
const checks=[['/','index.html'],['/online','index.html'],['/solo','solo.html'],['/'+app,app],['/'+soloApp,soloApp],[style,'style.css'],
  ['/invite.png','invite.png'],['/manifest.json','manifest.json'],['/world-data.json','world-data.json'],['/sw.js','sw.js']];
await Promise.all(checks.map(async ([url,file])=>{
  const r=await open(base+url);
  const expected=await readFile(new URL('../dist/'+file,import.meta.url));
  const body=new Uint8Array(await r.arrayBuffer());
  console.log(file,r.status,sha(body)===sha(expected)?'matched':'mismatch',r.headers.get('cache-control'));
  assert.equal(r.status,200);assert.equal(sha(body),sha(expected));
}));
const init=await (await open(base+'/__/firebase/init.json')).json();
assert.equal(init.projectId,'lineage-friends');assert.equal(init.authDomain,'lineage-friends.firebaseapp.com');
assert.ok(init.appId.startsWith('1:96898225404:web:'));
console.log('Initialized owned Firebase app only');
await Promise.all([[db+'/characters/probe.json','character'],[db+'/zones/ti_village/live.json','live'],
  [db+'/catalog/v1/ti_village/safe.json','catalog'],[db+'/deals/probe.json','trade'],[db+'/links/probe.json','trade link'],
  [db+'/zones/ti_village/inbox/probe.json','whisper'],[db+'/zones/ti_village/chat/probe.json','chat'],
  [solo+'/saves/probe','solo save'],[solo+'/onlineWorlds/probe','private world']].map(async ([url,label])=>{
    const r=await open(url);
    await r.body?.cancel();
    console.log(label,'anonymous read',r.status);
    assert.ok([401,403].includes(r.status));
  }));
for(const file of ['database.rules.json','firestore.rules','catalog.json','deploy.sh','firebase-applet-config.json','tests/rules.test.mjs','qa.html']){
  const r=await open(base+'/'+file);await r.body?.cancel();assert.equal(r.status,404);
}
console.log('No deployment files exposed');
