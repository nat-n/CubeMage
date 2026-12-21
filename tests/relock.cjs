// Continuity across an occluded camera. All time is a simulated sensor clock.
const assert=require('node:assert/strict');
const {draw,pair,s0}=require('./ar.cjs'),Cube=require('../dist/vendor/cube');
const {Session,moves}=require('../dist/ar-track'),{Track}=require('../dist/ar-scene');
const {detect}=require('../dist/ar-vision');
const face=(state=s0,k=0,f='F')=>pair(state,k,f)[0];
function session(state=s0){
  const e=new Session();
  e.sync(state,0,true);
  e.feed([face(state)],100);
  return e
}
const turn=(s,m)=>Cube.fromString(s).move(m).asString();
const changed=turn(s0,'R');
// Every face and in-plane rotation can return to the same part of the
// frame. Test the animation clock and the worker clock independently.
let matches=0;
for(const f of 'URFDLB')for(let k=0;k<4;k++)for(const timer of [true,false]){
  const e=session();
  if(timer){
    e.advance(1580);assert.equal(e.stage,'recover');assert.deepEqual(e.pose,[]);
  }
  const d=face(s0,k,f),r=e.feed([d],1680);
  assert(r.continued);assert.equal(e.stage,'live');assert.equal(r.pose[0].d,d);
  assert.equal(e.lock.state,s0);assert(!r.move&&!r.retract);
  assert.equal(e.reconnect,null);matches++
}
// A face whose colours cannot tell us which way is up still locates
// the object, without inventing a roll or crediting a face turn.
{
  const solved=new Cube().asString(),e=session(solved);
  const r=e.feed([face(solved,1)],1900);
  assert(r.continued);assert.equal(r.pose[0].k,null);assert(!r.move);
}
// A just-completed move updates the state and the spatial reference.
// Reacquisition must never log it twice or silently undo it.
for(const m of moves){
  const c=Cube.fromString(s0).move(m);
  if('MES'.includes(m[0]))c.move(c.upright());
  const s=c.asString(),visible=({F:'FR',B:'BL',L:'LF'})[m[0]]||'FR';
  const e=new Session(),log=[];
  e.sync(s0,0,true);e.feed(pair(s0,0,visible),100);
  for(let t=200;t<=800;t+=100){
    const r=e.feed(pair(s,0,visible),t);
    if(r.move)log.push(r.move)
  }
  assert.deepEqual(log,[m]);
  const r=e.feed([face(s,1,visible[0])],2500);
  assert.equal(e.stage,'live',m);assert(r.continued&&!r.move&&!r.retract);
  assert.equal(e.lock.state,s)
}
// One unobserved sticker or a longer absence calls for a fresh,
// consistent repeat. Missing evidence cannot count as that repeat.
for(const elapsed of [1700,3700]){
  const e=session(),d=face();
  if(elapsed<3000){d.quality[8]=0;d.colors=d.colors.slice(0,8)+'?';d.known--}
  e.feed([d],elapsed);assert.equal(e.stage,'recover');
  e.feed([],elapsed+50);e.feed([d],elapsed+125);
  assert.equal(e.stage,'recover');
  assert(e.feed([d],elapsed+210).continued);
  assert.equal(e.lock.state,s0)
}
// Hard discontinuities and implausible, unobserved or conflicting
// measurements must never turn themselves into spatial proof.
for(const kind of ['pause','camera','absent','moved','larger','inferredCentre','partial','propagated',
    'missingCenter','displaced','weak','motion','alternate','conflict']){
  const e=session(),d=face(),frame={};
  let primary=[d],t=1700;
  if(kind==='pause')e.interrupt();
  if(kind==='camera'){e.advance(1650);e.resetView()}
  if(kind==='absent')t=5600;
  if(kind==='moved')d.shape=d.shape.map(([x,y])=>[x+130,y]);
  if(kind==='larger')d.radius*=2;
  if(kind==='missingCenter'){d.hits=Array(9).fill([0,0]);d.hits[4]=null}
  if(kind==='weak')d.quality[4]=.69;
  if(kind==='motion')frame.motion=.5;
  if(kind==='alternate'){primary=[];frame.alternates=[d]}
  if(kind==='conflict'){
    const other=pair(s0)[1];other.colors='UUUURUUUU';primary.push(other)
  }
  if(['partial','propagated','inferredCentre','displaced'].includes(kind))d[kind]=true;
  for(let i=0;i<7;i++){
    const r=e.feed(primary,t+i*80,frame);
    assert(!r.move&&!r.continued,kind);assert.equal(e.stage,'recover',kind);
    assert.equal(e.lock.state,s0,kind)
  }
}
// One changed strip can uniquely determine a turn, but a face-on
// spin without intervening motion is indistinguishable from a roll.
for(const m of ['R','R2',"U'",'F']){
  const e=session(),log=[],expected=turn(s0,m);
  e.shown=m;e.assist=true;
  for(let i=0;i<10;i++){
    const r=e.feed([face(expected)],1700+i*75);
    if(r.move){assert(i>=4);log.push(r.move)}
  }
  assert.deepEqual(log,m==='F'?[]:[m]);
  assert.equal(e.lock.state,m==='F'?s0:expected)
}
// The observed strip is too close to another legal explanation.
// Repetition alone must never make an ambiguous turn certain.
{
  const e=session(),s=turn(s0,"L'");
  for(let j=0;j<12;j++){
    const r=e.feed([face(s)],1700+75*j);
    assert(!r.move);assert.equal(e.lock.state,s0)
  }
  assert.equal(e.stage,'recover');assert.equal(e.reconnect.move,"L'");
  const r=e.feed([face(s,0,'U')],2650);
  assert.equal(r.move,"L'");assert.equal(e.lock.state,s)
}
// Go through the actual detector and pose solver. While a change is
// tentative the wire is visible, but arrows and colour learning are off.
{
  const e=new Session(),scene=new Track(384);
  const pixels=(s,k=0)=>({...detect(draw(s,'F',k),384),motion:.05});
  e.sync(s0,0,true);scene.process(pixels(s0),e,100);
  const result=scene.process(pixels(s0,3),e,1740).result;
  assert(result.continued);assert.equal(result.pose[0].k,1);
  assert(scene.sample(1770).fresh);
  const trial=scene.process(pixels(changed),e,3350).result;
  const preview=scene.sample(3380);
  assert(trial.geometry&&!trial.pose&&!trial.move);assert(preview.wire&&!preview.fresh);
  assert.equal(e.lock.state,s0);assert.equal(e.pose.length,0);
  assert.deepEqual(scene.feedback(e,3380),{search:true});
  assert(!scene.sample(3890).wire)
}
console.log(matches,'single-face returns, all post-turn states, uncertain turns and interruption controls passed');

