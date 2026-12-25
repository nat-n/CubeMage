const learning={completed:{},quizzes:{},...readLocal('learning',{})};
let reveal=0,quizState=null,returnToLesson=null,filterText='',sectionScroll=0;
const level=()=>prefs.mode==='demo'||solving()?4:prefs.mode==='assess'?0:Math.max(prefs.mode==='guide'?2:0,reveal);
const showPiece=()=>level()>0;
const currentAim=()=>solving()?6:goal>=0?goal:active.aim??targetFor(hint.stage,currentMethod());
function modeChip(id=prefs.mode){return icon(modes[id][1])+modes[id][0]+icon('ChevronDown')}
function selectMode(back){
 returnToLesson=back||null;
 modal('Coaching mode','<p class="sub">Change the help you see at any time. Your cube and moves stay in place.</p>'+
 Object.entries(modes).map(([id,[name,svg,desc]])=>button(icon(svg)+'<span>'+name+'<small>'+desc+'</small></span>'+(prefs.mode===id?icon('Check'):''),'mode:'+id,'choice '+(prefs.mode===id?'on':''),'aria-pressed="'+(prefs.mode===id)+'"')).join('')+
 '<div class="mode-note">The goal menu lets you change solving methods. You can use any mode with a scanned cube.</div>','modes')
}
function changeMode(id){
 const wasSolving=solving(),changed=prefs.mode!==id,previous=metrics.mode();
 prefs.mode=id;storeLocal('prefs',prefs);view.hint=null;reveal=0;stopAuto();
 if(changed)metrics.send('Mode Changed',{previous});
 const back=returnToLesson;returnToLesson=null;
 if(wasSolving!==solving()){
   hint=solvePlan(cube);
   goalMet=met()
 }
 if(!back&&goal===-1&&!goalMet&&id==='assess')active.aim=6;
 if(!back&&!solving()&&goal===-1&&!goalMet&&id!=='assess'&&active.aim===6&&hint.stage<5)active.aim=targetFor(hint.stage,currentMethod());
 render();save();if(back)lesson(back);else closeDialog()
}
function aimName(s,path=currentMethod()){
 if(path!=='beginner'&&s===2)return 'First two layers';
 if(path==='full'&&s===4)return 'Orient yellow';
 return stages[Math.max(0,s)].name
}
function aimInfo(s,path=currentMethod()){
 if(path!=='beginner'&&s===2)return 'Complete the white layer and all four middle edges.';
 return stages[Math.max(0,s)].info
}
function renderGoal(){
 const path=currentMethod(),l=selectedLesson(),solved=cube.isSolved(),aim=currentAim();
 $('#mode').innerHTML=modeChip();
 $('#mode').setAttribute('aria-label','Coaching mode, '+modes[prefs.mode][0]);
 $('#coach').dataset.mode=prefs.mode;
 if(solving()){$('#goal').innerHTML=solveHeading(solved);return}
 const quiet=prefs.mode==='assess'||prefs.mode==='challenge'&&level()<2;
 let s=solved?6:goalMet||quiet?aim:Math.min(aim,targetFor(hint.stage,path));
 const pairs=s===2&&path!=='beginner';
 const n=solved||goalMet?4:pairs?cfop.pairCount(cube):count(cube,s);
 const title=solved?'Cube solved':l&&!quiet&&!l.seed?l.name:aimName(s);
 let message=solved?'All six faces match':goalMet?'Goal reached':prefs.mode==='assess'?'Assessing your solve':quiet?'Find your own route':(l&&!quiet&&!l.seed?aimName(aim):n+' of 4 '+(pairs?'pairs placed':stages[s].unit));
 const crossProgress=prefs.mode==='guide'&&s===0&&!hint.custom&&!goalMet&&!solved;
 if(crossProgress)message=l&&!l.seed?'White cross · '+n+' of 4':n+' of 4 edges aligned';
 if(!quiet&&!l&&s===6&&hint.stage<6&&!solved&&!goalMet)message='Match all six faces';
 $('#goal').innerHTML=button(faceIcon(s)+'<span><strong>'+title+'</strong><small>'+message+'</small></span>'+icon('ChevronDown'),'goal','goal-btn','title="Choose goal and method"')+
 (quiet?'':'<div class="progress" aria-hidden="true">'+(l&&!l.seed&&!crossProgress?'<span style="background:linear-gradient(90deg,var(--purple) '+(goalMet||solved?100:100*hint.pos/hint.seq.length)+'%,#ececf4 0)"></span>':upper.map(i=>'<span class="'+(i<n?'done':'')+'"></span>').join(''))+'</div>')+
 (aim>s&&!goalMet&&!l&&!quiet?'<div class="target-line">'+icon('Target')+'Goal · '+aimName(aim)+'</div>':'')
}
function crossFeedback(){
 const last=active.steps[active.index-1];
 if(!last||last.was||last.before.stage!==0||last.before.custom||last.before.solver)return '';
 const before=cube.clone().move(inCentreFrame(inverse(last.m)));
 const done=text=>'<div role="status" class="placed">'+icon('CheckCircle2')+text+'</div>';
 if(count(before,0)===4)return '';
 if(count(cube,0)===4)return done('White cross complete');
 const prev=liveLesson(before,last.before);
 if(!prev)return '';
 const p=tutor.focus(prev,last.before.pos).p;
 if(tutor.atHome(before,p)||!tutor.atHome(cube,p))return '';
 return done(CAP(p.name)+' aligned')
}
function crossPrompt(l){
 const last=active.steps[active.index-1];
 if(hint.watch&&last&&sliceTurns[last.m[0]])return 'The middle turn moved the centres. Keep working on the '+tutor.focus(l,hint.pos).p.name+' edge. Tap Now to find it again.';
 const ready=l.pool.filter(p=>tutor.atHome(cube,p));
 const moved=l.pool.filter(p=>tutor.atHome(l.first,p)&&!tutor.atHome(cube,p));
 if(moved.length&&hint.pos)return 'Keep working on the '+tutor.focus(l,hint.pos).p.name+' edge. The displaced '+(moved.length===1?'edge lines':'edges line')+' up again by the end.';
 const movesAgain=ready.some(p=>l.states.slice(hint.pos+1).some(state=>!tutor.atHome(state,p)));
 const rule=movesAgain?'Other edges can move. Line all four up again by the end.':
   ready.length?'Keep the aligned '+(ready.length===1?'edge':'edges')+' in place. Corners can move freely.':'Corners can move freely. Each side colour must match its centre.';
 return (prefs.markers?'Match each circle to the square of the same colour. ':'Match both stickers to their centres. ')+rule
}
function coachHTML(){
 if(solving())return solutionHTML();
 if(prefs.mode==='demo')return guidanceHTML();
 const a=currentAim(),l=lessonNow,k=level(),guide=prefs.mode==='guide';
 const note=(title,body)=>'<div class="prompt"><strong>'+title+'</strong><p>'+body+'</p></div>';
 if(prefs.mode==='assess')return note('Solve at your own pace',aimInfo(a)+(ar?' Only confirmed turns are recorded.':active.title==='Physical cube'?' Enter your turns here for review.':' Your turns are recorded here for review.'))+button(icon('ChartNoAxesColumn')+'Review so far','report','neutral full',''+(!active.index?'disabled':''));
 let out=k?(guide?crossFeedback():'')+focusCard():'';
 if(!k)out+=note('Your challenge',aimInfo(a));
 else if(k===1)out+=note('Find the piece','Match each circle to the square of the same colour. It may take several turns.');
 else if(k===2&&crossLesson(l))out+=note('Build the white cross',crossPrompt(l));
 else if(k===2)out+=note(selectedLesson()?.name===l.name?(l.pair!=null?'Pair and insert':'The technique'):l.name,l.why);
 else if(k===3)out+=note('Next move · '+pretty(hint.seq[hint.pos]),turnText(hint.seq[hint.pos])+' '+tutor.describe(l,hint.pos));
 else if(k===4)out+='<div class="hint-seq"><div class="line"><strong>'+l.name+'</strong><span class="caption">'+(hint.pos+1)+' / '+hint.seq.length+'</span></div><div class="seq">'+hint.seq.map((m,j)=>token(m,j,hint.pos)).join('')+'</div></div>';
 const labels=['Get a hint','Show technique','Show next move','Show sequence','Why this works'];
 const reset=k>(guide?2:0)?button('Hide hints','unhint','neutral'):'';
 return out+'<div class="buttons hint-buttons">'+button(icon('Lightbulb')+labels[k],k===4?'explore':'reveal','primary')+reset+'</div>'
}
function giveHint(){
 metrics.touch();
 reveal=Math.min(4,level()+1);active.hints=(active.hints||0)+1;save();render();
 metrics.send('Hint Requested',{level:['','Piece','Technique','Next move','Sequence'][reveal]},active,'hint:'+reveal);
 if(reveal===3)preview()
}
function completeLesson(outcome){
 if(book.preview||solving()||!active.lesson||active.credited||!active.index||!goalMet)return;
 active.credited=true;
 metrics.send('Lesson Completed',{...metrics.lessonInfo(active.lesson),...outcome});
 const rec=learning.completed[active.lesson]||{attempts:0};
 rec.attempts++;rec.independent||=!active.hints&&active.steps.slice(0,active.index).every(s=>!s.coached&&['assess','challenge'].includes(s.mode));
 learning.completed[active.lesson]=rec;storeLocal('learning',learning)
}
function finishedHTML(){
 const l=solving()?null:selectedLesson(),solved=cube.isSolved(),assess=prefs.mode==='assess';
 const next=l&&course.list[course.list.indexOf(l)+1];
 const title=l?'Lesson complete':solved?(active.index?'Cube solved':'Ready to practise?'):'Goal reached';
 const subtitle=l?l.name+' · ':'';const text=active.index?subtitle+active.index+(active.index===1?' move':' moves')+' · '+$('#timer').textContent:'Scramble the cube or choose a lesson.';
 const report=active.index?button(icon('ChartNoAxesColumn')+'Review solve','report',assess?'primary full':'text-btn'):'';
 const again=button(icon('Repeat')+'Retry','restart','neutral');
 const proceed=l&&next?button('Next lesson','lesson:'+next.id):solved?button('Scramble cube','scramble'):button('Continue training','continue');
 const step=active.steps[active.index-1];
 const milestone=!l&&!solved&&goalMet;
 return '<div class="won"'+(milestone?' data-milestone':'')+'>'+icon(solved?'Trophy':'CheckCircle2')+'<h2>'+title+'</h2><p>'+text+'</p>'+
 (assess?report:'')+'<div class="buttons">'+(l?again:'')+proceed+'</div>'+(!assess?report:'')+
 ((prefs.mode==='demo'||solving())&&step&&step.before.seq[step.before.pos]===step.m?button(icon('Lightbulb')+'Review last sequence','review-last','text-btn'):'')+'</div>'
}
function report(){
 const g=currentAim(),r=performanceNotes(active,g),l=course.byId[r.rec],scanned=active.title==='Physical cube';
 const type=g===6&&active.steps[0]?.before?.solver;
 const comparison=type==='optimal'?'Optimal route':type==='fast'?'Quick route':'Coach route';
 const stat=(value,title)=>'<div><b>'+value+'</b><small>'+title+'</small></div>';
 modal(r.finish?'Solve review':'Progress review','<p class="sub">'+(solving()?'Whole cube · Solve':(selectedLesson()?.name||aimName(g))+' · '+(selectedLesson()&&!selectedLesson().seed?'Practice drill':methods[currentMethod()]))+'</p>'+
 '<div class="stats">'+stat(active.index,'Your moves')+stat($('#timer').textContent,'Time')+stat(r.benchmark,comparison)+'</div>'+
 '<p class="mode-note">'+(r.assisted||active.hints?r.assisted+' coach move'+(r.assisted===1?'':'s')+' · '+(active.hints||0)+' hint'+(active.hints===1?'':'s')+'. ':'')+'Half turns count once. '+(type==='optimal'?'The optimal count is for the starting position.':g===0?'The comparison is for the white cross.':'The coach route is one solution and may be longer than yours.')+(scanned?' The review includes only recorded turns.':'')+'</p>'+
 '<div class="notes">'+r.notes.map(t=>'<p>'+icon('ChartNoAxesColumn')+'<span>'+t+'</span></p>').join('')+'</div>'+
 '<details class="move-log"><summary>Your turns</summary><p class="log">'+active.steps.slice(0,active.index).map((s,i)=>'<span><small>'+(i+1)+'</small> '+pretty(s.m)+'</span>').join(' ')+'</p></details>'+
 '<h3>Suggested practice</h3>'+button(faceIcon(l.goal)+'<span>'+l.name+'<small>'+course.sections[l.section].title+'</small></span>'+icon('ChevronRight'),'lesson:'+l.id,'listbtn')+
 '<div class="dialogfoot">'+button('Try again','restart','neutral')+button(r.finish?'Done':'Resume','close')+'</div>','report')
}
function methodMenu(){
 modal('Solving method','<p class="sub">Choose how to solve this cube. Changing method leaves the current lesson and keeps all your turns.</p>'+
 Object.entries(methods).map(([id,name])=>button(icon('Layers')+'<span>'+name+'<small>'+paths[id]+'</small></span>'+(id===currentMethod()?icon('Check'):''),'method:'+id,'choice '+(id===currentMethod()?'on':''))).join(''),'method')
}
function goalMenu(){
 const l=selectedLesson(),now=stageOf(cube);
 const menu=button(icon('Layers')+'<span>'+methods[currentMethod()]+'<small>Change solving method</small></span>'+icon('ChevronRight'),'methods','choice on');
 const goals=[-1,0,1,2,3,4,5,6].map(i=>button((i===-1?icon('Sparkles'):faceIcon(i))+'<span>'+(i===-1?'Coach’s choice':aimName(i))+'<small>'+(i===-1?'Start with the next unfinished stage.':(now<0||i<now?'Complete · ':'')+aimInfo(i))+'</small></span>'+(goal===i?icon('Check'):''),'choose:'+i,'choice')).join('');
 modal('Choose a goal',menu+(l?'<p class="mode-note">Choosing a new goal ends this drill and keeps the current cube.</p>':'')+goals,'goals')
}
function startLesson(id,alternative=false){
 const l=course.byId[id];if(!l)return;
 start(course.initial(l),l.name,l.goal,true,{lesson:id,alternative,method:l.path||'beginner'});
 metrics.touch();
 metrics.send('Lesson Started',{...metrics.lessonInfo(id),variant:alternative?'Alternate':'Standard'});
 window.scrollTo(0,0)
}
function trainingAction(k,v){
 switch(k){
 case 'modes':selectMode(v);break;
 case 'mode':changeMode(v);break;
 case 'method':{
   const changed=v!==currentMethod();
   prefs.method=v;storeLocal('prefs',prefs);active.method=v;
   if(changed)metrics.send('Method Changed');
   choose(-1);break
 }
 case 'methods':methodMenu();break;
 case 'report':report();break;
 case 'reveal':giveHint();break;
 case 'unhint':view.hint=null;reveal=0;render();break;
 case 'track':trackPage(+v);break;
 case 'section':sectionPage(+v);break;
 case 'backlist':sectionPage(+v,true);break;
 case 'begin':startLesson(v);break;
 case 'surprise':{
   const items=course.sections[+v].items.filter(l=>l.id!==active.lesson);
   if(prefs.mode!=='assess'){prefs.mode='challenge';storeLocal('prefs',prefs)}
   startLesson(shuffled(items)[0].id);break
 }
 case 'alternate':startLesson(v,true);break;
 case 'quiz':startQuiz(+v);break;
 case 'answer':answerQuiz(v);break;
 case 'question':quizPage();break;
 case 'quizdone':quizDone();break;
 }
}

