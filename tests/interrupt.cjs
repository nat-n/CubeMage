// Exercise the actual Studio event handlers with a controllable camera,
// document visibility, frame clock and pending permission requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root=__dirname+'/../dist/';
const source=[...fs.readFileSync(root+'index.html','utf8').matchAll(/script src="([^"]+)"/g)]
 .slice(1).map(m=>fs.readFileSync(root+m[1],'utf8')).join('\n');
function target(){
 const listeners={};
 return {addEventListener(k,fn){(listeners[k]??=[]).push(fn)},
   emit(k,data={}){for(const fn of listeners[k]||[])fn(data)}}
}
function element(){
 const names=new Set();
 return {...target(),dataset:{},style:{removeProperty(){},setProperty(){}},
   classList:{contains:k=>names.has(k),toggle(k,on){if(on)names.add(k);else names.delete(k)},
     add:k=>names.add(k),remove:k=>names.delete(k)},
   setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},toggleAttribute(){},remove(){},
   showModal(){this.open=true},close(){this.open=false;this.emit('close')},
   getContext(){return {canvas:this,resetTransform(){},clearRect(){}}},
   pause(){this.paused=true},async play(){this.paused=false},load(){},currentTime:0,
   videoWidth:640,videoHeight:480,readyState:4,clientWidth:0}
}
const nodes={},cache=new Map(),frames=new Map();
let counter=0;
const document={...target(),body:element(),createElement:element,hidden:false,
 querySelector:s=>nodes[s]??=element(),querySelectorAll:()=>[]};
const window={...target(),scrollTo(){}};
function camera(){
 const track={readyState:'live',muted:false,stops:0,stop(){this.readyState='ended';this.stops++}};
 return {active:true,track,getTracks:()=>[track],getVideoTracks:()=>[track]}
}
const context={location:{hostname:'cubemage.natn.io'},Cube:require(root+'vendor/cube.js'),assert,document,window,console,camera,structuredClone,
 matchMedia:()=>({matches:true}),setInterval(){},setTimeout(){},clearTimeout(){},performance,
 requestAnimationFrame(fn){frames.set(++counter,fn);return counter},cancelAnimationFrame(id){frames.delete(id)},
 runAnimationFrame(t){for(const [id,fn] of [...frames]){frames.delete(id);fn(t)}},
 Worker:class{terminate(){this.stopped=true}},URL:{createObjectURL:()=>'blob:test',revokeObjectURL(){}},
 navigator:{mediaDevices:{}},localStorage:{setItem:(k,v)=>cache.set(k,v),getItem:k=>cache.get(k)}};
