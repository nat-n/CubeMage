// The live coach and read-only player share physical piece identities.
let lessonNow=null,study=null;
const poseKey=v=>v[0]*9+v[1]*3+v[2];
const stateShown=()=>study?study.l.states[study.k]:cube;
const aimMark=(to,color)=>'<i aria-hidden="true" class="mark '+(to?'square':'circle')+'" style="--chip:'+PAL[color]+'"></i>';
// The order belongs to the physical stickers, even when a piece flips,
// twists, or the viewer orbits to look at the back of the cube.
function stickerFaces(state,p){
 const faces=tutor.pose(state,p);
 return [...p.colors].map((color,i)=>({color,face:faces[i]}))
}
function chips(p){return '<span aria-hidden="true" class="chips">'+[...p.colors].map(f=>'<i style="--chip:'+PAL[f]+'"></i>').join('')+'</span>'}
function lessonFocus(){
 const l=study?.l||lessonNow;if(!l)return null;
 const k=study?study.k:hint.pos,g=tutor.focus(l,study?Math.max(0,k-1):k);
 const p=study?.picked||g.p,c=stateShown(),end=study?l.last:l.states[g.end];
 const at=tutor.location(c,p),to=tutor.location(end,p);
 return {l,g,k,p,c,end,at,to}
}
function updateMarkers(){
 if((solving()||book.preview)&&!study){view.marks=null;return}
 const info=lessonFocus();
 if(!info||(!study&&(!prefs.markers||!showPiece()))||(!ar&&document.body.classList.contains('focus'))){view.marks=null;return}
 const {l,p,c,at,to,end}=info;
 const group=study?.mode==='change'?l.changedPieces:study?.mode==='return'?l.returned:null;
 const changed=group?new Set(group.map(q=>poseKey(tutor.location(c,q)))):null;
 const partner=pairedWith(l,p);
 const goals=new Map();
 for(const piece of [p,partner])if(piece&&tutor.changed(c,end,piece)){
   const key=poseKey(tutor.location(end,piece));
   goals.set(key,Object.fromEntries(stickerFaces(end,piece).map(({color,face})=>[face,color])))
 }
 view.marks={partner:partner?poseKey(tutor.location(c,partner)):null,piece:poseKey(at),goals,changed}
}
function stickerPin(C,point,r,color,target){
 const [x,y]=point;
 C.beginPath();
 if(target)C.roundRect(x-r,y-r,2*r,2*r,r*.3);
 else C.arc(x,y,r,0,2*Math.PI);
 C.fillStyle=PAL[color];C.fill();
 C.strokeStyle='#fff';C.lineWidth=r*.65;C.stroke();
 C.strokeStyle='#5b30e5';C.lineWidth=r*.38;C.stroke()
}
function drawPins(C,point,r,here,there){
 // Keep both colours legible in the same slot even on an oblique face.
 const offset=here&&there?r*1.37:0;
 if(here)stickerPin(C,[point[0]-offset,point[1]],r,here,false);
 if(there)stickerPin(C,[point[0]+offset,point[1]],r,there,true)
}
function cubeMark(C,side,sc,here,there){
 C.save();
 const size=Math.max(1.25,sc*.027);
 C.shadowBlur=size*1.3;C.shadowColor='#12122e70';
 drawPins(C,side(0,0,.517),Math.max(5,sc*(here&&there ? .091 : .121)),here,there);
 C.restore()
}
function aimAngle(main,other){return frame(main.map((v,j)=>v||other[j]*.70||[.46,.56,.54][j]))}
async function aimAt(which){
 if(ar&&!study)return arLocate(which);
 const m=lessonFocus();if(!m)return;
 if(study)study.play=false;
 else if(!prefs.markers){prefs.markers=true;storeLocal('prefs',prefs)}
 busy=true;view.hint=null;
 try{
   const look=which==='to'?aimAngle(m.to,m.at):aimAngle(m.at,m.to);
   if(study)drawStudy();else render();
   await view.look(look,350*speed())
 }finally{busy=false;if(study?.exit)closeStudy()}
 if(!study)render();else drawStudy()
}
function pairedWith(l,p){
 if(study?.picked||l.pair==null)return null;
 return p.t==='e'?tutor.find('c',l.pair):tutor.find('e',8+l.pair)
}
function focusCard(){
 const {l,p,c,end,at,to}=lessonFocus();
 const on=study||prefs.markers;
 const matched=!tutor.changed(c,end,p),same=poseKey(at)===poseKey(to)&&!matched;
 const title=CAP(p.name)+' '+p.kind;
 const partner=pairedWith(l,p);
 const target=study?'Finish':l.s===3||l.s===4?'After sequence':'Piece goal';
 const here=study&&study.k===0?'Start':'Now';
 const loc=(x,label,state)=>{
   const stickers=stickerFaces(state,p);
   const hidden=(!ar||study)&&stickers.some(({face})=>dot(normal[face],view.frame[2])<.16);
   const rows=stickers.map(({color,face})=>'<span class="sticker">'+aimMark(x==='to',color)+
     '<span>'+CAP(COLORS[color])+' on <b>'+NAMES[face]+'</b></span></span>').join('');
   const detail=stickers.map(({color,face})=>COLORS[color]+' on '+NAMES[face]+' ('+face+')').join(', ');
   const tip=(ar&&!study?'Find':'Show')+' '+tutor.place(state,p)+' · '+detail;
   return button('<small>'+label+(hidden?' · Find':'')+'</small>'+rows,'aim:'+x,'locate'+(hidden?' hidden-side':''),'title="'+tip+'" aria-label="'+label+', '+tip+'"')
 };
 return '<div class="piece-card'+(on?'':' unmarked')+'"><div class="piece-title">'+chips(p)+'<strong>'+title+'</strong>'+
 (study?'':button(icon(on?'Eye':'EyeOff'),'markers','icon','aria-label="Show piece markers" aria-pressed="'+!!on+'" title="'+(on?'Hide':'Show')+' piece markers"'))+'</div>'+
 '<div class="route'+(matched?' matched':'')+'">'+loc('at',here,c)+
 (matched?'<span class="piece-match">'+icon('CheckCircle2')+(study?'Matches finish':'In position')+'</span>':loc('to',target,end))+'</div>'+
 (partner?'<div class="partner">'+chips(partner)+CAP(partner.name)+' · '+tutor.place(c,partner)+'</div>':'')+
 (same?'<div class="same-slot">'+(p.t==='e'?'Same slot · Edge flipped':'Same slot · Corner twisted')+'</div>':'')+'</div>'
}
function guidanceHTML(){
 const l=lessonNow,{seq,pos,rejoin}=hint,m=seq[pos];
 const progress=rejoin?.finish?'Finish the sequence':rejoin?'Resume at step '+(rejoin.plan.pos+1)+' of '+rejoin.plan.seq.length:
   'Step '+(pos+1)+' of '+seq.length;
 return focusCard()+
   '<div class="line next-head"><strong>'+(rejoin?'Correction':'Next move')+'</strong><span class="caption">'+progress+'</span></div>'+
   '<div class="seq">'+seq.map((x,i)=>token(x,i,pos)).join('')+'</div>'+
   '<div class="explain" aria-live="polite">'+icon(m.endsWith("'")?'RotateCcw':'RotateCw')+'<span>'+turnText(m)+'</span></div>'+
   '<p class="intent">'+tutor.describe(l,pos)+'</p>'+
   '<div class="buttons">'+button(icon('Play',true)+'Play move','step','primary',auto?'disabled':'')+button(auto?icon('Pause',true)+'Pause':icon('FastForward')+'Auto','auto','neutral','title="Play to the current goal"')+button(icon('Lightbulb')+'Why','explore','neutral mobile-why','aria-label="Why this works"')+'</div>'+
   button(icon('Lightbulb')+'<span>Why this works</span>'+icon('ChevronRight'),'explore','why-link')
}
function centerStep(){
 const strip=$('.seq'),cur=$('.token.now');
 if(strip)strip.scrollLeft=cur?Math.max(0,cur.offsetLeft-strip.offsetLeft-strip.clientWidth/2+cur.offsetWidth/2):0
}
function openStudy(at=0,prior=false){
 if(study||busy||view.gesture)return;
 let l=lessonNow;
 if(prior){
   const step=active.steps[active.index-1];
   if(!step||step.before.seq[step.before.pos]!==step.m)return;
   l=tutor.make(cube.clone().move(inverse(step.m)),step.before)
 }
 if(!l)return;
 stopAuto();hidePad();const oldTick=ticking;freeze();if(ar)arSuspend();
 metrics.send('Sequence Explored',{source:prior?'Review':ar?'AR':'Coach'});
 study={l,k:at,frame:view.frame,oldTick,play:false,mode:'change',picked:null};
 view.hint=null;
 document.body.classList.add('studying');
 const focus=lessonFocus();
 view.frame=aimAngle(focus.at,focus.to);
 drawStudy();view.resize();window.scrollTo(0,0)
}
function closeStudy(){
 if(!study)return;
 const st=study;st.play=false;study=null;
 view.frame=st.frame;view.hint=null;view.spin=null;
 document.body.classList.remove('studying');$('#player').innerHTML='';$('#breakdown').innerHTML='';
 if(ar)arReturn();if(st.oldTick&&!document.hidden)resume();render();view.resize()
}
function pickPiece(coord){
 if(!study||study.play||!coord)return;
 const target=tutor.roster.find(q=>poseKey(tutor.location(stateShown(),q))===poseKey(coord));
 if(target){metrics.send('Piece Traced',{},study);study.picked=target;if(tutor.impact(study.l.states,target)!==study.mode)study.mode='all';drawStudy()}
}
function checkFocus(){
 const m=lessonFocus();if(!m)return true;
 return m.at.some((v,i)=>v*view.frame[2][i]>.215)
}
function phaseName(l,part,j){
 const i=j-part.start,k=part.end-part.start;
 if(l.custom||k===1)return part.title;
 if(l.s===0)return i===k-1?'Line up the edge':i===0?'Set up the edge':'Move into position';
 if(l.s===1)return ['Open the slot','Shift the bottom','Close the slot'][i];
 if(l.s===2)return i<4?'Make space':'Rebuild the layer';
 if(l.s===3)return i===0?'Open the side':i===5?'Restore the side':'Flip the edges';
 if(l.s===4)return i<3?'Twist the first corners':'Rebuild the side';
 if(l.s===5)return i<4?'Open the corner pair':i<9?'Exchange the pairs':'Restore the layers';
 return i<4?'Start the cycle':i<8?'Shift the edges':'Restore the corners'
}
function drawStudy(){
 if(!study)return;
 const {l,k,mode,play,picked}=study,{n,seq}=l;
 const {p}=lessonFocus();
 const step=Math.max(0,k-1),part=l.parts.find(x=>step>=x.start&&step<x.end);
 const status=tutor.impact(l.states,p);
 const changed=l.changedPieces.length,returned=l.returned.length;
 const filter=(value,text,disabled=false)=>button(text,'filter:'+value,value===mode?'on':'','aria-pressed="'+(value===mode)+'" '+(disabled?'disabled':''));
 const effect='<div class="filter-heading">Show in colour</div><div class="segment coach-filters">'+filter('change','Changed · '+changed)+filter('return','Restored · '+returned,!returned)+filter('all','All')+'</div>';
 const name=phaseName(l,part,step);
 const intro=k===0?'Before the sequence':k===n?'After the sequence':name;
 let detail=k===0?'Tap a piece to follow it. Step through the turns or compare Before and After.':tutor.describe(l,step);
 if(picked)detail=CAP(p.name)+' '+p.kind+(status==='stay'?' stays still throughout.':tutor.pos(l.first,p)===tutor.pos(l.last,p)?' finishes in the same slot with a different sticker facing out.':' moves from '+tutor.place(l.first,p)+' to '+tutor.place(l.last,p)+'.');
 if(picked&&status==='return'){
   const moved=l.states.map((c,i)=>tutor.changed(l.first,c,p)?i:0).filter(Boolean);
   detail='This '+p.kind+' moves on turn '+moved[0]+' and returns on turn '+(moved.at(-1)+1)+'. Both position and orientation are restored.'
 }
 const prev=button(icon('ChevronLeft'),'walk:back','icon','title="Previous move" aria-label="Previous move" '+(k===0?'disabled':''));
 const next=button(icon('ChevronRight'),'walk:next','icon','title="Next move" aria-label="Next move" '+(k===n?'disabled':''));
 $('#player').innerHTML='<div class="compare">'+button('Before','seek:0',k===0?'selected':'')+prev+button(icon(play?'Pause':k===n?'RotateCcw':'Play',play||k!==n),'walk:play','primary','aria-label="'+(play?'Pause preview':k===n?'Replay preview':'Play preview')+'"')+next+button('After','seek:'+n,k===n?'selected':'')+'</div>';
 $('#breakdown').innerHTML='<div class="lesson-heading">'+icon('Lightbulb')+'<h2>'+l.name+'</h2></div>'+
 '<p class="reason">'+l.why+'</p>'+
 '<div class="effects">'+effect+'</div>'+focusCard()+
 '<div class="study-step"><div class="line"><strong>'+intro+'</strong><span class="caption">'+k+' / '+n+'</span></div>'+
 '<div class="seq">'+seq.map((m,j)=>button(pretty(m),'seek:'+(j+1),'token '+(j+1===k?'now':j<k?'past':''),'aria-label="After move '+(j+1)+', '+pretty(m)+'"')).join('')+'</div>'+
 '<p>'+detail+'</p>'+(picked?button('Follow coach’s piece','walk:default','text-btn'):'')+'</div>';
 $('#demo-position').textContent=k===0?'Before':k===n?'After':k+' / '+n;
 updateMarkers();view.draw();centerStep()
}
async function walkTo(target){
 const st=study;
 if(!st||busy||view.gesture)return;
 target=Math.max(0,Math.min(st.l.n,target));
 const diff=target-st.k;
 busy=true;
 try{
   if(Math.abs(diff)===1){
     const m=diff>0?st.l.seq[st.k]:inverse(st.l.seq[target]);
     await view.turn(m,(m[1]==='2'?670:490)*speed());
   }
   if(study!==st)return;
   st.k=target;drawStudy();
   if(!checkFocus()){
     const focus=lessonFocus();await view.look(aimAngle(focus.at,focus.to),265*speed());drawStudy()
   }
 }finally{busy=false;if(study?.exit)closeStudy()}
}
async function playStudy(){
 const st=study;if(!st)return;
 if(st.play){st.play=false;drawStudy();return}
 if(busy||view.gesture)return;
 if(st.k===st.l.n){st.k=0;view.frame=aimAngle(lessonFocus().at,lessonFocus().to)}
 const run={};st.play=run;drawStudy();
 while(study===st&&st.play===run&&st.k<st.l.n){
   await delay(650/prefs.speed);
   if(study===st&&st.play===run)await walkTo(st.k+1)
 }
 if(study===st&&st.play===run){st.play=false;drawStudy()}
}
function studyAction(k,v){
 metrics.action(k,v);
 if(k==='walk'&&v==='play')return playStudy();
 if(study.play){study.play=false;drawStudy()}
 if(k==='exit-study'){
   if(busy){study.exit=true;return}
   closeStudy();return
 }
 if(busy||view.gesture)return;
 if(k==='walk'&&v==='default'){study.picked=null;study.mode='change';drawStudy();return aimAt('at')}
 if(k==='aim')return aimAt(v);
 if(k==='filter'){
   study.mode=v;
   if(v==='return'){
     const {l}=study;
     study.picked=l.returned.find(p=>p.t==='e'&&tutor.changed(l.first,l.states[1],p))||l.returned[0];
   }else if(v==='change')study.picked=null;
   drawStudy();if(!checkFocus())return aimAt('at');return
 }
 if(k==='seek')return walkTo(Number(v));
 if(k==='walk')return walkTo(study.k+(v==='next'?1:-1))
}
