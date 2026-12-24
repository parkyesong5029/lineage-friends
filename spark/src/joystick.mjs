// Eight screen directions mapped onto the existing isometric tile grid.
const headings=[ [1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1] ];
export function joystickDirection(dx,dy,radius){
  if(!Number.isFinite(dx)||!Number.isFinite(dy)||!(radius>0)||Math.hypot(dx,dy)<radius*.24)return null;
  return headings[(Math.round(Math.atan2(dy,dx)/(Math.PI/4))+8)%8];
}
export function bindJoystick(base,knob,{start,change,stop}){
  let owner=null,heading=null;
  function reset(){
    if(owner===null)return;
    const id=owner;owner=null;heading=null;
    knob.style.transform='translate(0px,0px)';
    base.classList.remove('steering');
    if(base.hasPointerCapture?.(id))base.releasePointerCapture(id);
    stop();
  }
  function aim(e){
    const r=base.getBoundingClientRect(),radius=r.width*.32;
    const dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
    const scale=Math.min(1,radius/Math.max(1,Math.hypot(dx,dy)));
    const localScale=base.offsetWidth>0&&r.width>0?base.offsetWidth/r.width:1;
    knob.style.transform='translate('+dx*scale*localScale+'px,'+dy*scale*localScale+'px)';
    const next=joystickDirection(dx,dy,radius);
    if(next!==heading){heading=next;change(next);}
  }
  base.addEventListener('pointerdown',e=>{
    e.preventDefault();e.stopPropagation();
    if(owner!==null||e.button!==0)return;
    owner=e.pointerId;base.setPointerCapture(owner);
    base.classList.add('steering');start();aim(e);
  });
  base.addEventListener('pointermove',e=>{
    if(e.pointerId!==owner)return;
    e.preventDefault();e.stopPropagation();aim(e);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])base.addEventListener(type,e=>{
    if(e.pointerId!==owner)return;
    e.preventDefault();e.stopPropagation();reset();
  });
  base.addEventListener('contextmenu',e=>e.preventDefault());
  return {reset,get active(){return owner!==null;}};
}
