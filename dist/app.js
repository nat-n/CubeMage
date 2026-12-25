// The site must keep working if either analytics script is blocked.
const metrics=typeof CubeMetrics==='undefined'?{
 send(){},action(){},turn(){},failed(){},scanStart(){},scanned(){},scanProgress(){},tracking(){},lessonInfo(){return {}},timing(){},end(){},pulse(){},touch(){},undo(){},resetGoal(){},mode(){}
}:CubeMetrics;
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
function icon(k,fill=false){
 return '<svg class="svg'+(fill?' fill':'')+'" aria-hidden="true" viewBox="0 0 24 24" fill="'+(fill?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+(ICONS[k]||'')+'</svg>'
}
$$('i[data-i]').forEach(i=>i.outerHTML=icon(i.dataset.i));
const button=(text,act,cls='primary',rest='')=>{
 const path=routes.url(act);
 const tag=path?'a':'button';
 return '<'+tag+(path?' href="'+path+'"':'')+' data-act="'+act+'" class="'+cls+'" '+rest+'>'+text+'</'+tag+'>'
};
const smallButton=(name,title,act)=>button(icon(name),act,'icon','aria-label="'+title+'" title="'+title+'"');
const pretty=m=>m.replace("'","′");
const dialog=$('#modal');
const projectToggle=$('#project-toggle');
const projectLinks=$('#project-links');
const linksOpen=()=>projectToggle.getAttribute('aria-expanded')==='true';
function closeLinks(){
 if(linksOpen())projectToggle.setAttribute('aria-expanded','false')
}
projectToggle.onclick=()=>{
 if(!linksOpen())metrics.send('Project Links Opened');
 projectToggle.setAttribute('aria-expanded',String(!linksOpen()))
};
projectLinks.onclick=closeLinks;
function dismissLinks(event){
 if(linksOpen()&&!event.target.closest('.wordmark'))closeLinks()
}
document.addEventListener('pointerdown',dismissLinks);
document.addEventListener('focusin',dismissLinks);
window.addEventListener('resize',()=>{if(linksOpen()&&!projectToggle.offsetWidth)closeLinks()});
const demo="B' D2 L' F2 R2 F' R F U F' L2 U' L2 B L2 D' L U'";
const prefs=readLocal('prefs',{letters:true,speed:1,guide:true});
prefs.markers??=true;
prefs.mode??='demo';prefs.method??='beginner';
let archive=readLocal('past',[]),active,cube,hint,view,goal,goalMet=false;
let busy=false,auto=false,playing=null,selected=null,modalPage='',clock=0,ticking=false,lastToast;
function save(){
 active.ms=elapsed();active.goal=goal;active.plan=hint;active.goalMet=goalMet;
 active.state=cube.asString();
 if(!book.preview)storeLocal('current',active);
}
// The session remembers the user's intent. Overlays and hidden tabs
// suspend the clock temporarily without clearing a deliberate pause.
const elapsed=()=>ticking?Math.max(0,Date.now()-clock):active.ms;
function freeze(){if(ticking){active.ms=elapsed();ticking=false}}
function tick(){
 const time=Math.floor(elapsed()/1000);
 const display=[Math.floor(time/60),time%60].map(x=>String(x).padStart(2,'0')).join(':');
 const digits=$('#timer');
 if(digits.textContent!==display)digits.textContent=display
}
function timerUI(){
 tick();
 const toggle=$('#timer-toggle'),done=goalMet||cube.isSolved();
 const state=done?'finished':active.timerState;
 if(toggle.dataset.state!==state){
   const title={ready:'Start timer',running:'Pause timer',paused:'Resume timer',finished:'Timer stopped'}[state];
   toggle.dataset.state=state;toggle.disabled=done;
   toggle.title=title;toggle.setAttribute('aria-label',title);
   $('#timer-symbol').innerHTML=icon(done?'Timer':state==='running'?'Pause':'Play',!done)
 }
 $('#timer-reset').disabled=!ticking&&!active.ms;
}
function resume(){
 if(!ticking&&!awaitingSolve()&&(!ar||ar.engine.stage!=='scan'&&!ar.paused&&!ar.manual&&!ar.ended&&ar.started)&&active.timerState==='running'&&!document.hidden&&!dialog.open&&!study&&!goalMet&&!cube.isSolved()){
   clock=Date.now()-active.ms;ticking=true
 }
}
function controlTimer(reset){
 if(dialog.open||study)return;
 if(reset){
   freeze();active.ms=0;
   active.timerRun=(active.timerRun||0)+1;
   if(active.timerState!=='paused')active.timerState='ready'
 }else{
   if(goalMet||cube.isSolved())return;
   if(active.timerState==='running'){
     freeze();active.timerState='paused'
   }else{
     active.timerState='running';resume()
   }
 }
 metrics.pulse(true);
 metrics.send('Timer Used',{action:reset?'Reset':active.timerState==='running'?'Start or resume':'Pause'});
 save();timerUI();
 if(goalMet||cube.isSolved()){ $('#guidance').innerHTML=finishedHTML();if(ar)arCoach() }
}
setInterval(tick,300);
function start(c,title,chosen=-1,backup=true,{keepView=false,...options}={}){
 if(backup)metrics.end('New session');
 if(ar&&!ar.applying)exitAR(false);
 stopAuto();closeDialog();hidePad();
 if(backup&&book.preview)book.commit(book.solve?'solve':undefined);
 else if(backup&&active){
   freeze();save();archive.unshift({...active,date:Date.now()});archive=archive.slice(0,12);storeLocal('past',archive)
 }
 cube=c;goal=chosen;reveal=0;
 active={initial:c.asString(),title,ms:0,timerState:'ready',steps:[],index:0,started:Date.now(),method:prefs.method,...options};
 hint=solvePlan(c);
 active.aim=prefs.mode==='assess'?6:targetFor(hint.stage,currentMethod());goalMet=met();
 ticking=false;
 metrics.resetGoal();
 if(view){
   if(!keepView)view.frame=selectedLesson()&&hint.stage>=3?frame([.52,-1.15,.68]):home();
   if(book.preview)book.orient();
   view.hint=null;view.spin=null;render()
 }
 save()
}
function restore(a){
 metrics.end('History');
 if(ar)exitAR(false);
 freeze();stopAuto();hidePad();closeDialog();
 active=a;reveal=0;active.method??='beginner';cube=Cube.fromString(a.state);goal=a.goal??-1;hint=recoverWatch(cube,a.plan??plan(cube),a);active.aim??=targetFor(hint.stage,active.method);goalMet=!!a.goalMet;
 active.timerState??=active.index?'running':'ready';
 metrics.resetGoal();
 resume();
 if(view){view.frame=home();view.hint=null;render();save()}
}
function met(){
 return goalReached(cube,currentAim())
}
function faceIcon(n){
 const t=n===0||n===3?[1,3,4,5,7]:n===2?[3,4,5]:n===5?[0,2,4,6,8]:range(0,9);
 return '<span class="face-icon" aria-hidden="true">'+range(0,9).map(i=>'<i '+(t.includes(i)?'class="on" style="--color:'+(n===6?PAL[FACES[i%6]]:n>=3?'#ffd63b':n===2?'#75a7ff':'#fff')+';--outline:'+(n===6?'#0001':n>=3?'#efb521':n===2?'#5287dc':'#8061f8')+'"':'')+'></i>').join('')+'</span>'
}
function toast(msg){
 clearTimeout(lastToast);$('#toast').textContent=msg;$('#toast').classList.add('show');lastToast=setTimeout(()=>$('#toast').classList.remove('show'),2500)
}
function turnText(m){
 const f=m[0],dir=m[1]==="'"?'counterclockwise':m[1]==='2'?'180°':'clockwise';
 if(hint.halfAt!=null&&hint.seq[hint.pos]===m)return 'Turn the <b>'+COLORS[f]+' face</b> another 90° '+dir+'.';
 const held=!!ar||active.title==='Physical cube'||dot(view.frame[2],home()[2])<.94;
 return 'Turn the <b>'+(held?COLORS[f]+' ('+f+')':NAMES[f])+' face</b> '+dir+'.'
}
function token(m,i,p){
 return '<button class="token '+(i===p?'now':i<p?'past':'')+'" data-act="peek:'+i+'" aria-label="'+(i<p?'Completed ':i===p?'Preview ':'View ')+pretty(m)+'" title="'+(i===p?'Preview on cube':CAP(NAMES[m[0]])+' face')+'">'+pretty(m)+(i<p?icon('Check'):'')+'</button>'
}
function render(){
 syncRoute();
 if(awaitingSolve())freeze();
 timerUI();$('#moves').textContent=active.index;$('#unit').textContent=active.index===1?'move':'moves';
 $('[data-act=undo]').disabled=!active.index;
 $('[data-act=redo]').disabled=active.index>=active.steps.length;
 const solved=cube.isSolved();
 renderGoal();
 lessonNow=solved||goalMet||awaitingSolve()?null:liveLesson(cube,hint);
 $('#guidance').innerHTML=solved||goalMet?finishedHTML():coachHTML();
 metrics.pulse();book.paint();
 centerStep();
 updateMarkers();view.draw();if(ar)arCoach();else if(arExitNotice)showARExit()
}
function delay(ms){return new Promise(r=>setTimeout(r,ms))}
const speed=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?0:1/prefs.speed;
// At 1× a guided quarter turn takes 900 ms (formerly 1350). Cut the
// quiet gap most so there is still time to read the arrow and follow the turn.
const autoPace={gap:260,unguidedGap:327,arrow:280,look:225,quarter:360,half:454};
const stepPace={arrow:320,look:340,quarter:470,half:611};
function stopAuto(){auto=false;playing=null}
function ready(){return !busy&&!auto&&!dialog.open&&!view?.gesture}
async function move(m,how='user',angle=0,cancel=false){
 if(busy||view.gesture)return;
 busy=true;
 const prior=structuredClone(hint),was=goalMet,automatic=auto,coach=how==='coach',undo=how==='undo'||how==='cameraUndo',redo=how==='redo';
 try{
  if(!cancel&&!undo&&!redo){
    if(was)metrics.resetGoal();
    metrics.touch()
  }
  if(!cancel&&!undo&&active.timerState==='ready'){
    active.timerState='running';resume();timerUI()
  }
  const pace=auto?autoPace:stepPace;
  if(coach&&prefs.guide){
    if(auto)view.hint=m; // Reveal the arrow as soon as the face comes into view.
    if(dot(normal[m[0]],view.frame[2])<.32)await view.look(view.target(m[0]),pace.look*speed());
    view.hint=m;view.draw();await delay(pace.arrow/prefs.speed);
  }
  const half=m[1]==='2';
  const duration=(coach?(half?pace.half:pace.quarter):(angle?145:225)*(half?1.3:1))*speed();
  if(how!=='camera'&&!ar)await view.turn(m,duration,angle,cancel);
  if(cancel){view.draw();return}
  if(book.preview&&!coach)book.turn();
  cube.move(inCentreFrame(m));
  if(undo){
   const step=active.steps[--active.index];
   hint=step.before;goalMet=step.goal===goal?step.was:met();
   if(how==='cameraUndo')active.steps.splice(active.index);
  }else if(redo){
   const step=active.steps[active.index++];hint=step.after;goalMet=step.goal===goal?step.met:met()
  }else{
   if(was||active.aim<0&&goal<0){
     active.aim=prefs.mode==='assess'?6:targetFor(stageOf(cube),currentMethod());
     if(was){goal=-1;delete active.lesson}
   }
   const pending=prior.seq[prior.pos];
   const followed=!was&&(m===pending||pending?.[1]==='2'&&pending[0]===m[0]);
   hint=was?solvePlan(cube):prefs.mode==='guide'?guideRoute(cube,prior,m,active,goal,lessonNow):nextRoute(cube,prior,m,active,goal);
   goalMet=met();
   active.steps.splice(active.index);
   active.steps.push({m,before:prior,after:hint,goal,met:goalMet,was,mode:prefs.mode,coached:coach,ms:elapsed(),timerRun:active.timerRun||0});active.index++;
   if(!followed||!hint.pos)reveal=0;
   const outcome=metrics.turn(how,was,automatic);
   completeLesson(outcome)
  }
  if(undo||redo){
   if(how==='cameraUndo')metrics.send('AR Turn Retracted',{},ar);
   else{if(undo)metrics.undo();metrics.send(redo?'Redo':'Undo',{},active)}
   reveal=0;
   if(!solving()&&(hint.solver||hint.custom&&!active.lesson&&hint.lessonId||goal>=0&&hint.stage>=0&&hint.stage<=goal&&isPairStage(hint.stage,currentMethod())&&goal===1&&hint.pair!=null))hint=solvePlan(cube);
   goalMet=met()
  }
  if(reveal>=3)reveal=prefs.mode==='challenge'?2:0;
  if(cube.isSolved()||goalMet){stopAuto();freeze()}else if(!active.index&&active.timerState!=='paused'){
    freeze();active.ms=0;active.timerState='ready'
  }else resume();
  if(ar&&how!=='camera'&&how!=='cameraUndo')arSyncManual();
  if(ar&&!undo&&!was&&goalMet&&!matchMedia('(prefers-reduced-motion: reduce)').matches)ar.celebration=performance.now();
  render();save()
 }finally{busy=false}
}
async function autopilot(){
 if(auto){metrics.send('Auto Paused');stopAuto();render();return}
 if(!ready()||goalMet||!hint.seq[hint.pos])return;
 metrics.send('Auto Started',{speed:[.5,1,1.5,2,3].includes(prefs.speed)?prefs.speed+'x':'Other'});
 let run={};auto=true;playing=run;render();
 while(playing===run&&!goalMet&&!cube.isSolved()&&hint.seq[hint.pos]){
   await move(hint.seq[hint.pos],'coach');
   if(playing===run&&hint.seq[hint.pos])await delay((prefs.guide?autoPace.gap:autoPace.unguidedGap)/prefs.speed)
 }
 if(run===playing){stopAuto();render()}
}
// Keep intermediate turns out of the timer, history, coach and solver.
// A single elapsed-time cursor catches up across dropped frames.
let finishScramble=null;
function scrambleSession(){
 const next=cube.clone(),turns=scramble();
 let duration=0;
 const frames=turns.map(m=>{
   const ms=m[1]==='2'?95:75;
   const frame={m,colors:next.asString(),at:duration,ms};
   next.move(m);duration+=ms;
   return frame
 });
 const commit=()=>start(next,'Scramble',-1,true,{keepView:true});
 if(!speed()||document.hidden){commit();return}
 freeze();solutionSearch.stop();busy=true;
 view.hint=view.marks=null;
 const button=$('[data-act=scramble]');
 button.disabled=true;
 $('main').setAttribute('aria-busy','true');
 let index=0;
 const finish=()=>{
   finishScramble=null;busy=false;button.disabled=false;
   $('main').removeAttribute('aria-busy');
   commit()
 };
 const draw=elapsed=>{
   while(index+1<frames.length&&frames[index+1].at<=elapsed)index++;
   const {m,colors,at,ms}=frames[index];
   const t=(elapsed-at)/ms;
   view.spin={m,colors,a:turnAngle(m)*t*t*(3-2*t)};
   view.draw()
 };
 // Even a sequence of 24 half-turns only takes 2280 ms.
 finishScramble=playTimeline(duration,draw,finish);
 draw(0)
}
async function preview(){
 if(ar){arPulse();return}
 if(!ready()||goalMet||!hint.seq[hint.pos])return;
 let m=hint.seq[hint.pos];
 if(view.hint===m){view.hint=null;view.draw();return}
 busy=true;
 if(dot(normal[m[0]],view.frame[2])<.45)await view.look(view.target(m[0]),300*speed());
 view.hint=m;render();busy=false
}
function hidePad(){
 selected=null;$('#pad').hidden=true;$('[data-act=pad]').setAttribute('aria-expanded','false')
}
function pad(f=null,slices=false,swap=false){
 if(!swap&&$('#pad').hidden===false&&selected===f){hidePad();return}
 if(!swap&&!ar)metrics.send('Turn Pad Opened',{source:f?'Face':'Toolbar'},active);
 selected=f;let p=$('#pad');p.hidden=false;$('[data-act=pad]').setAttribute('aria-expanded','true');
 const names={M:'Middle like L',E:'Equator like D',S:'Standing like F'};
 const kind=f?CAP(NAMES[f])+' face · '+CAP(COLORS[f]):slices?'Middle layers':'Move controls';
 const toggle=f?'':button(slices?'Faces':'Slices','padmode:'+(slices?'faces':'slices'),'pad-mode');
 const keys=f||(slices?'MES':'RLUDFB');
 p.innerHTML='<div class="line"><strong>'+kind+'</strong>'+toggle+smallButton('X','Close controls','closepad')+
   '</div><div class="movegrid '+(f||slices?'single':'')+'">'+["","'","2"].flatMap(x=>[...keys].map(y=>
   button((f?icon(x==="'"?'RotateCcw':'RotateCw'):'')+pretty(y+x),'turn:'+y+x,'','title="'+(names[y]||CAP(NAMES[y]))+' '+(x===''?'clockwise':x==='2'?'half-turn':'counterclockwise')+'"'))).join('')+'</div>'+
   (slices?'<p class="slice-key">M like L · E like D · S like F</p>':'')
}
function modal(title,body,page=''){
 if(ar)arSuspend();
 if(page!=='learn'&&page!=='modes'&&page!=='quiz')book.leave();
 stopAuto();freeze();modalPage=page;dialog.dataset.page=page;
 $('#modal-body').innerHTML='<div class="heading"><h2 id="title">'+title+'</h2>'+smallButton('X','Close','close')+'</div>'+body;
 if(!dialog.open)dialog.showModal();
 metrics.pulse();
 dialog.scrollTop=0;
}
function closeDialog(){
 book.leave();
 if(modalPage==='scan')stopCamera();
 modalPage='';if(dialog.open)dialog.close();
}
dialog.addEventListener('close',()=>{if(!dialog.open){book.leave();stopCamera();if(scan){scan.photo=null;if(scan.fromAR)scan.fromAR=null}if(ar)arReturn();resume();render()}});
dialog.addEventListener('click',e=>{if(e.target===dialog&&e.clientX!==0){const b=dialog.getBoundingClientRect();if(e.clientY<b.top||e.clientY>b.bottom||e.clientX<b.left||e.clientX>b.right)closeDialog()}});
function choose(i){
 const changed=goalMet||i!==goal||!!active.lesson;
 if(changed)metrics.end('Goal change');
 goal=i;delete active.lesson;active.alternative=false;reveal=0;
 hint=trainingPlan(cube,currentMethod(),goal);
 active.aim=prefs.mode==='assess'?6:targetFor(hint.stage,currentMethod());
 goalMet=met();if(changed)metrics.resetGoal();view.hint=null;closeDialog();render();save()
}
function settings(){
 const speeds=[.5,1,1.5,2,3].map(v=>button(v+'×','speed:'+v,prefs.speed===v?'on':'','aria-pressed="'+(prefs.speed===v)+'"')).join('');
 const switches=[['letters','Show face letters'],['guide','Show direction before coach turns'],['markers','Mark the piece and target slot']];
 modal('Settings','<div class="settings-list"><div class="setting speed-setting"><span>Turn speed</span><div class="segment" role="group" aria-label="Turn speed">'+speeds+'</div></div>'+
 switches.map(([k,label])=>'<label class="setting"><span>'+label+'</span><input type="checkbox" class="switch" id="'+k+'" '+(prefs[k]?'checked':'')+'></label>').join('')+
 '<div id="install-row">'+CubeMageInstall.row()+'</div><div class="project-links">'+projectLinks.innerHTML+'</div></div>'+
 '<div class="dialogfoot">'+button(icon('CircleHelp')+'How to play','help','neutral')+button('Done','close')+'</div>','settings');
 for(let [k] of switches)$('#'+k).onchange=e=>{prefs[k]=e.target.checked;metrics.send('Setting Changed',{setting:k,value:prefs[k]?'On':'Off'});storeLocal('prefs',prefs);updateMarkers();view.draw()}
}
function setSpeed(value){
 prefs.speed=value;storeLocal('prefs',prefs);
 for(const b of $$('.speed-setting button')){
   const on=b.dataset.act==='speed:'+value;
   b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))
 }
}
function help(){
 modal('How to practise','<div class="help"><h3>Turn or look around</h3><p>Swipe any row or column, including the middle, to turn it. Drag outside the cube to look around. Tap a face for precise turns. The crosshair returns you to the starting view.</p>'+
 '<h3>Camera and Twin</h3><p>With the cube between you and the camera, choose Twin to see the side in your hands. Switch views any time after scanning. Angle adjusts your viewpoint. A gold edge means move back towards the middle of the camera frame. If Twin holds still, tilt the cube until the camera can see another centre.</p><h3>Practise in AR</h3><p>Show all six faces without twisting a layer. Use Mirror to flip the preview and its arrows together. If a reading conflicts, show the highlighted centre again or rescan that face.</p>'+
 '<p>Push the highlighted strip along the straight arrow, or turn the face under a curved arrow. Two arrowheads on a strip mean a half turn. Keep the marked layer visible and pause briefly after the turn. When you follow an arrow, an inferred move is checked against the next clear view. If asked, tilt the whole cube a little to reveal a neighbouring centre. Use Log turn for a missed move or Undo to correct a reading. Leaving the app returns you to 3D.</p>'+
 '<h3>Time your practice</h3><p>The timer starts on your first move. Tap the time to start early, pause or resume. The circular arrow beside it resets only the time. A paused timer stays paused while you turn the cube.</p>'+
 '<h3>Read a move</h3><p>Keep white on top and blue towards you. The letters stay attached to the same centres as you rotate the view.</p>'+
 '<div class="row">'+[...'URFDLB'].map(f=>'<span><b>'+f+'</b> '+NAMES[f]+'</span>').join('')+'</div>'+
 '<p><b>R</b> means clockwise when looking directly at the right face. <b>R′</b> reverses it. <b>R2</b> is a half turn. On a keyboard, press the face letter. Hold Shift to reverse. M turns the middle like L, E like D and S like F. The letters follow the coloured centres.</p>'+
 '<h3>Find the piece</h3><p>Circles show where the stickers are now. Squares show where they belong. Match each circle to the square of the same colour. If the piece is in the right slot but flipped or twisted, you’ll see both shapes side by side. The goal may take several turns.</p>'+
 '<p>Face names follow the centres, even when you rotate the view. Tap Now or Piece goal to find those faces, or use the eye to hide the markings. Show next move reveals one turn.</p>'+
 '<h3>Why this works</h3><p>Explore a copy of the sequence. The coloured pieces change position or orientation. Select Restored to see which pieces move temporarily and come back. Tap a piece to trace it. Done returns to your original position.</p>'+
 '<h3>Adjust the help</h3><p>Tap the mode beside the goal. Solve searches for the shortest route to all six faces. Tap Quick solve to use the best route found so far or get one quickly. Guide hides the moves. Challenge starts with the goal alone. Hint buttons reveal one level at a time. In Assess, turn the virtual cube to record each move and open your review when ready.</p><h3>Follow the coach</h3><p>Tap the highlighted move to see its direction. Play move applies one turn. Auto continues to your goal. To follow along with a real cube, copy each turn before playing the next one.</p>'+
 '<p>Tap the goal to change it. Your own turns update the route automatically. Practice progress and history stay in this browser.</p></div>'+button('Got it','close','primary full'))
}
const drills=[demo,"R' D R F D F'","D R D' R' D' B' D B","B R D R' D' B'","R D R' D R D2 R'","R D R' D' R' B R2 D' R' D' R D R' B'","R D' R D R D R D' R' D' R2"];
function showHistory(){
 const moves=active.steps.slice(0,active.index).map(t=>pretty(t.m)).join(' ');
 modal('History','<h3>'+active.title+'</h3><p class="sub">'+active.index+(active.index===1?' move · ':' moves · ')+$('#timer').textContent+'</p>'+
 (moves?'<p class="log">'+moves+'</p>':'<p class="sub">Your turns will appear here.</p>')+
 (active.index?button(icon('ChartNoAxesColumn')+'Review solve','report','primary full'):'')+button(icon('ListRestart')+'Restart this session','restart','neutral full')+
 (archive.length?'<h3 style="margin:24px 0 8px">Previous sessions</h3>'+archive.map((a,i)=>button(faceIcon(a.plan.stage<0?6:a.plan.stage)+'<span>'+a.title+'<small>'+a.index+(a.index===1?' move · ':' moves · ')+new Date(a.date).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'</small></span>'+icon('ChevronRight'),'load:'+i,'listbtn')).join(''):''))
}
function focus(){
 const full=document.body.classList.toggle('focus');
 metrics.send('Expanded View',{value:full?'On':'Off'});
 const b=$('[data-act=focus]');b.innerHTML=icon(full?'Minimize':'Maximize');
 b.title=full?'Exit expanded view':'Expand cube';b.setAttribute('aria-label',b.title);hidePad();view.resize();window.scrollTo(0,0)
}
function action(act,input='pad'){
 if(finishScramble)return;
 let [k,v]=act.split(':'),i=Number(v);
 if(study)return studyAction(k,v);
 if(k==='share-page'||k.startsWith('page-'))return book.control(k);
 if(k.startsWith('ar')){metrics.action(k,v);return arAction(k,v)}
 if(k==='timer'||k==='reset-timer')return controlTimer(k==='reset-timer');
 if(k==='auto'&&!ar&&(prefs.mode==='demo'||solving()))return autopilot();
 if(k==='modes'&&busy&&auto){
   metrics.action(k,v);
   stopAuto();view.hint=null;
   const waitForTurn=()=>busy?setTimeout(waitForTurn,32):selectMode();
   waitForTurn();return
 }
 if(k==='close'){closeDialog();return}
 if(k==='focus'){if(ar?.manual)arAction('armanual');focus();return}
 if(busy||view.gesture)return;
 if(auto){stopAuto();render()}
 if(ar&&k==='scan')exitAR();
 if(ar&&['auto','step','scramble','reset','redo'].includes(k))return;
 if(ar&&k==='undo'){if(ar.engine.stage!=='scan')arAction('arundo');return}
 if(ar&&k==='turn'&&(ar.engine.stage==='scan'||!ar.manual))return;
 metrics.action(k,v);
 if(k.startsWith('scan'))return scanAction(k,v);
 if(k==='padmode')return pad(null,v==='slices',true);
 if(ar?.manual&&k!=='turn')arAction('armanual');
 if(k!=='turn'&&k!=='pad')hidePad();
 switch(k){
 case 'markers':prefs.markers=!prefs.markers;storeLocal('prefs',prefs);render();break;
 case 'aim':return aimAt(v);
 case 'explore':openStudy();break;
 case 'review-last':openStudy(0,true);break;
 case 'practice':closeDialog();window.scrollTo({top:0,behavior:'smooth'});break;
 case 'home':busy=true;view.hint=null;view.look(home(),350*speed()).finally(()=>{busy=false;render()});break;
 case 'turn':move(v,input);break;
 case 'step':if(!goalMet&&hint.seq[hint.pos])move(hint.seq[hint.pos],'coach');break;
 case 'undo':if(active.index)move(inverse(active.steps[active.index-1].m),'undo');break;
 case 'redo':if(active.index<active.steps.length)move(active.steps[active.index].m,'redo');break;
 case 'pad':pad();break;
 case 'scramble':scrambleSession();break;
 case 'reset':modal('Reset cube?','<p class="sub">Return to a solved cube or try this same starting position again. Your current session will stay in History.</p><div class="dialogfoot">'+button('Restart session','restart','neutral')+button('Solve & reset','solved')+'</div>');break;
 case 'solved':start(new Cube(),'Solved cube');break;
 case 'restart':start(Cube.fromString(active.initial),active.title,goal,true,{lesson:active.lesson,alternative:active.alternative,method:currentMethod()});break;
 case 'goal':goalMenu();break;
 case 'solve-info':solveInfo();break;
 case 'solve':
   if(!solving())break;
   if(v==='restart'){hint=blankRoute(cube);view.hint=null;closeDialog();render();save()}
   else solutionSearch.action(v);
   break;
 case 'choose':choose(i);break;
 case 'continue':choose(-1);if(active.index)resume();break;
 case 'peek':if(hint.pos===i)preview();else openStudy(i+1);break;
 case 'lessons':lessons();break;
 case 'algorithms':algorithmMenu();break;
 case 'lesson':lesson(v);break;
 default:trainingAction(k,v);break;
 case 'history':showHistory();break;
 case 'load':{
  freeze();save();let a=archive.splice(i,1)[0];
  if(book.preview){storeLocal('past',archive);book.commit()}
  else{archive.unshift({...active,date:Date.now()});storeLocal('past',archive)}
  restore(a);break
 }
 case 'settings':settings();break;
 case 'install':CubeMageInstall.open();break;
 case 'copy-link':CubeMageInstall.copy();break;
 case 'speed':setSpeed(i);break;
 case 'help':help();break
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b||b.disabled)return;
 const act=b.dataset.act;
 if(b.tagName==='A'){
   if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.button>0)return;
   if(act==='practice'&&book.preview)return;
   if(act.startsWith('lesson:')&&!ar&&navigator.onLine!==false)return;
   e.preventDefault()
 }
 action(act)
});
document.addEventListener('keydown',e=>{
 if(dialog.open||e.altKey||e.target?.tagName==='SELECT'||e.target?.tagName==='INPUT')return;
 const k=e.key.toUpperCase();
 if(finishScramble){if(k==='ESCAPE')finishScramble();return}
 if(linksOpen()&&k==='ESCAPE'){
   e.preventDefault();closeLinks();projectToggle.focus();return
 }
 if(study){
   if(k==='ESCAPE')studyAction('exit-study');
   if(k==='ARROWRIGHT'||k==='ARROWLEFT'){e.preventDefault();studyAction('walk',k==='ARROWRIGHT'?'next':'back')}
   return
 }
 if((e.ctrlKey||e.metaKey)&&k==='Z'){e.preventDefault();action(e.shiftKey?'redo':'undo');return}
 if(e.ctrlKey||e.metaKey)return;
 if(k==='ESCAPE'){if(ar&&ar.manual)arAction('armanual');else if(!$('#pad').hidden)hidePad();else if(document.body.classList.contains('focus'))focus();else {stopAuto();view.hint=null;render()}return}
 if((FACES+'MES').includes(k)&&k.length===1&&!e.repeat){e.preventDefault();action('turn:'+k+(e.shiftKey?"'":""),'keyboard')}
 if((k==='?'||k==='H')&&!busy)help()
});
function hideStudio(){
 finishScramble?.();
 solutionSearch.stop();
 if(ar)interruptAR(ar,true);
 freeze();stopAuto();save();
 if(study){study.play=false;drawStudy();return}
 if(modalPage==='scan')pauseScan()
}
function showStudio(){
 if(document.hidden)return;
 if(study){drawStudy();return}
 resume();render()
}
document.addEventListener('visibilitychange',()=>document.hidden?hideStudio():showStudio());
window.addEventListener('pagehide',()=>{hideStudio();stopCamera()});
window.addEventListener('pageshow',e=>{
 if(!e.persisted)return;
 // A linked exercise may have become the saved session while the previous
 // document was in the back-forward cache. Never overwrite it on return.
 if(!book.preview){
   const latest=readLocal('current',null);
   if(latest&&(latest.started!==active.started||latest.state!==active.state||latest.index!==active.index)){
     location.reload();return
   }
 }
 showStudio()
});
const saved=readLocal('current',null);
if(book.preview)book.positionCube();
else if(saved&&!legal(saved.state))restore(saved);else start(new Cube().move(demo),'Starter cube',-1,false);
view=new CubeView($('#cube'),()=>stateShown().asString(),()=>({...prefs,ready:()=>ready()&&!study?.play,inspect:!!study,orbited:()=>{metrics.send('Cube Rotated',{},active);study?drawStudy():render()},move:(m,a,c)=>{hidePad();move(m,'drag',a,c)},select:(f,p)=>study?pickPiece(p):f?pad(f):hidePad()}));
book.orient();book.init();render();document.fonts.ready.then(()=>view.draw())
