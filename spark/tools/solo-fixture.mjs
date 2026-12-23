import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
// Build a test-only page in the local server's output. None of these hooks or
// synthetic characters enter the Hosting build or use the user's normal slots.
const local=new URL('../.work/local/',import.meta.url);
const get=async file=>(await readFile(file,'utf8')).replaceAll('\r\n','\n');
let html=await get(new URL('solo.html',local));
if(!html.includes('if (false)'))throw Error('Run build:local first');
const test=label=>get(new URL('../../tests/'+label+'-browser.cjs',import.meta.url));
const terrain=await test('collision'),dungeon=await test('dungeon'),classic=await test('classic'),ench=await test('enchant');
const snippet=(text,start,end)=>{
  const i=text.indexOf(start),j=text.indexOf(end,i+start.length);
  if(i<0||j<0)throw Error('Test harness changed: '+start);
  return text.slice(i,j);
};
const mark='window.__l163Bridge = {';
const code=[snippet(terrain,'window.__terrainTest=',mark),snippet(dungeon,'window.__dungeonTest=',mark),
  snippet(classic,'window.__testClassic=',mark),snippet(ench,'window.__enchTest=',mark)].join('\n');
const injected=html.replace(/<script type="module" src="\/solo-[a-f0-9]+\.js"><\/script>/,'')
 .replace("const DEVICE_KEY = 'lineage_163_authentic_v2';","const DEVICE_KEY = 'friends-test-"+randomUUID()+"-' + location.search;")
 .replace(mark,code+'\n'+mark)
 .replace('requestAnimationFrame(loop);\n    }','if(!window.__pauseDungeon)requestAnimationFrame(loop);\n    }')
 .replace('<head>',`<head><script>
  if(!['localhost','127.0.0.1'].includes(location.hostname))throw Error('Loopback only');
  window.testErrors=[];
  window.addEventListener('error',e=>window.testErrors.push(e.message));
  window.addEventListener('unhandledrejection',e=>window.testErrors.push(String(e.reason)));
  </script>`);
if(injected.includes('src="/solo-')||injected.includes('serviceWorker.register(')&&!injected.includes('if (false)'))throw Error('Unexpected cloud script');
await writeFile(new URL('qa.html',local),injected);
console.log('Local-only solo browser fixture ready');
