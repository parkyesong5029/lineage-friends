import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep} from 'node:path';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {content} from './content.mjs';
import {json} from './rules.mjs';
const host='127.0.0.1',port=15041;
const root=fileURLToPath(new URL('../.work/local/',import.meta.url));
const {rulesData}=await content();
const env=await initializeTestEnvironment({projectId:'demo-friends-spark-default-rtdb',database:{host,port:19000,rules:json}});
await env.withSecurityRulesDisabled(ctx=>ctx.database().ref('catalog/v1').set(rulesData));
await env.cleanup();
const solo=await initializeTestEnvironment({projectId:'demo-friends-spark',firestore:{host,port:18080,
  rules:await readFile(new URL('../../firestore.rules',import.meta.url),'utf8')}});
await solo.cleanup();
if(process.argv.includes('--seed-only')){
  console.log('Local emulators updated');
  process.exit(0);
}
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.webp':'image/webp','.json':'application/json','.mp3':'audio/mpeg'};
const server=createServer(async(req,res)=>{
  try{
    if(!['HEAD','GET'].includes(req.method)||req.headers.host!==host+':'+port)throw Error('host');
    const {pathname}=new URL(req.url,'http://'+host);
    const file=pathname==='/'||pathname==='/online'?'index.html':pathname==='/solo'?'solo.html':pathname.slice(1);
    if(!/^[a-z0-9_.\/-]+$/.test(file)||file.includes('..'))throw Error('path');
    const path=resolve(root,file),type=types[extname(path)];
    if(!path.startsWith(resolve(root)+sep)||!type)throw Error('file');
    const body=await readFile(path);
    res.writeHead(200,{'content-type':type+(type.startsWith('text/')?'; charset=utf-8':''),'cache-control':'no-store','x-content-type-options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:body);
  }catch{res.writeHead(404);res.end();}
});
server.listen(port,host,()=>console.log('Emulator build only at http://'+host+':'+port+'/'));
