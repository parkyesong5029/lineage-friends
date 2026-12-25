import {OnlineWorld,MemoryStore,catalog,regionFor} from '../../server/world.mjs';
import {SIZE,ENTRY,HOME,hash,key,tileOpen,hasSight,prices,range,atEntry,atVault} from '../src/realm.mjs';

// Consume the same catalog, connected walkable regions, art keys and spawn
// definitions as the supplied server, with integer cells centered on x+.5/y+.5.
export async function content(){
  const world=await new OnlineWorld(new MemoryStore()).start(),maps={},rulesData={};
  const costs={potions:'pot_red',orangePotions:'pot_orange',clearPotions:'pot_clear',mpPotions:'pot_blue',greenPotions:'pot_green',bravePotions:'pot_brave',passes:'scr_ret',bladeScroll:'scr_dai',armorScroll:'scr_zel',morphScroll:'scr_morph'};
  for(const [key,id] of Object.entries(costs))if(prices[key]!==catalog.ITEMS[id].price)throw Error('Recheck price for '+id);
  for(const [id,def] of Object.entries(catalog.MAPS)){
    const region=regionFor(id);
    const walls=Array.from({length:SIZE},(_,y)=>Array.from({length:SIZE},(_,x)=>region.contains(x+.5,y+.5)?'0':'1').join(''));
    const [ex,ey]=def.spawn.map(Math.floor);
    const spawn={x:ex,y:ey};
    const map=maps[id]={name:def.name,safe:!!def.safe,walls,spawn,mobs:{},
      art:({ant_d3:'ant_d1',ant_d4:'ant_d2'})[id]||id,
      npcs:(def.npcs||[]).map(({name,role,x,y})=>({name,role,x:x-.5,y:y-.5}))};
    if(!tileOpen(map,ex,ey)||(id===HOME&&(ex!==ENTRY.x||ey!==ENTRY.y)))throw Error('Unexpected arrival '+id);
    const data=rulesData[id]={safe:map.safe,spawn,open:{},mobs:{},shop:{},vault:{}};
    const cells=[];
    for(let y=2;y<SIZE-2;y++)for(let x=2;x<SIZE-2;x++)if(tileOpen(map,x,y)){
      data.open[key(x,y)]=true;
      if(atEntry(map,x,y))data.shop[key(x,y)]=true;
      if(atVault(map,x,y))data.vault[key(x,y)]=true;
      if(Math.hypot(x-ex,y-ey)>3.5&&map.npcs.every(n=>Math.hypot(x-n.x,y-n.y)>2.5))cells.push({x,y});
    }
    // A seeded shuffle keeps all devices on the same placements after a restart.
    let r=hash('world-v1:'+id);
    for(let i=cells.length-1;i>0;i--){
      r=(Math.imul(r,1664525)+1013904223)>>>0;
      const n=r%(i+1);[cells[i],cells[n]]=[cells[n],cells[i]];
    }
    const slots=world.slots(id);
    if(def.boss)slots.push({key:'boss',tpl:def.boss});
    for(const [i,s] of slots.entries()){
      const mob=s.tpl,boss=s.key==='boss',rule=boss&&world.bossRule(id),code=boss?'boss':'m'+i;
      const {x,y}=cells[i];
      const [lo,hi]=mob.adena||[1,10];
      const record={x,y,hp:mob.hp,xp:mob.exp||1,passive:!!mob.passive,regen:mob.hp_regen_per_sec||0,attack:mob.passive?0:mob.min_atk||mob.atk||1,
        gold:mob.passive?0:Math.floor((lo+hi)/2),cooldown:1000*(rule?rule.respawn_min_sec:s.respawn_sec),
        spread:rule?1000*(rule.respawn_max_sec-rule.respawn_min_sec):0};
      map.mobs[code]={...record,boss,name:mob.name,sprite:catalog.MOB_SPR_KEY[mob.name]||'skeleton'};
      if(rule?.broadcast_message)map.mobs[code].announcement=rule.broadcast_message;
      const reach={};
      for(let ax=x-5;ax<=x+5;ax++)for(let ay=y-5;ay<=y+5;ay++){
        const dist=Math.hypot(ax-x,ay-y);
        if(tileOpen(map,ax,ay)&&dist<=range('elf')&&hasSight(map,{x:ax,y:ay},{x,y}))reach[key(ax,ay)]=dist<=1.9?1:dist<=5?2:3;
      }
      data.mobs[code]={...record,reach};
    }
  }
  return {maps,rulesData};
}
