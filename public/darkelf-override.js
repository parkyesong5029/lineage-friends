/* Private, user-supplied sprite sheet loader. No asset is distributed by this code. */
(function(){
 'use strict';
 const KEY='lineage.private.darkelf1125.v1';let active=null;
 const patterns=[];for(let d=0;d<8;d++){for(const [group,n] of [['w',4],['a',8],['i',7]])for(let f=0;f<n;f++)patterns.push('darkelf_'+d+'_'+group+f);}
 async function loadText(text,persist){
  if(typeof text!=='string'||text.length>1500000)throw Error('변신 그래픽 파일 용량 초과');
  const p=JSON.parse(text);
  if(p.schema!==1||p.spriteId!==1125||!Number.isInteger(p.width)||!Number.isInteger(p.height)||p.width<1||p.height<1||p.width>2048||p.height>4096||typeof p.png!=='string'||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(p.png)||Object.keys(p.coords||{}).length!==patterns.length)throw Error('지원하지 않는 변신 그래픽 형식');
  for(const key of patterns){
   const r=p.coords[key];if(!Array.isArray(r)||r.length!==6||!r.every(Number.isInteger)||r[0]<0||r[1]<0||r[2]<=0||r[3]<=0||r[0]+r[2]>p.width||r[1]+r[3]>p.height||Math.abs(r[4])>256||Math.abs(r[5])>256)throw Error('잘못된 애니메이션 프레임');
  }
  const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('그래픽 파일 읽기 실패'));image.src=p.png;});
  if(image.naturalWidth!==p.width||image.naturalHeight!==p.height)throw Error('스프라이트 크기 불일치');
  active={image,coords:p.coords};
  if(persist)try{localStorage.setItem(KEY,text);}catch{window.dispatchEvent(new CustomEvent('darkelf-asset-notice',{detail:'그래픽은 적용되었지만 브라우저 저장 공간 부족으로 새로고침 후 다시 선택해야 합니다.'}));}
  window.dispatchEvent(new Event('darkelf-asset-loaded'));
  return true;
 }
 async function choose(){
  const input=document.createElement('input');input.type='file';input.accept='.json,application/json';
  input.onchange=async()=>{if(!input.files?.[0])return;try{if(input.files[0].size>1500000)throw Error('파일 용량 초과');await loadText(await input.files[0].text(),true);}catch(e){window.dispatchEvent(new CustomEvent('darkelf-asset-notice',{detail:e.message}));}};input.click();
 }
 const dirIndex=dir=>((Math.floor(Number.isFinite(dir)?dir:4)%8)+8)%8;
 const phaseIndex=(phase,n)=>Math.max(0,Math.min(n-1,Math.floor((Number.isFinite(phase)?phase:0)*n)));
 function drawFrame(ctx,image,r,x,y,scale,flash,centerWalk=false){
  if(!image||!r)return false;
  const [sx,sy,w,h,ax]=r;
  // The extracted walk origins also contain source-frame translation. The world already
  // moves the actor; align the crop to the feet instead of applying that translation twice.
  // Use the rounded destination height so the baseline is pixel-identical in every frame.
  const dw=Math.round(w*scale),dh=Math.round(h*scale);
  const dx=Math.round(x-(centerWalk||!Number.isFinite(ax)?w/2:ax)*scale),dy=Math.round(y)-dh;
  const paint=()=>ctx.drawImage(image,sx,sy,w,h,dx,dy,dw,dh);
  paint();
  if(flash){ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=.5;paint();ctx.restore();}
  return true;
 }
 function draw(ctx,dir,x,y,scale=1,mode='walk',phase=0,flash=false){
  if(!active)return false;const d=dirIndex(dir);
  const group=mode==='attack'?'a':mode==='idle'?'i':'w',n=group==='a'?8:group==='i'?7:4;
  return drawFrame(ctx,active.image,active.coords['darkelf_'+d+'_'+group+phaseIndex(phase,n)],x,y,scale,flash,group==='w');
 }
 // Both solo and online use the same animation path whether or not a private sheet
 // was imported. The bundled approximate graphic has two distinct gait frames and
 // four attack frames; never require exact equality of a floating-point walk phase.
 function drawMorph(ctx,atlas,coords,dir,x,y,scale=1,mode='idle',phase=0,flash=false){
  if(draw(ctx,dir,x,y,scale,mode,phase,flash))return true;
  if(!atlas||!coords)return false;
  const key='darkelf_'+dirIndex(dir);
  let r;
  if(mode==='attack')r=coords[key+'_a'+phaseIndex(phase,4)]||coords[key+'_a0'];
  else if(mode==='walk')r=coords[key+(phaseIndex(phase,4)%2?'_f1':'')];
  return drawFrame(ctx,atlas,r||coords[key],x,y,scale,flash,mode==='walk');
 }
 window.DarkElfAssets={choose,draw,drawMorph,loadText,ready:()=>!!active};
 try{const saved=localStorage.getItem(KEY);if(saved)loadText(saved,false).catch(()=>{});}catch{}
})();
