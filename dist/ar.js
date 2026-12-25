// One camera owner at a time. Pixels and any imported test clip stay local.
let ar=null,arExitNotice=false;
const arWidth=384;
function arPicker(error=''){
 if(ar)exitAR();
 modal('Play in AR','<div class="ar-intro">'+
 (error?'<p class="problem">'+error+'</p>':'')+
 '<p>'+(CameraInput.desktop()?'Hold the cube in front of your webcam.':'Prop up your phone so both hands are free.')+' Show all six faces without twisting a layer.</p>'+
 arChoice()+'<div class="ar-how">'+icon('ScanFace')+'<span>'+arChoiceHelp()+'</span></div>'+
 '<label hidden class="camera-pick ar-camera"></label>'+
 button(icon('Camera')+'Start camera','arstart','primary full')+
 '<p class="local-note">Processed on this device. No video is saved or sent.</p></div>','ar');
 CameraInput.choices($('.ar-camera'))
}
function arModeUI(){
 const on=!!ar,scanning=on&&ar.engine.stage==='scan';
 document.body.classList.toggle('in-ar',on);document.body.classList.toggle('ar-scanning',scanning);
 $('#lens').hidden=!on;liveViewUI(ar);
 if(scanning)$('.ar-head').innerHTML='<img src="logo.svg" width="25" alt="">'+(ar.twin?'Scan for Twin':'Scan your cube');
 const b=$('.ar-switch');b.innerHTML=icon(on?'Box':'Camera')+(on?'3D':'AR');
 b.title=on?'Return to 3D':'Play in AR';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(on));
 if(on)arTools()
}
function arTools(){
 const a=ar,scan=a.engine.stage==='scan';
 const action=a.ended?'Replay':a.paused?'Resume':'Pause';
 const mark=action==='Pause'?'Pause':a.ended?'RotateCcw':'Play';
 const key=[a.paused,a.ended,a.manual,scan,a.twin,a.wide,active.index>0].join();
 if(key===a.tools)return;
 a.tools=key;
 $('.ar-tools').innerHTML=button(icon(mark)+action,'arpause','')+
 (scan?button(icon('RotateCcw')+'Restart','arrescan',''):
 button(icon('ScanLine')+'Rescan','arrescan','')+button(icon('Keyboard')+(a.manual?'Done':'Log turn'),'armanual',a.manual?'chosen':''))+
 (scan?'':button(icon('Undo2'),'arundo','','aria-label="Undo last recorded turn" title="Undo last recorded turn" '+(active.index?'':'disabled')))+
 (a.twin&&!scan?'':button(icon(a.wide?'Focus':'Scaling'),'arzoom','','aria-label="'+(a.wide?'Follow cube':'Show full frame')+'" title="'+(a.wide?'Follow cube':'Show full frame')+'"'))
}
function arCoach(){
 if(!ar)return;
 arTools();
 if(ar.engine.stage==='scan')return;
 const playable=$('#guidance .mobile-why')?.parentElement;
 if(playable){
   $('#guidance .why-link')?.remove();
   playable.innerHTML=button(icon('CirclePlay')+'Preview turn','arpreview','neutral')+
    button(icon('Lightbulb')+'Why this works','explore','neutral')
 }
 if(goalMet||cube.isSolved()){
   const won=$('#guidance .won');
   if(won){
     if(cube.isSolved()){
       const p=$('#guidance .won p');
       if(!active.index)p.textContent='Turn a layer on your real cube to start.';
       const scramble=$('#guidance [data-act=scramble]');
       if(scramble)scramble.remove()
     }
   }
 }
}
function arScanPanel(){
 const a=ar,m=a.engine.scan,s=m.summary(),r=m.result;
 const next=r.retry||[...'FRBLUD'].find(f=>!s.tiles[f].read);
 a.next=next;
 const issue=r.status==='conflict';
 metrics.scanProgress(m,s);
 $('#ar-count').textContent=issue?'Check colours':s.seen+' / 6';
 const message=issue?retryMessage(m):
   next?'Show the '+COLORS[next]+' centre next.':r.status==='unique'?'Cube verified. Starting practice…':
   s.unknown.length?'Show the '+COLORS[s.unknown[0].f]+' face again.':'Tilt the cube to show two adjacent faces together.';
 $('#ar-prompt').textContent=message;
 $('.ar-progress i').style.width=100*s.seen/6+'%';
 $('#ar-faces').innerHTML=[...'FRBLUD'].map(f=>{
   const t=s.tiles[f],check=issue&&r.suspects?.includes(f);
   return button(drawFace(t)+'<span>'+CAP(COLORS[f])+'</span>'+
     (check?icon('RefreshCw'):t.read?icon('Check'):''),
     'arclear:'+f,(check?'suspect'+(f===r.retry?' priority':''):t.read?'seen':f===next?'next':''),
     'aria-label="'+(t.read?'Retry ':'Waiting for ')+COLORS[f]+' face'+(check?', needs checking':'')+'" '+(t.read?'':'disabled'))
 }).join('');
 $('#ar-fix').innerHTML=issue||s.seen===6&&r.status!=='unique'?
    (r.retry?button(icon('RefreshCw')+'Rescan '+COLORS[r.retry],'arclear:'+r.retry,'text-btn retry-face'):'')+
    button(icon('Pencil')+'Check stickers','aredit','text-btn'):'<small>Any order · Tap a captured face to retry</small>'
}
function arMessage(text,ms=2000){
 if(ar){ar.message=text;ar.until=performance.now()+ms}
}
function arCheckTip(a,now){
 const e=a.engine,request=e.reconnect?.request||e.lock.request;
 if(!request||!e.reconnect?.move&&e.lock.window.length<2)return '';
 if(!a.suggestion||now-a.suggestion.time>950)
   a.suggestion={time:now,tip:'Show the '+COLORS[request]+' centre to check the turn'};
 return a.suggestion.tip
}
function arStatus(now,rotation){
 const a=ar,e=a.engine,scanning=e.stage==='scan';
 const lost=e.stage==='recover',proposal=lost&&e.recovery(now);
 let state='Scanning',tip='',tone='wait',missingTarget=false,offer=null;
 if(a.ended){state='Clip ended';tip=scanning?'Scan incomplete':'Replay or return to 3D'}
 else if(a.paused||a.manual){state=a.manual?'Manual entry':'Paused';tip=a.manual?'Log a turn, then tap Done':''}
 else if(!a.started){state='Connecting';tip='Waiting for video…'}
 else if(scanning){
   state=Object.keys(e.scan.reads).length+' of 6';
   const captured=a.found?.length&&a.found.every(d=>e.scan.reads[d.f]);
   const retry=e.scan.result.retry;
   if(retry){tone='lost';state='Check colours';a.until=0}
   tip=retry?(a.found?.some(d=>d.f===retry)?'Checking '+COLORS[retry]+' · Hold steady':'Show '+COLORS[retry]+' again'):
     a.next&&captured?'Show '+COLORS[a.next]+' next':e.status==='steady'?'Hold steady':e.status==='check'?
     e.scan.result.status==='conflict'?'Check conflicting faces':e.scan.result.status==='unique'?'Cube verified':'Show two faces together':'Show a full face';
 }else if(proposal){
   const {count,next,ready}=proposal;
   offer=ready;
   state=ready?'Scan ready':'Out of sync';
   tone=ready?'ok':'lost';
   tip=ready?'Use new scan':next?count+'/6 · Show '+COLORS[next]+(count===6?' again':''):
     e.rescan.result.status==='unique'?'Checking scan':'Tilt to show two centres'
 }else if(lost){
   const check=e.reconnect,visible=now-Math.max(e.presence.seen,e.presence.located)<450||e.status==='verify';
   state=visible?(check?.move||e.lock.request?'Checking turn':'Checking'):'Finding cube';
   tone=visible?'wait':'lost';
   // Give a returning face time to settle. A second view is useful
   // only after the single-face evidence has proved insufficient.
   if(check?.faces.size===1&&now-check.time>520&&visible){
     const f=[...check.faces][0];
     tip=check.move?arCheckTip(a,now)||'Tilt to confirm the turn':CAP(COLORS[f])+' seen · Show another centre'
   }else if(visible&&!check)tip=arCheckTip(a,now);
   else if(!visible)tip='Show one clear face'
 }else{
   tone='ok';state='Tracking';
   const phase=e.lock.phase;
   const waiting=now-e.touched;
   const layer=e.lock.layer;
   if(a.twin&&a.twinInfo){
     const info=a.twinInfo;
     tip=twinTip(a);
     if(!info.model||info.held){
       state=info.model?'Holding':'Aligning';tone='wait'
     }else if(info.model.spin||phase!=='rest'||!info.model.fresh){
       state=info.model.spin||info.model.aligning||phase==='turning'?'Following':'Checking turn';tone='wait';
       if(waiting>490)tip=arCheckTip(a,now)||tip
     }else if(info.edge||info.hidden)tone='wait'
   }else if(layer?.active&&layer.intent&&layer.intent===hint.seq[hint.pos]&&now-layer.last.time<380){
     tone='wait';state=layer.ready?'Checking turn':'Following';
     tip=layer.ready&&now-layer.settled>520?'Tilt slightly to show a neighbouring centre':''
   }else if(phase!=='rest'||waiting>450){
     // Suppress the old instruction immediately. Delay the badge and
     // prompt so that a normal quick twist does not flash an alert.
     if(waiting>290){
       state=phase==='turning'?'Following':phase==='settling'?'Checking turn':'Checking';
       tone='wait';
       if(waiting>490){
         tip=arCheckTip(a,now);
         if(!tip&&phase==='turning')tip='Hold still briefly';
         else if(!tip&&waiting>850&&now-Math.max(e.presence.seen,e.presence.located)>350)tip='Keep one face in view'
       }
     }
   }
   else if(level()>=3&&lessonNow&&prefs.guide&&hint.seq[hint.pos]){
     const m=hint.seq[hint.pos];
     if(rotation?.kind==='strip'){
       const amount=hint.halfAt!=null?'90° more':rotation.double?'180°':'90°';
       tip=pretty(m)+' · Push '+rotation.direction+' · '+amount
     }else if(!e.pose.some(v=>v.d.f===m[0]&&!v.d.inferredCentre)){
       if(rotation?.kind==='back')tip=CAP(COLORS[m[0]])+' is behind · Tilt to show a side';
       else if(rotation?.kind==='edge')tip='Tilt the marked side toward the camera';
       else{
         // A momentary lack of a safe cue is common at a ridge.
         // Do not flash a request between valid side arrows.
         missingTarget=true;
         if(a.locating?.turn!==m||a.locating.state!==e.lock.state)
           a.locating={turn:m,state:e.lock.state,since:now};
         if(now-a.locating.since>520)tip='Show the '+COLORS[m[0]]+' centre'
       }
     }else if($('#lens').classList.contains('mirrored'))tip=pretty(m)+' · '+CAP(COLORS[m[0]])+' · '+
       (hint.halfAt!=null?'90° more':m[1]==='2'?'180°':'Follow the arrow');
     else if(hint.halfAt!=null)tip=CAP(COLORS[m[0]])+' · 90° more '+(m[1]?'counterclockwise':'clockwise');
     else tip=pretty(m)+' · '+CAP(COLORS[m[0]])+' '+(m[1]==='2'?'180°':m[1]?'counterclockwise':'clockwise')
   }
 }
 if(!missingTarget)a.locating=null;
 // Acknowledgement belongs in the small badge. Never cover a cue
 // for the next move with the previous move's confirmation.
 if(state==='Tracking'&&a.notice?.until>now)state=a.notice.text;
 if(a.until>now&&!lost&&!a.paused&&!a.ended&&!a.manual)tip=a.message;
 const badge=$('#ar-state'),node=$('#ar-tip');
 if(badge.textContent!==state)badge.textContent=state;
 if(offer){
   if(a.offer!==offer)node.innerHTML=button(tip,'araccept','primary','title="Save the previous solve in History and start from the new scan"')
 }else if(a.offer||node.textContent!==tip)node.textContent=tip;
 a.offer=offer;
 const lens=$('#lens');if(lens.dataset.tone!==tone)lens.dataset.tone=tone;
 // Keep progress and recovery explicit. A turn cue can stand on its own.
 lens.toggleAttribute('data-action',!!tip&&!scanning&&!lost&&!a.ended)
}
function arConnect(state,recovery=false){
 const a=ar;
 if(!a||legal(state))return;
 // The tracker switches to live before returning an initial state.
 if(recovery)metrics.send('AR Recovery Accepted',{},a);
 else metrics.scanned(a.engine.scan);
 if(book.preview||cube.asString()!==state){
   a.applying=true;
   try{start(Cube.fromString(state),'Physical cube',prefs.mode==='assess'?6:-1)}finally{a.applying=false}
 }
 a.physical.clear();a.engine.sync(state,performance.now(),true);
 arModeUI();resume();render();arMessage('Cube synced',1300)
}
async function arInput(a){
 const video=a.video;
 if(!a.url){
   if(!navigator.mediaDevices?.getUserMedia)throw Error();
   const portrait=window.innerHeight>window.innerWidth;
   const media=await CameraInput.acquire(portrait?1080:1920,portrait?1920:1080,a.twin?'user':undefined);
   if(ar!==a){media.getTracks().forEach(t=>t.stop());return}
   a.media=media;a.track=media.getVideoTracks()[0];
   // Capture the physical direction even when starting in Camera.
   // Switching to Twin later must use this stream, regardless of Mirror.
   a.twinFacing=CameraInput.facing(a.track);
   a.twinDevice=CameraInput.deviceId(a.track)||'facing:'+a.twinFacing;
   CameraInput.controls($('#lens'),a.track,()=>switchCamera(a));
   const lost=()=>interruptAR(a);
   if(a.track)a.track.onended=lost;
   media.oninactive=lost;video.onerror=lost;
   video.srcObject=media
 }else{video.src=a.url;if(a.at)video.currentTime=a.at}
 await video.play();
 if(ar!==a)return;
 if(a.paused||a.suspended)video.pause();
 a.started=true;
 if(!a.url){
   metrics.send('AR Started',{},a);
   if(a.engine.stage==='scan')metrics.scanStart(a.engine.scan)
 }
 arTools();
 if(a.engine.stage!=='scan'&&!a.paused&&!a.manual)resume()
}
async function switchCamera(a){
 if(a!==ar||a.url||!a.started)return;
 a.started=false;a.epoch++;a.found=[];a.orientation=null;a.physical.clear();a.twinInfo=null;
 a.engine.interrupt();a.engine.scan.tracks={};a.engine.readyAt=null;
 a.lastRead=-Infinity;a.lastFrameAt=null;a.frameTime=null;a.lastVideo=-1;
 a.visual=new ARView.Camera(arWidth);a.sensor=sensor();a.frozen=false;a.layout=null;
 freeze();a.video.onerror=null;releaseMedia(a);
 CameraInput.controls($('#lens'),null);
 try{await arInput(a)}
 catch(error){if(ar===a){metrics.failed(error,'Switch');arPicker('Could not open that camera. Choose another camera and try again.')}}
}
async function openAR(file=null,state=null,at=0){
 if(ar)exitAR(false);
 arExitNotice=false;
 stopAuto();stopCamera();hidePad();freeze();closeDialog();
 const lens=$('#lens'),video=$('#lens video');video.muted=true;
 CameraInput.controls(lens,null);
 lens.removeAttribute('data-portrait');lens.removeAttribute('data-wide');lens.style.removeProperty('--ar-ratio');
 const a=ar={video,file,at,url:file?URL.createObjectURL(file):null,engine:new ARTrack.Session(),media:null,
   twin:prefs.arView==='twin',physical:new Twin.Track(),reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
   started:false,paused:false,manual:false,wide:CameraInput.desktop(),ended:false,detector:new ARSight.Stream(),
   visual:new ARView.Camera(arWidth),sensor:sensor(),out:$('#camera-picture').getContext('2d'),epoch:0,lastVideo:-1,lastRead:-Infinity};
 if(state){a.engine.sync(state,performance.now(),false);a.engine.interrupt()}
 video.onended=()=>{
   if(ar!==a)return;
   if(!a.url)return interruptAR(a);
   a.ended=true;freeze();save();arTools()
 };
 arModeUI();arScanPanel();render();window.scrollTo(0,0);
 arRun(a);
 try{await arInput(a)}
 catch(error){
   if(ar!==a)return;
   if(!file)metrics.failed(error,'AR');
   arPicker(file?'This recording could not play. Choose another video.':'Camera unavailable. Allow camera access or try opening CubeMage directly in your browser.')
 }
}
function releaseMedia(a){
 if(a.media){
   a.media.oninactive=null;
   for(const track of a.media.getTracks()){track.onended=null;track.stop()}
   a.media=null;a.track=null
 }
 a.video.srcObject=null
}
function exitAR(redraw=true){
 const a=ar;if(!a)return;
 ar=null;cancelAnimationFrame(a.raf);clearTimeout(a.timeout);a.worker?.terminate();
 a.video.onended=null;a.video.onerror=null;a.video.pause();releaseMedia(a);a.video.removeAttribute('src');a.video.load();
 if(a.url)URL.revokeObjectURL(a.url);
 a.out.resetTransform();a.out.clearRect(0,0,a.out.canvas.width,a.out.canvas.height);
 hidePad();arModeUI();view.hint=null;
 if(redraw){resume();render();view.resize()}
}
// Only a local recording can resume at the exact frame we left. A live
// interruption ends the camera session at the last committed studio move.
function interruptAR(a,background=false){
 if(!a||ar!==a)return;
 if(a.url){
   if(!a.paused&&!a.ended){
     a.paused=true;a.epoch++;a.video.pause();a.engine.interrupt();
     freeze();save();arTools()
   }
   return
 }
 if(!background&&!document.hidden)metrics.send('AR Interrupted',{},a);
 freeze();save();exitAR(false);
 arExitNotice=true;
 if(!background&&!document.hidden&&!study&&!dialog.open){resume();render()}
}
function showARExit(){
 // Wait until the 3D canvas is visible, including after a cached page
 // is restored or an in-app preview is closed.
 if(!arExitNotice||document.hidden||study||dialog.open||ar)return;
 arExitNotice=false;
 view.resize();window.scrollTo(0,0);toast('Camera interrupted · Back in 3D')
}
function cameraStalled(a,now){
 // Some mobile cameras stop delivering frames without ending the track.
 // Use the media clock, independent of sticker detection and worker speed.
 if(a.url||!a.media||a.paused||a.manual||a.suspended){
   a.lastFrameAt=null;return false
 }
 const v=a.video;
 if(a.media.active===false||a.track?.readyState==='ended'||v.ended)return true;
 if(!v.paused&&!a.track?.muted&&v.readyState>=2&&v.videoWidth&&v.currentTime!==a.frameTime){
   a.frameTime=v.currentTime;a.lastFrameAt=now
 }
 a.lastFrameAt??=now;
 return now-a.lastFrameAt>(a.started?3000:8000)
}
function playAR(a){
 a.lastFrameAt=null;
 a.video.play().catch(()=>{
   // A later pause or exit can cancel this pending play request.
   if(ar!==a||a.paused||a.suspended||a.manual||a.ended)return;
   if(a.url)arPicker('Could not resume the recording.');
   else interruptAR(a)
 })
}
function arSuspend(){
 const a=ar;if(!a||a.suspended)return;
 a.suspended=true;a.epoch++;a.video.pause();a.engine.pose=[];a.found=[];
 if(a.engine.stage==='scan')a.engine.scan.tracks={}
}
function arReturn(){
 const a=ar;if(!a||!a.suspended||dialog.open||study)return;
 a.suspended=false;
 if(!a.paused&&!a.ended&&a.started){
   if(!a.url)a.engine.interrupt();
   playAR(a)
 }
}
function arSyncManual(){
 if(!ar)return;
 ar.physical.clear();ar.twinInfo=ar.arrow=null;
 ar.notice=null;ar.engine.sync(cube.asString(),performance.now());ar.engine.interrupt();ar.epoch++;arMessage('Position updated')
}
function arLocate(which){
 const focus=lessonFocus();if(!focus)return;
 if(!prefs.markers){prefs.markers=true;storeLocal('prefs',prefs);render()}
 const p=which==='to'?focus.to:focus.at;
 arMessage('Show '+[...FACES].filter(f=>dot(normal[f],p)>0).map(f=>COLORS[f]).join(' + '),2800)
}
function arPulse(){if(ar&&hint.seq[hint.pos])arMessage(pretty(hint.seq[hint.pos])+' · '+CAP(COLORS[hint.seq[hint.pos][0]])+' face')}
function arAction(k,v){
 if(k==='ar'){if(ar)exitAR();else if(!busy&&!view.gesture)arPicker();return}
 if(k==='archoose'){
   prefs.arView=v;storeLocal('prefs',prefs);
   for(const b of $$('.ar-choice'))b.setAttribute('aria-pressed',String(b.dataset.act==='archoose:'+v));
   $('.ar-how span').textContent=arChoiceHelp();return
 }
 if(k==='arstart')return openAR();
 const a=ar;if(!a)return;
 if(k==='arview'){
   if(a.twin===(v==='twin'))return;
   a.twin=v==='twin';prefs.arView=v;storeLocal('prefs',prefs);
   metrics.send('AR View Changed');
   liveViewUI(a);arTools();a.until=0;return
 }
 if(k==='arangle'||k==='arangledefault')return adjustTwin(a,k==='arangledefault');
 if(k==='arclear'){a.engine.clear(v);a.until=0;arScanPanel();return}
 if(k==='arzoom'){a.zoomChosen=true;a.wide=!a.wide;if(a.frozen){a.frozen=false;a.snap=true}arTools();return}
 if(k==='aredit'){
   const old=a.engine.scan;
   const source={file:a.file,at:a.file?a.video.currentTime:0};
   exitAR();scan=newScan();scan.model=old;scan.fromAR=source;scanStart();return
 }
 if(a.manual&&['arundo','arrescan','arpause','arpreview'].includes(k))arAction('armanual');
 if(k==='arpreview'){openStudy(hint.pos);if(study)walkTo(hint.pos+1);return}
 if(k==='arundo'){
   if(active.index&&!busy){hidePad();a.manual=false;move(inverse(active.steps[active.index-1].m),'undo')}
   return
 }
 if(k==='armanual'){
   a.manual=!a.manual;a.epoch++;
   if(a.manual){
     freeze();if(a.url)a.video.pause();pad()
   }else{
     hidePad();a.engine.interrupt();
     if(a.url&&!a.paused&&!a.ended)playAR(a);
     resume()
   }
   arTools();return
 }
 if(k==='araccept'){
   if(a.offer&&a.engine.recovery(performance.now())?.ready===a.offer&&!a.paused&&!a.manual&&!a.ended&&!busy){
     a.epoch++;a.arrow=a.notice=a.suggestion=null;
     arConnect(a.offer,true)
   }
   return
 }
 if(k==='arrescan'){
   // A partial recovery can be finished in the normal scanner. When
   // a complete scan is offered, Rescan remains a fresh start.
   const partial=a.engine.recovery(performance.now());
   const collected=partial&&(partial.count<6||a.engine.rescan.result.status!=='unique')?a.engine.rescan:null;
   a.manual=false;hidePad();a.suggestion=null;a.engine=new ARTrack.Session();a.physical.clear();a.notice=null;a.epoch++;a.found=[];a.until=0;
   if(collected)a.engine.scan=collected;
   metrics.scanStart(a.engine.scan);
   freeze();save();arModeUI();arScanPanel();return
 }
 if(k==='arpause'){
   if(a.ended)return openAR(a.file);
   a.paused=!a.paused;a.epoch++;
   if(a.paused){a.video.pause();freeze();save()}
   else{
     if(!a.url)a.engine.interrupt();
     playAR(a);resume()
   }
   arTools()
 }
}

