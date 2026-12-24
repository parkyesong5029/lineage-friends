// Supplied PC atlas and maps. All paths refer to the curated Hosting directory.
export const HALF=30,RISE=15;
export const iso=(x,y)=>[(x-y)*HALF,(x+y)*RISE];
export function ellipse(c,col,x,y,w,h){
  c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=col;c.fill();
}
export function line(c,col,w,x,y,u,v){
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=w;c.strokeStyle=col;c.stroke();
}
export const wep={knight:'knight_sword',elf:'elf_bow',wizard:'wizard_staff',prince:'prince_sword'};
export const icons={coins:'adena',ore:'whetstone',potions:'pot_red',orangePotions:'pot_orange',clearPotions:'pot_clear',
  mpPotions:'pot_blue',greenPotions:'pot_green',bravePotions:'pot_brave',passes:'scr_tel',bladeScroll:'scr_dai',
  armorScroll:'scr_zel',morphScroll:'scr_morph',blade:'wp_longsword',armor:'ar_arm_bronze',magic:'sp_ebolt',return:'scr_ret'};
const round=Math.round;
// Offset of the body in each crop, in atlas pixels. A long blade moves the
// centre of the bounding box several pixels away from the planted feet.
const stance={
  knight_sword:[[-14,-14,0,2,8,18,-1,-10],[-17,-13,1,4,16,13,1,-12]],
  prince_sword:[[-12,-10,-5,-2,16,9,-2,-1],[-8,0,-5,-1,19,7,2,10]],
  elf_bow:[[0,-1,-4,-1,-1,4,1,-1],[1,-2,-1,-1,1,-1,0,0]]
};
async function fetchImage(src){
  const im=new Image();im.src=src;await im.decode();return im;
}
export class Classic{
  constructor(assets=globalThis.L163_ASSETS,maps=globalThis.L163_MAPS,loader=fetchImage){
    this.assets=assets;this.maps=maps;this.load=loader;this.terrain=new Map();
  }
  async init(){
    const data=this.assets;
    [this.sprite,this.icons]=await Promise.all([this.load(data.sprites.url),this.load(data.icons.url)]);
    if(typeof document!=='undefined')this.skin('default');
  }
  skin(kind){
    const skin={elf:'hudElf',knight:'hudKnight'}[kind]||'hudClassic';
    const css=document.documentElement.style;
    css.setProperty('--stone','url("'+this.assets.ui.stone.url+'")');
    css.setProperty('--hud','url("'+this.assets.ui[skin].url+'")');
  }
  async map(id){
    const meta=this.maps[id];
    if(!meta)throw Error('지도 정보가 없습니다.');
    if(!this.terrain.has(id)){
      if(this.terrain.size>=3)this.terrain.delete(this.terrain.keys().next().value);
      this.terrain.set(id,this.load(meta.url).catch(e=>{this.terrain.delete(id);throw e;}));
    }
    return {image:await this.terrain.get(id),meta};
  }
  backdrop(c,terrain,x,y,scale){
    const {meta,image}=terrain;
    const factor=2*HALF/meta.tileW*scale;
    c.imageSmoothingEnabled=false;
    c.drawImage(image,round(x-meta.ox*factor),round(y-meta.oy*factor),round(meta.w*factor),round(meta.h*factor));
  }
  icon(canvas,id){
    const entry=this.assets.icons.coords[this.assets.icons.map[icons[id]||id]];
    if(!entry)return;
    const c=canvas.getContext('2d');
    c.clearRect(0,0,canvas.width,canvas.height);c.imageSmoothingEnabled=false;
    c.drawImage(this.icons,...entry,0,0,canvas.width,canvas.height);
  }
  draw(c,key,x,y,dir,scale,moving,phase,progress,hurt=false){
    const coords=this.assets.sprites.coords;
    const sub=(dir+1)%8,base=key+'_'+sub,attacking=progress!==null,mode=attacking?'attack':moving?'walk':'idle';
    ellipse(c,'rgba(0,0,0,.43)',round(x),round(y)+1,13*scale,6*scale);
    if(key==='darkelf'&&globalThis.DarkElfAssets?.drawMorph(c,this.sprite,coords,sub,x,y,scale,mode,
      attacking?progress:moving?phase:(performance.now()%1250)/1250,hurt))return;
    const frames=coords[base+'_a3']?4:3;
    const idx=attacking?'_a'+Math.min(frames-1,Math.floor(progress*frames)):moving&&Math.floor(phase*4)%2?'_f1':'';
    const rc=coords[base+idx]||(attacking&&coords[base+'_a0'])||coords[base]||coords[key]||coords[key+'_0']||coords[key+'_4'];
    if(!rc)return;
    const [sx,sy,sw,sh,ax]=rc,w=round(sw*scale),h=round(sh*scale);
    const dx=stance[key]?.[idx==='_f1'?1:0]?.[sub]||0;
    const offset=attacking&&Number.isFinite(ax)?round(ax*scale):round(w/2+dx*scale);
    const paint=()=>c.drawImage(this.sprite,sx,sy,sw,sh,round(x)-offset,round(y)-h,w,h);
    paint();
    if(hurt){c.save();c.globalCompositeOperation='lighter';c.globalAlpha=.47;paint();c.restore();}
  }
  hero(c,x,y,a,t,progress,scale){
    const morph=a.m>0&&t<a.m+300000;
    const key=morph?(a.k==='elf'?'darkelf':'deathknight'):wep[a.k];
    this.draw(c,key,x,y,a.d,scale*(morph?1.12:1.05),a.moving,a.phase??(t%460)/460,progress);
  }
  npc(c,x,y,a,scale){
    this.draw(c,'npc_'+(a.role==='heal'?'inn':a.role),x,y,4,scale,false,0,null);
  }
  mob(c,x,y,a,scale,t){
    const dt=t-a.row?.at;
    this.draw(c,a.spec.sprite,x,y,4,scale*(a.spec.boss?1.16:1),false,0,dt>180&&dt<560?(dt-180)/380:null,dt>=0&&dt<135);
  }
}
// Play only files in the provided local game library and only after a user gesture.
export class GameSound{
  constructor(){this.on=false;this.bgm=null;this.zone='ti_village';}
  toggle(){
    this.on=!this.on;
    if(this.on)this.setZone(this.zone);else this.bgm?.pause();
    return this.on;
  }
  setZone(zone){
    this.zone=zone;
    if(!this.on)return;
    const key=zone==='desert'||zone.startsWith('ant_')?'desert':/_d\d|tunnel/.test(zone)?'dungeon':/^(gludin|gludio_field)/.test(zone)?'gludio':'ti';
    if(this.key!==key){
      this.bgm?.pause();this.bgm=new Audio('/bgm/'+key+'.mp3');
      this.bgm.loop=true;this.bgm.volume=.2;this.key=key;
    }
    this.bgm.play().catch(()=>{});
  }
  effect(id){
    if(!this.on)return;
    const a=new Audio('/sfx/'+id+'.mp3');a.volume=.33;a.play().catch(()=>{});
  }
}
