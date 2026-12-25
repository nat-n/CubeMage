// Run the real action dispatcher, coach and solver with no network access.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const scripts=[...fs.readFileSync('dist/index.html','utf8').matchAll(/script src="([^"]+)"/g)].map(x=>x[1]).slice(1);
assert(scripts.includes('analytics.js'));
function run(hostname,check,blocked=false,entry=''){
 const elements={},events=[],handlers={},workers=[];
 const document={
   querySelector:s=>elements[s]??={classList:{add(){},remove(){},contains:()=>false},dataset:{},setAttribute(){},addEventListener(){},
     close(){this.open=false},showModal(){this.open=true},scrollIntoView(){}},
   querySelectorAll:()=>[],addEventListener(k,f){(handlers[k]??=[]).push(f)},body:{dataset:{entry},classList:{add(){},remove(){},contains:()=>false}}
 };
 const local=new Map();
 const context={
   localStorage:{setItem:(k,v)=>local.set(k,v),getItem:k=>local.get(k)},
   Cube:require('../dist/vendor/cube.js'),assert,document,console,structuredClone,location:{hostname},
   window:{addEventListener(){},scrollTo(){},plausible:(name,{props})=>events.push({name,props})},
   matchMedia:()=>({matches:true}),setInterval(){},clearTimeout(){},setTimeout:f=>f(),events,handlers,workers,
   Worker:class{constructor(){workers.push(this)}postMessage(m){this.msg=m}terminate(){}}
 };
 const source=scripts.filter(s=>!blocked||s!=='analytics.js').map(s=>fs.readFileSync('dist/'+s,'utf8')).join('\n');
 const setup=`
 view={frame:home(),draw(){},resize(){},async look(){},async turn(){}};
 prefs.guide=false;
 start(new Cube().move("R"),'Private session name',6,false);
 const countEvent=n=>events.filter(e=>e.name===n).length;
 const lastProps=n=>events.filter(e=>e.name===n).at(-1).props;
 `;
 return vm.runInNewContext(source.slice(0,source.indexOf("const saved=readLocal('current'"))+setup+'('+check.toString()+')()',context)
}
async function practice(){
 assert.equal(events.length,0);
 await move("R'",'drag',0,true);
 render();assert.equal(events.length,0);
 await move("R'",'drag');
 assert.equal(lastProps('First Turn').input,'Drag');
 assert.equal(lastProps('Cube Solved').play,'Manual');
 for(let i=0;i<2;i++){
   await move('R','undo');await move("R'",'redo');render()
 }
 await move('R','undo');await move("R'",'keyboard');
 for(const name of ['First Turn','Undo','Redo','Goal Reached','Cube Solved'])assert.equal(countEvent(name),1,name);
 action('solved');assert.equal(countEvent('Cube Solved'),1);
 action('scramble');assert.equal(countEvent('Scramble'),1);
 for(let i=0;i<40;i++)await move('R','keyboard');
 assert.equal(countEvent('Ten Turns'),1);assert.equal(countEvent('First Turn'),2);
 start(new Cube().move('U'),'Example',6);
 await autopilot();
 assert.equal(countEvent('Auto Started'),1);assert.equal(countEvent('Play Move'),0);
 assert.equal(lastProps('Cube Solved').play,'Coach');assert.equal(countEvent('First Turn'),2);
 action('speed:3');action('speed:3');assert.equal(countEvent('Speed Changed'),1);
 action('mode:challenge');assert.equal(lastProps('Mode Changed').mode,'Challenge');
 action('begin:'+course.list[0].id);
 assert.equal(lastProps('Lesson Started').lesson,course.list[0].name);
 action('reveal');action('unhint');action('reveal');assert.equal(countEvent('Hint Requested'),1);
 while(!goalMet&&active.index<100)await move(hint.seq[hint.pos],'coach');
 assert.equal(countEvent('Lesson Completed'),1);assert.equal(countEvent('Play Move'),1);
 const section=course.sections.find(s=>s.quiz&&s.items.length>=5);
 action('quiz:'+section.index);
 for(let i=0;i<5;i++){
   action('answer:'+quizState.items[i].id);if(i<4)action('question')
 }
 assert.equal(lastProps('Quiz Completed').score,'5/5');action('close');
 start(new Cube().move('D F R'),'Test cube',6);action('mode:solve');
 const w=workers.at(-1),reply=(kind,seq)=>w.onmessage({data:{kind,seq,id:w.msg.id}});
 reply('candidate',["R'","F'","D'"]);assert.equal(countEvent('Solution Ready'),0);
 action('solve:fast');reply('failure');
 assert.equal(countEvent('Solve Started'),1);assert.equal(countEvent('Solve Failed'),0);
 assert.equal(lastProps('Quick Solve').route,'Existing');
 assert.equal(lastProps('Solution Ready').route,'Quick');
 for(const project of ['github','coffee','Private link']){
   const target={closest:s=>s==='[data-project]'?{dataset:{project}}:null};
   for(const listener of handlers.click)listener({target})
 }
 assert.equal(countEvent('Coffee Clicked'),1);assert.equal(countEvent('GitHub Clicked'),1);
 metrics.failed({name:'NotAllowedError',message:'Private error'},'Scanner');
 assert.equal(lastProps('Camera Failed').reason,'Permission');
 const model={result:{status:'conflict'}},engine={};
 for(let i=0;i<10;i++){
   metrics.scanProgress(model,{seen:2});
   engine.stage='recover';metrics.tracking(engine,'live');
   engine.stage='live';metrics.tracking(engine,'recover')
 }
 for(const name of ['AR Tracking Lost','AR Recovered','First Face Read','Scan Conflict'])assert.equal(countEvent(name),1);
 scan=newScan();assert.equal(loadScan(),false);assert.equal(countEvent('Scan Completed'),0);
 scan.mode='still';scan.model.result={status:'unique',state:new Cube().move('U').asString()};
 assert(loadScan());assert.equal(lastProps('Scan Completed').source,'Photo');
 for(const key of ['lesson','choose','speed','constructor','Private action','scantile'])metrics.action(key,'Private text');
 const payload=JSON.stringify(events);
 assert(!/Private|[URFDLB]{54}|R'|D F R/.test(payload),payload);
 window.plausible=()=>{throw Error('blocked')};
 action('speed:1');await move("U'");assert(cube.isSolved());
 delete window.plausible;action('scramble');assert(!cube.isSolved())
}
async function quiet(){
 action('scramble');action('mode:guide');await move('F');action('settings');assert.equal(events.length,0)
}
async function attribution(){
 let now=100000;
 Date.now=()=>now;
 const minute=()=>{now+=60000;metrics.pulse()};
 metrics.touch();
 minute();
 assert.equal(countEvent('Active Minute'),1);
 assert.equal(lastProps('Active Minute').activity,'Practice');
 minute();assert.equal(countEvent('Active Minute'),1);
 action('mode:challenge');
 assert.equal(lastProps('Mode Changed').previous,'Demonstrate');
 metrics.touch();minute();
 assert.equal(lastProps('Active Minute').mode,'Challenge');
 document.hidden=true;metrics.pulse(true);minute();
 document.hidden=false;active.timerState='paused';metrics.pulse(true);minute();
 assert.equal(countEvent('Active Minute'),2);
 active.timerState='running';auto=true;metrics.pulse();minute();auto=false;
 assert.equal(lastProps('Active Minute').activity,'Playback');
 ar={started:true,twin:true,engine:{stage:'scan'}};
 metrics.pulse(true);minute();
 assert.equal(lastProps('Active Minute').view,'Twin');
 assert.equal(lastProps('Active Minute').activity,'Scanning');
 ar.engine.stage='live';ar.twin=false;metrics.pulse(true);minute();
 assert.equal(lastProps('Active Minute').view,'Camera');
 assert.equal(lastProps('Active Minute').activity,'Practice');
 assert.equal(countEvent('Active Minute'),5);
 ar=null;metrics.pulse();
 await move('F');await move("F'",'undo');await move("R'");
 const solved=lastProps('Cube Solved');
 assert.equal(solved.undos,'1');
 assert.equal(solved.moves,'1');
 assert.equal(solved.duration,'3-5m');
 assert.equal(solved.efficiency,'Matched');
 assert.equal(solved.independent,'Yes');
 action('begin:O27');
 assert.equal(lastProps('Lesson Started').section,'OLL cases');
 assert(lastProps('Lesson Started').track);
 await move('U');
 action('begin:O26');
 assert.equal(lastProps('Attempt Abandoned').moves,'1');
 assert.equal(lastProps('Attempt Abandoned').reason,'New session');
 assert.equal(countEvent('Attempt Abandoned'),1);
}
async function deep(){
 const current=JSON.stringify({...active,state:cube.asString(),title:'Old puzzle'});
 localStorage.setItem('cubemage.current',current);
 prefs.mode='challenge';
 book.positionCube();book.init();
 assert.equal(countEvent('Lesson Opened'),1);
 assert.equal(lastProps('Lesson Opened').section,'OLL cases');
 assert.equal(active.lesson,'O27');
 await book.control('page-demo');
 assert(goalMet);
 assert.equal(countEvent('Demonstration Completed'),1);
 assert.equal(countEvent('Goal Reached')+countEvent('Cube Solved')+countEvent('Lesson Completed'),0);
 assert.equal(localStorage.getItem('cubemage.current'),current);
 assert.equal(readLocal('past',[]).length,0);
 book.control('page-practise');
 assert(!book.preview&&!goalMet);
 assert.equal(prefs.mode,'challenge');
 assert.equal(readLocal('current').lesson,'O27');
 assert.equal(readLocal('past')[0].title,'Old puzzle');
 for(const m of course.byId.O27.seq)await move(m,'keyboard');
 assert.equal(countEvent('Lesson Completed'),1);
 assert.equal(lastProps('Lesson Completed').independent,'Yes');
 assert.equal(lastProps('Lesson Completed').moves,'7');
}
async function catalogue(){
 const different=[];
 for(const l of course.list){
   const c=l.seed?new Cube().move(demo):course.initial(l);
   const h=trainingPlan(c,l.path||'beginner',l.goal,l);
   if(l.seq.length&&h.seq.join()!==l.seq.join())different.push(l.id);
   let pos=0,route=h;
   const session={lesson:l.id,method:l.path||'beginner',initial:c.asString(),aim:l.goal};
   while(!goalReached(c,l.goal)&&pos<240){
     const m=route.seq[route.pos];
     assert(m,l.id);
     if(l.seq.length)assert.equal(m,l.seq[pos],l.id);
     c.move(m);
     route=nextRoute(c,route,m,session,l.goal);pos++
   }
   assert(goalReached(c,l.goal),l.id);
   if(l.seq.length)assert.equal(pos,l.seq.length,l.id);
 }
 assert.deepEqual(different,[])
}
(async()=>{
 await run('cubemage.natn.io',practice);
 await run('cubemage.natn.io',attribution);
 await run('cubemage.natn.io',deep,false,'lesson:O27');
 await run('localhost',catalogue);
 for(const host of ['localhost','turnwise-cube-lab.nat-n.chatgpt.site'])await run(host,quiet);
 await run('cubemage.natn.io',quiet,true);
 console.log('Production interactions, milestones, deduplication, privacy and blocked analytics passed')
})().catch(err=>{console.error(err);process.exitCode=1})