// Map coaching intentions only onto current, verified sticker readings.
// Inferred surfaces and held poses have no access to these annotations.
function arGuides(engine,display,moveName){
 const guides=new Map();
 if(!display.fresh||engine.stage!=='live')return guides;
 const marks=level()>=1&&view.marks;
 for(const {d,k,opacity} of display.poses){
   if(opacity<.65||!engine.pose.some(p=>p.d===d))continue;
   const turn=!d.inferredCentre&&moveName?.[0]===d.f?moveName:null;
   const pins=[];
   if(marks&&k!=null){
     for(let j=0;j<9;j++){
       if(j===4)continue;
       const index=ARTrack.indices[k][j];
       if(d.quality[index]<.60||d.colors[index]!==engine.lock.state[FACES.indexOf(d.f)*9+j])continue;
       const p=add(normal[d.f],add(mul(right[d.f],j%3-1),mul(up[d.f],1-Math.floor(j/3))));
       const key=poseKey(p);
       const goal=marks.goals.get(key)?.[d.f];
       const piece=(key===marks.piece||key===marks.partner)&&d.colors[index];
       if(goal||piece)pins.push({index,goal,piece})
     }
   }
   if(turn||pins.length)guides.set(d,{turn,marks:pins})
 }
 return guides
}
function arOrientation(a,display,turn,now,scale=1){
 const e=a.engine,prev=a.orientation;
 if(!turn||!display.fresh)return null;
 const target=turn[0],mirror=$('#lens').classList.contains('mirrored');
 const poses=display.poses.filter(p=>e.pose.some(q=>q.d===p.d));
 // A previous choice can settle a tie between two fresh measurements.
 // It cannot place an arrow by itself or carry over to another move.
 const prior=prev&&prev.turn===turn&&prev.state===e.lock.state&&prev.epoch===a.epoch&&
   now-prev.time<420?prev:null;
 const strip=ARRender.layerCue(poses,turn,display,prior,scale,e.lock);
 const cue=strip||ARRender.rotation(poses,target,display.model,prior);
 if(!cue){
   if(poses.some(p=>p.d.f===target))a.orientation=null;
   return null
 }
 const direction=strip?ARRender.pushDirection(strip,mirror,prior?.direction):null;
 a.orientation={turn,target,face:cue.face,kind:cue.kind,direction,state:e.lock.state,epoch:a.epoch,time:now};
 return {...cue,name:CAP(COLORS[target]),color:PAL[target],mirror,direction}
}
function arOverlay(a,ctx,display,dpr,now,bounds){
 const e=a.engine,scanning=e.stage==='scan';
 // The unfocused camera still has a softly feathered perimeter.
 const background=a.background??=new ARRender.Background();
 const keep=ARView.foreground(display);
 background.draw(ctx,keep.length?hull(keep):[],display.blur,display.margin,dpr,display.spot,bounds,now);
 if(!a.found||a.paused||a.manual||a.ended||a.suspended)return;
 if(!scanning&&(e.stage!=='live'||e.lock.phase!=='rest')){
   if(now-Math.max(e.presence.seen,e.presence.located)<300)ARRender.draw(ctx,display,dpr,null,null,null,null);
   return
 }
 const accepted=scanning?new Set(Object.keys(e.scan.reads).filter(f=>!e.scan.result.suspects?.includes(f))):null;
 const turn=!scanning&&e.lock.phase==='rest'&&level()>=3&&lessonNow&&prefs.guide?hint.seq[hint.pos]:null;
 // Suppress a repeat instruction while a measured twist is waiting
 // for an independent view of the body. Keep the physical outline.
 if(turn&&e.lock.layer?.active&&e.lock.layer.intent===turn&&now-e.lock.layer.last.time<380){
   ARRender.draw(ctx,display,dpr,accepted,null,new Map(),null);return
 }
 const rotation=arOrientation(a,display,turn,now,ctx.getTransform().a/dpr);
 // A side cue is checked by observing the changed stickers. It never
 // authorises a one-face spin on the neighbouring plane.
 const guides=rotation?null:arGuides(e,display,turn);
 if(turn&&!rotation&&[...guides.values()].some(g=>g.turn===turn)){
   a.arrow={turn,state:e.lock.state,epoch:a.epoch,time:now}
 }
 ARRender.draw(ctx,display,dpr,accepted,turn,guides,rotation);
 return rotation
}
function arRead(a,data,stamp,now){
 if(a!==ar||a.epoch!==stamp||a.suspended||a.paused||a.manual||a.ended||study||dialog.open)return;
 a.found=data.faces;
 if(busy)return;
 const e=a.engine,was=e.stage;
 const arrow=a.arrow;
 e.shown=arrow&&arrow.state===e.lock?.state&&arrow.epoch===a.epoch&&
   (now-arrow.time<1450||e.lock?.layer?.active&&e.lock.layer.intent===arrow.turn&&now-arrow.time<11000)&&
   level()>=3&&prefs.guide&&hint.seq[hint.pos]===arrow.turn?arrow.turn:null;
 // Only a verified, actually drawn layer arrow enables a reversible
 // single-face estimate. Untutored turns retain full evidence checks.
 e.assist=!!e.shown&&e.stage==='live'&&!!lessonNow&&!goalMet;
 const result=a.visual.process(data,e,now,!a.landscape&&a.out.canvas.clientWidth<=600,a.lastRead);
 a.physical.update(a.visual.scene,e,result,now,a.lastRead,data);
 if(was!==e.stage)metrics.tracking(e,was);
 if(e.status==='tracking')a.suggestion=null;
 if(result.initial){arConnect(result.initial);return}
 if(result.changed&&was==='scan'){
   arScanPanel();
   if(result.justAdded?.length&&a.next)arMessage(CAP(COLORS[result.justAdded[0]])+' ✓ · Show '+COLORS[a.next],950)
 }
 if(result.retract){
   const last=active.steps[active.index-1];
   if(last?.m!==result.retract||Cube.fromString(cube.asString()).move(inCentreFrame(inverse(last.m))).asString()!==e.lock.state){
     e.sync(cube.asString(),now);e.interrupt();a.physical.clear();return
   }
   a.arrow=null;a.celebration=null;a.until=0;
   move(inverse(last.m),'cameraUndo');
   a.notice={text:'Regrip · Turn undone',until:now+1600}
 }else if(result.move){
   const before=cube.asString();
   const checked=Cube.fromString(before).move(inCentreFrame(result.move)).asString();
   if(checked!==e.lock.state){e.sync(before,now);e.interrupt();a.physical.clear();return}
   move(result.move,'camera');
   a.until=0;a.arrow=null;
   a.notice={text:pretty(result.move)+(result.inferred?' · Inferred':hint.rejoin?' detected':' ✓'),until:now+830}
 }else if(was==='recover'&&e.stage==='live'&&!result.continued)a.notice={text:'Back in sync',until:now+850}
}
function arRun(a){
 const video=a.video,c=a.out,lens=$('#lens'),feedback=$('.ar-feedback');
 const fail=()=>{
   clearTimeout(a.timeout);a.worker?.terminate();a.worker=null;a.waiting=false
 };
 try{
   a.worker=new Worker('ar-worker.js');
   a.worker.onmessage=({data})=>{
     clearTimeout(a.timeout);a.waiting=false;
     if(data.error)return fail();
     if(performance.now()-a.lastRead<560)arRead(a,data.out,data.stamp,performance.now())
   };
   a.worker.onerror=fail
 }catch{fail()}
 const paint=now=>{
   if(ar!==a)return;
   a.raf=requestAnimationFrame(paint);
   if(a.visualEpoch!==a.epoch){
     a.visualEpoch=a.epoch;a.visual.clear();a.arrow=null;
     if(!a.paused&&!a.manual&&!a.ended){a.physical.clear();a.twinInfo=null}
   }
   if(a.suspended||study)return;
   if(cameraStalled(a,now))return interruptAR(a);
   if(a.started&&!a.ended&&!a.paused&&!a.manual){
     const was=a.engine.stage;
     a.engine.advance(now);
     if(was!==a.engine.stage)metrics.tracking(a.engine,was)
   }
   if(!a.started||!video.videoWidth||video.readyState<2)return arStatus(now);
   const aspect=video.videoWidth/video.videoHeight;a.ratioVideo=aspect;
   if(!a.paused&&!a.ended&&!a.manual)a.stoppedAt=now;
   const landscape=aspect>1.02&&CameraInput.desktop()&&(window.innerWidth>1024||window.innerHeight>555);
   const w=landscape?Math.min(576,Math.round(arWidth*aspect)):arWidth;
   const layout=w+'/'+aspect;
   if(a.layout!==layout){
     if(a.layout||landscape){
       a.epoch++;a.visual=new ARView.Camera(w);a.sensor=sensor(w);
       a.engine.resetView();a.found=[];a.frozen=false;
     }
     a.layout=layout;a.landscape=landscape;
     if(!a.zoomChosen&&CameraInput.desktop()){
       a.wide=!landscape||matchMedia('(prefers-reduced-motion: reduce)').matches;
       arTools()
     }
     lens.toggleAttribute('data-wide',landscape);
     lens.style.setProperty('--video-aspect',aspect);
     // Match the exact sensor area sent to recognition, including the
     // square centre crop on phones. Only the presentation is mirrored.
     lens.style.setProperty('--finder-aspect',landscape?aspect:1);
     $('#space').style.setProperty('--camera-aspect',aspect);
   }
   const side=landscape?video.videoWidth:Math.min(video.videoWidth,video.videoHeight);
   const ratio=Math.max(1,video.videoHeight/video.videoWidth);
   if(a.ratio!==ratio){
     a.ratio=ratio;lens.style.setProperty('--ar-ratio',ratio);
     lens.toggleAttribute('data-portrait',ratio>=1.30)
   }
   const width=c.canvas.clientWidth,height=c.canvas.clientHeight;
   if(!width||!height)return arStatus(now);
   // Rotate and expand should also reframe a paused picture.
   if((a.paused||a.ended)&&a.frozen&&a.width===width&&a.height===height)return arStatus(now);
   if(a.width!==width||a.height!==height||a.aspect!==aspect||a.wideCamera!==landscape){
     a.aspect=aspect;a.wideCamera=landscape;a.tipBelow=lens.clientHeight>height+12;
     const available=Math.max(height*.54,height-125);
     lens.style.setProperty('--find-width',Math.min(height*.75,available)*(landscape?aspect:1)+'px')
   }
   a.frozen=a.paused||a.ended;a.width=width;a.height=height;
   // Sample the live worker at up to 20 Hz with no queued frames.
   // Keep the slower cadence for the synchronous camera fallback.
   const interval=a.worker&&!a.url?48:71;
   if(!a.waiting&&!a.paused&&!a.manual&&!a.ended&&now-a.lastRead>interval&&video.currentTime!==a.lastVideo){
     a.lastVideo=video.currentTime;a.lastRead=performance.now();
     try{
       const pixels=framePixels(video,a.sensor,landscape),stamp=a.epoch;
       const hint=a.visual.scene.feedback(a.engine,a.lastRead);
       if(a.worker){
         a.waiting=true;a.worker.postMessage({pixels,width:w,stamp,captured:a.lastRead,hint},[pixels.buffer]);
         a.timeout=setTimeout(fail,1550)
       }else arRead(a,a.detector.detect(pixels,w,stamp,a.lastRead,hint),stamp,performance.now())
     }catch{if(a.url)arPicker('Could not read the recording.');else interruptAR(a);return}
   }
   const dpr=Math.min(2,devicePixelRatio||1,1180/width,1180/height);
   const cw=Math.round(width*dpr),ch=Math.round(height*dpr);
   if(c.canvas.width!==cw||c.canvas.height!==ch){c.canvas.width=cw;c.canvas.height=ch}
   if(a.twin&&a.engine.stage!=='scan'){
     paintTwin(a,now,dpr);arStatus(now);return
   }
   const display=a.visual.sample(now,a.wide,a.snap,landscape?aspect:0);
   const box=display.box;
   a.snap=false;
   const scale=(landscape?Math.max(cw,ch*aspect):Math.min(cw,ch))/box.size;
   // In portrait, start with the full sensor square below the feedback.
   // As the cube locks, align it with the centre of the visible area.
   const overlay=height>width&&feedback.offsetTop<height;
   const cy=overlay?ARView.portraitCentre(cw,ch,dpr,display.follow):ch/2;
   c.setTransform(scale,0,0,scale,cw/2-box.x*scale,cy-box.y*scale);
   const vw=video.videoWidth/side*w,vh=video.videoHeight/side*w;
   // The video can move past the viewport edge in Follow mode. Allow
   // the page behind the camera to show through the unused pixels.
   const left=(w-vw)/2,top=(w-vh)/2;
   c.clearRect(box.x-cw/(2*scale)-1,box.y-cy/scale-1,cw/scale+2,ch/scale+2);
   c.drawImage(video,left,top,vw,vh);
   const rotation=arOverlay(a,c,display,dpr,now,[left,top,left+vw,top+vh]);
   if(a.celebration!=null)ARRender.celebrate(c,a.celebration,now,dpr);
   arStatus(now,rotation)
 };
 a.raf=requestAnimationFrame(paint)
}
