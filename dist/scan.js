// Conventional top neighbours when manually locking a face rotation.
const order="FRBLUD", above={F:"U",R:"U",B:"U",L:"U",U:"B",D:"F"};
let scan=null,stream=null,request=0;
function hsv([r,g,b]){
 let hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
 let h=d?(hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d)*60:0;
 return [mod(h,360),d/(hi||1),hi/255]
}
function colorDiff(a,b){
 let [h,s,v]=hsv(a),[k,t,w]=hsv(b);
 let angle=Math.min(Math.abs(h-k),360-Math.abs(h-k));
 return (angle/36)**2*Math.min(s,t)+((s-t)*1.95)**2+.28*(v-w)**2
}
function guess(rgb,refs){
 const [h,s,v]=hsv(rgb);
 if(s<.23)return 'U';
 if(refs&&[...FACES].every(f=>refs[f]&&refs[f][4])){
   let winner=FACES[0],score=Infinity;
   for(let f of FACES){
     const d=colorDiff(rgb,refs[f][4]);if(d<score){winner=f;score=d}
   }
   return winner
 }
 return h<12||h>330?'L':h<40?'R':h<80?'D':h<170?'B':'F'
}
function readFrame(source,crop){
 const cvs=document.createElement('canvas');cvs.width=cvs.height=450;
 const ctx=cvs.getContext('2d',{willReadFrequently:true});
 let w=source.videoWidth||source.naturalWidth,h=source.videoHeight||source.naturalHeight,k=Math.min(w,h)*.84/(crop?.zoom||1);
 ctx.drawImage(source,(w-k)/2-(crop?.x||0)*k/.84,(h-k)/2-(crop?.y||0)*k/.84,k,k,0,0,450,450);
 const data=ctx.getImageData(0,0,450,450).data,t=[150,0,225,0,150,225,0,0];
 return range(0,9).map(i=>CubeSight.sample(data,450,t,i%3-1,Math.floor(i/3)-1,i===4).rgb)
}
const swatch=f=>'<i class="dot" style="background:'+PAL[f]+'"></i>';
const miniFace=face=>'<span class="tiny">'+face.map(f=>'<i style="background:'+PAL[f]+'"></i>').join('')+'</span>';
const photoBtn=()=>button(icon('Image')+'Use a photo','scanphoto','photo-open full');
function choosePhoto(){
 const input=document.createElement('input');
 input.type='file';input.accept='image/*';
 input.onchange=()=>{
  const file=input.files?.[0];if(!file)return;
  const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{
   URL.revokeObjectURL(url);
   if(!dialog.open||!scan||modalPage!=='scan')return;
   stopCamera();scan.photo=img;scan.crop={x:0,y:0,zoom:1};photoPage()
  };
  img.onerror=()=>{URL.revokeObjectURL(url);if(dialog.open&&modalPage==='scan')scanStart('Could not open that image. Try a JPEG or PNG.')};
  img.src=url
 };
 input.click()
}
function placePhoto(){
 const feed=$('.photo-frame'),img=scan.photo,crop=scan.crop;
 img.draggable=false;img.alt='Selected cube face';feed.prepend(img);
 let start;
 const update=()=>{
   img.style.transform='translate('+crop.x*100+'%,'+crop.y*100+'%) scale('+crop.zoom+')';
 };
 $('#photozoom').oninput=e=>{crop.zoom=+e.target.value;update()};
 feed.onpointerdown=e=>{feed.setPointerCapture(e.pointerId);start={id:e.pointerId,x:e.clientX,y:e.clientY,cx:crop.x,cy:crop.y}};
 feed.onpointermove=e=>{if(start?.id!==e.pointerId||!feed.hasPointerCapture(e.pointerId))return;
   crop.x=start.cx+(e.clientX-start.x)/feed.clientWidth;crop.y=start.cy+(e.clientY-start.y)/feed.clientHeight;update()};
 update()
}

