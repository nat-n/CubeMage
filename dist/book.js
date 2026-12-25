// Directory clicks keep the existing lesson picker. Each address also has
// a real static document, including the interactive starting position.
const book=(()=>{
 const entry=document.body.dataset?.entry||'';
 const lesson=course.byId[entry.split(':')[1]];
 const solver=entry==='solver';
 const directory=!!entry&&!lesson&&!solver;
 const base=document.baseURI;
 const initialTitle=document.title;
 const rootTitle='CubeMage · Learn to solve a 3×3 Rubik’s Cube';
 let preview=!!lesson||solver,previousMode,position,showing=false,restoring=false;
 let homePath=directory?'':routes.url(entry)||'';
 function address(path,title,state,replace=false){
   const url=new URL(path,base);
   document.title=title;
   document.querySelector('link[rel=canonical]').href='https://cubemage.natn.io/'+path;
   if(location.pathname!==url.pathname||replace){
     window.history[replace?'replaceState':'pushState'](state,'',url)
   }
 }
 function nav(lessons){
   for(const a of $$('nav a'))a.classList.toggle('current',a.dataset.act===(lessons?'lessons':'practice'))
 }
 function show(act,title){
   if(!base)return;
   showing=true;nav(true);
   act=act.replace(/^backlist:/,'section:');
   if(!restoring)address(routes.url(act),act===entry?initialTitle:title+' · CubeMage',{browse:act})
 }
 function leave(){
   if(!showing||!base)return;
   showing=false;nav(preview&&!!lesson);
   if(!restoring)address(homePath,homePath?initialTitle:rootTitle,{},true)
 }
 function openDirectory(act){
   const [key,v]=act.split(':');
   if(key==='track')trackPage(+v);
   else if(key==='section')sectionPage(+v);
   else if(key==='algorithms')algorithmMenu();
   else if(key==='lesson')action(act);
   else lessons()
 }
 function init(){
   // Freeze the asset root before history pushes change the document URL.
   document.querySelector('base').href=base;
   if(directory){
     window.history.replaceState({browse:entry},'',location.href);
     document.getElementById('directory').remove();
     document.body.classList.remove('directory');
     openDirectory(entry)
   }
   window.addEventListener('popstate',e=>{
     restoring=true;
     try{
       const act=e.state?.browse;
       if(act&&routes.url(act))openDirectory(act);
       else{showing=false;nav(preview&&!!lesson);closeDialog()}
       document.title=act?$('#title').textContent+' · CubeMage':homePath?initialTitle:rootTitle;
       document.querySelector('link[rel=canonical]').href='https://cubemage.natn.io/'+(routes.url(act||'')||homePath)
     }finally{restoring=false}
   });
   document.body.classList.add('enhanced');
   if(lesson)metrics.send('Lesson Opened',metrics.lessonInfo(lesson.id));
   if(solver)metrics.send('Solver Opened')
 }
 function positionCube(){
   previousMode=prefs.mode;
   prefs.mode='demo';
   position=lesson&&!lesson.seed?course.initial(lesson):new Cube().move(demo);
   reset()
 }
 function reset(){
   start(position.clone(),lesson?.name||'Example cube',lesson?.goal??6,false,
     {lesson:lesson?.id,method:lesson?.path||'beginner'});
   if(view)view.draw()
 }
 function orient(){
   if(preview&&lesson&&(lesson.goal>=3||['daisy','petals'].includes(lesson.id)))view.frame=frame([.52,-1.15,.68])
 }
 function paint(){
   if(!preview||!lesson)return;
   const control=$('[data-act="page-demo"]');
   const label=auto?'Pause':goalMet?'Replay':active.index?'Resume':'Demonstrate';
   if(control.dataset.label!==label){
     control.dataset.label=label;
     control.innerHTML=icon(auto?'Pause':'CirclePlay')+label
   }
   const tokens=$$('#overview .formula b');
   tokens.forEach((b,i)=>b.classList.toggle('current',auto&&hint.seq.join()===lesson.seq.join()&&i===hint.pos))
 }
 // A shared page and its playback are a scratch cube. Only a deliberate
 // practice start, turn or successful scan promotes it to the saved session.
 function commit(mode){
   if(!preview)return;
   preview=false;
   homePath='';
   if(base)address('',rootTitle,{},true);
   document.body.classList.remove('reading');
   prefs.mode=mode||previousMode;
   storeLocal('prefs',prefs);
   nav(false);
   const prior=readLocal('current',null);
   if(prior&&!legal(prior.state)){
     archive=[{...prior,date:Date.now()},...readLocal('past',[])].slice(0,12);
     storeLocal('past',archive)
   }
   view?.resize()
 }
 function begin(alternative=false){
   if(!preview)return;
   stopAuto();
   if(busy){setTimeout(()=>begin(alternative),40);return}
   const mode=solver?'solve':['assess','challenge','guide'].includes(previousMode)?previousMode:'guide';
   commit(mode);
   start(lesson?.seed==='random'?course.initial(lesson):position.clone(),lesson?.name||'Example cube',lesson?.goal??6,false,
     {lesson:lesson?.id,alternative,method:lesson?.path||'beginner'});
   metrics.touch();
   if(lesson)metrics.send('Lesson Started',{...metrics.lessonInfo(lesson.id),variant:alternative?'Alternate':'Standard'});
   window.scrollTo(0,0)
 }
 function turn(){
   if(!preview)return;
   commit(solver?'solve':'guide');
   metrics.touch();
   if(lesson)metrics.send('Lesson Started',{...metrics.lessonInfo(lesson.id),variant:'Standard'})
 }
 async function share(){
   const link=new URL(routes.url(entry),base).href;
   try{await navigator.clipboard.writeText(link);toast('Link copied')}
   catch{modal('Share link','<input class="page-link" aria-label="Page link" readonly>');$('.page-link').value=link;$('.page-link').select()}
   metrics.send('Share Link',{page:solver?'Solver':'Lesson'})
 }
 function control(k){
   if(k==='share-page')return share();
   if(k==='page-demo'){
     if(auto)return autopilot();
     if(!ready())return;
     if(goalMet){reset();orient()}
     return autopilot()
   }
   if(k==='page-scan')return action('scan');
   if(k==='page-practise'||k==='page-solve'||k==='page-alt')return begin(k==='page-alt')
 }
 return {get preview(){return preview},get solve(){return solver},get entry(){return entry},get savedMode(){return previousMode},
  show,leave,init,positionCube,orient,paint,commit,turn,control}
})();