// The side strips share their corners with the bottom face, with blue at
// the top of the diagram. OLL intentionally masks non-yellow stickers.
function pattern(l,turns=0){
 const c=course.initial(l),face=c.asString().slice(27,36),sides=course.rim(c),o=l.case?.startsWith('O')||l.goal<=4;
 const fill=f=>o&&f!=='D'?'#d8dbea':PAL[f];
 const rect=(x,y,w,h,f)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="2.2" fill="'+fill(f)+'"/>';
 let a='';
 for(let i=0;i<9;i++)a+=rect(12+i%3*17,12+Math.floor(i/3)*17,15,15,face[i]);
 for(let j=0;j<3;j++){
   const t=12+j*17;
   a+=rect(t,2,15,7,sides[0][j])+rect(65,t,7,15,sides[1][j])+rect(t,65,15,7,sides[2][2-j])+rect(2,t,7,15,sides[3][2-j])
 }
 return '<svg viewBox="0 0 74 74" class="pattern" role="img" aria-label="Yellow face from below with neighbouring side stickers"><g transform="rotate('+(90*turns)+' 37 37)">'+a+'</g></svg>'
}
function algorithmMenu(){
 book.show('algorithms','Cube algorithms');
 modal('Cube algorithms',breadcrumb('Lessons','lessons')+course.sections.filter(s=>routes.sections[s.index].startsWith('algorithms/')).map(s=>
   button('<span>'+s.title+'<small>'+s.desc+'</small></span>','section:'+s.index,'listbtn')).join(''),'learn')
}
function lessons(){
 book.show('lessons','Lessons');
 const total=course.list.length,done=Object.keys(learning.completed).length;
 const body=course.tracks.map(([name,desc,svg],t)=>{
   const lessons=course.list.filter(l=>l.track===t),n=lessons.filter(l=>learning.completed[l.id]).length;
   return button('<i>'+icon(svg)+'</i><span><b>'+name+'</b><small>'+desc+'</small><span class="rail"><i style="width:'+100*n/lessons.length+'%"></i></span></span><span class="fraction">'+n+' / '+lessons.length+'</span>'+icon('ChevronRight'),'track:'+t,'track track'+t)
 }).join('');
 modal('Lessons','<div class="learn-home"><div class="line"><span>Choose a track</span><span>'+done+' of '+total+' complete</span></div>'+body+
 '<div class="more-lessons">'+button('Algorithms','algorithms','text-btn')+'<a href="solver/">Cube solver</a>'+
 button('Notation','help','text-btn')+'</div></div>','learn')
}
function breadcrumb(label,act){return button(icon('ChevronLeft')+label,act,'crumb')}
function trackPage(t){
 book.show('track:'+t,course.tracks[t][0]);
 const items=course.sections.filter(s=>s.t===t);
 const body=items.map(s=>{
   const n=s.items.filter(l=>learning.completed[l.id]).length;
   return button((s.quiz?pattern(s.items[0]):faceIcon(s.items[0].goal))+'<span>'+s.title+'<small>'+s.desc+'</small></span><span class="fraction">'+(n===s.items.length?icon('CheckCircle2'):n+' / '+s.items.length)+'</span>'+icon('ChevronRight'),'section:'+s.index,'listbtn section-row')
 }).join('');
 modal(course.tracks[t][0],breadcrumb('All tracks','lessons')+body,'learn')
}
function sectionPage(i,back=false){
 const s=course.sections[i],large=s.items.length>10;
 book.show('section:'+i,s.title);
 if(!back){filterText='';sectionScroll=0}
 modal(s.title,breadcrumb(course.tracks[s.t][0],'track:'+s.t)+
 (s.items.length>1?'<div class="section-tools">'+button(icon('Shuffle')+(prefs.mode==='assess'?'Random assessment':'Random challenge'),'surprise:'+i,'quiz-btn full')+
 (s.quiz?button(icon('Grid3X3')+'Recognition quiz'+(learning.quizzes[i]!=null?'<span>Best '+learning.quizzes[i]+'/5</span>':''),'quiz:'+i,'quiz-btn full'):'')+'</div>':'')+
 (large?'<input type="search" class="case-search" aria-label="Filter cases" placeholder="Filter by name, number or shape">':'')+
 '<div id="lesson-list"></div>','learn');
 function draw(){
   const q=filterText.toLowerCase().trim(),matches=s.items.filter(l=>(l.name+' '+(l.family||'')+' '+l.id+(l.pair!=null?' '+pairLabel(l):'')).toLowerCase().includes(q));
   $('#lesson-list').innerHTML=matches.map(l=>{
     const done=learning.completed[l.id],desc=s.quiz||large?(l.family||l.seq.length+' turns'):l.cue;
     return button((s.quiz?pattern(l):faceIcon(l.goal))+'<span>'+l.name+'<small>'+(l.pair!=null&&large?pairLabel(l):s.quiz&&l.family&&!l.case?.startsWith('O')?desc+' · '+l.seq.length+' turns':large?l.seq.length+' turns':desc)+'</small></span>'+(done?'<span class="passed" aria-label="Completed">'+icon(done.independent?'CheckCheck':'CheckCircle2')+'</span>':'')+icon('ChevronRight'),'lesson:'+l.id,'listbtn drill-row')
   }).join('')||'<p class="sub">No matching case. Try a shorter name.</p>'
 }
 if(large){
   const el=$('.case-search');el.value=filterText;el.oninput=()=>{filterText=el.value;if(filterText)metrics.send('Lesson Search',{},el);draw()}
 }
 draw();if(back)dialog.scrollTop=sectionScroll
}
function lesson(id){
 const l=course.byId[id];if(!l)return;
 book.show('lesson:'+id,l.name);
 if($('#lesson-list'))sectionScroll=dialog.scrollTop;
 const s=course.sections[l.section],completed=learning.completed[id];
 const caseArt=l.pair!=null?pairMap(l):l.case?'<div class="pattern-wrap">'+pattern(l)+'<small>Yellow from below · blue side at top</small></div>':'';
 const alg=l.seq.length&&!l.classic?'<details class="move-log"><summary>View turns'+(l.alt?' & alternative':'')+'</summary><p class="log">'+l.seq.map(pretty).join(' ')+'</p>'+
 (l.alt?'<small>'+(l.splitLook?'Two-look alternative':'Alternative')+'</small><p class="log">'+split(l.alt).map(pretty).join(' ')+'</p>'+button('Practise alternative','alternate:'+id,'neutral full'):'')+'</details>':'';
 modal(l.name,breadcrumb(s.title,'backlist:'+s.index)+
 '<div class="lesson-detail">'+caseArt+'<h3>What to look for</h3><p>'+l.cue+'</p><div class="tip"><b>'+icon('Lightbulb')+'How it works</b><p>'+l.why+'</p></div>'+alg+
 '<p class="hold-note">Hold white up and blue in front. '+(l.goal>=3?'Read D clockwise from underneath. ':'')+'Your current cube stays in History.</p></div>'+
 '<div class="lesson-start">'+button(modeChip(),'modes:'+id,'mode-select','aria-label="Coaching mode, '+modes[prefs.mode][0]+'"')+button(completed?'Practise again':'Start practice','begin:'+id)+'</div>','learn')
}
function shuffled(values){
 const a=values.slice();
 for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a
}
function startQuiz(i){
 const s=course.sections[i];
 metrics.send('Quiz Started',{section:s.title});
 quizState={s,items:shuffled(s.items).slice(0,5),index:0,score:0,missed:[]};quizPage()
}
function quizPage(){
 const q=quizState,l=q.items[q.index];
 const options=shuffled([l,...shuffled(q.s.items.filter(x=>x!==l)).slice(0,3)]);
 q.answered=false;
 modal('Recognition quiz',breadcrumb(q.s.title,'section:'+q.s.index)+
 '<div class="line"><strong>Which case is this?</strong><span class="caption">'+(q.index+1)+' of 5</span></div>'+
 '<div class="quiz-pattern">'+pattern(l,Math.floor(Math.random()*4))+'</div><p class="quiz-caption">Yellow from below · rotated view</p>'+
 '<div class="answers">'+options.map(o=>button(o.name,'answer:'+o.id,'neutral')).join('')+'</div><div id="quiz-result" role="status"></div>','quiz')
}
function answerQuiz(id){
 const q=quizState;if(q.answered)return;q.answered=true;
 const l=q.items[q.index],ok=id===l.id;
 if(ok)q.score++;else q.missed.push(l);
 for(let b of $$('.answers button')){
   b.disabled=true;
   if(b.dataset.act==='answer:'+l.id)b.classList.add('correct');
   else if(b.dataset.act==='answer:'+id)b.classList.add('incorrect')
 }
 $('.quiz-pattern').innerHTML=pattern(l);$('.quiz-caption').textContent='Reference view · blue side at top';
 $('#quiz-result').innerHTML='<p><b>'+(ok?'Correct':'Look again')+' · '+l.name+'</b> '+l.cue+'</p>'+button(q.index===4?'See results':'Next case',q.index===4?'quizdone':'question','primary full');
 q.index++;
 if(q.index===5)metrics.send('Quiz Completed',{section:q.s.title,score:q.score+'/5'},q);
 $('#quiz-result button').scrollIntoView({block:'nearest'})
}
function quizDone(){
 const q=quizState;
 learning.quizzes[q.s.index]=Math.max(q.score,learning.quizzes[q.s.index]||0);storeLocal('learning',learning);
 modal('Recognition review',breadcrumb(q.s.title,'section:'+q.s.index)+'<div class="won">'+icon('Trophy')+'<h2>'+q.score+' of 5 correct</h2><p>'+(q.missed.length?'Practise the cases you missed.':'All five recognised. Try another set or practise from the cube.')+'</p></div>'+
 q.missed.map(l=>button(pattern(l)+'<span>'+l.name+'</span>'+icon('ChevronRight'),'lesson:'+l.id,'listbtn')).join('')+'<div class="dialogfoot">'+button('New quiz','quiz:'+q.s.index,'neutral')+button('Done','close')+'</div>','quiz')
}

