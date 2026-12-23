import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
await import('../public/dungeon-rules.js');
const rules=globalThis.DungeonRules;
const monsters=JSON.parse(fs.readFileSync(new URL('../public/data/monsters.json',import.meta.url)));
const spawns=JSON.parse(fs.readFileSync(new URL('../public/data/spawn_table.json',import.meta.url)));
const data=rules.validate(monsters,spawns);
test('exact supplied spawn counts and bosses only on final floors',()=>{
 assert.deepEqual([...data.floors.values()].map(f=>rules.slots(f).length),[28,29,41,38,52,44,45,26,22,27,20]);
 for(const [mapId,f] of data.floors){
  const slots=rules.slots(f);assert.equal(new Set(slots.map(s=>s.key)).size,slots.length);
  assert.equal(!!f.boss_spawn,mapId==='gludio_d7'||mapId==='ant_d4');
 }
 assert.deepEqual([...data.floors.get('gludio_d1').spawns.map(x=>x.monster_id)],['skeleton','skeleton_archer','spartoi']);
 const dk=data.byId.get('death_knight');assert.deepEqual([dk.hp,dk.min_atk,dk.max_atk,dk.magic_min_atk,dk.magic_max_atk,dk.hp_regen_per_sec],[20000,450,650,600,900,100]);
});
test('each death has its own exact cooldown, no live duplicate',()=>{
 const f=data.floors.get('gludio_d1'), slot=rules.slots(f)[0], t=1000;
 const live=new Set(rules.slots(f).slice(1).map(x=>x.key));
 assert.equal(rules.dueSlots(f,{[slot.key]:t+30000},live,t+29999).length,0);
 assert.deepEqual(rules.dueSlots(f,{[slot.key]:t+30000},live,t+30000),[slot]);
 live.add(slot.key);assert.equal(rules.dueSlots(f,{},live,t+999999).length,0);
});
test('boss death 4–6 hours and no spawn until deadline or while alive',()=>{
 const b=data.floors.get('gludio_d7').boss_spawn,now=500;
 assert.equal(rules.bossDeath(b,now,()=>0),now+14400000);
 assert.equal(rules.bossDeath(b,now,()=>1),now+21600000);
 const deadline=rules.bossDeath(b,now,()=>.5);
 assert.equal(rules.bossDue(b,deadline,0,deadline-1),false);
 assert.equal(rules.bossDue(b,deadline,0,deadline),true);
 assert.equal(rules.bossDue(b,0,1,deadline+1),false);
 assert.equal(rules.bossDue(null,0,0,deadline),false);
});
test('reject duplicate and unknown monster references',()=>{
 const copy=structuredClone(spawns);copy.dungeons[0].floors[1].spawns[0].monster_id='unknown';
 assert.throws(()=>rules.validate(monsters,copy),/Invalid spawn/);
});

test('captain has separate 2–4 hour cooldown and exact monster stats',()=>{
 const c=data.byId.get('dark_knight_captain');assert.deepEqual([c.hp,c.min_atk,c.max_atk,c.mr,c.ac,c.hp_regen_per_sec,c.exp],[3500,55,80,40,-30,20,3200]);
 const r=data.floors.get('ant_d4').boss_spawn,n=1000;
 assert.equal(rules.bossDeath(r,n,()=>0),n+7200000);
 assert.equal(rules.bossDeath(r,n,()=>1),n+14400000);
 assert.equal(rules.bossDue(r,n+7200000,0,n+7199999),false);
 assert.equal(rules.bossDue(r,n+7200000,0,n+7200000),true);
 assert.equal(rules.bossDue(r,0,1,n),false);
});
test('migration preserves DK snapshot and deadline without applying old ant-queen deadline to captain',()=>{
 const old={dungeonBoss:{hp:10000,x:10,y:12,at:42},bossRespawnAt:{gludio_d7:123,ant_d4:456}};
 rules.migrateBossState(old);
 assert.equal(old.dungeonBosses.gludio_d7.hp,10000);
 assert.equal(old.dungeonBosses.gludio_d7.monsterId,'death_knight');
 assert.equal(old.bossRespawnAt.gludio_d7,123);
 assert.equal(old.bossRespawnAt.ant_d4,undefined);
 old.bossRespawnAt.ant_d4=999;
 rules.migrateBossState(old);
 assert.equal(old.bossRespawnAt.ant_d4,999);
});