const sensorSize=384;
let cameraJob=0,cameraWorker=null,stallTimer=0;
function stopCamera(){
  request++;clearTimeout(cameraJob);clearTimeout(stallTimer);
  if(cameraWorker)cameraWorker.terminate();cameraWorker=null;
  if(stream)stream.getTracks().forEach(t=>t.stop());stream=null
}
function pauseScan(){
  if(!scan||!['live','wait'].includes(scan.mode))return;
  stopCamera();scanStart('Camera paused. Your scan is still here.')
}
function showScan(title,body,mode){
  scan.mode=mode;modal(title,'<section class="scanner '+mode+'">'+body+'</section>','scan')
}
function newScan(){
 return {model:new FaceTracker.Tracker(),mode:'intro',paint:'F',f:'F',photo:null}
}
function scanStart(msg=''){
 stopCamera();
 if(!scan)scan=newScan();
 metrics.scanStart(scan.model);
 scan.photo=null;
 const n=Object.keys(scan.model.reads).length;
 const art='<div class="scan-art" aria-hidden="true"><div class="aim">'+[0,1,2,3].map(i=>'<i></i>').join('')+
   '<div class="iso-cube">'+['UURFUUBRL','ULFFFRBDF','RLDRRUBLD'].map(s=>miniFace([...s])).join('')+'</div></div></div>';
 showScan('Scan cube',(n?'<div id="live-model"></div>':art)+
 (msg?'<p class="problem">'+msg+'</p>':'')+
 '<h3>Turn the whole cube slowly</h3><p class="sub">Show faces in any order, at any rotation. Wait for a green outline before turning. Keep the layers still.</p>'+
 button(icon('Camera')+(n?'Resume camera':'Start camera'),'scancam','primary full')+
 '<div class="alt-methods">'+button(icon('Image')+'Use a photo','scanphoto','neutral')+button(icon('Pencil')+'Manual entry','scanmanual','neutral')+'</div>'+
 (n?'<p id="prompt" role="status"></p>'+(scan.model.result.release?button('Release locked orientations','scanunlock','text-btn full'):'')+button('Start over','scanclear','text-btn full'):'')+
 '<p class="local-note">Video and photos stay on this device.</p>','intro');
 if(n)modelPanel()
}
function framePixels(video,ctx,landscape=false){
 const w=video.videoWidth||video.naturalWidth,h=video.videoHeight||video.naturalHeight,k=Math.min(w,h);
 if(landscape){
   const size=ctx.canvas.width,height=size*h/w;
   ctx.fillStyle='black';ctx.fillRect(0,0,size,size);
   ctx.drawImage(video,0,(size-height)/2,size,height);
   return ctx.getImageData(0,0,size,size).data
 }
 ctx.drawImage(video,(w-k)/2,(h-k)/2,k,k,0,0,sensorSize,sensorSize);
 return ctx.getImageData(0,0,sensorSize,sensorSize).data
}
function sensor(size=sensorSize){
 const c=document.createElement('canvas');c.width=c.height=size;
 return c.getContext('2d',{willReadFrequently:true})
}
function agrees(d){
 const s=scan.model.reads[d.f];if(!s)return false;
 const colors=Reconstruct.rotate(d.colors,FaceTracker.align(s,d.colors));
 return [...s].every((x,i)=>x==='?'||colors[i]==='?'||x===colors[i])
}
// Geometry is expressed in the same square centre crop as object-fit: cover.
// The outline is projected from the detected lattice, never a fixed reticle.
function paintTracking(canvas,found,still=false){
 const ctx=canvas.getContext('2d'),k=canvas.width/sensorSize;
 ctx.setTransform(k,0,0,k,0,0);ctx.clearRect(0,0,sensorSize,sensorSize);
 ctx.lineJoin='round';ctx.lineCap='round';
 for(const d of found){
   const suspect=scan.model.result.suspects?.includes(d.f);
   const stable=!still&&agrees(d)&&!suspect;
   let stroke=stable?'#52ffba':suspect?'#ff8667':'#ffd35d';
   const path=new Path2D();
   for(let p of d.shape)path.lineTo(...p);path.closePath();
   ctx.fillStyle=stroke+'13';ctx.fill(path);
   ctx.lineWidth=5;ctx.strokeStyle='#0a102f83';ctx.stroke(path);
   ctx.lineWidth=2.5;ctx.strokeStyle=stroke;ctx.stroke(path);
   for(let i=0;i<4;i++){
     const p=d.shape[i];ctx.beginPath();
     for(let j of [(i+1)%4,(i+3)%4]){
       const q=d.shape[j],r=Math.min(.23,17/Math.max(1,CubeSight.distance(p,q)));
       ctx.moveTo(...p);ctx.lineTo(p[0]+(q[0]-p[0])*r,p[1]+(q[1]-p[1])*r)
     }
     ctx.lineWidth=5;ctx.stroke()
   }
   d.points.forEach(([x,y],i)=>{
     const f=d.colors[i],unknown=f==='?',r=Math.max(3.5,Math.min(6,d.radius*.105));
     ctx.beginPath();ctx.arc(x,y,unknown?7:r,0,Math.PI*2);
     ctx.fillStyle=PAL[f]||'#24223d';ctx.fill();ctx.strokeStyle='#13162bd9';ctx.lineWidth=2.7;ctx.stroke();
     ctx.strokeStyle=unknown?'#ffdc6a':'white';ctx.lineWidth=1.35;ctx.stroke();
     if(unknown){
       ctx.save();ctx.translate(x,y);if(!still&&canvas.parentElement?.classList.contains('mirrored'))ctx.scale(-1,1);
       ctx.fillStyle='white';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillText('?',0,3.5);ctx.restore()
     }
   })
 }
}
function drawFace(tile){
 return '<span class="tiny">'+[...tile.cells].map((x,i)=>'<i class="'+(tile.check?.includes(i)?'check-cell':tile.mask[i]?'deduced':x==='?'?'blank-tile':'')+'" style="background:'+(PAL[x]||'#e2e3ed')+'"></i>').join('')+'</span>'
}
function retryMessage(m){
 const r=m.result,f=r.retry;
 if(r.release)return 'Check the locked face directions or release them.';
 if(!f)return 'Show one face straight on to check the colours.';
 const reason=r.excess?.length===1?'Too many '+COLORS[r.excess[0]]+' stickers. ':'The faces disagree. ';
 return reason+(m.manual[f]?'Check the '+COLORS[f]+' face in the editor.':
   'Show the '+COLORS[f]+' centre again. Tilt slightly to avoid glare.')
}
function scanHint(){
 let m=scan.model,r=m.result,s=m.summary();
 if(r.status==='conflict'){
    return retryMessage(m)
 }
 if(r.status==='unique'){
   const missing=[...order].find(f=>!m.reads[f]);
   if(scan.fromAR&&missing)return 'Show the '+COLORS[missing]+' centre to finish the AR scan.';
   return 'Cube verified. Loading…'
 }
 if(!s.seen)return 'Show a full face. The cube loads as soon as its position is certain.';
 if(s.unknown.length){
    let [{f,missing}]=s.unknown;
    const alt=s.unknown[1];
    return missing===8?'Show the '+COLORS[f]+(alt?.missing===8?' or '+COLORS[alt.f]:'')+' centre next.':
       'Show the '+COLORS[f]+' face to check '+missing+' missing sticker'+(missing===1?'':'s')+'.'
 }
 const f=r.uncertain[0];
 return f?'Show '+COLORS[f]+' and a neighbour together, or tap '+COLORS[f]+' to set its orientation.':'Show two adjacent faces together to resolve the orientation.'
}
function modelPanel(){
 const m=scan.model,r=m.result,s=m.summary();
 metrics.scanProgress(m,s);
 let caption=s.observed+' seen'+(s.inferred?' · '+s.inferred+' inferred':'');
 const short=r.status==='conflict'?'Check faces':scan.fromAR&&s.seen<6?'Scan all faces':r.status==='unique'?'Ready':s.missing?s.missing+' missing':'Check rotation';
 $('#live-model').innerHTML='<div class="line model-head"><strong>'+s.seen+' of 6 faces seen</strong><span class="'+r.status+'">'+short+'</span></div>'+
   '<div class="face-strip">'+[...order].map(f=>{
     const t=s.tiles[f],issue=r.suspects?.includes(f),resolved=t.missing===0&&t.read;
     return button(drawFace(t)+'<span>'+CAP(COLORS[f])+'</span>','scanedit:'+f,
       'strip-btn '+(issue?'suspect':resolved?'complete':t.read?'partial':''),
       'aria-label="Edit '+COLORS[f]+' face, '+(issue?'needs checking':t.missing+' missing')+'"')
   }).join('')+'</div>'+
   '<div class="model-line"><span>'+caption+'</span><span>6 fixed centres</span></div>'+
   '<div class="meter"><i style="width:'+100*s.observed/48+'%"></i><i style="width:'+100*s.inferred/48+'%"></i></div>'+
   (r.retry?button(icon('RefreshCw')+'Rescan '+COLORS[r.retry]+' face','scanrescan:'+r.retry,'text-btn full retry-face'):'');
 if($('#prompt'))$('#prompt').textContent=scanHint();
}
function notice(x){
 const note=$('#live-note');if(note&&note.textContent!==x)note.textContent=x
}
async function openCamera(){
 stopCamera();
 const id=request;
 showScan('Live scan','<div class="wait-cam">'+icon('Camera')+'<b>Waiting for camera access…</b></div>'+button('Back to scan options','scanintro','neutral full'),'wait');
 try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error();
   const camera=await CameraInput.acquire(1280,960);
   if(id!==request||!dialog.open||scan?.mode!=='wait'){camera.getTracks().forEach(t=>t.stop());return}
   stream=camera;
   showScan('Live scan','<div class="feed automatic"><video playsinline muted autoplay></video><canvas width="768" height="768"></canvas><div class="camera-controls" hidden></div><span id="live-note">Looking for a face</span></div>'+
   '<div class="legend"><span>Detecting</span><span>Recorded</span><span>Uncertain</span></div>'+
   '<div id="live-model"></div><p id="prompt" role="status"></p>'+
   '<div class="live-actions">'+button(icon('Pause')+'Pause','scanpause','neutral')+button('Enter manually','scanmanual','neutral')+'</div>','live');
   modelPanel();
   const video=$('.automatic video');video.muted=true;video.srcObject=camera;
   const track=camera.getVideoTracks()[0];
   CameraInput.controls($('.automatic'),track,()=>{scan.model.tracks={};openCamera()});
   if(track)track.onended=()=>{if(id===request)scanStart('Camera disconnected. Reopen it to continue.')};
   await video.play();
   if(id===request){
     metrics.send('Scan Camera Ready',{},scan);
     watchVideo(video,id)
   }
 }catch(e){
   if(id===request&&dialog.open){
     metrics.failed(e,'Scanner');
     scanStart('Camera unavailable. Allow camera access or open CubeMage directly in Safari or Chrome. You can also use photos or manual entry.')
   }
 }
}
function watchVideo(video,id){
 const overlay=$('.automatic canvas'),ctx=sensor();
 let scheduledAt=0,prevTime=-1,lastChanged=performance.now(),lastSignal=lastChanged;
 const running=()=>request===id&&dialog.open&&scan.mode==='live';
 function next(ms){if(running())cameraJob=setTimeout(frame,ms)}
 function finish(found){
   if(!running())return;
   clearTimeout(stallTimer);
   const now=performance.now(),report=scan.model.update(found,now);
   paintTracking(overlay,found);
   if(report.changed){if(loadScan())return;modelPanel();lastChanged=now}
   for(let b of $$('.strip-btn')){
     let f=b.dataset.act.split(':')[1];
     b.classList.toggle('watch',found.some(d=>d.f===f))
   }
   const retry=scan.model.result.retry;
   if(retry)notice(found.some(d=>d.f===retry)?'Checking '+COLORS[retry]+' · Hold steady':'Show '+COLORS[retry]+' again');
   else if(found.length){
     lastSignal=now;
     const stable=found.filter(d=>agrees(d)&&!scan.model.result.suspects?.includes(d.f));
     const label=found.map(d=>d.f==='?'?'Show centre':CAP(COLORS[d.f])).join(' + ');
     notice(label+(stable.length===found.length?' · Seen':found.some(d=>d.n<7)?' · Tilt slightly':' · Hold steady'))
   }else notice(now-lastSignal>4000?'Move closer in even light':'Looking for a face');
   if(now-lastChanged>12000&&scan.model.result.status==='open'&&!$('#prompt').textContent.endsWith('to edit.'))$('#prompt').textContent=scanHint()+' Tap a grid to edit.';
   next(Math.max(8,86-(performance.now()-scheduledAt)))
 }
 function fallback(){
   if(!running())return;
   clearTimeout(stallTimer);cameraWorker?.terminate();cameraWorker=null;next(10)
 }
 try{
   cameraWorker=new Worker('camera-worker.js');
   cameraWorker.onmessage=e=>e.data.error?fallback():finish(e.data.faces);
   cameraWorker.onerror=fallback
 }catch{cameraWorker=null}
 function frame(){
   if(!running())return;
   if(video.readyState<2||!video.videoWidth||video.currentTime===prevTime){next(45);return}
   scheduledAt=performance.now();prevTime=video.currentTime;
   try{
     const pixels=framePixels(video,ctx);
     if(cameraWorker){
       cameraWorker.postMessage({pixels,width:sensorSize},[pixels.buffer]);stallTimer=setTimeout(fallback,2500)
     }else finish(CubeSight.detect(pixels,sensorSize))
   }catch{if(cameraWorker)fallback();else scanStart('Could not read video. Try a photo instead.')}
 }
 frame()
}


