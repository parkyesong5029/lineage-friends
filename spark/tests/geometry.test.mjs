import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {content} from '../tools/content.mjs';
import {catalog} from '../../server/world.mjs';
import {nextStep,tileOpen,hasSight,key,activeHp,respawn,range} from '../src/realm.mjs';

const {maps,rulesData}=await content();
test('All maps have connected routes from spawn without skipping across a corner',()=>{
  assert.equal(Object.keys(maps).length,19);
  let routes=0;
  for(const [id,m] of Object.entries(maps)){
    assert.ok(tileOpen(m,m.spawn.x,m.spawn.y),id);
    const destinations=[];
    for(let y=2;y<38;y+=2)for(let x=2;x<38;x+=2)if(tileOpen(m,x,y))destinations.push({x,y});
    for(const target of [...destinations,...Object.values(m.mobs)]){
      const seen=new Set();
      let p=m.spawn;
      while(p.x!==target.x||p.y!==target.y){
        const k=key(p.x,p.y),detail=id+' '+k+' -> '+key(target.x,target.y);
        assert.ok(!seen.has(k),'cycle at '+detail);
        seen.add(k);
        const q=nextStep(m,p,target.x,target.y);
        assert.ok(q,detail);
        assert.equal(Math.max(Math.abs(q.x-p.x),Math.abs(q.y-p.y)),1,detail);
        for(const [x,y] of [[p.x,q.y],[q.x,p.y],[q.x,q.y]])assert.equal(rulesData[id].open[key(x,y)],true,detail);
        p=q;
      }
      routes++;
    }
  }
  assert.ok(routes>=2809);
});
test('Every melee, bow and magic tile matches symmetric sight in the collision engine',()=>{
  let pairs=0,blocked=0;
  for(const [z,m] of Object.entries(maps)){
    const cells=new Set();
    for(const [id,mob] of Object.entries(m.mobs)){
      const tile=key(mob.x,mob.y);
      assert.equal(rulesData[z].open[tile],true);
      assert.ok(!cells.has(tile));cells.add(tile);
      for(let x=mob.x-6;x<=mob.x+6;x++)for(let y=mob.y-6;y<=mob.y+6;y++){
        const d=Math.hypot(x-mob.x,y-mob.y);
        const p={x,y},sight=tileOpen(m,x,y)&&hasSight(m,p,mob);
        if(tileOpen(m,x,y)){
          assert.equal(sight,hasSight(m,mob,p));
          if(!sight&&d<=5)blocked++;
        }
        const expected=!sight||d>range('elf')?undefined:d<=range('knight')?1:d<=range('wizard',true)?2:3;
        assert.equal(rulesData[z].mobs[id].reach[key(x,y)],expected);
        pairs++;
      }
    }
  }
  assert.ok(pairs>50000&&blocked>100);
});
test('Eleven dungeon floors preserve all spawn counts, individual delays and boss stats',async()=>{
  const {dungeons}=JSON.parse(await readFile(new URL('../../public/data/spawn_table.json',import.meta.url),'utf8'));
  let floors=0;
  for(const [i,prefix] of ['gludio_d','ant_d'].entries())for(const [j,f] of dungeons[i].floors.entries()){
    const z=prefix+(j+1),map=maps[z],def=catalog.MAPS[z];
    const regular=Object.values(map.mobs).filter(m=>!m.boss);
    assert.equal(regular.length,f.spawns.reduce((n,s)=>n+s.count,0));
    for(const sp of f.spawns){
      const tpl=def.mobs.find(m=>m.monsterId===sp.monster_id);
      assert.ok(tpl,sp.monster_id);
      const group=regular.filter(m=>m.name===tpl.name);
      assert.equal(group.length,sp.count);
      for(const m of group)assert.deepEqual([m.hp,m.xp,m.cooldown],[tpl.hp,tpl.exp,sp.respawn_sec*1000]);
    }
    assert.equal(!!map.mobs.boss,j===dungeons[i].floors.length-1);
    floors++;
  }
  assert.equal(floors,11);
  for(const [z,hp,xp,regen,lo,hi] of [['gludio_d7',20000,20260,100,4,6],['ant_d4',3500,3200,20,2,4]]){
    const b=maps[z].mobs.boss;
    assert.deepEqual([b.hp,b.xp,b.regen,b.cooldown,b.cooldown+b.spread],[hp,xp,regen,lo*3600000,hi*3600000]);
    const row={at:123456789,tick:123456000,hp:1};
    assert.equal(activeHp(b,row,row.at+5000),1+5*regen);
    assert.equal(activeHp(b,row,row.at+1000000),hp);
    row.hp=0;
    const t=respawn(b,row);
    assert.ok(t-row.at>=lo*3600000&&t-row.at<=hi*3600000);
    assert.equal(activeHp(b,row,t-1),0);
    assert.equal(activeHp(b,row,t),hp);
  }
});
