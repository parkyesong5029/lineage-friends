import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Input} from '../src/input.mjs';
import {FriendsWorld} from '../src/world.mjs';
import {ATTACK_MS,HASTE_ATTACK_MS,BUFF_MS} from '../src/realm.mjs';

const makeWorld=()=>{
  const now=1000000;
  let time=now;
  const world={ready:true,generation:1,connectionId:1,time:()=>time,
    p:{pos:{x:1,y:1},wallet:{hp:100,at:0,hasteUntil:0}},
    map:{mobs:{m:{hp:3,regen:0,cooldown:5000,spread:0,x:2,y:1}}},
    mobs:{},emit(){},report(){},inRange:()=>true,deal:null};
  let count=0;
  world.strike=async(id)=>{count++;world.mobs[id]={hp:Math.max(0,3-count),at:time};};
  const input=new Input(world);let wake=0;
  input.wake=(ms=0)=>{wake=ms;};
  return {input,world,now,setTime:t=>{time=t;},count:()=>count,wake:()=>wake};
};
test('wallet writes use normal and active haste cadence, including a haste server timestamp sentinel',()=>{
  const {input,now}=makeWorld();
  for(const [wallet,expected] of [[{hasteUntil:0},ATTACK_MS],
    [{hasteUntil:now-1},HASTE_ATTACK_MS],
    [{hasteUntil:now-BUFF_MS},ATTACK_MS],
    [{op:'haste',hasteUntil:{'.sv':'timestamp'}},HASTE_ATTACK_MS]]){
    const start=performance.now();input.walletSubmitted(wallet);
    assert.ok(input.strikeAt>=start+expected&&input.strikeAt<=performance.now()+expected);
  }
});
test('the real send entry point does not overwrite haste with the normal 950ms interval',async()=>{
  const {input,now}=makeWorld();
  // Deliberately invalid local SDK handle: the cooldown is set before I/O.
  // No Firebase instance, credentials, emulator or production data is used.
  const mock={uid:'fixture',db:null,input,time:()=>now,emit(){}};
  const start=performance.now();
  await assert.rejects(FriendsWorld.prototype.send.call(mock,{'characters/fixture/wallet':{op:'strike',hasteUntil:now-1}}));
  assert.ok(input.strikeAt>=start+HASTE_ATTACK_MS&&input.strikeAt<start+ATTACK_MS);
});
test('repeat strikes stop at target death; legacy single attack still stops after one strike',async()=>{
  const {input,count}=makeWorld();
  input.start(2,1,{id:'m',magic:false,repeat:true});
  for(let n=0;n<3;n++){input.stepAt=0;input.strikeAt=0;input.advance();await input.settle();}
  assert.equal(count(),3);
  input.stepAt=0;input.strikeAt=0;input.advance();
  assert.equal(input.goal,null);
  const other=makeWorld();
  other.input.start(2,1,{id:'m',magic:false,repeat:false});
  other.input.advance();await other.input.settle();
  assert.equal(other.count(),1);assert.equal(other.input.goal,null);
});
test('on expiry the normal server cooldown still blocks a strike',()=>{
  const {input,world,now,setTime,count,wake}=makeWorld();
  world.p.wallet.hasteUntil=now-BUFF_MS+1;
  world.p.wallet.at=now-700;
  setTime(now+2);
  input.start(2,1,{id:'m',magic:false,repeat:true});
  input.advance();assert.equal(count(),0);assert.ok(wake()>200);
});
test('a rejected repeated attack stops without replay',async()=>{
  const {input,world}=makeWorld();
  world.strike=async()=>{throw Error('rejected');};
  input.start(2,1,{id:'m',magic:false,repeat:true});
  input.advance();await input.settle();assert.equal(input.goal,null);
});
