import {createCanvas,loadImage} from '@napi-rs/canvas';
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {content} from './content.mjs';
import {newCharacter,avatar} from '../src/realm.mjs';
import {Board} from '../src/board.mjs';
import {Classic} from '../src/classic.mjs';
const {maps}=await content();
const parse=file=>{const js=readFileSync('../public/'+file,'utf8');return JSON.parse(js.slice(js.indexOf('{'),js.lastIndexOf('}')+1));};
const art=new Classic(parse('real_assets.js'),parse('maps/maps_meta.js'),uri=>loadImage(uri.startsWith('data:')?uri:'../public'+uri.split('?')[0]));
await art.init();
mkdirSync('.work',{recursive:true});
const now=Date.now();
const world={uid:'alpha',p:newCharacter('한울','knight','a','s',now),peers:{},mobs:{},map:maps.ti_village,selected:null,time:()=>now};
Object.assign(world.p.pos,{x:19,y:20});
const player=(n,k,x,y,d)=>({...avatar(world.p,now),n,k,x,y,d});
world.peers={b:player('바람길','elf',20,18,5),c:player('푸른별','wizard',17,21,3),d:player('보름달','prince',20,21,4)};
const canvas=createCanvas(1160,690),board=new Board(canvas,null,art);
await board.setMap(world);board.resize(1160,690);board.draw(now);
writeFileSync('.work/classic-village.png',canvas.toBuffer('image/png'));
world.map=maps.gludio_d7;Object.assign(world.p.pos,world.map.spawn);world.peers={};await board.setMap(world);board.draw(now);
writeFileSync('.work/classic-cave.png',canvas.toBuffer('image/png'));
const atlas=createCanvas(720,400),c=atlas.getContext('2d');
c.fillStyle='#262524';c.fillRect(0,0,720,400);
for(const [i,k] of ['knight','elf','wizard','prince','elf'].entries()){
  for(let j=0;j<8;j++)art.hero(c,42+90*j,70+i*80,{k,d:j,m:i===4?now:0,moving:false},now,null,1);
}
writeFileSync('.work/classic-heroes.png',atlas.toBuffer('image/png'));
