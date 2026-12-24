import {build} from 'esbuild';
import {readFile,writeFile,copyFile,mkdir,readdir,rm,lstat} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {content} from './content.mjs';
import {json as rules} from './rules.mjs';
import {invitePng,inviteURL} from './invite.mjs';
import '../../public/dungeon-rules.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const pub=join(root,'../public'),source=join(root,'src');
const read=path=>readFile(path,'utf8');
const hash=data=>createHash('sha256').update(data).digest('hex');
const local=process.argv.includes('--local');
const dir=join(root,local?'.work/local':'dist');
const write=(f,data)=>writeFile(join(dir,f),data);
const paths=['real_assets.js','classic-navigation.js','darkelf-override.js','tw.min.js','dungeon-rules.js',
  'maps/maps_meta.js','icon-192.png','icon-512.png','sw.js'];
for(const sub of ['maps','bgm','sfx']){
  const ext=sub==='maps'?'.webp':'.mp3';
  for(const f of (await readdir(join(pub,sub))).sort()){
    if(!/^[a-z0-9_]+\.(mp3|webp)$/.test(f)||!f.endsWith(ext))continue;
    paths.push(sub+'/'+f);
  }
}
const {maps,rulesData}=await content();
const data=JSON.stringify(maps);
const style=await read(join(source,'style.css'));
const navVersion=hash(await readFile(join(pub,'classic-navigation.js'))).slice(0,12);
const version=hash(style+data).slice(0,12);
const catalog=JSON.stringify(rulesData)+'\n';
const monsters=JSON.parse(await read(join(pub,'data/monsters.json')));
const spawns=JSON.parse(await read(join(pub,'data/spawn_table.json')));
globalThis.DungeonRules.validate(monsters,spawns);
const manifest=JSON.parse(await read(join(pub,'manifest.json')));
manifest.name='리니지 1.63 · 친구 월드';
manifest.short_name='친구 월드';
manifest.orientation='any';
manifest.description='Google 계정으로 입장하는 친구 월드와 별도 저장하는 솔로 플레이';
const bundle=async(code,name)=>{
  const result=await build({bundle:true,minify:true,format:'esm',target:'es2022',platform:'browser',write:false,
    legalComments:'inline',define:{__LOCAL__:String(local)},stdin:{contents:code,sourcefile:name+'.mjs',loader:'js',resolveDir:source}});
  const resultCode=result.outputFiles[0].text;
  if(!local&&(/browser\d+@example\.test|@example\.test|demo-friends-|not-a-real-api-key|skilled-hub-|테스트 [1-8]|service_account|PRIVATE KEY/.test(resultCode)))throw Error('Ineligible release data in '+name);
  return [name+'-'+hash(resultCode).slice(0,14)+'.js',resultCode];
};
const [entry,app]=await bundle((await read(join(source,'app.mjs'))).replaceAll('VERSION',version),'friends');
let html=(await read(join(source,'index.html'))).replace('APPFILE',entry).replaceAll('VERSION',version)
  .replace('classic-navigation.js?v=2','classic-navigation.js?v='+navVersion);
if(!local)html=html.replace('        <div id="testUsers" hidden></div>','');
if(!html.includes('href="'+inviteURL+'"'))throw Error('Invitation address mismatch');
let solo=await read(join(pub,'index.html'));
const module=solo.match(/<script type="module">([\s\S]+?)<\/script>/);
if(!module)throw Error('Missing solo cloud script');
let soloScript=module[1]
  .replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-(app|auth|firestore)\.js/g,'firebase/$1')
  .replace("import firebaseConfig from '/firebase-config.js';",`import {projectConfig} from './config.mjs';
    import {connectAuthEmulator, setPersistence, browserSessionPersistence} from 'firebase/auth';
    import {connectFirestoreEmulator} from 'firebase/firestore';
    import {installUILayout} from './ui-layout.mjs';
    installUILayout({mode:'solo'});
    const firebaseConfig = await projectConfig();`)
  .replace('const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);',`const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');
    if (__LOCAL__) {
      connectAuthEmulator(auth, 'http://127.0.0.1:19099', {disableWarnings:true});
      connectFirestoreEmulator(db, '127.0.0.1', 18080);
      await setPersistence(auth,browserSessionPersistence);
    }`)
  .replace("if (standaloneUrl.hostname === '127.0.0.1') {","if (!__LOCAL__ && standaloneUrl.hostname === '127.0.0.1') {");
