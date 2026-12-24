import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../src/index.html',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/app.mjs',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/style.css',import.meta.url),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
test('classic dock contains unique connected DOM controls',()=>{
  assert.equal(new Set(ids).size,ids.length);
  for(const [,id] of app.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),id);
  for(const [,id] of html.matchAll(/data-panel="([^"]+)"/g))assert.ok(ids.includes(id),id);
  for(const [,id] of html.matchAll(/data-action="([^"]+)"/g))assert.ok(ids.includes(id),id);
});
test('F5–F12 slots follow solo layout, unsupported actions remain disabled',()=>{
  const grid=html.split('<div class="quick-grid"')[1].split('<div class="menu-grid"')[0];
  assert.deepEqual([...grid.matchAll(/class="fk">(F\d+)/g)].map(m=>m[1]),['F5','F6','F7','F8','F9','F10','F11','F12']);
  for(const k of ['F6','F7','F8','F10'])assert.match(grid,new RegExp('disabled[^>]*aria-label="'+k+' 빈 슬롯"'));
  for(const k of ['F5','F9','F11','F12'])assert.ok(app.includes(k+':'));
  assert.match(css,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
});
test('touch and desktop use same game actions and landscape chat dock',()=>{
  assert.ok(html.includes('id="joystick"'));
  assert.ok(html.includes('id="touchActions"'));
  assert.match(app,/\$\(btn\.dataset\.action\)\.click\(\)/);
  assert.match(app,/if\(!world\?\.ready\|\|world\.deal\)return;/);
  assert.match(css,/#hud #chat\{position:static;display:flex/);
  assert.match(css,/#game:has\(#trade:not\(\[hidden\]\)\) #joystick\{visibility:hidden\}/);
  assert.ok(!html.includes('id="topRight"'));
  assert.equal(ids.filter(id=>id==='attack').length,1);
  assert.ok(html.includes('data-ui-settings'));
  assert.ok(html.includes('data-map-toggle'));
  assert.ok(html.includes('data-filter="scroll"'));
});
