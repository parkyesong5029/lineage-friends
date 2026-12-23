/* Data-driven Gludio and Sa dungeon rules; shared by Node validation and browser simulation. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.DungeonRules=api;
})(globalThis,function(){
  'use strict';
  function validate(monsters,spawns){
    const byId=new Map();
    const integer=(v,min=0)=>Number.isSafeInteger(v)&&v>=min;
    for(const m of monsters.monsters||[]){
      if(!m.id||byId.has(m.id)||!m.name||!integer(m.hp,1)||!integer(m.level,1)||!integer(m.exp)||!integer(m.min_atk)||!integer(m.max_atk,m.min_atk)||!Number.isInteger(m.ac)||!integer(m.mr)||!Array.isArray(m.drops)||!m.drops.every(x=>typeof x==='string'))throw Error('Invalid monster: '+m.id);
      byId.set(m.id,m);
    }
    const definitions={
      gludio_dungeon:{prefix:'gludio_d',count:7,boss:{id:'death_knight',min:14400,max:21600}},
      sa_dungeon:{prefix:'ant_d',count:4,boss:{id:'dark_knight_captain',min:7200,max:14400}}
    };
    if(!Array.isArray(spawns.dungeons)||spawns.dungeons.length!==2)throw Error('Expected both dungeon tables');
    const floors=new Map(), seenDungeons=new Set();
    for(const d of spawns.dungeons){
      const def=definitions[d.dungeon_id];
      if(!def||seenDungeons.has(d.dungeon_id)||!Array.isArray(d.floors)||d.floors.length!==def.count)throw Error('Invalid dungeon '+d.dungeon_id);
      seenDungeons.add(d.dungeon_id);
      const seenFloors=new Set();
      for(const f of d.floors){
        if(!integer(f.floor,1)||f.floor>def.count||seenFloors.has(f.floor)||!Array.isArray(f.spawns))throw Error('Invalid floor '+d.dungeon_id+':'+f.floor);
        const seen=new Set();
        for(const spawn of f.spawns){
          if(!byId.has(spawn.monster_id)||byId.get(spawn.monster_id).is_boss||seen.has(spawn.monster_id)||!integer(spawn.count,1)||!integer(spawn.respawn_sec,1))throw Error('Invalid spawn '+spawn.monster_id);
          seen.add(spawn.monster_id);
        }
        if(f.floor===def.count){
          const boss=f.boss_spawn;
          if(!boss||boss.monster_id!==def.boss.id||!byId.get(boss.monster_id)?.is_boss||boss.max_alive!==1||boss.respawn_min_sec!==def.boss.min||boss.respawn_max_sec!==def.boss.max||!boss.broadcast_message)throw Error('Invalid boss rule '+d.dungeon_id);
        }else if(f.boss_spawn)throw Error('Unexpected boss on '+d.dungeon_id+':'+f.floor);
        seenFloors.add(f.floor);
        floors.set(def.prefix+f.floor,f);
      }
    }
    return {byId,floors};
  }
  // Old single-boss saves had an unkeyed Death Knight snapshot; the ant queen
  // cooldown is incompatible with the newly introduced captain.
  function migrateBossState(state){
    if(!state.bossRespawnAt||typeof state.bossRespawnAt!=='object'||Array.isArray(state.bossRespawnAt))state.bossRespawnAt={};
    if(!state.dungeonBosses||typeof state.dungeonBosses!=='object'||Array.isArray(state.dungeonBosses))state.dungeonBosses={};
    if(state.dungeonBossSchema!==2){
      if(!state.dungeonBosses.gludio_d7&&Number.isFinite(state.dungeonBoss?.hp)&&state.dungeonBoss.hp>0)
        state.dungeonBosses.gludio_d7={...state.dungeonBoss,monsterId:'death_knight'};
      // This timestamp related to the old queen, not the new captain.
      delete state.bossRespawnAt.ant_d4;
      delete state.dungeonBoss;
      state.dungeonBossSchema=2;
    }
    return state;
  }
  function slots(floor){
    return floor.spawns.flatMap(s=>Array.from({length:s.count},(_,i)=>({key:s.monster_id+':'+i,monster_id:s.monster_id,respawn_sec:s.respawn_sec})));
  }
  function dueSlots(floor,dead={},live=new Set(),now=Date.now()){
    return slots(floor).filter(s=>!live.has(s.key)&&!(Number(dead[s.key])>now));
  }
  function bossDue(rule,deadline,alive,now=Date.now()){
    return !!rule&&alive<rule.max_alive&&!(Number(deadline)>now);
  }
  function bossDeath(rule,now=Date.now(),random=Math.random){
    return now+(rule.respawn_min_sec+Math.floor(Math.min(0.999999999,Math.max(0,random()))*(rule.respawn_max_sec-rule.respawn_min_sec+1)))*1000;
  }
  function attack(min,max,random=Math.random){return min+Math.floor(Math.min(0.999999999,Math.max(0,random()))*(max-min+1));}
  return {validate,migrateBossState,slots,dueSlots,bossDue,bossDeath,attack};
});
