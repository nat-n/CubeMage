// Temporal and rendering invariants, using a camera independent of the fitter.
const assert=require('node:assert/strict');
const {createCanvas}=require('@napi-rs/canvas');
const {camera,draw,surface}=require('./pose.cjs');
const G=require('../dist/ar-geometry.js'),{Track}=require('../dist/ar-scene.js');
const A=require('../dist/ar-track.js'),S=require('../dist/ar-vision.js');
const Render=require('../dist/ar-render.js'),{Camera}=require('../dist/ar-view.js');
const V=require('../dist/vision.js'),Cube=require('../dist/vendor/cube.js');
const session={
  stage:'live',lock:{phase:'rest'},
  feed:faces=>({pose:faces.map(d=>({d,k:0,loss:0}))})
};
const frame=(project,visible='FR',noise=0)=>({
  width:384,motion:.1,anchors:[],faces:[...visible].map(f=>surface(f,project,noise))
});
function checkGraph(out,count){
  const {edges,visible}=out.wire;
  assert.equal(visible.length,count);
  assert.equal(edges.length,[0,4,7,9][count]);
  assert.equal(new Set(edges.map(p=>p.id)).size,edges.length);
  assert.equal(edges.filter(e=>e.ridge>0).length,count*(count-1)/2);
  for(const e of edges){
    assert(e.alpha>0&&e.alpha<=1);
    assert(e.a.depth>=0&&e.b.depth<=1);
    assert(e.a.point.concat(e.b.point).every(Number.isFinite))
  }
}
// A third side is required by perspective even if no pixels on that
// side pass the detector. No third reading may reach the puzzle.
const locked=new Track(384);
for(let j=0;j<40;j++){
  const data=frame(camera(.68,.44,j*.031),j%2?'FR':'FU',.8);
  const t=j*100;
  if(j%3===0)data.faces.reverse();
  const {result}=locked.process(data,session,t);
  const out=locked.sample(t+70);
  checkGraph(out,3);
  assert.equal(out.poses.length,2);
  assert.equal(result.pose.length,2);
  assert.equal(out.wire.visible.filter(p=>!p.reading).length,1);
  assert(out.wire.visible.every(p=>p.amount>.7));
  assert.deepEqual(out,locked.sample(t+70),'display refresh altered the track')
}
for(const [yaw,pitch,count] of [[0,0,1],[.63,0,2],[.63,.45,3]]){
  const track=new Track(384);
  track.process(frame(camera(yaw,pitch,0,0),count===1?'F':'FR'),session,0);
  checkGraph(track.sample(40),count)
}
// Lens calibration and stability under intermittent side loss. Compare
// every projected vertex, including those hidden from the estimator.
const perLens=[];
for(const focal of [315,385,490,620,770]){
  const slow=new Track(384),fast=new Track(384),errors=[];
  for(let i=0;i<160;i++){
    const project=camera(.6+.14*Math.cos(i/15),.42+.13*Math.sin(i/11),.01*i,.12,focal);
    const visible=i%32<10?'FRU':i%32<21?'FR':'F';
    const data=frame(project,visible,1.6*Math.sin(i*4)),time=i*100;
    const last=slow.lens;
    for(const track of [fast,slow])track.process(data,session,time);
    if(visible==='F')assert.equal(slow.lens,last);
    for(let j=0;j<9;j++)fast.sample(time+10*j);
    const a=slow.sample(time+90),b=fast.sample(time+90);
    assert.deepEqual(a.wire.nodes,b.wire.nodes);
    const err=G.vertices.map((v,j)=>V.distance(a.wire.nodes[j].point,project(v)));
    errors.push(Math.max(...err))
  }
  errors.sort((a,b)=>a-b);
  const p99=errors[Math.floor(errors.length*.99)];
  assert(p99<3.5,'lost the unseen corner at focal length '+focal);
  perLens.push(+p99.toFixed(2));
  slow.clear();assert.equal(slow.sample(16100).wire,null);
  assert.equal(slow.lens,384*1.36)
}
console.log('800 frames at five focal lengths, p99 worst corner error in sensor pixels',perLens);
// Measure between camera updates, including a worker delay. A moving
// outline should not repeatedly stop at the previous measured position.
for(const period of [50,83,100]){
  const track=new Track(384),errors=[];
  const at=t=>camera(.64,.31,0,t*.0017-1.7);
  for(let t=0;t<2200;t+=period){
    track.process(frame(at(t),'FR',1.7*Math.sin(t*1.202)),session,t+25,t);
    if(t<400)continue;
    for(let dt=0;dt<period;dt+=period/5){
      const now=t+25+dt,actual=track.sample(now).poses[0].shape[0];
      errors.push(V.distance(actual,at(now)([-1.5,-1.5,-1.5])))
    }
  }
  const rms=Math.sqrt(errors.reduce((s,x)=>s+x*x,0)/errors.length);
  assert(rms<2,'excessive outline delay at '+period+' ms cadence');
  console.log('Moving outline at',period,'ms cadence, RMS error',rms.toFixed(2),'px')
}
{
  const track=new Track(384);
  for(let i=0;i<5;i++)track.process(frame(camera()),session,i*70);
  const prior=track.sample(290).poses[0].shape[0];
  const jump=frame(camera(.68,.45,.12,1.25),'F');
  track.process(jump,session,350);
  const coast=track.sample(370);
  assert(!coast.fresh&&!coast.mask);
  assert(V.distance(prior,coast.poses[0].shape[0])<1);
  track.process(jump,session,420);
  assert(V.distance(prior,track.sample(470).poses[0].shape[0])>25)
}
// Even a genuine visual continuation cannot log a turn, display a hint,
// maintain a blur mask or keep itself alive without fresh measurements.
const engine=new A.Session(),track=new Track(384),initial=new Cube().asString();
engine.sync(initial,0,true);
const pixels=draw(camera()).getContext('2d').getImageData(0,0,384,384).data;
const packet=S.detect(pixels,384);
for(let i=0;i<=4;i++)track.process(packet,engine,i*100);
const partial={...packet,faces:[],alternates:[],motion:.08};
for(let i=5;i<=7;i++){
  const result=track.process(partial,engine,i*100).result;
  assert(!result.move&&!result.initial);
  const out=track.sample(i*100+20);
  checkGraph(out,3);
  assert(!out.fresh&&!out.mask&&out.poses.length===0);
  assert.equal(engine.lock.state,initial)
}
track.process(partial,engine,800);
assert(!track.sample(820).wire,'a continuation extended its own deadline');
track.process(packet,engine,900);
track.process({...partial,motion:.84},engine,1000);
assert(!track.sample(1010).wire);
const scan=new A.Session(),scanTrack=new Track(384);
scanTrack.process(packet,scan,0);
for(let i=1;i<8;i++)scanTrack.process(partial,scan,i*100);
assert.deepEqual(scan.scan.reads,{});
const cameraView=new Camera(384);
for(let i=0;i<14;i++){
  cameraView.process(frame(camera()),session,i*100,true);
  cameraView.sample(i*100+40)
}
const view=cameraView.sample(1370);
checkGraph(view,3);assert(view.blur>.95&&view.mask);
// A quick roll can be too large for smooth interpolation even while
// both measurements cover the same object. Keep the foreground sharp
// across both silhouettes without turning off the background treatment.
cameraView.process(frame(camera(.68,.45,.58)),session,1400,true);
const roll=cameraView.sample(1440);
assert(roll.blur>.95&&roll.mask);
for(const n of view.wire.nodes)assert(roll.mask.some(p=>V.distance(p,n.point)<2));
cameraView.process(frame(camera()),session,1500,true,1290);
assert(!cameraView.sample(1510).mask,'late detection produced a fresh silhouette');
assert.equal(cameraView.backdrop.zone.seen,1400,'a delayed result refreshed the effect');
cameraView.process(frame(camera()),{...session,lock:{phase:'turning'}},1600,true);
assert(!cameraView.sample(1620).wire);
assert(cameraView.sample(2200).blur>0&&cameraView.sample(2200).blur<.2);
assert.equal(cameraView.sample(2410).blur,0,'a dropped camera held the effect indefinitely');
// The overlay itself adds no fill or colour cast. Edge widths stay in
// screen pixels even when the user switches between full and follow.
function drawEdges(scale,dpr){
  const size=390*dpr,c=createCanvas(size,size).getContext('2d');
  c.setTransform(scale*dpr,0,0,scale*dpr,size/2-192*scale*dpr,size/2-192*scale*dpr);
  Render.outline(c,view,dpr,null,null);
  const data=c.getImageData(0,0,size,size).data;
  let weight=0;
  for(let i=0;i<data.length;i+=4){
    if(!data[i+3])continue;
    assert(data[i]===data[i+1]&&data[i]===data[i+2]);
    weight+=data[i+3]/255
  }
  const length=view.wire.edges.reduce((s,e)=>s+V.distance(e.a.point,e.b.point),0);
  const coverage=weight/(length*scale*dpr*dpr);
  assert(coverage>.35&&coverage<1.55);
  return coverage
}
const widths=[drawEdges(1,1),drawEdges(1.5,1),drawEdges(1,2),drawEdges(1.5,2)];
assert(Math.max(...widths)-Math.min(...widths)<.12);
console.log('Occlusion, visible edges, refresh independence, scan isolation, stale frames and neutral strokes passed')