// After multiple unseen turns no one-turn candidate matches. Physical
// location and the replacement scan must stay separate from the solve.
{
 const e=session(new Cube().asString()),scene=new Track(384);
 const pixels={...detect(draw(s0,'F'),384),motion:.05};
 const initial=e.lock.state,fixed=e.presence.fixed;
 let now=2000;
 const feed=data=>scene.process(data,e,now+=85).result;
 assert(!feed(pixels).geometry,'one outlier moved the camera');
 assert(feed(pixels).geometry);
 assert(scene.sample(now).wire&&!scene.sample(now).fresh);
 assert(!e.recovery(now));
 assert.equal(e.presence.fixed,fixed);assert.deepEqual(scene.feedback(e,now),{search:true});
 for(const f of 'FRBLUD'){
   const frame={...detect(draw(s0,f),384),motion:.03};
   for(let i=0;i<6;i++){
     const result=feed(frame);
     assert(!result.move&&!result.retract&&!result.initial);
     assert.equal(e.stage,'recover');assert.equal(e.lock.state,initial);
     assert(!scene.sample(now).fresh)
   }
   assert.equal(e.recovery(now).count,'FRBLUD'.indexOf(f)+1)
 }
 assert.equal(e.recovery(now+300).ready,s0);
 assert(!e.recovery(now+5200));
 const good=face(s0),wrong=face(turn(s0,'R'));
 // An adjacent grid that scores better geometrically can borrow an
 // extra column. A registered alternative can refine the wire only.
 const proof=e.feed([wrong],now+=400,{alternates:[good]});
 assert.equal(proof.geometry[0].d,good);
 assert.equal(e.recovery(now).ready,s0);
 assert.equal(e.lock.state,initial);
 for(let i=0;i<9;i++)e.feed([wrong],now+=80);
 assert(!e.recovery(now)?.ready,'stale scan offered after more turns');
 e.interrupt();assert(!e.rescan)
}
for(const flag of ['partial','propagated','inferredCentre','displaced','motion','weak','alternate']){
 const e=session(new Cube().asString()),d=face(s0),frame={};
 if(flag==='motion')frame.motion=.8;
 else if(flag==='weak')d.boundary=.45;
 else if(flag==='alternate')frame.alternates=[d];
 else d[flag]=true;
 for(let i=0;i<8;i++){
   const r=e.feed(flag==='alternate'?[]:[d],2000+i*72,frame);
   assert(!r.geometry&&!e.recovery(2000+i*72),flag)
 }
}
console.log('Independent body recovery and guarded replacement scan passed.')

