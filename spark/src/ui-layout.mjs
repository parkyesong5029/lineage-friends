// Shared, local-only layout preferences for both rendered clients.
export const UI_GROUPS=['top','pad','actions','status','chat','menu'];
export const STORAGE_KEY='lineage.ui.layout.v1';
const titles={top:'상단 정보',pad:'이동 패드',actions:'행동 버튼',status:'상태창',chat:'채팅창',menu:'단축키 · 메뉴'};
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const clone=o=>JSON.parse(JSON.stringify(o));
export function sanitizeLayout(input){
  const result={};
  if(!input||typeof input!=='object')return result;
  for(const profile of ['desktop','landscape','portrait']){
    const entries=input[profile];if(!entries||typeof entries!=='object')continue;
    const out={};
    for(const key of UI_GROUPS){
      const v=entries[key];
      if(!v||![v.x,v.y,v.scale].every(Number.isFinite))continue;
      out[key]={x:clamp(v.x,0,1),y:clamp(v.y,0,1),scale:clamp(v.scale,.65,1.8)};
    }
    if(Object.keys(out).length)result[profile]=out;
  }
  return result;
}
export function layoutProfile(width,height){
  return width>1100?'desktop':width>=height?'landscape':'portrait';
}
// Position is a fraction of the available travel, never a fixed screen pixel.
export function geometry(box,bounds,setting){
  const w=Math.max(1,box.width),h=Math.max(1,box.height);
  const bw=Math.max(1,bounds.width),bh=Math.max(1,bounds.height);
  const scale=Math.min(setting.scale,bw/w,bh/h);
  const width=w*scale,height=h*scale;
  return {left:bounds.left+clamp(setting.x,0,1)*Math.max(0,bw-width),
    top:bounds.top+clamp(setting.y,0,1)*Math.max(0,bh-height),width,height,scale};
}
export function normalizedPosition(box,bounds,scale=1){
  const fit=Math.min(scale,bounds.width/Math.max(1,box.width),bounds.height/Math.max(1,box.height));
  const dx=Math.max(0,bounds.width-box.width*fit),dy=Math.max(0,bounds.height-box.height*fit);
  return {x:dx?clamp((box.left-bounds.left)/dx,0,1):0,y:dy?clamp((box.top-bounds.top)/dy,0,1):0,scale};
}
const css=`
body.ui-layout-applied #hud-163,body.ui-layout-applied #hud{overflow:visible!important}
body.ui-layout-editing #touch-pad{display:flex!important}
body.ui-layout-editing #game #joystick{display:block!important;visibility:visible!important}
body.ui-layout-editing #game #touchActions{display:flex!important;visibility:visible!important}
body.ui-layout-editing #game #chat{display:flex!important}
[data-ui-custom]{transform-origin:top left!important}
#ui-layout-editor{color:#e6dcc4;background:#1f221e; border:2px solid #8a8e85;border-right-color:#464943;border-bottom-color:#363934;box-shadow:0 12px 40px #000d;max-width:min(96vw,570px);width:570px;max-height:94dvh;padding:0;overflow:auto;box-sizing:border-box;font:12px/1.4 "Malgun Gothic","Apple SD Gothic Neo",sans-serif;user-select:none}
#ui-layout-editor::backdrop{background:#050402b8}
#ui-layout-editor *{box-sizing:border-box}
#ui-layout-editor [hidden]{display:none!important}
#ui-layout-editor .ui-title{background:linear-gradient(#4b4f49,#2d302c);border-bottom:1px solid #757971;color:#f8e4a8;display:flex;justify-content:space-between;align-items:center;padding:5px 9px;font-weight:bold}
#ui-layout-editor .ui-body{padding:9px;display:grid;gap:7px}
#ui-layout-editor button{font: bold 12px/1.3 "Malgun Gothic",sans-serif;cursor:pointer;color:#efe2c4;background:linear-gradient(#3f3325,#251e16);border:1px solid #6f593d;border-radius:2px;padding:5px 8px;min-height:30px}
#ui-layout-editor button[aria-pressed=true],#ui-layout-editor .ui-save{background:linear-gradient(#965f17,#5c3708);border-color:#dfa74a;color:#fff7e0}
#ui-layout-editor .ui-choices{display:flex;gap:4px;flex-wrap:wrap}
#ui-layout-editor .ui-stage{position:relative;overflow:hidden;background:radial-gradient(ellipse at center,#343b2a,#131711 80%);border:1px solid #a08a63;min-height:85px;height:clamp(85px,34dvh,240px);touch-action:none}
#ui-layout-editor .ui-rect{position:absolute;display:flex;align-items:center;justify-content:center;background:#3f3224b0;border:1px solid #b39b72;padding:0;font-size:10px;min-height:0;overflow:hidden;touch-action:none;white-space:nowrap;color:#ffebb9;text-shadow:1px 1px #000}
#ui-layout-editor .ui-rect[aria-pressed=true]{border:2px solid #ffbf54;background:#925d1499;z-index:4}
#ui-layout-editor .ui-scale{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#ui-layout-editor .ui-scale input{flex:1 1 120px;min-width:65px;width:auto;min-height:27px;accent-color:#e4ad57}
#ui-layout-editor .ui-footer{display:flex;gap:4px;justify-content:flex-end;flex-wrap:wrap}
#ui-layout-editor .ui-hint{color:#bcad8f;font-size:11px;margin:0}
#ui-layout-editor .ui-size{color:#ffda9a;font:bold 11px monospace}
#ui-layout-editor .ui-nudge{display:flex;gap:4px}
#ui-layout-editor .ui-nudge button{padding:4px 9px}
@media(max-height:520px){#ui-layout-editor .ui-body{padding:5px;gap:4px}#ui-layout-editor button{min-height:25px;padding:3px 6px}#ui-layout-editor .ui-hint{font-size:10px}#ui-layout-editor .ui-stage{height:clamp(70px,30dvh,180px)}}
`;
export function installUILayout({mode,beforeOpen=()=>true,afterChange=()=>{}}){
  const selectors=mode==='solo'?{top:'#top-left-bar',pad:'#joy-base',actions:'#touch-pad > div:last-child',status:'#hud-163 > div:first-child',chat:'#hud-center-chat',menu:'#hud-163 > div:last-child'}:
    {top:'.top-left',pad:'#joystick',actions:'#touchActions',status:'#hud > .stats',chat:'#chat',menu:'#hud > .controls'};
  const nodes=Object.fromEntries(UI_GROUPS.map(k=>[k,document.querySelector(selectors[k])]));
  if(UI_GROUPS.some(k=>!nodes[k]))throw Error('UI layout target is missing');
  const $=s=>document.querySelector(s);
  const style=document.createElement('style');style.textContent=css;document.head.append(style);
  const probe=document.createElement('div');probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';document.body.append(probe);
  let saved={};try{saved=sanitizeLayout(JSON.parse(localStorage.getItem(STORAGE_KEY)||'{}'));}catch{}
  let draft=null,selected='pad',editingProfile='',measured={},raf=0,drag=null;
  const profile=()=>layoutProfile(innerWidth,innerHeight);
  const dialog=document.createElement('dialog');dialog.id='ui-layout-editor';dialog.setAttribute('aria-labelledby','ui-layout-title');
  dialog.innerHTML='<div class="ui-title"><span id="ui-layout-title">개인 UI 세팅</span><button type="button" data-ui-cancel aria-label="닫기">✕</button></div><div class="ui-body"><p class="ui-hint">화면 배치에서 원하는 영역을 직접 끌어 옮기거나 크기를 조절하세요. 화면 방향별로 이 기기에 저장됩니다.</p><div class="ui-choices"></div><div class="ui-stage" aria-label="UI 배치 미리보기"></div><div class="ui-scale"><label for="ui-scale-input">크기</label><input type="range" id="ui-scale-input" min="65" max="180" step="5" value="100"><output class="ui-size">100%</output><div class="ui-nudge"><button type="button" data-nudge="-1,0" aria-label="왼쪽">←</button><button type="button" data-nudge="0,-1" aria-label="위">↑</button><button type="button" data-nudge="0,1" aria-label="아래">↓</button><button type="button" data-nudge="1,0" aria-label="오른쪽">→</button></div></div><div class="ui-footer"><button type="button" data-reset-one>선택 초기화</button><button type="button" data-reset-all>현재 배치 초기화</button><button type="button" data-ui-cancel>취소</button><button type="button" class="ui-save" data-ui-save>저장 및 적용</button></div></div>';
  document.body.append(dialog);
  const stage=dialog.querySelector('.ui-stage'),choices=dialog.querySelector('.ui-choices'),slider=dialog.querySelector('input'),size=dialog.querySelector('output');
  const blocks={},pickers={};
  function bounds(k){
    const p=getComputedStyle(probe),left=Math.max(5,parseFloat(p.paddingLeft)||0),right=Math.max(5,parseFloat(p.paddingRight)||0),top=Math.max(5,parseFloat(p.paddingTop)||0),bottom=Math.max(5,parseFloat(p.paddingBottom)||0);
    const gameBottom=mode==='multi'&&$('#game')?.getBoundingClientRect().height?$('#game').getBoundingClientRect().bottom:innerHeight;
    const dock=($(mode==='solo'?'#hud-163':'#hud')).getBoundingClientRect();
    const arena=['top','pad','actions'].includes(k);
    return {left,top,width:Math.max(1,innerWidth-left-right),height:Math.max(1,(arena&&dock.top>top?dock.top:Math.min(innerHeight,gameBottom)-bottom)-top)};
  }
  function active(){return draft?draft: saved[profile()]||{};}
  function measure(){
    // Start from the untouched responsive layout on every size/orientation change.
    for(const node of Object.values(nodes)){node.style.removeProperty('transform');node.removeAttribute('data-ui-custom');}
    measured={};
    for(const k of UI_GROUPS){
      const node=nodes[k],r=node.getBoundingClientRect();
      if(!r.width||!r.height)continue;
      measured[k]={box:{left:r.left,top:r.top,width:r.width,height:r.height},bounds:bounds(k)};
    }
    const current=active();
    document.body.classList.toggle('ui-layout-applied',Object.keys(current).length>0||!!draft);
    for(const [k,v] of Object.entries(current)){
      const m=measured[k];if(!m)continue;
      const g=geometry(m.box,m.bounds,v),node=nodes[k];
      node.dataset.uiCustom=k;
      node.style.transform='translate('+(g.left-m.box.left)+'px,'+(g.top-m.box.top)+'px) scale('+g.scale+')';
    }
    afterChange();
    if(draft)renderStage();
  }
  function schedule(){
    if(raf)return;
    raf=requestAnimationFrame(()=>{raf=0;if(draft&&profile()!==editingProfile){close(false);return;}measure();});
  }
  function currentSetting(k){
    return draft[k]|| (measured[k]?normalizedPosition(measured[k].box,measured[k].bounds):{x:.5,y:.5,scale:1});
  }
  function renderStage(){
    const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
    for(const k of UI_GROUPS){
      const m=measured[k],block=blocks[k],picker=pickers[k];
      block.hidden=!m;picker.disabled=!m;
      block.setAttribute('aria-pressed',String(selected===k));picker.setAttribute('aria-pressed',String(selected===k));
      if(!m)continue;
      const g=draft[k]?geometry(m.box,m.bounds,draft[k]):{...m.box};
      Object.assign(block.style,{left:g.left/w*100+'%',top:g.top/h*100+'%',width:g.width/w*100+'%',height:g.height/h*100+'%'});
    }
    const v=currentSetting(selected);slider.value=Math.round(v.scale*100);size.textContent=Math.round(v.scale*100)+'%';
  }
  function select(k){selected=k;if(draft)renderStage();}
  for(const k of UI_GROUPS){
    const picker=document.createElement('button');picker.type='button';picker.textContent=titles[k];picker.addEventListener('click',()=>select(k));choices.append(picker);pickers[k]=picker;
    const block=document.createElement('button');block.type='button';block.className='ui-rect';block.textContent=titles[k];block.setAttribute('aria-label',titles[k]+' 이동');stage.append(block);blocks[k]=block;
    block.addEventListener('click',()=>select(k));
    block.addEventListener('pointerdown',e=>{
      if(e.button!==0||!draft||!measured[k]||drag)return;
      e.preventDefault();select(k);const {box,bounds:b}=measured[k],v={...currentSetting(k)},g=draft[k]?geometry(box,b,v):box;
      drag={id:e.pointerId,k,startX:e.clientX,startY:e.clientY,left:g.left,top:g.top,scale:v.scale};
      block.setPointerCapture(e.pointerId);
    });
    block.addEventListener('pointermove',e=>{
      if(!drag||drag.id!==e.pointerId||!draft)return;
      const {box,bounds:b}=measured[k],r=stage.getBoundingClientRect();
      if(!r.width||!r.height)return;
      draft[k]=normalizedPosition({...box,left:drag.left+(e.clientX-drag.startX)*innerWidth/r.width,top:drag.top+(e.clientY-drag.startY)*innerHeight/r.height},b,drag.scale);
      schedule();
    });
    const finish=e=>{if(drag?.id===e.pointerId)drag=null;};
    for(const type of ['pointerup','pointercancel','lostpointercapture'])block.addEventListener(type,finish);
  }
  slider.addEventListener('input',()=>{if(!draft||!measured[selected])return;draft[selected]={...currentSetting(selected),scale:Number(slider.value)/100};schedule();});
  for(const btn of dialog.querySelectorAll('[data-nudge]'))btn.addEventListener('click',()=>{
    if(!draft||!measured[selected])return;const [x,y]=btn.dataset.nudge.split(',').map(Number),v=currentSetting(selected);
    draft[selected]={...v,x:clamp(v.x+x*.025,0,1),y:clamp(v.y+y*.025,0,1)};schedule();
  });
  dialog.querySelector('[data-reset-one]').onclick=()=>{if(draft){delete draft[selected];schedule();}};
  dialog.querySelector('[data-reset-all]').onclick=()=>{if(draft){draft={};schedule();}};
  function close(commit){
    if(!draft)return;
    if(commit){
      saved=sanitizeLayout({...saved,[editingProfile]:draft});
      try{localStorage.setItem(STORAGE_KEY,JSON.stringify(saved));}catch{alert('이 브라우저에서 UI 설정을 저장할 수 없습니다. 현재 화면에는 적용됩니다.');}
    }
    draft=null;drag=null;document.body.classList.remove('ui-layout-editing');
    if(dialog.open)dialog.close();schedule();
  }
  dialog.querySelector('[data-ui-save]').onclick=()=>close(true);
  for(const btn of dialog.querySelectorAll('[data-ui-cancel]'))btn.onclick=()=>close(false);
  dialog.addEventListener('cancel',e=>{e.preventDefault();close(false);});
  dialog.addEventListener('close',()=>{if(draft)close(false);});
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  function open(){
    if(dialog.open||beforeOpen()===false)return;
    document.dispatchEvent(new Event('lineage-ui-edit'));
    editingProfile=profile();draft=clone(saved[editingProfile]||{});selected='pad';
    document.body.classList.add('ui-layout-editing');dialog.showModal();measure();select(selected);
  }
  for(const btn of document.querySelectorAll('[data-ui-settings]'))btn.addEventListener('click',open);
  window.addEventListener('resize',schedule);
  window.addEventListener('orientationchange',schedule);
  window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY&&!draft){try{saved=sanitizeLayout(JSON.parse(e.newValue||'{}'));}catch{saved={};}schedule();}});
  new ResizeObserver(schedule).observe(document.body);
  const observer=new ResizeObserver(schedule);for(const node of Object.values(nodes))observer.observe(node);
  schedule();
  return {open,cancel:()=>close(false),refresh:schedule,get editing(){return !!draft;}};
}

