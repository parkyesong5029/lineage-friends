import test from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeLayout,layoutProfile,geometry,normalizedPosition,UI_GROUPS} from '../src/ui-layout.mjs';
import {readFileSync} from 'node:fs';
test('stored UI layout rejects malformed values and clamps dimensions',()=>{
  assert.deepEqual(sanitizeLayout({desktop:{pad:{x:-2,y:4,scale:99},actions:{x:'a',y:0,scale:1},unknown:{x:0,y:0,scale:1}}}),{desktop:{pad:{x:0,y:1,scale:1.8}}});
  assert.deepEqual(sanitizeLayout(null),{});
});
test('normalized position and scale remain inside the safe game area',()=>{
  for(const [width,height] of [[390,844],[844,390],[667,375],[1280,800],[540,280]]){
    const bounds={left:44,top:5,width:width-88,height:height-140};
    for(const dims of [{width:108,height:108},{width:320,height:110},{width:192,height:120}])
      for(const scale of [.65,1,1.8]){
        const box={...dims,left:60,top:10};
        for(const x of [0,.4,1])for(const y of [0,.6,1]){
          const g=geometry(box,bounds,{x,y,scale});
          assert.ok(g.left>=bounds.left&&g.top>=bounds.top);
          assert.ok(g.left+g.width<=bounds.left+bounds.width+1e-8);
          assert.ok(g.top+g.height<=bounds.top+bounds.height+1e-8);
          const p=normalizedPosition({...box,left:g.left,top:g.top},bounds,scale);
          const roundTrip=geometry(box,bounds,p);
          assert.ok(Math.abs(roundTrip.left-g.left)<1e-8);
          assert.ok(Math.abs(roundTrip.top-g.top)<1e-8);
        }
      }
  }
});
test('solo and multiplayer share the same editor and orientation layouts',()=>{
  assert.equal(layoutProfile(844,390),'landscape');assert.equal(layoutProfile(390,844),'portrait');assert.equal(layoutProfile(1280,800),'desktop');
  assert.deepEqual(UI_GROUPS,['top','pad','actions','status','chat','menu']);
  const build=readFileSync(new URL('../tools/build.mjs',import.meta.url),'utf8');
  const app=readFileSync(new URL('../src/app.mjs',import.meta.url),'utf8');
  assert.ok(build.includes("installUILayout({mode:'solo'})"));assert.ok(app.includes("installUILayout({mode:'multi'"));
  assert.ok(app.includes('uiLayout?.editing'));
  assert.ok(build.includes('joyBase.offsetWidth / r.width'));
});
