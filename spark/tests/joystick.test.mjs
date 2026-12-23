import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../../public/classic-navigation.js';
import {joystickDirection,bindJoystick} from '../src/joystick.mjs';
import {Input} from '../src/input.mjs';
const vectors=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
const expected=[[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1]];
test('eight screen directions, center dead zone and invalid coordinates',()=>{
  for(let i=0;i<vectors.length;i++)assert.deepEqual(joystickDirection(vectors[i][0]*30,vectors[i][1]*30,30),expected[i]);
  assert.equal(joystickDirection(2,3,30),null);
  assert.equal(joystickDirection(NaN,30,30),null);
});
class Element extends EventTarget {
  constructor(){super();this.style={};this.classList={add(){},remove(){}};this.pointer=null;}
  getBoundingClientRect(){return {left:10,top:20,width:100,height:100};}
  setPointerCapture(id){this.pointer=id;}
  hasPointerCapture(id){return this.pointer===id;}
  releasePointerCapture(){this.pointer=null;}
  fire(type,id,x=60,y=70){const e=new Event(type,{cancelable:true});Object.assign(e,{pointerId:id,button:0,clientX:x,clientY:y});this.dispatchEvent(e);return e;}
}
test('only the owning finger steers; release, cancel and lost capture reset',()=>{
  const base=new Element(),knob=new Element(),changes=[];
  const controller=bindJoystick(base,knob,{start:()=>changes.push('start'),change:v=>changes.push(v),stop:()=>changes.push('stop')});
  assert.ok(base.fire('pointerdown',1,100,70).defaultPrevented);
  base.fire('pointerdown',2,20,70);base.fire('pointermove',2,20,70);base.fire('pointerup',2);
  assert.equal(controller.active,true);
  base.fire('pointermove',1,60,70);base.fire('pointermove',1,60,20);base.fire('pointercancel',1);
  assert.deepEqual(changes,['start',[1,-1],null,[-1,-1],'stop']);
  assert.equal(knob.style.transform,'translate(0px,0px)');
  base.fire('pointerdown',3,60,115);base.fire('lostpointercapture',3);
  assert.equal(controller.active,false);assert.equal(base.pointer,null);
  base.fire('pointerdown',4,100,70);controller.reset();assert.equal(controller.active,false);
});
function fixture(){
  const walls=Array.from({length:40},()=>Array(40).fill('0'));
  const pos={x:18,y:18};const moves=[];
  const world={ready:true,connectionId:0,generation:0,p:{pos,wallet:{hp:120}},map:{walls},emit(){},report(){},
    async move(tile){moves.push({...tile});Object.assign(pos,tile);}};
  return {world,input:new Input(world),moves,walls};
}
test('hold through legal tiles, turn and stop without queued future movement',async()=>{
  const {world,input,moves}=fixture();
  try{
    input.steer(1,0);input.advance();await input.settle();
    assert.equal(world.p.pos.x,19);
    input.stepAt=0;input.advance();await input.settle();
    assert.equal(world.p.pos.x,20);
    input.steer(0,1);input.stepAt=0;input.advance();await input.settle();
    assert.equal(world.p.pos.y,19);
    input.stop();input.stepAt=0;input.advance();
    assert.equal(moves.length,3);assert.equal(input.goal,null);
  }finally{input.stop();}
});
test('blocked diagonal does not detour or cross a corner; another direction works',async()=>{
  const {world,input,moves,walls}=fixture();walls[18][19]='1';
  try{
    input.steer(1,1);input.advance();await input.settle();assert.equal(moves.length,0);
    input.steer(0,1);input.advance();await input.settle();assert.equal(world.p.pos.y,19);
    input.stop();assert.equal(input.goal,null);
  }finally{input.stop();}
});
