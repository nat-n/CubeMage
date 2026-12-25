// Production only. Use fixed event names and small categories. Never forward a
// DOM label, link, camera identifier, move, saved session or error message.
const CubeMetrics=(()=>{
 const live=typeof location!=='undefined'&&location.hostname==='cubemage.natn.io';
 const seen=new WeakMap(),counts=new WeakMap(),scanStarts=new WeakMap();
 const mode=()=>Object.hasOwn(modes,prefs.mode)?modes[prefs.mode][0]:'Other';
 const surface=()=>ar?(ar.twin?'Twin':'Camera'):'3D';
 const timing=ms=>ms<1000?'<1s':ms<5000?'1-5s':ms<15000?'5-15s':ms<60000?'15-60s':ms<180000?'1-3m':ms<300000?'3-5m':ms<600000?'5-10m':ms<1200000?'10-20m':'20m+';
 const goalName=n=>Number.isInteger(n)&&n>=0&&n<=6?aimName(n):'Automatic';

 // Scope frequent controls and milestones to their owning object. Repainting,
 // replaying an animation or undoing a turn must never inflate the totals.
 function send(name,props={},scope,key=name){
   if(!live)return;
   try{
     if(ar?.url||scan?.fromAR?.file||typeof window.plausible!=='function')return;
     if(scope){
       let keys=seen.get(scope);
       if(!keys){keys=new Set();seen.set(scope,keys)}
       if(keys.has(key))return;
       keys.add(key)
     }
     // Bound the inline stub's queue if a blocker prevents the script loading.
     if(window.plausible.q?.length>=64)return;
     const installed=window.navigator?.standalone||window.matchMedia?.('(display-mode: standalone)').matches;
     const method=active?.method;
     window.plausible(name,{props:{
       mode:mode(),view:surface(),display:installed?'Installed':'Browser',
       ...(prefs.mode!=='solve'&&Object.hasOwn(methods,method)?{method:methods[method]}:{}),
       ...props
     }})
   }catch{/* Analytics must never interrupt a turn, scan or navigation. */}
 }
 // One random sample per minute of engaged time. Keeping the offset across
 // mode changes avoids losing short visits and favours no particular view.
 const attempts=new WeakMap();
 let interval=null,lastInput=-Infinity,remaining=live?(1-Math.random())*60000:0;
 const numbers=n=>n<=10?String(n):n<=15?'11-15':n<=20?'16-20':n<=30?'21-30':n<=50?'31-50':n<=80?'51-80':n<=120?'81-120':'121+';
 function lessonInfo(id){
   if(!Object.hasOwn(course.byId,id))return {};
   const l=course.byId[id];
   return {lesson:routes.name(l),track:course.tracks[l.track][0],section:course.sections[l.section].title}
 }
 function resetGoal(){
   if(!live||!active)return;
   const prev=attempts.get(active);
   attempts.set(active,{from:active.index,initial:cube.asString(),hints:active.hints||0,undos:0,
     goalMs:0,totalMs:prev?.totalMs||0,totalUndos:prev?.totalUndos||0,engaged:false,done:false})
 }
 function pulse(input=false){
   if(!live)return;
   try{
     const now=Date.now();
     if(interval){
       const dt=Math.max(0,Math.min(now,interval.until)-interval.at);
       // A suspended browser must not emit a burst of missed samples.
       if(dt&&dt<=60000){
         if(interval.attempt){interval.attempt.goalMs+=dt;interval.attempt.totalMs+=dt}
         remaining-=dt;
         if(remaining<=0){send('Active Minute',interval.props);remaining+=60000}
       }
     }
     interval=null;
     if(input)lastInput=now;
     if(!active||document.hidden||ar?.url||ar?.suspended||ar?.paused||ar?.ended||ar?.manual)return;
     let activity,unattended=false;
     if(dialog.open){
       if(modalPage!=='scan'||!scan||!['live','edit','still','photo'].includes(scan.mode))return;
       activity='Scanning'
     }else if(study){
       if(!study.play)return;
       activity='Playback';unattended=true
     }else if(ar?.engine?.stage==='scan'){
       if(!ar.started)return;
       activity='Scanning'
     }else{
       if(goalMet||awaitingSolve()||active.timerState==='paused'||ar&&!ar.started)return;
       if(auto){activity='Playback';unattended=true}
       else if(!book.preview&&(ticking||attempts.get(active)?.engaged||ar))activity='Practice';
       else return
     }
     const until=unattended?Infinity:lastInput+60000;
     if(now>=until)return;
     const scanning=activity==='Scanning';
     const props={activity,mode:mode(),view:surface(),...(!scanning?{goal:goalName(currentAim()),...lessonInfo(active.lesson)}:{})};
     if(!solving()&&Object.hasOwn(methods,active.method))props.method=methods[active.method];
     interval={at:now,until,props,attempt:scanning||book.preview?null:attempts.get(active)}
   }catch{interval=null}
 }
 function touch(){
   if(!live)return;
   const a=attempts.get(active);
   if(a&&!book.preview&&!goalMet)a.engaged=true;
   pulse(true)
 }
 function undo(){
   const a=attempts.get(active);if(!a)return;
   a.undos++;a.totalUndos++;
   if(active.index<a.from){a.from=active.index;a.initial=cube.asString()}
 }
 function stats(a,whole=false,complete=false){
   const from=whole?0:a.from,steps=active.steps.slice(from,active.index);
   const assisted=steps.filter(s=>s.coached).length;
   const hints=Math.max(0,(active.hints||0)-(whole?0:a.hints));
   const independent=steps.length&&!hints&&steps.every(s=>!s.coached&&['assess','challenge'].includes(s.mode));
   const props={...lessonInfo(active.lesson),goal:goalName(whole?6:currentAim()),
     play:!assisted?'Manual':assisted===steps.length?'Coach':'Mixed',independent:independent?'Yes':'No',
     moves:numbers(steps.length),coachMoves:numbers(assisted),undos:numbers(whole?a.totalUndos:a.undos),
     hints:hints?'Yes':'No',hintCount:numbers(hints),duration:timing(whole?a.totalMs:a.goalMs)};
   if(complete){
     // Compare against the same reference route as the on-device review.
     // Only export a coarse difference. No position or moves leave the device.
     const reference=referenceLength({initial:whole?active.initial:a.initial,method:active.method,steps,
       lesson:from?null:active.lesson,alternative:active.alternative},whole?6:currentAim());
     if(reference>0){
       const delta=steps.length-reference;
       props.efficiency=delta<0?'Shorter':delta===0?'Matched':delta<=3?'1-3 extra':delta<=10?'4-10 extra':'11+ extra'
     }
   }
   return props
 }
 function end(reason){
   if(!live||!active||book.preview)return;
   try{
     pulse();interval=null;
     const a=attempts.get(active);
     if(!a||a.done||goalMet||!a.engaged)return;
     if(active.index>a.from||a.undos||a.goalMs>=5000||active.hints>a.hints){
       send('Attempt Abandoned',{...stats(a),reason},a)
     }
     a.done=true
   }catch{}
 }
 if(live){
   for(const event of ['pointerdown','keydown','input'])document.addEventListener(event,()=>pulse(true),true);
   document.addEventListener('visibilitychange',()=>pulse());
   setInterval(()=>pulse(),1000)
 }
 const buttons={
   scramble:'Scramble',restart:'Restart Session',solved:'Reset Cube',continue:'Continue Training',
   modes:'Coach Modes Opened',goal:'Goals Opened',methods:'Methods Opened',
   lessons:'Lessons Opened',surprise:'Random Challenge',report:'Review Opened',
   history:'History Opened',load:'History Restored',settings:'Settings Opened',help:'Help Opened',
   install:'Install Clicked','copy-link':'Copy Link Clicked',scan:'Scan Opened',
   scancam:'Scan Camera Requested',scanmanual:'Manual Entry',scanphoto:'Photo Picker Opened',
   scanclear:'Scan Restarted',aredit:'AR Scan Editor',arrescan:'AR Rescan',arpreview:'AR Preview'
 };
 const tools={
   home:'Recenter',markers:'Markers',aim:'Find piece',padmode:'Layer picker',peek:'Move preview',
   unhint:'Hide hints','solve-info':'Solve info',reset:'Reset options',practice:'Practice tab',
   track:'Track',section:'Section',walk:'Playback',filter:'Piece filter',seek:'Seek',
   scanpause:'Pause scan',scanedit:'Edit face',scanrotate:'Rotate face',scanremove:'Clear face',
   scanunlock:'Unlock faces',scanrescan:'Rescan face',scancrop:'Crop photo',scansnap:'Take snapshot',
   scanaccept:'Accept photo',scansave:'Save face',arclear:'Rescan AR face',arzoom:'Toggle framing',
   arangle:'Twin angle',arangledefault:'Reset angle',arpause:'Pause or resume AR'
 };
 function action(k,v){
   if(Object.hasOwn(buttons,k))return send(buttons[k]);
   if(Object.hasOwn(tools,k))return send('Tool Used',{tool:tools[k]},study||ar||active,k);
   switch(k){
    case 'choose':return send('Goal Selected',{goal:goalName(+v)});
    case 'lesson':return send('Lesson Opened',lessonInfo(v));
    case 'speed':if([.5,1,1.5,2,3].includes(+v)&&prefs.speed!==+v)send('Speed Changed',{speed:+v+'x'});break;
    case 'ar':if(ar)send('AR Exited',{phase:ar.engine.stage==='scan'?'Scan':'Practice'});
              else if(!busy&&!view.gesture)send('AR Opened');break;
    case 'arstart':return send('AR Requested',{view:prefs.arView==='twin'?'Twin':'Camera'});
    case 'archoose':if(prefs.arView!==v)send('AR View Chosen',{view:v==='twin'?'Twin':'Camera'});break;
    case 'armanual':if(ar&&!ar.manual)send('AR Log Turn Opened',{},ar);break;
    case 'solve':if(v==='restart')send('Solve Restarted');break
   }
 }
 function turn(how,was,automatic){
   if(!live)return;
   pulse(true);
   if(book.preview){
     if(!was&&goalMet)send('Demonstration Completed',lessonInfo(active.lesson),active);
     return
   }
   if(how==='coach'){
     if(!automatic)send('Play Move',{},active)
   }else{
     const input=how==='camera'?'Camera':ar?'Log turn':how==='drag'?'Drag':how==='keyboard'?'Keyboard':'Pad';
     const count=(counts.get(active)||0)+1;
     counts.set(active,count);
     if(count===1)send('First Turn',{input});
     if(count===10)send('Ten Turns',{input});
     if(ar)send(how==='camera'?'AR First Turn':'AR Manual Turn',{},ar.engine)
   }
   if((was||!goalMet)&&!cube.isSolved())return;
   try{
     const a=attempts.get(active);if(!a)return;
     a.done=true;
     const props=stats(a,false,true);
     if(!was&&goalMet)send('Goal Reached',props,active,'goal:'+props.goal);
     if(cube.isSolved())send('Cube Solved',a.from||currentAim()!==6?stats(a,true,true):props,active);
     return props
   }catch{return {}}
 }
 function failed(error,source){
   const reason=error?.name==='NotAllowedError'?'Permission':error?.name==='NotFoundError'?'Missing':
     error?.name==='NotReadableError'?'Unavailable':'Other';
   send('Camera Failed',{source,reason})
 }
 const losses=new WeakMap(),scanSeen=new WeakMap();
 function tracking(engine,was){
   if(was==='live'&&engine.stage==='recover'){
     losses.set(engine,Date.now());
     send('AR Tracking Lost',{},engine)
   }else if(engine.stage==='live'&&losses.has(engine)){
     send('AR Recovered',{wait:timing(Date.now()-losses.get(engine))},engine);
     losses.delete(engine)
   }
 }
 function scanStart(model){
   if(!scanStarts.has(model))scanStarts.set(model,Date.now())
 }
 function scanned(model,source){
   const start=scanStarts.get(model);
   send(source?'Scan Completed':'AR Synced',{
     ...(source?{source}:{}),...(start?{duration:timing(Date.now()-start)}:{})
   },model)
 }
 function scanProgress(model,summary){
   if(summary.seen){
     if(scanSeen.get(model)!==summary.seen){scanSeen.set(model,summary.seen);pulse(true)}
     send('First Face Read',{},model)
   }
   if(model.result.status==='conflict')send('Scan Conflict',{},model)
 }
 function link(e){
   const key=e.target.closest('[data-project]')?.dataset.project;
   if(key==='github'||key==='coffee')send(key==='github'?'GitHub Clicked':'Coffee Clicked',
     {placement:dialog.open?'Settings':'Header'})
 }
 document.addEventListener('click',link);
 document.addEventListener('auxclick',e=>{if(e.button===1)link(e)});
 window.addEventListener('appinstalled',()=>send('App Installed'));
 return {send,action,turn,failed,scanStart,scanned,scanProgress,tracking,lessonInfo,timing,pulse,touch,undo,resetGoal,end,
   mode:()=>mode()}
})();
