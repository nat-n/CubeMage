const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const scripts=[...fs.readFileSync('dist/index.html','utf8').matchAll(/script src="([^"]+)"/g)].map(x=>x[1]).slice(1);
const source=scripts.map(x=>fs.readFileSync('dist/'+x,'utf8')).join('\n');
const test=async()=>{
 view={frame:home(),draw(){},async turn(){this.hint=null},async look(){},resize(){}};
 prefs.guide=false;
 assert.equal(course.list.length,Object.keys(course.byId).length);
 assert.equal(course.list.length,183);
 const sample=course.list.filter(l=>l.id.startsWith('O')||l.id.startsWith('P'));
 assert.equal(sample.length,78);
 const orientations=new Set(),permutations=new Set();
 for(let l of sample){
   const o=l.id[0]==='O',c=course.initial(l);
   for(let d of ['', 'D','D2',"D'"]){
     const init=d?c.clone().move(d):c.clone();
     for(let a of o?['']:['','D','D2',"D'"]){
       const state=a?new Cube().move(a).multiply(init):init;
       const step=cfop.step(state);
       assert.equal(step.id,l.id);
       if(o)orientations.add(cfop.orientation(state));else permutations.add(cfop.perm(state));
       const b=state.clone().move(step.seq.join(' '));assert(goalReached(b,l.goal))
     }
   }
 }
 assert.equal(orientations.size,215);assert.equal(permutations.size,284);
 assert.equal(cfop.catalogue().length,41);
 for(let i of upper)assert.equal(cfop.pairs(i).size,150);
 const stats={};
 for(let l of course.list){
   stats[l.track]=(stats[l.track]||0)+1;
   if(l.id.startsWith('O')||l.id.startsWith('P'))assert(l.alt);
   for(let alt of l.alt?[false,true]:[false]){
     const c=course.initial(l);assert(!legal(c.asString()));
     const s={initial:c.asString(),lesson:l.id,method:l.path||'beginner',alternative:alt};
     let h=trainingPlan(c,s.method,l.goal,l,alt),n=0;
     while(!goalReached(c,l.goal)){
       const t=tutor.make(c,h);
       assert(t.subject&&t.why&&t.name,l.id);
       assert(!/undefined|NaN/.test(tutor.describe(t,h.pos)+t.why+t.name),l.id);
       assert.deepEqual(t.states[h.pos].asString(),c.asString());
       const m=h.seq[h.pos];c.move(m);h=nextRoute(c,h,m,s,l.goal);
       assert(n++<200,l.id)
     }
     assert(n>0,l.id);assert.equal(referenceLength(s,l.goal),n)
   }
 }
 for(let path of ['full','two']){
   for(let i=0;i<400;i++){
     const c=Cube.random();let n=0;
     while(!c.isSolved()){
       const h=trainingPlan(c,path,6),l=tutor.make(c,h),s=h.stage;assert(l.subject);
       if(s===1||s===2){
         assert(cfop.pairCount(l.last)>cfop.pairCount(c));
         assert(upper.every(i=>!cfop.ready(c,i)||cfop.ready(l.last,i)));
       }else if(path==='full'&&s>=3)assert(goalReached(l.last,s<=4?4:6));
       c.move(h.seq.join(' '));assert(++n<11)
     }
   }
 }
 console.log('All tracks verified',stats,'and 800 random CFOP solves');
 for(let l of course.list){
   prefs.mode='demo';
   start(course.initial(l),l.name,l.goal,false,{method:l.path||'beginner',lesson:l.id});
   let turns=0;
   while(!goalMet){
     const m=hint.seq[hint.pos],str=cube.asString();
     assert(!/undefined|NaN/.test($('#guidance').innerHTML),l.id);
     if(turns===0){
       changeMode('guide');assert(view.marks);assert(!$('#guidance').innerHTML.includes('data-act="peek:'));
       changeMode('challenge');assert(!view.marks);assert(!$('#guidance').innerHTML.includes('piece-card'));
       giveHint();assert(view.marks);giveHint();assert.equal(level(),2);
       changeMode('assess');assert(!view.marks);assert(!$('#guidance').innerHTML.includes('piece-card'));
       changeMode('demo');assert.equal(cube.asString(),str);assert.equal(hint.seq[hint.pos],m);
     }
     await move(m,'coach');assert(turns++<200)
   }
   assert(learning.completed[l.id],l.id);
   if(l.id==='comm'){
     const step=active.steps[active.index-1];await move(inverse(step.m),'undo');assert(!goalMet);
     await move(step.m,'redo');assert(goalMet);
   }
 }
 start(course.initial(course.byId.comm),'Physical cube',6,false);
 const baseline=cube.asString();await move('U');await move("U'");
 assert.equal(baseline,cube.asString());assert.equal(performanceNotes(active,6).loops.length,1);
 assert.equal(performanceNotes(active,6).assisted,0);
 const overlong=course.byId.O11;
 const demoSeq=split(overlong.alt);
 const metrics=performanceNotes({initial:course.initial(overlong).asString(),index:demoSeq.length,steps:demoSeq.map(m=>({m}))},4);
 assert.equal(metrics.rec,'O11');assert(metrics.finish);
 prefs.mode='challenge';
 for(const id of ['comm','F14','PT','O6','twoO45']){
   const l=course.byId[id];
   start(course.initial(l),l.name,l.goal,false,{method:l.path||'beginner',lesson:id});
   assert(!$('#goal').innerHTML.includes(l.name));
   giveHint();assert(!$('#goal').innerHTML.includes(l.name));assert(view.marks);
   giveHint();assert.equal(level(),2);
   const original=cube.asString();
   await move('U');await move("U'");
   assert.equal(cube.asString(),original);
   let n=0;while(!goalMet){await move(hint.seq[hint.pos]);assert(n++<100)}
   assert(goalReached(cube,l.goal));
 }
 for(let path of ['full','two','beginner']){
    prefs.mode='assess';start(Cube.random(),'Physical cube',6,false,{method:path});
    for(let m of scramble(15)){await move(m);assert(!view.marks)}
    const state=cube.asString(),steps=active.index;changeMode('guide');assert.equal(cube.asString(),state);
    changeMode('demo');assert.equal(active.index,steps);
    let n=0;while(!goalMet){await move(hint.seq[hint.pos]);assert(n++<200)}
    assert(cube.isSolved());
 }
 // Regression from a physical last-layer solve. At step 9 the cross
 // is deliberately open. Recording B, then B' must restore the exact
 // route, not rebuild the white layer or switch the watched piece.
 {
   prefs.mode='demo';
   const seq=split("L2 D L D L' D' L' D' L' D L'");
   const initial=new Cube().move(reverseSeq(seq).join(' '));
   start(initial.clone(),'Physical cube',6,false,{method:'beginner'});
   assert.equal(hint.seq.join(' '),seq.join(' '));
   for(const m of seq.slice(0,8))await move(m,'camera');
   assert.equal(stageOf(cube),0);assert.equal(hint.stage,6);
   const checkpoint=structuredClone(active),original=structuredClone(hint),subject=lessonFocus().p.colors;
   await move('B','camera');
   assert.equal(hint.stage,6);assert.equal(currentAim(),6);
   assert.equal(lessonFocus().p.colors,subject);
   assert.equal(hint.seq.join(' '),"B' L' D L'");
   assert.match($('#guidance').innerHTML,/Resume at step 9 of 11/);
   assert.doesNotMatch($('#goal').innerHTML,/White cross|White corners/);
   restore(JSON.parse(JSON.stringify(active)));
   await move("B'",'camera');
   assert.equal(JSON.stringify(hint),JSON.stringify(original));assert.equal(cube.asString(),checkpoint.state);
   await move('B','undo');assert(hint.rejoin);
   await move("B'",'redo');assert.equal(JSON.stringify(hint),JSON.stringify(original));
   // The opposite direction is one half-turn away from step 10.
   await move('L','camera');
   assert.equal(hint.seq.join(' '),"L2 D L'");
   assert.match($('#guidance').innerHTML,/Resume at step 10 of 11/);
   await move('L','camera');assert.equal(hint.halfAt,0);
   await move('L','camera');assert.equal(hint.pos,9);
   assert.equal(hint.stage,6);assert.equal(hint.seq.join(' '),seq.join(' '));
   await move('D','camera');
   await move('L','camera');assert(hint.rejoin.finish);assert.equal(hint.seq[0],'L2');
   await move('L2','camera');assert(cube.isSolved()&&goalMet);
   for(const turns of [['B','R'],['M'],['U2'],["S'"]]){
     restore(structuredClone(checkpoint));
     for(const m of turns)await move(m,'camera');
     assert.equal(hint.stage,6);assert(hint.rejoin);
     let remaining=6;
     while(!goalMet&&remaining--){
       assert.equal(lessonNow.states[hint.pos].asString(),cube.asString());
       await move(hint.seq[hint.pos],'camera')
     }
     assert(cube.isSolved())
   }
   restore(structuredClone(checkpoint));
   await move('D','camera');assert.equal(hint.pos,7,'physical backstep');
   assert.equal(hint.stage,6);
   console.log('Last-layer corrections, repeated quarter turns, short detours, state restore and physical undo passed.')
 }
 // Time controls are independent of the cube and of temporary suspensions.
 let now=100000;Date.now=()=>now;
 start(new Cube().move(demo),'Timer test',6,false);
 assert.equal(ticking,false);
 action('timer');now+=1900;freeze();now+=8000;resume();now+=200;
 action('timer');assert.equal(elapsed(),2100);
 assert.equal($('#timer').textContent,'00:02');
 now+=20000;await move('R');assert.equal(elapsed(),2100);
 const firstState=cube.asString();
 restore(structuredClone(active));resume();now+=8000;
 assert.equal(elapsed(),2100);assert.equal(ticking,false);
 action('reset-timer');assert.equal(elapsed(),0);assert.equal(ticking,false);
 assert.equal(active.index,1);assert.equal(cube.asString(),firstState);
 action('timer');now+=1300;assert.equal(elapsed(),1300);
 const position=JSON.stringify([active.steps,hint,active.index,cube.asString()]);
 action('reset-timer');now+=3500;resume();
 assert.equal(elapsed(),0);
 assert.equal(position,JSON.stringify([active.steps,hint,active.index,cube.asString()]));
 await move('D');assert(ticking);now+=6500;tick();
 assert.equal($('#timer').textContent,'00:06');
 action('timer');await move("D'",'undo');now+=5000;
 assert.equal(elapsed(),6500);assert.equal(cube.asString(),firstState);
 start(new Cube().move("R'"),'Finish',6,false);
 action('timer');now+=4200;await move('R');now+=4000;
 assert.equal(ticking,false);assert.equal(elapsed(),4200);
 action('reset-timer');assert.equal(elapsed(),0);assert(goalMet);
 assert.equal(active.index,1);assert(cube.isSolved());
 for(let slice of ['M','E','S']){
   start(new Cube().move("B U R'"),'Slices',6,false);
   let orig=cube.asString(),expected=cube.clone().move(slice);
   expected.move(expected.upright());
   await move(slice);assert.equal(active.index,1);assert.equal(cube.asString(),expected.asString());
   await move(inverse(slice),'undo');assert.equal(cube.asString(),orig);assert.equal(active.index,0);
   await move(slice,'redo');assert.equal(cube.asString(),expected.asString());
   assert.equal(legal(cube.asString()),'')
 }
 console.log('Slice turns, undo and redo passed.');
 // Crossing from a corner insertion into an inverse Sune used to
 // recommend B' followed by B. A half-finished D2 then restarted the
 // white cross, giving the exact same position as the start of the loop.
 prefs.mode='demo';
 const yellow=new Cube().move("B D B' D B D2 B'");
 const before=yellow.clone().move("B D B'");
 assert.equal(stageOf(yellow),4);assert.equal(stageOf(before),1);
 const separate=trainingPlan(before,'beginner',1);
 assert.equal(separate.seq.join(' '),"B D' B'");
 const linked=trainingPlan(before,'beginner',5);
 assert.equal(linked.seq.join(' '),"B D B' D' B D' B'");
 assert(equals(before.clone().move(linked.seq.join(' ')),yellow.clone().move("B D2 B' D' B D' B'")));
 assert(tutor.make(before,linked).why.includes('closing turn'));
 const session={method:'beginner',aim:5};
 const early=before.clone().move("B D'");
 const saved=nextRoute(early,{...separate,pos:1},"D'",session,-1);
 assert.equal(saved.seq[0],'D2');
 for(const m of ['D',"D'"]){
   start(yellow.clone(),'Physical cube',5,false,{method:'beginner'});
   assert.equal(hint.seq.join(' '),"B D2 B' D' B D' B'");
   await move('B','camera');await move(m,'camera');
   assert.equal(hint.stage,4);assert.equal(hint.seq[hint.pos],m);
   assert.equal(hint.halfAt,1);assert.equal(lessonNow.n,8);
   assert(equals(lessonNow.states[hint.pos],cube));
   assert.match(turnText(m),/another 90°/);
   assert.match(tutor.describe(lessonNow,hint.pos),/another 90°/);
   const backedOut=nextRoute(cube.clone().move(inverse(m)),hint,inverse(m),active,5);
   assert.equal(backedOut.seq[backedOut.pos],'D2');
   await move(m,'camera');assert.equal(hint.seq[hint.pos],"B'");
   assert.equal(hint.halfAt,undefined);
   await move(inverse(m),'undo');assert.equal(hint.seq[hint.pos],m);
   await move(m,'redo');assert.equal(hint.seq[hint.pos],"B'");
   for(const step of ["B'","D'",'B',"D'","B'"]){
     assert.equal(hint.seq[hint.pos],step);await move(step,'camera')
   }
   assert(stageOf(cube)===5||cube.isSolved());
 }
 console.log('Adjacent stages, saved routes, both directions of a split half turn, undo and redo passed.');
 let seed=21934;
 const random=n=>(seed=(seed*16807)%2147483647)%n;
 for(let j=0;j<100;j++){
   const c=new Cube(),seen=new Set();
   for(let a=0;a<24;a++)c.move(algorithms[0][random(18)][0]);
   let h=trainingPlan(c,'beginner',6),prev;
   while(!c.isSolved()){
     const state=c.asString();
     assert(!seen.has(state)&&seen.size<200,'beginner route repeated a position');
     seen.add(state);
     let m=h.seq[h.pos];
     if(prev)assert.notEqual(m,inverse(prev));
     prev=m;
     if(m[1]==='2'&&j%2===0){
       m=m[0]+(random(2)?"'":"");
       c.move(m);h=nextRoute(c,h,m,session,6);
       if(c.isSolved())break;
       assert.equal(h.seq[h.pos],m);assert(equals(c,tutor.make(c,h).states[h.pos]))
     }
     c.move(m);h=nextRoute(c,h,m,session,6)
   }
 }
 console.log('Timer pause, resume, reset, reload, auto-start and completion passed.');
 console.log('Completed all drills in the app and checked disclosure, mode switching, undo, redo and review.')
};
const elements={};
const document={querySelector:s=>elements[s]??={classList:{contains:()=>false},dataset:{},setAttribute(){},addEventListener(){},close(){},showModal(){}},querySelectorAll:()=>[],addEventListener(){},body:{classList:{contains:()=>false}}};
const context={Cube:require('../dist/vendor/cube.js'),assert,document,window:{addEventListener(){},scrollTo(){}},console,structuredClone,matchMedia:()=>({matches:true}),setInterval(){}};
vm.runInNewContext(source.slice(0,source.indexOf('const saved=readLocal(\'current\''))+'\n('+test.toString()+')()',context).catch(e=>{console.error(e);process.exitCode=1})
