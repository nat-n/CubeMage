// Practice has two independent settings. The route picks a solution method,
// the display mode controls what is disclosed about the current route.
const methods={beginner:'Layer by layer',two:'Two-look CFOP',full:'Full CFOP'};
const modes={
 demo:['Demonstrate','CirclePlay','See the moves, arrows and reasons. Play one turn or a whole goal.'],
 solve:['Solve','Sparkles','Find the shortest solution for the whole cube. Play it step by step or follow along in AR.'],
 guide:['Guide','Waypoints','See where each sticker should finish. Work out your own turns or ask for the next move.'],
 challenge:['Challenge','Target','Start with just the goal. Ask for a hint when you need one.'],
 assess:['Assess','ChartNoAxesColumn','Solve without prompts. Review your moves, detours and next practice afterwards.']
};
const paths={
 beginner:'White cross, corners, middle edges and a staged last layer.',
 two:'Solve four pairs, orient in two looks and permute in two looks.',
 full:'Solve four pairs, then recognise one OLL and one PLL case.'
};
const selectedLesson=()=>course.byId[active?.lesson];
const currentMethod=()=>active.method||'beginner';
const isPairStage=(s,path)=>path!=='beginner'&&(s===1||s===2);
function targetFor(s,path){
 if(isPairStage(s,path))return 2;
 return path==='full'&&s>=3?s<=4?4:6:s
}
function goalReached(c,g){const s=stageOf(c);return s<0||g>=0&&s>g}
// Two valid teaching sequences can undo each other at their boundary.
// Only join them when the goal extends past that boundary. A drill or
// a requested stopping point still gets its original closing move.
function joinStages(c,h,aim){
 if(aim<0||h.stage<0||h.stage>aim||h.custom||h.combined)return h;
 const end=c.clone(),seq=h.seq.slice(),seen=new Set();
 const turns=m=>m[1]==='2'?2:m[1]?3:1;
 let block=h,combined=null;
 while(seq.length){
   for(const m of block.seq){
     end.move(m);
     if(goalReached(end,aim))break
   }
   if(goalReached(end,aim)||seen.has(end.asString()))break;
   seen.add(end.asString());
   const next=plan(end),last=seq.at(-1);
   if(inverse(last)!==next.seq[0])break;
   combined??={face:last[0],next:next.stage};
   combined.next=next.stage;
   // Collapsing one inverse pair may expose another, or put a
   // quarter-turn beside a half-turn of the same face.
   for(const m of next.seq){
     if(seq.at(-1)?.[0]!==m[0]){seq.push(m);continue}
     const n=(turns(seq.pop())+turns(m))%4;
     if(n)seq.push(m[0]+['','','2',"'"][n])
   }
   block=next
 }
 return combined&&seq.length?{stage:h.stage,seq,pos:0,subject:h.subject,combined}:h
}
function trainingPlan(c,path='beginner',g=-1,lesson=null,alternative=false,aim=g){
 const s=stageOf(c);
 if(s<0)return plan(c);
 // Preserve the beginner coach's subject and cues when its sequence matches
 // the page. A different valid route would make the highlighted turns lie.
 if(lesson?.classic){
   const h=plan(c);
   if(h.seq.join(' ')===lesson.seq.join(' '))return h
 }
 if(lesson&&!lesson.seed){
   const seq=alternative&&lesson.alt?split(lesson.alt):lesson.seq;
   return {stage:s,pos:0,seq,custom:true,lessonId:lesson.id,pair:lesson.pair,caseId:lesson.case,alternative}
 }
 if(path==='beginner'||s===0||g===1){
   const h=plan(c);
   return path==='beginner'&&!lesson?joinStages(c,h,aim):h
 }
 const step=cfop.step(c,g===3||g===5?'two':path,s);
 if(!step||step.id==='align')return step?{stage:s,seq:step.seq,pos:0}:plan(c);
 return {stage:s,pos:0,seq:step.seq,pair:step.pair,blocks:step.blocks,caseId:step.id,custom:true,edgeLook:s===3&&(g===3||path==='two')}
}
// The camera may report a half turn as two quarter turns in either
// direction. Keep the original algorithm and phase boundaries intact.
function wholeStep(h){
 const {halfAt:i,...original}=h;
 original.seq=h.seq.slice();
 original.seq.splice(i,2,h.seq[i][0]+'2');
 original.pos=i;
 return original
}
// A guide target belongs to the learner. A new shortest route can put the
// same edge last, or move it away again after the first half of a turn.
function crossLesson(l){
 return l?.s===0&&!!l.pool
}
function liveLesson(c,h){
 const l=tutor.make(c,h);
 // A joined cross and corner sequence still has the same four edge
 // goals. A scripted drill starting on the cross has its own subject.
 if(l?.s===0&&h.combined&&count(l.last,0)===4){
   const corners=upper.map(id=>tutor.find('c',id));
   const remaining=corners.filter(p=>!tutor.atHome(c,p)&&tutor.atHome(l.last,p));
   const corner=remaining.find(p=>p.colors===h.watch)||(count(c,0)===4&&remaining[0]);
   if(corner){
     l.liveFocus={...l.groups[0],index:h.pos,p:corner};
     return l
   }
   if(count(c,0)<4)l.pool=upper.map(id=>tutor.find('e',id))
 }
 if(!crossLesson(l))return l;
 const k=h.pos,group=tutor.focus(l,k);
 const pending=l.pool.filter(p=>!tutor.atHome(c,p));
 if(!pending.length)return l;
 const pinned=prefs.mode==='guide'&&pending.find(p=>p.colors===h.watch);
 // When a placement has already succeeded, prefer an edge that still
 // needs work and will settle soonest, including between two quarter turns.
 const settles=p=>l.states.findLastIndex(state=>!tutor.atHome(state,p));
 const p=pinned||pending.find(p=>p===group.p)||pending.sort((a,b)=>settles(a)-settles(b))[0];
 l.liveFocus={...group,index:k,p,end:l.n};
 return l
}
function recoverWatch(c,h,session){
 // Older saves only had the solver's route. Recover the edge from the
 // previous position when a detour changed that route mid-cross.
 const step=session.steps[session.index-1];
 if(prefs.mode!=='guide'||h.watch!==undefined||h.stage!==0||h.custom||
    step?.mode!=='guide'||step.was||step.goal!==session.goal||step.before.stage!==0||
    step.before.custom||step.before.solver)return h;
 const previous=c.clone().move(inCentreFrame(inverse(step.m)));
 const l=liveLesson(previous,step.before);
 const p=l&&tutor.focus(l,step.before.pos).p;
 return p&&!tutor.atHome(c,p)?{...h,watch:p.colors}:h
}
function guideRoute(c,h,m,session,g,lesson){
 const last=session.steps[session.index-1];
 // Turning back by hand should restore the same target as pressing Undo.
 if(h.seq[h.pos]!==m&&last?.mode==='guide'&&last.goal===g&&!last.was&&
    last.before.stage===0&&!last.before.custom&&!last.before.solver&&inverse(last.m)===m)
   return {...last.before};
 const next=nextRoute(c,h,m,session,g);
 if(!lesson||h.solver||goalReached(c,g))return next;
 const p=tutor.focus(lesson,h.pos).p;
 if(h.combined&&lesson.liveFocus?.p.t==='c'&&next.combined&&next.pos)
   return {...next,watch:p.colors};
 if(crossLesson(lesson)&&next.stage===0&&!next.custom){
   // The first quarter turn can already meet the goal. Don't
   // demand the other quarter when a shorter continuation is available.
   if(next.halfAt!=null&&!next.combined&&tutor.atHome(c,p)&&level()<3){
     const shorter=plan(c);
     if(shorter.seq.length<next.seq.length-next.pos&&shorter.seq[0]!==inverse(m))return {...shorter,watch:null}
   }
   return {...next,watch:tutor.atHome(c,p)?null:p.colors}
 }
 // For a single-piece insertion the new sequence itself must be for
 // the same piece. Keep scripted drills and last-layer algorithms intact.
 if(!lesson.custom&&(h.stage===1||h.stage===2)&&next.stage===h.stage&&
    !next.pos&&!next.custom&&!next.combined&&next.subject!==p.id&&!tutor.atHome(c,p)){
   const route=insertPlan(c,h.stage,p.id);
   if(route)return session.lesson?route:joinStages(c,route,g>=0?g:session.aim)
 }
 return next
}
// A sequence can temporarily break every earlier layer. Use full cube
// states as checkpoints so that a short detour doesn't start a new lesson.
// Only search on a departure, never on a camera frame or an expected step.
function rejoinRoute(c,h,m,replan){
 const saved=h.rejoin,base=saved?.plan||h;
 const before=saved?Cube.fromString(saved.state):c.clone().move(inCentreFrame(inverse(m)));
 const lesson=tutor.make(before,base);
 if(!lesson)return;
 const states=lesson.states.map(p=>p.asString()),key=c.asString();
 const resume=i=>{
   if(base.halfAt==null||i===base.pos)return {...base,pos:i};
   return {...wholeStep(base),pos:i>base.pos?i-1:i}
 };
 // A physical undo, a repeated move or an equivalent path may land
 // directly on the sequence. Preserve its original numbering and blocks.
 const index=states.lastIndexOf(key);
 if(index>=0)return index===base.seq.length?replan():resume(index);
 const checkpoints=new Map();
 for(let i=base.pos;i<states.length;i++)checkpoints.set(states[i],i);
 const correction=(i,turns)=>{
   const plan=resume(i),subject=tutor.focus(lesson,Math.min(i,base.seq.length-1)).p.colors;
   return {stage:plan.stage,custom:true,pos:0,seq:turns.concat(plan.seq.slice(plan.pos)),
     rejoin:{plan,state:states[i],turn:m,subject,steps:turns.length,finish:i===base.seq.length}}
 };
 // Prefer a single adjustment on the intended face over undoing and
 // repeating it. Use outer turns even for centre-frame slice errors.
 const one=[];
 let best=-1,fix;
 for(const [a] of algorithms[0]){
   const step=c.clone().move(a),i=checkpoints.get(step.asString());
   if(i>best){best=i;fix=[a]}
   one.push([a,step])
 }
 if(!fix)for(const [a,step] of one)for(const [b] of algorithms[0]){
   if(a[0]===b[0])continue;
   const i=checkpoints.get(step.clone().move(b).asString());
   if(i>best){best=i;fix=[a,b]}
 }
 if(fix)return correction(best,fix)
}
function nextRoute(c,h,m,session,g){
 if(c.isSolved())return plan(c);
 const aim=g>=0?g:session.aim??-1;
 const replan=()=>h.solver?blankRoute(c):trainingPlan(c,session.method,g,null,false,session.lesson?-1:aim);
 if(h.rejoin&&h.rejoin.state===c.asString())return h.rejoin.finish?replan():h.rejoin.plan;
 if(h.halfAt!=null){
   const quarter=h.seq[h.pos],whole=wholeStep(h);
   if(m===inverse(quarter))return whole;
   if(m===quarter){h=whole;m=h.seq[h.pos]}
 }
 const pending=h.seq[h.pos];
 if(pending?.[1]==='2'&&pending[0]===m[0]&&m[1]!=='2'){
   const seq=h.seq.slice();
   seq.splice(h.pos,1,m,m);
   return {...h,seq,halfAt:h.pos,pos:h.pos+1}
 }
 if(pending===m&&h.pos+1<h.seq.length){
   // Also handle a previously saved route from before lookahead.
   if(!h.custom&&!h.combined&&!session.lesson&&session.method==='beginner'&&h.pos+2===h.seq.length){
     const tail=joinStages(c,{stage:h.stage,seq:h.seq.slice(-1),pos:0},aim);
     if(tail.combined)return tail
   }
   return {...h,pos:h.pos+1}
 }
 if(h.solver)return replan();
 if(pending!==m&&(h.rejoin||h.stage>0&&stageOf(c)<h.stage)&&!goalReached(c,aim)){
   const route=rejoinRoute(c,h,m,replan);
   if(route)return route;
   if(h.rejoin)return replan()
 }
 if(sliceTurns[m[0]])return replan();
 if(h.custom||session.lesson){
   const original=course.byId[session.lesson];
   if(original&&!original.seed&&c.asString()===session.initial)return trainingPlan(c,session.method,g,original,session.alternative);
   if(h.seq.length&&h.seq[h.pos]!==m){
     const simulated=c.clone().move(inverse(m));
     for(let i=h.pos;i<h.seq.length;i++){
       simulated.move(h.seq[i]);
       if(equals(simulated,c)&&i+1<h.seq.length)return {...h,pos:i+1}
     }
   }
   if(h.custom&&h.seq[h.pos]!==m&&!goalReached(c,g)){
     let seq=h.seq.slice(h.pos);
     if(m[0]===seq[0][0]){
       const v=x=>x[1]==='2'?2:x[1]?3:1;
       const d=mod(v(seq.shift())-v(m),4);
       if(d)seq.unshift(m[0]+['','','2',"'"][d])
     }else seq.unshift(inverse(m));
     // Offer a short return to the exercise, then replan from the new
     // position on larger departures. Never grade by algorithm matching.
     if(seq.length&&seq.length<=(h.limit||h.seq.length)+2&&!(h.recovery>=2)){
       return {stage:stageOf(c),custom:true,pos:0,seq,recovery:(h.recovery||0)+1,limit:h.limit||h.seq.length}
     }
   }
 }
 return replan()
}
function customLesson(first,last,states,h,changedPieces,returned){
 const {stage:s,seq,pair,caseId:id}=h,n=seq.length,l=course.byId[h.lessonId];
 const choose=(list)=>list.find(p=>!tutor.atHome(first,p)&&tutor.atHome(last,p))||list[0];
 const kind=id?.startsWith('O')?'O':id?.startsWith('P')?'P':'';
 const isEdge=l?.edgeLook||h.edgeLook;
 const target=kind==='O'?changedPieces.filter(p=>p.colors[0]==='D'&&tutor.pose(first,p)[0]!=='D'&&tutor.pose(last,p)[0]==='D'&&(!isEdge||p.t==='e')):[];
 const pairPiece=pair!=null?tutor.find('c',pair):null;
 const subject=(h.rejoin&&tutor.roster.find(p=>p.colors===h.rejoin.subject))||
  (h.combined&&h.subject!=null?tutor.find(types[s],h.subject):null)||
  (l?.piece?tutor.roster.find(p=>p.colors===l.piece):null)||
  (pairPiece?(tutor.atHome(first,pairPiece)?tutor.find('e',pair+8):pairPiece):null)||target[0]||choose(changedPieces)||returned[0];
 let name=l?.name,why=l?.why,cue=l?.cue;
 if(h.solver){
   name=h.solver==='optimal'?'Optimal solution':'Quick solution';
   why=h.solver==='optimal'?'Every shorter route has been ruled out. A half turn counts as one move.':'This route solves the whole cube. A shorter route may exist.';
 }else if(h.rejoin){
   const {plan,turn}=h.rejoin;
   name=h.rejoin.finish?'Finish the sequence':'Return to step '+(plan.pos+1);
   why='The last move was '+pretty(turn)+'. '+(h.rejoin.finish?'This correction completes the sequence.':
     'Restore the position for step '+(plan.pos+1)+' of '+plan.seq.length+' to continue the same sequence.');
   cue='Earlier layers can look unfinished during this sequence.'
 }else if(h.combined){
   const color=COLORS[h.combined.face];
   name=stages[s].name+(s===h.combined.next?'':' + '+stages[h.combined.next].name.toLowerCase());
   why='The next sequence would immediately undo the closing turn on the '+color+' face. This shorter route skips both turns and restores the earlier pieces at the end.';
   cue='Follow the marked piece through the full sequence.'
 }else if(h.alternative&&l?.splitLook){
   name='Two-look alternative';why='Orient the edges first. Then use the resulting cross to read the corner pattern and finish the face.'
 }else if(h.recovery){
   name='Return to the sequence';cue='Check the marked piece against its destination.';
   why='Adjust the last turn to return to the suggested route. You can also finish by another route. The coach checks the resulting cube.'
 }else if(!l&&pair!=null){
   name='Pair and insert';({why,cue}=course.pairAdvice(first,pair,seq))
 }else if(!l&&kind){
   name=isEdge?'Orient yellow edges':id==='PT'&&count(last,6)!==4?'Place the yellow corners':course.llName(id);
   why=isEdge?stages[3].strategy:course.llWhy(id);cue=course.llCue(first,kind==='O')
 }
 const groups=l?.pairs?l.pairs.map((i,j)=>({start:j*3,end:(j+1)*3,p:tutor.find('c',i)})):[{start:0,end:n,p:subject}];
 const parts=[];
 let start=0;
 const sizes=l?.parts||h.blocks?.map(b=>b.length)||(l?.phases?.length===n?seq.map(()=>1):[n]);
 for(let k=0;k<sizes.length;k++){
   const end=start+sizes[k],title=l?.phases?.[k]||(pair!=null?(end===n?'Insert the pair':sizes[k]===1?'Line up below':'Prepare the pair'):name);
   parts.push({start,end,title});start=end
 }
 return {custom:true,s,n,seq,states,first,last,changedPieces,returned,groups,subject,parts,name,why,cue,pair,kind,edgeLook:isEdge,rejoin:h.rejoin}
}
function explainTurn(l,i){
 if(l.rejoin&&i<l.rejoin.steps){
   const {turn,steps}=l.rejoin;
   if(l.rejoin.finish)return 'This correction finishes the sequence.';
   if(i)return 'Finish the correction to continue the same sequence.';
   return 'Recorded '+pretty(turn)+'. '+(steps===1&&l.seq[i]===inverse(turn)?'Undo it to continue the same sequence.':
     steps===1?'Adjust this face to continue the sequence.':'These two turns bring you back to the sequence.')
 }
 const p=tutor.focus(l,i).p,a=l.states[i],b=l.states[i+1],part=l.parts.find(q=>q.start<=i&&i<q.end);
 let title=part.title!==l.name?part.title+' · ':'';
 if(l.pair!=null&&part.end===l.n&&part.end-part.start===3){
   return ['Open the slot. The closing turn will bring the cross back.',
    'Slide the corner and edge into the path of the returning face.',
    'Close the slot. Both side colours now match their centres.'][i-part.start]
 }
 if(i===l.n-1){
   if(l.pair!=null)return 'The corner and edge fit together. Both side colours match their centres.';
   if(l.kind==='O')return l.edgeLook?'Check all four yellow edges underneath. The first two layers are restored.':'All nine yellow stickers face down. Check the side rows next.';
   return (b.isSolved()?'All six faces match. ':title)+(l.returned.length?l.returned.length+' pieces moved and came back unchanged.':'Check the colours against their centres.')
 }
 if(tutor.changed(a,b,p)){
   const place=tutor.place(b,p),color=COLORS[p.colors[0]],facing=NAMES[tutor.pose(b,p)[0]];
   return title+(tutor.pos(a,p)!==tutor.pos(b,p)?'Follow the '+p.kind+' to the '+place+'.':'Turn '+color+' towards the '+facing+'.')
 }
 const restored=l.returned.filter(q=>tutor.changed(l.first,a,q)&&!tutor.changed(l.first,b,q));
 if(restored.length)return title+'Bring '+restored.length+(restored.length===1?' piece':' pieces')+' back to '+(restored.length===1?'its':'their')+' starting position.';
 const q=l.pair!=null?(p.t==='c'?tutor.find('e',l.pair+8):tutor.find('c',l.pair)):l.changedPieces.find(q=>tutor.changed(a,b,q));
 return title+(q&&tutor.changed(a,b,q)?'Move the '+q.name+' '+q.kind+' to the '+tutor.place(b,q)+'.':'Change what the next turn picks up while the marked '+p.kind+' stays still.')
}
function referenceLength(session,g){
 const initial=session.steps?.[0]?.before;
 if(g===6&&initial?.solver&&initial.seq.length)return initial.seq.length;
 let c=Cube.fromString(session.initial),total=0;
 for(let j=0;j<36&&!goalReached(c,g);j++){
   const h=trainingPlan(c,session.method,g,j===0?course.byId[session.lesson]:null,session.alternative);
   for(let m of h.seq){c.move(m);total++;if(goalReached(c,g))break}
 }
 return total
}
function performanceNotes(session,g){
 const c=Cube.fromString(session.initial),moves=session.steps.slice(0,session.index),seen=new Map([[c.asString(),0]]);
 const loops=[],merges=[],pauses=[];
 let opportunity=null;
 let assisted=0;
 for(let [i,step] of moves.entries()){
   if(!opportunity&&g>=4&&stageOf(c)>=3&&!step.coached){
     const s=stageOf(c),ll=cfop.step(c),target=s<=4?4:6;
     if(ll&&ll.id!=='align'&&g>=target){
       const work=c.clone();let j=i;
       while(j<moves.length&&!goalReached(work,target))work.move(inCentreFrame(moves[j++].m));
       if(goalReached(work,target)&&j-i>ll.seq.length&&!moves.slice(i,j).some(a=>a.coached))
         opportunity={id:ll.id,from:i+1,used:j-i,needed:ll.seq.length}
     }
   }
   c.move(inCentreFrame(step.m));
   if(step.coached)assisted++;
   const key=c.asString();
   if(seen.has(key))loops.push([seen.get(key)+1,i+1]);
   seen.set(key,i+1);
   if(i&&moves[i-1].m===step.m&&step.m.length!==2&&step.m[1]!=='2')merges.push([i,step.m[0]+'2']);
   if(i&&(step.timerRun||0)===(moves[i-1].timerRun||0)&&step.ms-moves[i-1].ms>4500&&!step.coached)pauses.push([step.ms-moves[i-1].ms,i+1])
 }
 const finish=goalReached(c,g),benchmark=referenceLength(session,g);
 const notes=[];
 if(loops.length){
   const [a,b]=loops.sort((x,y)=>(y[1]-y[0])-(x[1]-x[0]))[0];
   notes.push('Moves '+a+'–'+b+' returned to the same position. You can leave out that entire detour.')
 }
 if(merges.length){
   const [i,m]=merges[0];notes.push('Combine moves '+i+' and '+(i+1)+' into '+m+'. A half turn counts as one move here.')
 }
 if(opportunity){
   const {id,from,used,needed}=opportunity;
   notes.push('Before move '+from+' you had '+course.llName(id)+'. That step took '+used+' turns. The one-look route takes '+needed+'.')
 }
 if(!opportunity&&finish&&moves.length>benchmark&&!loops.length&&!merges.length)notes.push('The coach found a route '+(moves.length-benchmark)+' turns shorter. Replay the starting position and compare where the routes diverge.');
 if(!loops.length&&!merges.length&&moves.length>1)notes.push('No repeated positions or consecutive quarter turns to combine.');
 if(pauses.length){const [ms,k]=pauses.sort((a,b)=>b[0]-a[0])[0];notes.push('Your longest gap between turns was '+(ms/1000).toFixed(1)+' s before move '+k+'. Try spotting the next piece while your hands finish the previous turn.')}
 const exercise=course.byId[session.lesson];
 const mid=session.plan?.pos>0&&!finish;
 if(mid)notes.push('You paused partway through a sequence. Earlier pieces can move temporarily. Check them after the sequence finishes.');
 else if(!finish&&moves.length&&!exercise)notes.push('The first unfinished stage is '+stages[stageOf(c)].name.toLowerCase()+'. '+stages[stageOf(c)].info);
 else if(!finish&&exercise)notes.push('Compare the starting position with your current cube. '+exercise.cue);
 const rec=opportunity?opportunity.id:merges.length||loops.length?'efficiency':pauses.length?'look':exercise?exercise.id:!finish?['cross','downcorner','flipped','yellow44','fish27','cornersT','cycleUa'][stageOf(c)]:session.lesson||'solve2';
 return {notes,assisted,finish,benchmark,rec,loops,merges}
}