// A head-on red face can lose centre colour in a reflection while the
// measured positions of all nine stickers stay strong.
{
 const {Camera}=require('../dist/ar-view');
 const state=new Cube().move("D R' D2").asString();
 const frame=(state,k=0)=>({...detect(draw(state,'L',k),384),motion:.07});
 const pixel=frame(state);
 assert.equal(pixel.faces[0].colors,'LLLLLLRRF');
 for(const live of [false,true]){
   const e=new Session(),cam=new Camera(384);
   e.sync(state,0,true);
   for(let i=0;i<8;i++)cam.process(pixel,e,i*80,false);
   if(!live)e.interrupt();
   const fixed=e.presence.fixed;
   for(let i=0;i<38;i++){
     const d=pixel.faces[0],quality=d.quality.slice();
     quality[4]=i%3===0?0:.48;
     const face=quality[4]?{...d,quality}:{...d,quality,f:'?',colors:'LLLL?LRRF',known:8};
     const time=640+i*80;
     const r=cam.process({...pixel,faces:[face]},e,time,false);
     const display=cam.sample(time+40);
     if(i>=3){
       assert(display.wire&&!display.fresh);
       assert(display.blur>.95);
       assert.equal(e.presence.located,time);
       assert(!cam.scene.feedback(e,time).samples?.length)
     }
     assert(!r.move&&!r.retract&&!r.continued);
     assert.equal(e.lock.state,state);assert.equal(e.presence.fixed,fixed)
   }
   cam.process({faces:[],motion:0},e,4000,false);
   assert(!cam.sample(5050).wire&&!cam.blur)
 }
 for(const kind of ['match','pause','expired','uniform','uncertain','interrupted','distant','conflicting']){
   const s=kind==='uniform'?new Cube().asString():state;
   const e=new Session(),first=frame(s),next=frame(s,2),d=next.faces[0];
   e.sync(s,0,true);e.feed(first.faces,100,first);
   if(kind==='pause')e.interrupt();
   if(kind==='uncertain')d.quality[1]=.56;
   if(kind==='distant')d.points=d.points.map(([x,y])=>[x+180,y]);
   if(kind==='conflicting'){
     const other=frame(s0);
     for(let i=0;i<8;i++)e.feed(other.faces,4500+i*90,other);
     assert(e.rescan?.conflict)
   }
   const start=kind==='expired'?16000:6000;
   for(let i=0;i<3;i++){
     const r=e.feed(i===1&&kind==='interrupted'?[]:next.faces,start+85*i,next);
     const resumed=kind==='match'&&i===2;
     assert.equal(!!r.continued,resumed,kind);
     assert.equal(e.stage,resumed?'live':'recover',kind);
     assert(!r.move&&!r.retract);assert.equal(e.lock.state,s)
   }
 }
}
console.log('Single-face recovery, glare and neutral framing passed.')
