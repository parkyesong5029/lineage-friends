import {readFile,writeFile,copyFile,mkdir,lstat,readdir,mkdtemp} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const site=join(root,'dist'),work=join(root,'.work');
const dir=await mkdtemp(join(work,'release-'));
const read=f=>readFile(f,'utf8');
const config=JSON.parse(await read(join(root,'firebase.json')));
const {emulators,...prod}=config;
prod.firestore.rules='firestore.rules';
prod.hosting.site='lineage-friends';
const entry=await read(join(site,'index.html'));
const solo=await read(join(site,'solo.html'));
const app=entry.match(/src="\/(friends-[a-f0-9]{14}\.js)"/)?.[1];
const soloFile=solo.match(/src="\/(solo-[a-f0-9]{14}\.js)"/)?.[1];
if(!app||!soloFile||entry.includes('testUsers'))throw Error('Not a production build');
const staticFiles=['index.html','solo.html','style.css','dungeon-data.js','dungeon-rules.js','classic-navigation.js',
  'real_assets.js','darkelf-override.js','tw.min.js','icon-192.png','icon-512.png','sw.js','manifest.json',
  'world-data.json','maps/maps_meta.js','invite.png',app,soloFile];
const files=(await readdir(site,{recursive:true})).map(f=>f.replaceAll('\\','/')).sort();
for(const f of files){
  const meta=await lstat(join(site,f));
  if(meta.isDirectory()&&['maps','sfx','bgm'].includes(f))continue;
  if(!meta.isFile()||(!staticFiles.includes(f)&&!(/^maps\/[a-z0-9_]+\.webp$|^(bgm|sfx)\/[a-z0-9_]+\.mp3$/.test(f))))throw Error('Review '+f);
  const buf=await readFile(join(site,f));
  if(!/\.(mp3|webp|png)$/.test(f)&&/skilled-hub-|@gmail\.com|PRIVATE KEY|service_account|demo-friends|example\.test|127\.0\.0\.1:19|AIza[\w-]{35}["']/.test(buf.toString()))throw Error('Unexpected private data in '+f);
  if(f==='real_assets.js'||f.startsWith('maps/')||f!=='invite.png'&&/\.(mp3|png)$/.test(f)){
    if(sha(buf)!==sha(await readFile(join(root,'../public',f))))throw Error('Asset mismatch '+f);
  }
  await mkdir(dirname(join(dir,'dist',f)),{recursive:true});
  await copyFile(join(site,f),join(dir,'dist',f));
}
for(const f of staticFiles)if(!files.includes(f))throw Error('Missing '+f);
for(const file of ['.work/catalog.json','.work/firestore.rules','tools/deploy.sh','database.rules.json']){
  await writeFile(join(dir,file.split('/').pop()),(await read(join(root,file))).replaceAll('\r\n','\n'));
}
await writeFile(join(dir,'firebase.json'),JSON.stringify(prod,null,2)+'\n');
const sums=[];
for(const f of (await readdir(dir,{recursive:true})).map(f=>f.replaceAll('\\','/')).sort()){
  if((await lstat(join(dir,f))).isFile())sums.push(sha(await readFile(join(dir,f)))+'  '+f);
}
const version=sha(sums.join('\n')).slice(0,16);
await writeFile(join(dir,'VERSION'),version+'\n');
await writeFile(join(dir,'SHA256SUMS'),sums.join('\n')+'\n');
const file='lineage-'+version+'.tar.gz';
const path=join(work,file);
execFileSync(process.platform==='win32'?'tar.exe':'tar',['-czf',path,'-C',dir,'VERSION','SHA256SUMS','catalog.json','database.rules.json','firestore.rules','deploy.sh','firebase.json','dist'],{windowsHide:true});
console.log(JSON.stringify({version,file,size:(await lstat(path)).size,sha256:sha(await readFile(path)),count:sums.length},null,2));