function loadScan(){
 const r=scan.model.result;
 if(r.status!=='unique'||legal(r.state)||scan.fromAR&&Object.keys(scan.model.reads).length<6)return false;
 const fromAR=scan.fromAR;
 metrics.scanned(scan.model,fromAR?'AR editor':scan.mode==='live'?'Camera':scan.mode==='still'?'Photo':'Editor');
 stopCamera();
 if(fromAR&&cube.asString()===r.state)closeDialog();
 else start(Cube.fromString(r.state),'Physical cube');
 scan=null;
 if(fromAR)openAR(fromAR.file,r.state,fromAR.at);
 else toast('Cube loaded · White up, blue in front');
 return true
}
function continueScan(){
 if(!loadScan())scanStart()
}
function editFace(f,continuous=false){
 stopCamera();scan.f=f;scan.paint=f;scan.batch=continuous;
 const m=scan.model;
 const tile=m.summary().tiles[f];
 const read=tile.oriented&&tile.read?[...tile.cells].map((c,j)=>tile.mask[j]?'?':c).join(''):m.reads[f];
 scan.edit=[...(read||(continuous?f.repeat(9):Reconstruct.empty(f)))];
 scan.lock=m.directed[f]!=null;
 showEditor()
}
function showEditor(){
 const f=scan.f,had=scan.model.reads[f];
 let buttons=[...'UDFBLR?'].map(x=>button(x==='?'?'?':swatch(x),'scanpaint:'+x,scan.paint===x?'picked':'','aria-label="Paint '+(COLORS[x]||'unknown')+'"')).join('');
 showScan(CAP(COLORS[f])+' face',
 '<div class="scan-steps">'+[...order].map(x=>button(swatch(x)+(scan.model.reads[x]?icon('Check'):''),'scanswitch:'+x,x===f?'selected':'','aria-label="Edit '+COLORS[x]+' face"')).join('')+'</div>'+
 '<div class="tiles">'+scan.edit.map((x,i)=>button(i===4?icon('Focus'):x==='?'?'?':'','scantile:'+i,'','style="background:'+(PAL[x]||'#e5e5f1')+'" aria-label="Sticker '+(i+1)+' '+(COLORS[x]||'unknown')+'" '+(i===4?'disabled':''))).join('')+'</div>'+
 '<div class="palette">'+buttons+'</div><p class="small centre">Choose a colour, then tap stickers. Use ? for gaps.</p>'+
 '<div class="lockrow"><button data-act="scanrotate" aria-label="Rotate this face clockwise">'+icon('RotateCw')+'Rotate</button>'+
 '<label>Lock '+COLORS[above[f]]+' above<input class="switch" id="lock-face" type="checkbox" '+(scan.lock?'checked':'')+'></label></div>'+
 '<p class="small">Leave unlocked to find the rotation automatically.</p>'+
 '<div class="dialogfoot">'+button('Cancel','scanintro','neutral')+button(scan.batch?'Save & continue':'Save face','scansave')+'</div>'+
 '<div class="alt-methods">'+(had?button('Rescan face','scanrescan','text-btn')+button('Remove face','scanremove','text-btn'):button('Use a photo','scanphoto','text-btn'))+'</div>','edit');
 $('#lock-face').onchange=e=>scan.lock=e.target.checked;
}
function saveEdit(){
 const f=scan.f;
 if(scan.edit.join('')===Reconstruct.empty(f))scan.model.clear(f);
 else scan.model.set(f,scan.edit.join(''),scan.lock)
}
function photoPage(crop=false){
 const m=scan.model;
 if(!crop){
   let pixels=framePixels(scan.photo,sensor());
   scan.found=CubeSight.detect(pixels,sensorSize).filter(d=>d.f!=='?'&&d.n>=7&&d.rms<.08&&d.colors.split('?').length<=3)
 }
 if(!crop&&scan.found.length){
   const found=scan.found;
   showScan('Check photo','<div class="feed automatic"><canvas width="768" height="768"></canvas></div>'+
     '<p class="sub">Detected '+found.map(d=>COLORS[d.f]).join(' and ')+' by the centre '+(found.length===1?'sticker':'stickers')+'. Check the colour dots before adding.</p>'+
     '<div class="dialogfoot">'+button('Crop manually','scancrop','neutral')+button('Add '+(found.length===1?'face':'faces'),'scanaccept')+'</div>'+photoBtn(),'still');
   $('.automatic').prepend(scan.photo);paintTracking($('.automatic canvas'),found,true)
 }else{
   showScan('Read photo','<p class="sub">Fit one face in the grid. Drag to move the photo.</p><div class="feed photo-frame"><div class="guide">'+range(0,9).map(()=>'<i></i>').join('')+'</div></div>'+
    '<label class="zoom">Zoom<input id="photozoom" type="range" min="0.84" max="5" step=".01" value="1"></label>'+
    '<div class="dialogfoot">'+button('Replace','scanphoto','neutral')+button('Read colours','scansnap')+'</div>','photo');
   placePhoto()
 }
}
function scanAction(k,v){
 if(k==='scan')return scanStart();
 if(!scan)return;
 const m=scan.model,f=scan.f;
 switch(k){
 case 'scanintro':case 'scanpause':scanStart();break;
 case 'scancam':openCamera();break;
 case 'scanmanual':editFace([...order].find(x=>!m.reads[x])||'F',true);break;
 case 'scanedit':editFace(v);break;
 case 'scanswitch':if(v!==f)editFace(v,scan.batch);break;
 case 'scantile':if(+v===4)break;
   scan.edit[+v]=scan.paint;
   const b=$$('.tiles button')[+v];b.style.background=PAL[scan.paint]||'#e5e5f1';b.textContent=scan.paint==='?'?'?':'';
   b.setAttribute('aria-label','Sticker '+(+v+1)+' '+(COLORS[scan.paint]||'unknown'));break;
 case 'scanpaint':scan.paint=v;$$('.palette button').forEach(b=>b.classList.toggle('picked',b.dataset.act==='scanpaint:'+v));break;
 case 'scanrotate':scan.edit=[...Reconstruct.rotate(scan.edit,1)];showEditor();break;
 case 'scansave':{
   saveEdit();
   let next=[...order].find(x=>!m.reads[x]&&x!==f);
   if(scan.batch&&next&&(scan.fromAR||m.result.status!=='unique'))editFace(next,true);
   else continueScan();break
 }
 case 'scanremove':m.clear(f);scanStart();break;
 case 'scanunlock':m.directed={};m.pins={};m.compute();continueScan();break;
 case 'scanrescan':{
   const face=v||f;m.clear(face);
   if(scan.mode==='live'){modelPanel();notice('Show '+COLORS[face]+' again')}
   else openCamera();
   break
 }
 case 'scanphoto':choosePhoto();break;
 case 'scancrop':photoPage(true);break;
 case 'scanaccept':
   for(const d of scan.found){m.set(d.f,d.colors);delete m.manual[d.f];m.quality[d.f]=d.score}
   scan.photo=null;continueScan();break;
 case 'scansnap':{
   const rgb=readFrame(scan.photo,scan.crop),colors=rgb.map(x=>x?guess(x):'?');
   if(colors[4]==='?'){toast('Centre unclear. Adjust the crop or try a new photo.');break}
   scan.photo=null;
   editFace(colors[4]);scan.edit=colors;showEditor();break
 }
 case 'scanclear':stopCamera();scan={...newScan(),fromAR:scan.fromAR};scanStart();break;

 }
}
