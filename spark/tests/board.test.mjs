import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {Board,arrangeCrowd} from '../src/board.mjs';
import {content} from '../tools/content.mjs';
import {newCharacter,avatar,tileOpen} from '../src/realm.mjs';

const {maps}=await content();
const map=maps.ti_village;
const crowd=[[19,19],[19,21],[19,20],[20,19],[20,20],[18,19],[19,20],[20,20]];
const stack=Array.from({length:8},()=>[19,20]);
function render(points,w,h,me){
  const people=points.map(([x,y],i)=>{
    const id='member'+i;
    const player=newCharacter('모험'+(i+1),'knight',id,'session'+i,0);
    Object.assign(player.pos,{x,y});
    return {id,player};
  });
  const user=people[me];
  const peers=Object.fromEntries(people.filter(v=>v!==user).map(({id,player})=>[id,avatar(player,0)]));
  const canvas=createCanvas(w,h),art={backdrop(){},npc(){},mob(){},hero(){}};
  const board=new Board(canvas,null,art),labels=[],ctx=board.c;
  ctx.fillText=(name,x,y)=>{
    if(name.includes('모험'))labels.push({name,x,y,w:Math.max(38,ctx.measureText(name).width),h:22});
  };
  board.hudBoxes=[{x:76,y:35,w:150,h:68},{x:w-107,y:23,w:210,h:42},{x:w-50,y:h-26,w:85,h:40}];
  board.world={uid:user.id,p:user.player,peers,map,mobs:{}};
  board.terrain={};board.resize(w,h);
  board.draw(1000);
  assert.equal(board.hits.filter(h=>h.kind==='player').length,7);
  assert.equal(new Set(labels.map(x=>x.name)).size,8,'names at '+w+'×'+h);
  assert.equal(labels.filter(l=>l.name.includes('◆')).length,1);
  for(const a of labels){
    assert.ok(a.x>=a.w/2&&a.x+a.w/2<=w&&a.y>=12&&a.y+10<h);
    for(const b of [...labels,...board.hudBoxes]){
      if(a===b)continue;
      assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2||Math.abs(a.y-b.y)>=(a.h+b.h)/2);
    }
  }
}
test('Eight players stay visible in desktop and phone viewports, even on the same tile',()=>{
  const sizes=[[1280,688],[844,297],[390,740],[320,463],[1024,656],[667,283],[412,790],[768,920]];
  for(const layout of [crowd,stack])for(const [i,[w,h]] of sizes.entries())render(layout,w,h,i);
});
test('Crowd display offsets stay on open ground and leave all persisted positions unchanged',()=>{
  const players=stack.map(([x,y],i)=>({x,y,id:'id'+i}));
  const prior=structuredClone(players),places=arrangeCrowd(players,map);
  assert.deepEqual(players,prior);
  const occupied=new Set();
  for(const p of players){
    const {dx,dy}=places.get(p.id);
    assert.ok(tileOpen(map,Math.round(p.x+(dx/30+dy/15)/2),Math.round(p.y+(dy/15-dx/30)/2)));
    occupied.add(dx+','+dy);
  }
  assert.equal(occupied.size,8);
  assert.equal(arrangeCrowd(players.slice(0,1),map).get('id0').dist,0);
});