async function test(){
 view={frame:home(),draw(){},resize(){this.redrawn=true},async turn(){}};
 const events=[];
 window.plausible=(name,{props})=>events.push({name,props});
 let now=50000,requests=0;
 Date.now=()=>now;
 const physical=new Cube().move(demo);
 start(physical.clone(),'Physical cube',6,false);
 const media=navigator.mediaDevices;
 media.getUserMedia=async()=>{requests++;return camera()};
 const visible=on=>{document.hidden=!on;document.emit('visibilitychange')};
 const position=()=>JSON.stringify([cube.asString(),goal,hint,active.index,active.steps]);
 const is3D=()=>{
   assert.equal(ar,null);assert($('#lens').hidden);
   assert(!document.body.classList.contains('in-ar'));assert(!document.body.classList.contains('ar-scanning'));
   assert.equal($('.ar-switch')['aria-pressed'],'false')
 };
 await openAR(null,cube.asString());
 const first=ar,track=ar.track,stale=track.onended;
 // View selection never acquires another device or resets the tracker.
 {
   const before=position(),session=ar.engine,epoch=ar.epoch,model=ar.physical;
   arAction('arview','twin');
   assert(ar.twin);assert.equal(ar.track,track);assert.equal(ar.engine,session);
   assert.equal(ar.physical,model);assert.equal(ar.epoch,epoch);assert.equal(requests,1);
   assert.equal($('#twin-angle').hidden,false);assert.equal($('#ar-views').hidden,false);
   assert.equal(readLocal('prefs').arView,'twin');
   arAction('arangle');assert(!$('#twin-adjust').hidden);
   const pitch=$('#twin-pitch');pitch.value=31;pitch.oninput();pitch.onchange();
   assert.equal(twinOptions(ar).pitch,31);
   arAction('arangledefault');assert.equal(twinOptions(ar).pitch,24);
   arAction('arview','camera');assert($('#twin-adjust').hidden);
   assert.equal(ar.track,track);assert.equal(ar.engine,session);assert.equal(requests,1);
   assert.equal(position(),before)
 }
 // The background is composited even before the first detector result.
 // A missing spot must never suppress the frame feather.
 {
   let draws=0;
   const camera={engine:ar.engine,background:{draw(ctx,keep,focus,margin,dpr,spot){
     assert.equal(keep.length,0);assert.equal(focus,0);assert.equal(spot,null);draws++
   }}};
   const display=ar.visual.sample(now);
   arOverlay(camera,{},display,1,now);
   camera.found=[];camera.paused=true;
   arOverlay(camera,{},display,1,now);
   assert.equal(draws,2)
 }
 // The written instruction must match this frame's mark, disappear on
 // stale geometry and switch to the layer cue as soon as green is seen.
 {
   const saved={hint,lessonNow,mode:prefs.mode,guide:prefs.guide};
   prefs.mode='demo';prefs.guide=true;lessonNow={};hint={seq:['B'],pos:0};
   const e=ar.engine;
   e.sync(cube.asString(),now,true);e.touched=now;ar.until=0;
   const model={o:192,f:460,c:[0,0,13],B:ARGeometry.axes([1,0,0],[0,1,0])};
   const t=ARGeometry.matrix(model,ARGeometry.front);
   const show=(f,fresh=true,known=9)=>{
     const d={f,quality:Array(9).fill(1),n:9,known,radius:40};
     const pose={d,t,panel:ARGeometry.front,k:2,opacity:1,loss:0,shape:ARGeometry.outline(t)};
     e.pose=[pose];
     const cue=arOrientation(ar,{poses:[pose],model,fresh},'B',now);
     arStatus(now,cue);
     return [cue,$('#ar-tip').textContent]
   };
   const [back,flip]=show('F');assert.equal(back.kind,'back');assert.match(flip,/Green.*Tilt.*side/);
   const [side,push]=show('L');assert.equal(side.kind,'strip');assert.match(push,/Push up.*90°/);
   const [edge,tilt]=show('L',true,5);assert.equal(edge.edge,1);assert.match(tilt,/marked side.*camera/);
   assert.equal(edge.name,'Green');
   assert.equal(show('L',false)[1],'','one missed frame should not ask for a different face');
   now+=550;ar.engine.touched=now;
   assert.equal(show('L',false)[1],'Show the green centre');
   ar.notice={text:'D · Inferred',until:now+830};
   const [gone,turn]=show('B');assert.equal(gone,null);assert.match(turn,/Green clockwise/);
   assert.equal(ar.orientation,null);
   assert.equal($('#ar-state').textContent,'D · Inferred');
   ar.notice=null;
   // Run the paint-time expiry first, then the camera update. The
   // very first matching face must clear the search without asking
   // for a second side. A camera interruption still needs verification.
   prefs.guide=false;
   const s=cube.asString(),offset=9*FACES.indexOf('F');
   const d={f:'F',colors:s.slice(offset,offset+9),quality:Array(9).fill(1),n:9,
     known:9,radius:40,score:30,rms:.03,boundary:1,shape:ARGeometry.outline(t)};
   const frame=()=>{e.feed([d],now);arStatus(now);return $('#ar-tip').textContent};
   frame();now+=740;e.feed([],now);arStatus(now);
   assert.doesNotMatch($('#ar-tip').textContent,/centre|neighbour/);
   now+=880;e.advance(now);assert.equal(e.stage,'recover');
   assert.equal(frame(),'');assert.equal($('#ar-state').textContent,'Tracking');
   e.interrupt();now+=90;assert.equal(frame(),'');
   now+=620;assert.match(frame(),/another centre/);
   hint=saved.hint;lessonNow=saved.lessonNow;prefs.mode=saved.mode;prefs.guide=saved.guide;
   e.interrupt()
 }
 await move('R','camera');now+=2500;
 const before=position();
 visible(false);window.emit('pagehide');
 is3D();assert.equal(track.stops,1);assert(first.worker.stopped);
 assert.equal(first.video.srcObject,null);assert(!ticking);
 assert.equal(readLocal('current').state,cube.asString());
 assert(!$('#toast').textContent);now+=3600000;
 visible(true);window.emit('pageshow',{persisted:true});
 assert.equal(requests,1);assert.equal(elapsed(),2500);assert(ticking);
 assert.match($('#toast').textContent,/3D/);assert(view.redrawn);
 assert.equal(position(),before);
 assert(!$('#guidance').innerHTML.includes('arpreview'));
 await move('U');assert.equal(active.index,2); // Immediately playable in 3D.
 controlTimer(false);
 const snapshot=position();
 // Starting AR again with a physical cube must still request a fresh scan.
 arAction('ar');
 const picker=$('#modal-body').innerHTML;
 assert.match(picker,/data-act="arstart"/);
 assert.match(picker,/data-act="archoose:twin"/);
 arAction('archoose','twin');assert.match($('.ar-how span').textContent,/Angle/);
 assert.match(picker,/highlighted row or column/);
 assert.doesNotMatch(picker,/teal arrows/i);
 assert.doesNotMatch(picker,/arrejoin|reconnect|arfile|ar-file|recording|beta/i);
 await arAction('arstart');
 assert.equal(ar.engine.stage,'scan');assert.equal(ar.engine.lock,null);
 assert(ar.twin);assert($('#ar-views').hidden);assert($('#twin-adjust').hidden);
 const scanSession=ar;stale();assert.equal(ar,scanSession);
 window.emit('pagehide');window.emit('pageshow',{persisted:true});
 is3D();assert.equal(position(),snapshot);assert(!ticking);
 // A late grant must be released without stealing a newer camera session.
 const original=media.getUserMedia,late=camera();
 let grant;
 media.getUserMedia=()=>new Promise(resolve=>grant=resolve);
 const pending=openAR();visible(false);visible(true);is3D();
 media.getUserMedia=original;await openAR();
 const next=ar;grant(late);await pending;
 assert.equal(late.track.stops,1);assert.equal(ar,next);assert.equal(ar.video.srcObject,next.media);
 // Only unintentional loss should trigger fallback.
 arAction('arpause');runAnimationFrame(0);runAnimationFrame(10000);assert.equal(ar,next);
 arAction('arpause');settings();runAnimationFrame(20000);assert.equal(ar,next);closeDialog();
 runAnimationFrame(20100);next.track.muted=true;runAnimationFrame(21000);assert.equal(ar,next);
 next.track.muted=false;next.video.currentTime+=1;runAnimationFrame(22000);assert.equal(ar,next);
 runAnimationFrame(25100);is3D();assert.equal(position(),snapshot);
 for(const fail of [a=>a.track.onended(),a=>a.media.oninactive(),a=>a.video.onended(),a=>a.video.onerror()]){
   await openAR();const stream=ar.media;fail(ar);is3D();
   assert.equal(stream.track.stops,1);assert(!ticking)
 }
 await openAR();ar.track.muted=true;runAnimationFrame(30000);runAnimationFrame(33100);is3D();
 await openAR();ar.video.pause();runAnimationFrame(40000);runAnimationFrame(43100);is3D();
 await openAR();arAction('arpause');ar.video.play=async()=>{throw Error('camera stopped')};
 arAction('arpause');await Promise.resolve();is3D();
 $('#lens video').play=async function(){this.paused=false};
 const liveCount=events.length;
 await openAR({});const recording=ar;visible(false);visible(true);
 assert.equal(ar,recording);assert(ar.paused);arAction('arpause');assert(!ar.paused);
 ar.video.onended();assert(ar.ended);assert.equal(ar,recording);exitAR();is3D();
 assert.equal(position(),snapshot);
 assert.equal(events.length,liveCount,'no analytics for replay');
 // Auto-correcting a guided regrip must restore both the move log
 // and the previous coaching step without interrupting the camera.
 await openAR(null,cube.asString());
 const checkpoint=position(),old=cube.asString(),e=ar.engine;
 const fromTurn=events.length;
 e.sync(old,now,true);
 const m=hint.seq[hint.pos]||'F';
 ar.visual.process=()=>{
    e.sync(Cube.fromString(old).move(inCentreFrame(m)).asString(),now,true);
    return {move:m,inferred:true}
 };
 arRead(ar,{faces:[]},ar.epoch,now);
 assert.equal(active.index,3);assert.equal(e.lock.state,cube.asString());
 ar.visual.process=()=>{e.sync(old,now,true);return {retract:m}};
 arRead(ar,{faces:[]},ar.epoch,now+200);
 assert.equal(checkpoint,position());assert.equal(e.stage,'live');
 assert.equal(events.slice(fromTurn).filter(x=>x.name==='AR First Turn').length,1);
 assert.equal(events.at(-1).name,'AR Turn Retracted');
 assert.equal(e.lock.state,cube.asString());assert.equal(readLocal('current').state,old);
 exitAR();
 const motionPreference=matchMedia;
 for(const reduced of [false,true]){
   matchMedia=()=>({matches:reduced});
   start(new Cube().move("R'"),'Physical cube',6,false);
   await openAR(null,cube.asString());
   assert.equal(ar.celebration,undefined);
   await move('R','camera');
   assert(goalMet);assert.equal(Number.isFinite(ar.celebration),!reduced);
   const time=ar.celebration;render();assert.equal(ar.celebration,time);
   exitAR()
 }
 matchMedia=motionPreference;
 // A verified replacement is an explicit choice. An obsolete button
 // cannot change the cube, and accepting archives the original attempt.
 await openAR(null,cube.asString());
 {
   const before=cube.asString(),held=ar.engine,ready=new Cube().move(demo).asString();
   held.sync(before,now,true);held.interrupt();
   let pending={count:2,next:'F',ready:null};
   held.recovery=()=>pending;
   arStatus(now);
   assert.equal($('#ar-state').textContent,'Out of sync');
   assert.match($('#ar-tip').textContent,/2\/6.*blue/);
   pending={count:6,ready};arStatus(now);
   assert.match($('#ar-tip').innerHTML,/Use new scan/);
   assert.equal(cube.asString(),before);
   pending=null;action('araccept');assert.equal(cube.asString(),before);
   pending={count:6,ready};action('araccept');
   assert.equal(ar.engine.stage,'live');assert.equal(cube.asString(),ready);
   assert.equal(archive[0].state,before);
   assert.equal(events.filter(x=>x.name==='AR Recovery Accepted').length,1);
   exitAR()
 }
 // The live track decides the initial Twin viewpoint, even if it
 // differs from the requested camera, its label or the preview mirror.
 {
   window.navigator={userAgent:'iPhone'};
   const startCamera=async(settings,label='',view='twin')=>{
     prefs.arView=view;
     const stream=camera();
     stream.track.getSettings=()=>settings;stream.track.label=label;
     media.getUserMedia=async()=>stream;
     await openAR(null,cube.asString());
     if(view==='camera')arAction('arview','twin');
     arAction('arangle');
     assert(!$('#twin-adjust').hidden)
   };
   const expectView=(opposite,pitch,yaw=0)=>{
     assert.deepEqual(twinOptions(ar),{opposite,pitch,yaw});
     assert.equal($('#twin-side').value,opposite?'opposite':'same');
     assert.equal(+$('#twin-pitch').value,pitch);
     assert.equal(+$('#twin-yaw').value,yaw)
   };
   prefs.mirror={rear:true,front:false};
   const rear={deviceId:'rear',facingMode:'environment'};
   await startCamera(rear,'Front camera');
   expectView(false,0);
   assert.equal(prefs.twinAngles.rear,undefined);
   const side=$('#twin-side'),yaw=$('#twin-yaw');
   side.value='opposite';side.onchange();
   yaw.value=-12;yaw.oninput();yaw.onchange();
   expectView(true,24,-12);
   assert.deepEqual(readLocal('prefs').twinAngles.rear,twinOptions(ar));
   exitAR();
   await startCamera({deviceId:'front',facingMode:'user'},'Back camera','camera');
   expectView(true,24);exitAR();
   await startCamera(rear);expectView(true,24,-12);exitAR();
   await startCamera({deviceId:'second'},'Back Ultra Wide Camera','camera');
   expectView(false,0);exitAR();
   // Without identifiers, keep the two directions independent. Without
   // even a label, use the direction requested for this particular stream.
   await startCamera({});expectView(true,24);exitAR();
   await startCamera({},'','camera');expectView(false,0);exitAR();
   await startCamera({facingMode:'environment'});expectView(false,0);exitAR();
   await startCamera({},'Front Camera');expectView(true,24);exitAR();
   // A camera picked by ID can have a name in the selector only.
   const savedId='device-7';
   media.enumerateDevices=async()=>[{kind:'videoinput',deviceId:savedId,label:'Front Camera'}];
   await CameraInput.choices({isConnected:true,replaceChildren(){}});
   prefs.cameraId=savedId;
   await startCamera({deviceId:'default'},'','camera');expectView(true,24);
   assert.equal(ar.twinDevice,savedId);
   arAction('arview','camera');
   prefs.cameraId='device-8';
   media.getUserMedia=async({video})=>{
     assert.equal(video.deviceId.exact,'device-8');
     const stream=camera();stream.track.label='Rear Camera';return stream
   };
   await switchCamera(ar);
   arAction('arview','twin');arAction('arangle');
   expectView(false,0);exitAR();
   console.log('Front and rear Twin defaults, Camera to Twin, anonymous inputs and saved viewpoint overrides passed.')
 }
 // The initial six-face scan transitions to live inside the tracker.
 events.length=0;
 media.getUserMedia=async()=>camera();
 prefs.arView='twin';
 await action('arstart');
 const state=cube.asString();
 ar.visual.process=()=>{ar.engine.sync(state,now,true);return {initial:state}};
 arRead(ar,{faces:[]},ar.epoch,now);
 assert.equal(events.map(x=>x.name).join(), 'AR Requested,AR Started,AR Synced');
 assert(events.every(x=>x.props.view==='Twin'));
 exitAR();
 media.getUserMedia=async()=>{throw Object.assign(Error('Sensitive label'),{name:'NotAllowedError'})};
 await action('arstart');
 assert.equal(events.at(-1).name,'Camera Failed');
 assert.equal(events.at(-1).props.reason,'Permission');
 assert(!/Sensitive|device-\d|[URFDLB]{54}/.test(JSON.stringify(events)));
 console.log('Camera interruptions, background and restore, stale requests, timers, pauses and recording replay passed.')
}
vm.runInNewContext(source.slice(0,source.indexOf("const saved=readLocal('current'"))+'\n('+test.toString()+')()',context)
 .catch(err=>{console.error(err);process.exitCode=1})