const [soloEntry,soloBundle]=await bundle(soloScript,'solo');
solo=solo.replace(module[0],'<script type="module" src="/'+soloEntry+'"></script>')
  .replace('classic-navigation.js?v=2','classic-navigation.js?v='+navVersion)
  .replaceAll('href="/online"','href="/"')
  .replace('친구 월드 (5인) · 확인 중','멀티 친구 월드')
  .replace('온라인 (5인) 접속','멀티 플레이')
  .replace('공유 월드 서버 상태 확인 중…','같은 링크에서 Google 계정으로 로그인하세요. 솔로와 별도로 저장됩니다.')
  .replace('<script src="/online-entry.js?v=1" defer></script>','')
  .replace('<title>LINEAGE 1.63 — AUTHENTIC CLASSIC CLIENT</title>','<title>리니지 1.63 · 솔로 플레이</title>')
  .replace('<button class="l1-btn" data-win="win-gm" title="프리섭 GM 패널">GM</button>',
    '<button class="l1-btn" data-ui-settings>설정</button><button class="l1-btn" data-win="win-gm" title="프리섭 GM 패널">GM</button>')
  .replace('<button type="button" id="btn-install-pwa"', '<button type="button" class="l1-btn l1-btn-gold w-full py-1.5" data-ui-settings>개인 UI 세팅</button><button type="button" id="btn-install-pwa"')
  .replace("joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;","const localScale = joyBase.offsetWidth > 0 && r.width > 0 ? joyBase.offsetWidth / r.width : 1;\n      joyKnob.style.transform = `translate(${dx * localScale}px, ${dy * localScale}px)`;")
  .replace("joyBase.addEventListener('pointercancel', resetJoy);",`joyBase.addEventListener('pointercancel', resetJoy);
    joyBase.addEventListener('lostpointercapture', resetJoy);
    document.addEventListener('lineage-ui-edit', () => {
      if (joyPointerId !== null) { const id = joyPointerId; resetJoy({pointerId:id}); if (joyBase.hasPointerCapture?.(id)) joyBase.releasePointerCapture(id); }
      joyWx = 0; joyWy = 0;
      for (const key of Object.keys(keys)) keys[key] = false;
    });`);
if(!solo.includes('data-ui-settings')||!solo.includes('const localScale = joyBase.offsetWidth')||!solo.includes("document.addEventListener('lineage-ui-edit'"))throw Error('Solo UI integration missing');
if(local)solo=solo.replace("if ('serviceWorker' in navigator)","if (false)");
if(/skilled-hub-|online-entry\.js|5인|[a-zA-Z0-9-]+\.run\.app|\/firebase-config.js/.test(solo))throw Error('Review solo legacy references');
for(const f of paths)if(!(await lstat(join(pub,f))).isFile())throw Error('Asset must be a file: '+f);
// Clean only reproducible build output, never follow symbolic links outside the workspace.
if(![resolve(root,'dist'),resolve(root,'.work/local')].includes(resolve(dir)))throw Error('Output path');
for(const path of [join(root,'.work'),dir]){
  const s=await lstat(path).catch(()=>null);
  if(s&&(!s.isDirectory()||s.isSymbolicLink()))throw Error('Unsafe output path');
}
await rm(dir,{recursive:true,force:true});
await mkdir(dir,{recursive:true});await mkdir(join(root,'.work'),{recursive:true});
for(const f of paths){
  await mkdir(dirname(join(dir,f)),{recursive:true});await copyFile(join(pub,f),join(dir,f));
}
await Promise.all([write('index.html',html),write('invite.png',await invitePng()),write(entry,app),write('style.css',style),write('world-data.json',data),
  write('solo.html',solo),write(soloEntry,soloBundle),write('dungeon-data.js','window.GLUDIO_DATA = '+JSON.stringify({monsters,spawns})+';\n'),
  write('manifest.json',JSON.stringify(manifest,null,2)+'\n'),writeFile(join(root,'database.rules.json'),rules),
  writeFile(join(root,'.work/catalog.json'),catalog),copyFile(join(root,'../firestore.rules'),join(root,'.work/firestore.rules'))]);
console.log(JSON.stringify({local,entry,soloEntry,assets:paths.length,maps:Object.keys(maps).length,catalog:hash(catalog),rules:hash(rules)},null,2));