export function bindPanelDrag(panel,container){
  const head=panel.querySelector('.titlebar');if(!head)return;
  let drag=null,moved=false;
  const clampPanel=(x,y)=>{
    const b=container.getBoundingClientRect(),r=panel.getBoundingClientRect();
    panel.style.left=clamp(x,0,Math.max(0,b.width-r.width))+'px';
    panel.style.top=clamp(y,0,Math.max(0,b.height-r.height))+'px';
    panel.style.right='auto';panel.style.transform='none';
  };
  head.addEventListener('pointerdown',e=>{
    if(e.button!==0||drag||e.target.closest('button'))return;
    const r=panel.getBoundingClientRect(),b=container.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX-r.left+b.left,y:e.clientY-r.top+b.top};
    head.setPointerCapture(e.pointerId);e.preventDefault();
  });
  head.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    moved=true;clampPanel(e.clientX-drag.x,e.clientY-drag.y);
  });
  const finish=e=>{if(drag?.id===e.pointerId)drag=null;};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])head.addEventListener(type,finish);
  const resizeObserver=new ResizeObserver(()=>{
    if(!moved||panel.hidden)return;
    const b=container.getBoundingClientRect(),r=panel.getBoundingClientRect();
    clampPanel(r.left-b.left,r.top-b.top);
  });resizeObserver.observe(container);resizeObserver.observe(panel);
}
