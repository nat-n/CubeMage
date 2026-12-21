const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const scripts=[...fs.readFileSync('dist/index.html','utf8').matchAll(/script src="([^"]+)"/g)].map(x=>x[1]).slice(1);
const source=scripts.map(x=>fs.readFileSync('dist/'+x,'utf8')).join('\n');
const test=async()=>{
 view={frame:home(),draw(){},async turn(){this.hint=null},async look(){},resize(){}};
 prefs.guide=false;
 // Regression for the cross in a drill after leaving the scripted moves.
 prefs.mode='guide';
 const crossStart=course.initial(course.byId.sexy);
 const startCross=()=>{
   start(crossStart.clone(),'Cross',6,false,{method:'beginner'});
   active.lesson='sexy';render();save()
 };
 const checkPiece=(colors,now,goal)=>{
   const {c,p,end,to}=lessonFocus();
   assert.equal(p.colors,colors);
   assert.equal(tutor.pose(c,p),now);
   assert.equal(tutor.pose(end,p),goal);
   const pins=view.marks.goals.get(poseKey(to));
   for(const {face,color} of stickerFaces(end,p))assert.equal(pins[face],color);
   assert(!/undefined|NaN/.test($('#guidance').innerHTML));
 };
 startCross();
 assert.equal(hint.seq[0],'R2');
 assert.equal(cube.asString().slice(0,27),'RFUUUUUURDBBRRRRRRFFFFFUFFU');
 checkPiece('UR','FR','UR');
 assert.match(focusCard(),/class="mark circle"/);
 assert.match(focusCard(),/class="mark square"/);
 assert.match($('#guidance').innerHTML,/white on front \(F\), orange on right \(R\)/);
 assert.match($('#guidance').innerHTML,/white on top \(U\), orange on right \(R\)/);
 await move('R');
 assert.equal(cube.asString().slice(0,27),'RFFUUUUUURRDRRBRRBFFFFFDFFD');
 checkPiece('UB','BR','UB');
 assert.match($('#guidance').innerHTML,/White–orange aligned/);
 assert.match($('#goal').innerHTML,/White cross · 3 of 4/);
 assert.equal(hint.seq.join(' '),"U R' U'");
 await move("R'",'undo');checkPiece('UR','FR','UR');
 await move('R','redo');checkPiece('UB','BR','UB');
 await move("R'");checkPiece('UR','FR','UR');
 await move("E'");
 assert.equal(cube.asString().slice(0,27),'UURFUURUUFFFRRRFFUULLFFULLL');
 assert.equal(tutor.make(cube,hint).groups[0].p.colors,'UF');
 checkPiece('UR','FR','UR');
 assert.match($('#guidance').innerHTML,/middle turn moved the centres/);
 assert.doesNotMatch($('#guidance').innerHTML,/White–green aligned/);
 assert.match($('#goal').innerHTML,/White cross · 1 of 4/);
 restore(structuredClone(active));checkPiece('UR','FR','UR');
 const legacy=structuredClone(active);
 delete legacy.plan.watch;delete legacy.steps.at(-1).after.watch;
 restore(legacy);checkPiece('UR','FR','UR');
 // Camera sees a partial half turn after the instructions were revealed.
 startCross();reveal=3;
 await move('R','camera');
 assert.equal(hint.halfAt,0);checkPiece('UB','BR','UB');
 await move('R','camera');checkPiece('UB','DR','UB');
 while(count(cube,0)<4)await move(hint.seq[hint.pos]);
 assert.equal(count(cube,0),4);
 const flipped=new Cube();flipped.eo[0]=flipped.eo[1]=1;
 start(flipped,'Flip',0,false);
 const edge=lessonFocus().p;
 checkPiece(edge.colors,[...edge.colors].reverse().join(''),edge.colors);
 assert.match(focusCard(),/Same slot · Edge flipped/);
 // Every quarter rotation of a tracked face must send the correct
 // sticker colour and goal to the AR renderer, even in a shared slot.
 for(const k of [0,1,2,3]){
   for(const f of edge.colors){
     const state=cube.asString(),offset=9*FACES.indexOf(f);
     const d={f,colors:[],quality:Array(9).fill(1),radius:72};
     for(let j=0;j<9;j++)d.colors[ARTrack.indices[k][j]]=state[offset+j];
     const pose={d,k,opacity:1,t:[72,0,125,0,72,125,0,0]},engine={stage:'live',pose:[pose],lock:{state}};
     const display={fresh:true,poses:[pose]};
     const marks=arGuides(engine,display,null).get(d).marks;
     assert.equal(marks.length,1);
     assert.equal(marks[0].piece,edge.colors.replace(f,''));
     assert.equal(marks[0].goal,f);
     const pins=[];
     const ctx={save(){},restore(){},getTransform:()=>({a:1}),beginPath(){},lineTo(){},closePath(){},
       stroke(){},setLineDash(){assert.fail('unexpected dashed target outline')},roundRect(){pins.push('square')},arc(){pins.push('circle')},fill(){pins.push(this.fillStyle)}};
     ARRender.draw(ctx,display,1,null,null,arGuides(engine,display,null));
     assert.deepEqual(pins,['circle',PAL[marks[0].piece],'square',PAL[f]]);
     pins.length=0;
     cubeMark(ctx,()=>[125,125],72,marks[0].piece,f);
     assert.deepEqual(pins,['circle',PAL[marks[0].piece],'square',PAL[f]]);
     pins.length=0;
     cubeMark(ctx,()=>[125,125],72,null,f);
     assert.deepEqual(pins,['square',PAL[f]]);
     assert.equal(arGuides(engine,{...display,fresh:false},null).size,0)
   }
 }
 const twisted=new Cube();twisted.co[0]=1;twisted.co[1]=2;
 start(twisted,'Twist',1,false);
 const corner=lessonFocus().p;
 assert.equal(stickerFaces(cube,corner).length,3);
 assert.equal(tutor.pos(cube,corner),tutor.pos(lessonNow.last,corner));
 assert.match(focusCard(),/Same slot · Corner twisted/);
 assert.equal((focusCard().match(/class="sticker"/g)||[]).length,6);
 study={l:lessonNow,k:lessonNow.n,picked:corner};
 assert.match(focusCard(),/Matches finish/);
 assert.doesNotMatch(focusCard(),/aim:to/);
 study=null;
 // Check the coach against real stickers and preserve the focus across
 // detours whenever the originally selected edge still needs placing.
 for(const seq of [demo,"B' F R U2 D L E","L' U2 R' D B","U2 D F2 R2","L' D' F U' F L B L' U2 F' D' B D' R B2 R D L2 B U' R' F2 D' F'"]){
   const original=new Cube();
   for(const m of split(seq))original.move(inCentreFrame(m));
   start(original,'Guide',6,false);
   for(const m of ["E'","F","L2","D","M","S2","U"]){
     const old=lessonFocus().p;
     await move(m);
     if(crossLesson(lessonNow)&&!tutor.atHome(cube,old))assert.equal(lessonFocus().p.colors,old.colors)
   }
   let moves=0;
   while(!goalMet){
     const {p,end}=lessonFocus();
     if(crossLesson(lessonNow))assert(!tutor.atHome(cube,p));
     for(const state of [cube,end]){
       const {faces}=cubies.find(q=>poseKey(q.p)===poseKey(tutor.location(state,p)));
       for(const {face,color} of stickerFaces(state,p)){
         assert.equal(state.asString()[faces.find(q=>q.f===face).i],color)
       }
     }
     await move(hint.seq[hint.pos]);assert(++moves<200)
   }
   assert(cube.isSolved())
 }
 // An inverse at an algorithm boundary can be an intentional next step.
 const repeat=course.byId.fish21;
 start(course.initial(repeat),repeat.name,repeat.goal,false,{lesson:repeat.id});
 while(!goalMet){await move(hint.seq[hint.pos]);assert(active.index<40)}
 console.log('Guide targets, undo, detours, saved sessions, orientation, AR pins and completed solves passed.');
};
const elements={};
const document={querySelector:s=>elements[s]??={classList:{contains:()=>false},dataset:{},setAttribute(){},addEventListener(){},close(){},showModal(){}},querySelectorAll:()=>[],addEventListener(){},body:{classList:{contains:()=>false}}};
const context={Cube:require('../dist/vendor/cube.js'),assert,document,window:{addEventListener(){},scrollTo(){}},console,structuredClone,matchMedia:()=>({matches:true}),setInterval(){}};
vm.runInNewContext(source.slice(0,source.indexOf('const saved=readLocal(\'current\''))+'\n('+test.toString()+')()',context).catch(e=>{console.error(e);process.exitCode=1})
