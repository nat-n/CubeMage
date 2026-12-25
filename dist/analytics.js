// Production only. Use fixed event names and small categories. Never forward a
// DOM label, link, camera identifier, move, saved session or error message.
const CubeMetrics=(()=>{
 const live=typeof location!=='undefined'&&location.hostname==='cubemage.natn.io';
 const seen=new WeakMap(),counts=new WeakMap(),scanStarts=new WeakMap();
 const mode=()=>Object.hasOwn(modes,prefs.mode)?modes[prefs.mode][0]:'Other';
 const surface=()=>ar?(ar.twin?'Twin':'Camera'):'3D';
 const timing=ms=>ms<1000?'<1s':ms<5000?'1-5s':ms<15000?'5-15s':ms<60000?'15-60s':ms<180000?'1-3m':'3m+';
 const goalName=n=>Number.isInteger(n)&&n>=0&&n<=6?aimName(n):'Automatic';
 const lesson=id=>Object.hasOwn(course.byId,id)?course.byId[id].name:'Other';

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
    case 'lesson':return send('Lesson Opened',{lesson:lesson(v)});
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
   const steps=active.steps.slice(0,active.index);
   const assisted=steps.filter(s=>s.coached).length;
   const props={play:assisted===steps.length?'Coach':assisted?'Mixed':'Manual',
     hints:active.hints?'Yes':'No',duration:timing(elapsed())};
   if(!was&&goalMet){
     const goal=goalName(currentAim());
     send('Goal Reached',{...props,goal},active,'goal:'+goal)
   }
   if(cube.isSolved())send('Cube Solved',props,active)
 }
 function failed(error,source){
   const reason=error?.name==='NotAllowedError'?'Permission':error?.name==='NotFoundError'?'Missing':
     error?.name==='NotReadableError'?'Unavailable':'Other';
   send('Camera Failed',{source,reason})
 }
 const losses=new WeakMap();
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
   if(summary.seen)send('First Face Read',{},model);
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
 return {send,action,turn,failed,scanStart,scanned,scanProgress,tracking,lesson,timing}
})();
