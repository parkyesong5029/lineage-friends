import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {initializeTestEnvironment} from '@firebase/rules-unit-testing';
import {content} from './content.mjs';
import {json} from './rules.mjs';

// Eight real game surfaces in one local tab. Only persistence and the emulator
// namespace change. Never load another test's account or write to Hosting.
const projectId='demo-friends-visual';
const env=await initializeTestEnvironment({projectId,database:{host:'127.0.0.1',port:19000,rules:json}});
try{
  const {rulesData}=await content();
  if(!process.argv.includes('--keep'))await env.clearDatabase();
  await env.withSecurityRulesDisabled(ctx=>ctx.database().ref('catalog/v1').set(rulesData));
}finally{await env.cleanup();}
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
const put=(name,text)=>writeFile(new URL('../.work/local/'+name,import.meta.url),text);
const config=(await read('../src/config.mjs')).replaceAll('demo-friends-spark-default-rtdb',projectId)
  .replaceAll('demo-friends-spark',projectId).replace('not-a-real-api-key','local-visual-fake-key');
const source=(await read('../src/app.mjs')).replaceAll('browserSessionPersistence','inMemoryPersistence')
  .replace("import {projectConfig} from './config.mjs';",config.replace('export async','async'))
  .replaceAll('VERSION','visual').replaceAll("sub:'browser'","sub:'visual'").replaceAll("email:'browser'","email:'visual'");
const result=await build({bundle:true,minify:true,format:'esm',target:'es2022',platform:'browser',write:false,
  define:{__LOCAL__:'true'},stdin:{contents:source,loader:'js',resolveDir:fileURLToPath(new URL('../src/',import.meta.url))}});
const html=await read('../.work/local/index.html');
if(!html.includes('id="testUsers"')||!result.outputFiles[0].text.includes(projectId))throw Error('Local build required');
await put('group.js',result.outputFiles[0].text);
await put('group-player.html',html.replace(/src="\/friends-[a-f0-9]+\.js"/,'src="/group.js"'));
await put('group.html',`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>친구 월드 · 로컬 화면 검사</title>
<style>body{margin:0;display:grid;grid-template-columns:repeat(4,1fr);background:#443721;gap:4px}section{height:calc((100vh - 4px)/2);overflow:hidden}iframe{transform-origin:0 0;border:0}</style>
<script type="module">
const dims=[[1280,800],[844,390],[390,844],[320,568],[1024,768],[667,375],[412,892],[768,1024]];
for(const [i,[w,h]] of dims.entries()){
 const s=document.createElement('section'),f=document.createElement('iframe');
 f.width=w;f.height=h;f.src='/group-player.html';f.title='로컬 검사 '+(i+1);s.append(f);document.body.append(s);
 new ResizeObserver(()=>{const k=Math.min(s.clientWidth/w,s.clientHeight/h);
 f.style.transform='translate('+Math.round((s.clientWidth-w*k)/2)+'px,'+Math.round((s.clientHeight-h*k)/2)+'px) scale('+k+')';}).observe(s);
}
</script>`);
console.log('Loopback group fixture ready');
process.exit(0);
