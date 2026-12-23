import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {loadOwnedFirebase} from './server/owned-config.mjs';
const firebaseConfig=loadOwnedFirebase();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pubDir = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 8080;
await import('./public/dungeon-rules.js');
const dungeonMonsters = JSON.parse(fs.readFileSync(path.join(pubDir,'data/monsters.json'),'utf8'));
const dungeonSpawns = JSON.parse(fs.readFileSync(path.join(pubDir,'data/spawn_table.json'),'utf8'));
globalThis.DungeonRules.validate(dungeonMonsters,dungeonSpawns);
const dungeonScript = 'window.GLUDIO_DATA = '+JSON.stringify({monsters:dungeonMonsters,spawns:dungeonSpawns})+';';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

let online=null;
let onlineDisabledReason=process.env.ONLINE_ENABLED==='1'?'configuration':'disabled';
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if(urlPath==='/firebase-config.js'){res.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end('export default Object.freeze('+JSON.stringify(firebaseConfig)+');');return;}
  if (urlPath === '/dungeon-data.js') {
    res.writeHead(200, {'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-cache'});
    res.end(dungeonScript);
    return;
  }
  if(urlPath==='/online/status'){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(online?.status()||{enabled:false,maxPlayers:5,reason:onlineDisabledReason}));return;}
  if (urlPath === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }
  if (urlPath === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }
  let rel = urlPath === '/' ? 'index.html' : urlPath === '/online' ? 'online.html' : urlPath.replace(/^\/+/, '');
  let filePath = path.resolve(pubDir, rel);
  if (!(filePath===pubDir||filePath.startsWith(pubDir+path.sep)) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(pubDir, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  const base = path.basename(filePath).toLowerCase();
  const ctype = base === 'manifest.json' ? 'application/manifest+json; charset=utf-8' : (MIME[ext] || 'application/octet-stream');
  const cache = (ext === '.html' || base === 'sw.js' || base === 'manifest.json') ? 'no-cache' : 'public, max-age=3600';
  res.writeHead(200, {
    'Content-Type': ctype,
    'Cache-Control': cache,
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  });
  fs.createReadStream(filePath).pipe(res);
});

if(process.env.ONLINE_ENABLED==='1'){
  const {enableOnline}=await import('./server/online.mjs');
  try{online=await enableOnline(server,firebaseConfig);}catch(e){console.error('Online mode disabled:',e.message);}
}
process.on('SIGTERM',async()=>{await online?.close();server.close(()=>process.exit(0));});
const host=process.env.HOST==='127.0.0.1'?'127.0.0.1':'0.0.0.0';
server.listen(PORT, host, () => {
  console.log(`Lineage 1.63 Cloud server listening on http://${host}:${PORT}`);
});
