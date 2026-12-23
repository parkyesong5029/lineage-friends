import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
await import('../public/dungeon-rules.js');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const html=read('public/index.html');
const literal=name=>{
 const a=html.indexOf('    const '+name+' = {'), b=html.indexOf('\n    };',a);
 if(a<0||b<0)throw Error('Missing '+name);
 return html.slice(a,b+7);
};
const context=vm.createContext({GLUDIO_DATA:{monsters:JSON.parse(read('public/data/monsters.json')),spawns:JSON.parse(read('public/data/spawn_table.json'))},DungeonRules:globalThis.DungeonRules});
const from=html.indexOf('    // Other field/ordinary dungeon populations'),to=html.indexOf('    const PRESETS',from);
vm.runInContext([literal('CLASSES'),literal('SPELLS'),literal('ITEMS'),literal('MAPS'),literal('MOB_SPR_KEY'),html.slice(from,to),'globalThis.result={CLASSES,SPELLS,ITEMS,MAPS,MOB_SPR_KEY}'].join('\n'),context);
const catalog=context.result;
const dest=path.join(root,'server/online-catalog.json');
const json=JSON.stringify(catalog,null,2)+'\n';
if(process.argv.includes('--check')){if(fs.readFileSync(dest,'utf8')!==json)throw Error('Online catalog stale; npm run build:online');}
else fs.writeFileSync(dest,json);
