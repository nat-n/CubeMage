const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const scripts=[...fs.readFileSync('dist/index.html','utf8').matchAll(/script src="([^"]+)"/g)].map(x=>x[1]).slice(1);
const source=scripts.map(x=>fs.readFileSync('dist/'+x,'utf8')).join('\n');
const elements={},workers=[];
class Worker{
  constructor(name){assert.equal(name,'solver-worker.js');workers.push(this)}
  postMessage(msg){this.msg=msg}
  send(kind,seq){this.onmessage({data:{kind,seq,id:this.msg.id}})}
  terminate(){this.dead=true}
}
const document={querySelector:s=>elements[s]??={classList:{contains:()=>false},dataset:{},setAttribute(){},addEventListener(){},close(){},showModal(){}},querySelectorAll:()=>[],addEventListener(){},body:{classList:{contains:()=>false}}};
const context={Cube:require('../dist/vendor/cube.js'),Worker,workers,assert,document,window:{addEventListener(){},scrollTo(){}},console,structuredClone,matchMedia:()=>({matches:true}),setInterval(){},setTimeout:f=>f()};
async function test(){
  view={frame:home(),draw(){},async turn(){},async look(){},resize(){}};
  prefs.guide=false;
  start(new Cube().move(demo),'Starter',0,false);
  const state=cube.asString();
  changeMode('solve');
  assert.equal(hint.solver,'optimal');assert.equal(hint.seq.length,18);
  assert.equal(workers.length,0);assert.equal(currentAim(),6);
  assert.equal(state,cube.asString());assert.equal(view.marks,null);
  const seq=hint.seq.slice();
  await move(seq[0]);assert.equal(hint.pos,1);
  changeMode('demo');assert(!hint.solver);assert.equal(currentAim(),0);
  changeMode('solve');assert.equal(hint.seq.length,17);assert.equal(workers.length,0);
  await autopilot();assert(cube.isSolved());assert.equal(active.index,18);
  await move(inverse(seq.at(-1)),'undo');assert.equal(hint.solver,'optimal');
  await move(seq.at(-1),'redo');assert(cube.isSolved());
  // Partial camera turns and undo are handled using the same route.
  start(new Cube().move('U R2'),'Physical cube',-1,false);
  assert(awaitingSolve());assert(!lessonNow);
  const w=workers.at(-1);
  assert.equal(w.msg.prepare,true);w.send('ready');
  assert.equal(w.msg.quick,false);
  w.send('candidate',['R2',"U'"]);
  assert(awaitingSolve());
  w.send('optimal',['R2',"U'"]);
  await move("R'",'camera');assert.equal(hint.halfAt,0);assert.equal(hint.pos,1);
  await move("R'",'camera');assert.equal(hint.pos,1);assert.equal(hint.seq[1],"U'");
  await move("U'",'camera');assert(cube.isSolved());
  // Changing the position or leaving Solve invalidates the previous job.
  start(new Cube().move('D F'),'Practice',-1,false);
  const stale=workers.at(-1);
  await move('L');assert(stale.dead);
  stale.send('optimal',["F'","D'"]);assert(awaitingSolve());
  const current=workers.at(-1);
  current.send('ready');
  current.send('candidate',["L'","F'","D'"]);
  action('solve:stop');assert(current.dead);assert(awaitingSolve());
  action('solve:fast');assert.equal(hint.solver,'fast');
  assert.match($('#goal').innerHTML,/Quick solution/);
  await move("L'");assert.equal(hint.pos,1);
  await move('R');assert(awaitingSolve());
  const switched=workers.at(-1);
  changeMode('guide');assert(switched.dead);assert(!hint.solver);
  switched.send('optimal',["R'","F'","D'"]);assert(!hint.solver);
  changeMode('solve');
  workers.at(-1).send('optimal',['U']);assert(awaitingSolve());
  action('solve:retry');workers.at(-1).send('optimal',["R'","F'","D'"]);
  assert.equal(hint.solver,'optimal');
  await autopilot();assert(cube.isSolved());
  // Quick solve stays available before even the first search. Switching
  // algorithms during table preparation must reuse the same worker.
  start(new Cube().move('U L B'),'Scramble',-1,false);
  const early=workers.at(-1),buttonHTML=$('#guidance').innerHTML;
  assert.match(buttonHTML,/data-act="solve:fast"[^>]*>.*Quick solve/);
  assert.doesNotMatch(buttonHTML,/data-act="solve:fast"[^>]*disabled|Use \d+ moves/);
  action('solve:fast');action('solve:fast');
  assert.equal(workers.at(-1),early);assert(!early.dead);
  early.send('ready');assert.equal(early.msg.quick,true);
  assert.equal(early.msg.state,cube.asString());
  early.send('fast',["B'","L'","U'"]);
  assert.equal(hint.solver,'fast');assert(early.dead);
  assert.equal(active.index,0);assert.equal(hint.pos,0);
  // Later, accept the best verified path without waiting for proof.
  start(new Cube().move('R D L'),'Scramble',-1,false);
  const later=workers.at(-1);later.send('ready');
  const good=["L'","D'","R'"],longer=['B',"B'",...good];
  later.send('candidate',longer);later.send('candidate',good);
  later.send('candidate',['R']);later.send('candidate',longer);
  later.onmessage({data:{id:later.msg.id,kind:'depth',depth:17,nodes:123456789}});
  assert.match($('#solve-best').textContent,/Best so far · 3 moves/);
  assert.match($('#solve-count').textContent,/123.5M positions/);
  action('solve:fast');assert.equal(hint.seq.join(' '),good.join(' '));assert(later.dead);
  later.send('optimal',longer);assert.equal(hint.solver,'fast');assert.equal(hint.seq.length,3);
  // The button also works after setup but before the first candidate.
  start(new Cube().move('L B'),'Scramble',-1,false);
  const first=workers.at(-1);first.send('ready');action('solve:fast');
  first.send('candidate',['B']);assert(awaitingSolve());
  first.send('candidate',["B'","L'"]);assert.equal(hint.solver,'fast');assert(first.dead);
  // Stopping with no candidate must still permit a fresh fast-only job.
  start(new Cube().move('F D R'),'Scramble',-1,false);
  const stopped=workers.at(-1);action('solve:stop');action('solve:fast');
  const restarted=workers.at(-1);assert(stopped.dead);assert(restarted.msg.quick);
  stopped.send('ready');restarted.send('fast',["R'","D'","F'"]);
  assert.equal(hint.solver,'fast');await autopilot();assert(cube.isSolved());
  console.log('Solve playback, Quick solve during setup and search, best verified route, cancellation and stale results passed')
}
vm.runInNewContext(source.slice(0,source.indexOf("const saved=readLocal('current'"))+'\n('+test.toString()+')()',context).catch(e=>{console.error(e);process.exitCode=1})
