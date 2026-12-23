const test = require('node:test');
const assert = require('node:assert/strict');
require('../public/classic-navigation.js');
const route=globalThis.ClassicNavigation.route;
test('route crosses maze only at the gap',()=>{
 const blocked=(x,y)=>Math.floor(x)===3&&Math.floor(y)!==5;
 const p=route({x:1.5,y:1.5,tx:6.5,ty:1.5,size:8,blocked});
 const segs=[[1.5,1.5],...p];
 assert.ok(p.length>1);
 for(let i=1;i<segs.length;i++)assert.ok(globalThis.ClassicNavigation.clearSegment(blocked,...segs[i-1],...segs[i]));
 assert.ok(segs.slice(1).some(([x,y],i)=>{const [sx,sy]=segs[i];return sx<3.5&&x>=3.5&&Math.floor(sy+(y-sy)*(3.5-sx)/(x-sx))===5;}));
 assert.ok(p.every(([x,y])=>!blocked(x,y)));assert.deepEqual(p.at(-1),[6.5,1.5]);
});
test('cannot cut diagonal through two blocking corners',()=>{
 const blocked=(x,y)=>{const a=Math.floor(x),b=Math.floor(y);return (a===1&&b===0)||(a===0&&b===1)};
 assert.deepEqual(route({x:.5,y:.5,tx:1.5,ty:1.5,size:2,blocked}),[]);
});
test('blocked or out of bounds destination rejected',()=>{
 const blocked=(x,y)=>Math.floor(x)===2;
 assert.deepEqual(route({x:.5,y:.5,tx:2.5,ty:1.5,size:4,blocked}),[]);
 assert.deepEqual(route({x:.5,y:.5,tx:4.5,ty:1.5,size:4,blocked}),[]);
});

test('swept body cannot tunnel through a wall or overlap it even at high speed',()=>{
 const n=globalThis.ClassicNavigation,blocked=(x,y)=>Math.floor(x)===3;
 const [x,y]=n.sweep(blocked,1.5,2.5,5.5,2.5);
 assert.ok(x<=2.7&&x>2.69);assert.equal(y,2.5);
 assert.ok(n.clearPoint(blocked,x,y));assert.ok(!n.clearPoint(blocked,2.85,2.5));
 assert.ok(!n.sight(blocked,2.5,2.5,4.5,2.5));assert.ok(!n.sight(blocked,4.5,2.5,2.5,2.5));
 assert.ok(n.sight(blocked,1.5,1.5,2.5,2.5));
});
test('corner-grazing and point-blank line of sight are symmetric and fail closed',()=>{
 const n=globalThis.ClassicNavigation,b=(x,y)=>Math.floor(x)===1&&Math.floor(y)===1;
 assert.ok(!n.sight(b,.5,1.5,1.5,.5));
 assert.ok(!n.sight(b,1.5,.5,.5,1.5));
 assert.ok(!n.sight(b,.98,1.5,1.02,1.5));
 assert.ok(!n.clearSegment(b,.5,1.5,1.5,.5));
});
test('narrow passage remains usable, spawn relocation does not carve obstacles',()=>{
 const n=globalThis.ClassicNavigation,b=(x,y)=>x<0||x>=7||y<0||y>=7||(Math.floor(x)===3&&Math.floor(y)!==3);
 const region=n.region({size:7,blocked:b});
 assert.ok(region.contains(2.5,3.5)&&region.contains(4.5,3.5));
 const spawn=region.nearest(3.5,2.5);assert.ok(region.contains(...spawn));assert.ok(b(3.5,2.5));
 const p=n.route({x:2.5,y:3.5,tx:4.5,ty:3.5,size:7,blocked:b});assert.deepEqual(p,[[4.5,3.5]]);
});