// Unfold all six faces so a trapped piece remains visible. Only the
// chosen corner and edge are coloured, plus the fixed centre stickers.
function pairLabel(l){
 const c=course.initial(l),piece=tutor.find('c',l.pair),edge=tutor.find('e',l.pair+8);
 return 'White on '+NAMES[tutor.pose(c,piece)[0]]+' · Blue on '+NAMES[tutor.pose(c,edge)[0]]+' · '+l.seq.length+' turns'
}
function pairMap(l){
 const c=course.initial(l),colors=c.asString(),visible=new Set();
 for(const p of [tutor.find('c',l.pair),tutor.find('e',8+l.pair)]){
   const pos=tutor.location(c,p);
   const cubie=cubies.find(a=>a.p.every((x,i)=>x===pos[i]));
   for(const f of cubie.faces)visible.add(f.i)
 }
 let svg='';
 for(let [i,[x,y]] of [[1,0],[2,1],[1,1],[1,2],[0,1],[3,1]].entries()){
   for(let k=0;k<9;k++){
     const j=i*9+k,a=x*54+k%3*16+3,b=y*54+Math.floor(k/3)*16+3;
     const fill=visible.has(j)||k===4?PAL[colors[j]]:'#e4e6f0';
     svg+='<rect x="'+a+'" y="'+b+'" width="14" height="14" rx="2.8" fill="'+fill+'" stroke="'+(fill===PAL.U?'#8e95b0':'transparent')+'"/>';
     if(k===4)svg+='<text x="'+(a+7)+'" y="'+(b+10.5)+'" text-anchor="middle" fill="'+('UD'.includes(FACES[i])?'#34354c':'white')+'" font-size="10" font-weight="bold">'+FACES[i]+'</text>'
   }
 }
 return '<div class="pair-map"><svg viewBox="0 0 216 162" role="img" aria-label="Unfolded cube with the target corner and edge">'+svg+'</svg><small>Find the two pieces around the labelled centres.</small></div>'
}
