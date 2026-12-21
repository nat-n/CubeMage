// A row across a ridge can look exactly like a legal half-turn.
const assert=require('node:assert/strict'),Cube=require('../dist/vendor/cube.js');
const {Session}=require('../dist/ar-track'),{rotate,faces}=require('../dist/inference');
const {Camera}=require('../dist/ar-view'),{camera,surface}=require('./pose.cjs');
const start=new Cube().move("D' R' D R D F D' F'").asString();
const changed=Cube.fromString(start).move('B2').asString();
assert.equal(start.slice(0,9),'UUUUUUUUU');
assert.equal(changed.slice(0,9),'DFFUUUUUU');
function face(state,f,dy=0){
 const j=faces.indexOf(f)*9,colors=rotate(state.slice(j,j+9),f==='U'?0:2);
 const x=180,y=(f==='U'?220:130)+dy;
 const points=Array.from({length:9},(_,i)=>[x+30*(i%3-1),y+30*((i/3|0)-1)]);
 const shape=[[-45,-45],[45,-45],[45,45],[-45,45]].map(([a,b])=>[x+a,y+b]);
 return {f,colors,points,hits:points,shape,t:[30,0,x,0,30,y,0,0],quality:Array(9).fill(1),
   n:9,known:9,boundary:.95,rms:.03,radius:30,score:30}
}
for(const step of [55,80,125]){
 const engine=new Session();engine.sync(start,0,true);
 let t=0,moves=[];
 function feed(list,n){
   for(let i=0;i<n;i++){
     const r=engine.feed(list,t+=step,{motion:.03});
     if(r.move)moves.push(r.move)
   }
 }
 const before=[face(start,'U'),face(start,'B')];
 feed(before,5);
 feed([face(changed,'U',-30),face(start,'B')],5);
 feed(before,3);
 feed([face(changed,'U',-30)],6);
 assert.deepEqual(moves,[],'a shifted stripe was credited as a turn');
 feed(before,6);
 feed([face(changed,'U'),face(changed,'B')],6);
 assert.deepEqual(moves,['B2'],'a real centred half-turn must still register');
 assert.equal(engine.lock.state,changed)
}
const frame={width:384,motion:0,faces:['F','R'].map(f=>surface(f,camera()))};
const live={stage:'live',lock:{phase:'rest'},feed:faces=>({pose:faces.map(d=>({d,loss:0}))})};
const lost={width:384,motion:.8,faces:[]};
const view=new Camera(384);
for(let t=0;t<=1000;t+=100)view.process(frame,live,t,true);
assert(view.sample(1000).blur>.99);
view.process(lost,live,1100,true);
const missed=view.sample(1160);
assert(!missed.wire&&!missed.fresh&&!missed.mask&&!missed.poses.length);
assert(missed.blur>.99,'one missed frame flashed the room');
view.process(frame,live,1190,true);
assert(view.sample(1190).blur>.99);
view.process(lost,live,1290,true);
let previous=1;
for(let t=1290;t<1700;t+=16){
 const out=view.sample(t);
 assert(!out.poses.length&&!out.fresh&&!out.mask);
 assert(out.blur<=previous&&previous-out.blur<.05);
 previous=out.blur
}
const partial=view.sample(1700);
assert(partial.blur>.2&&partial.blur<.8);
view.process(frame,live,1700,true);
assert(Math.abs(view.sample(1700).blur-partial.blur)<.001);
for(let t=1800;t<=2300;t+=100)view.process(frame,live,t,true);
assert(view.sample(2300).blur>.99);
assert(view.sample(3200).blur>0&&view.sample(3200).blur<.08);
assert.equal(view.sample(3310).blur,0);
view.clear();assert.equal(view.sample(3311).spot,null);
console.log('Rejected one-row slips, verified real B2, smooth dropout, reacquisition and expiry passed.');

// The wire can stay registered through uncertain perspective and
// processing delays. A steady face should keep the room faded even
// when the precision mask is deliberately withheld.
for(const kind of ['slow','variable','sparse','conflict']){
 const cam=new Camera(384);
 let t=0,withheld=0;
 for(let i=0;i<75;i++){
   const wait=kind==='slow'||kind==='variable'&&i%10>=3?190:65;
   t+=wait+18;
   const front=surface('F',camera(.61,.45));
   if(kind==='sparse'&&i>=8)front.n=5;
   const planes=[front];
   if(kind==='conflict'&&i>=8)planes.push(surface('R',camera(.61,.45,0,-3)));
   cam.process({width:384,motion:.02,faces:planes},live,t,true,t-wait);
   for(const offset of [12,60]){
     const out=cam.sample(t+offset);
     if(i<10)continue;
     assert(out.wire,kind);
     if(kind==='slow')assert(out.box.size<380,'repeated registered observations should allow framing');
     if(!out.mask)withheld++;
     assert(out.blur>.98,kind+' flashed the room');
     assert(Number.isFinite(out.spot.radius)&&out.spot.radius>0);
   }
 }
 assert(withheld>0,kind+' never exercised the fallback');
 const last=cam.backdrop.zone.seen;
 cam.process(frame,live,t+215,true,t-320);
 cam.process(frame,live,t+620,true,t+185);
 assert.equal(cam.backdrop.zone.seen,last,'stale frames refreshed the spotlight');
 assert.equal(cam.sample(t+1020).blur,0,'background survived a real disappearance')
}
console.log('Steady background through worker jitter, shallow fits and conflicting side grids passed.');

// Delayed registered data must not be confused with nearby but
// unregistered fragments. The latter may only bridge a short turn.
{
 const cam=new Camera(384);
 for(let t=0;t<=1000;t+=100)cam.process(frame,live,t,true);
 const z=cam.backdrop.zone,{x,y,radius}=z;
 const fragments=Array.from({length:9},(_,i)=>[x+(i%3)*radius*.25,y+(i/3|0)*radius*.25,radius*.3]);
 const uncertain={...frame,fragments},sighting={poses:[]};
 for(let t=1300;t<=3100;t+=200){
   cam.frame(uncertain,false,sighting,t,true,t-184);
   assert.equal(z.lock,1000);
   assert.equal(z.x,x);assert.equal(z.y,y);
   if(t<=1800)assert(cam.sample(t).blur>.94,'brief turn exposed background')
 }
 assert.equal(cam.sample(3100).blur,0);
 cam.clear();cam.frame(uncertain,false,sighting,3300,true,3116);
 assert.equal(cam.sample(3500).spot,null)
}

// A busy renderer can deliver only two updates per second. A fresh
// measurement at the same location should still hold a steady crop.
{
 const cam=new Camera(384);
 for(let i=0;i<14;i++){
   const t=i*565+180;
   cam.process(frame,live,t,true,t-180);
   for(const step of [0,270,550]){
     const d=cam.sample(t+step);
     if(i>=6){
       assert(d.blur>.99,'breathing at low update rates');
       assert(Math.abs(d.box.x-d.spot.x)<1);
       assert(d.box.size<370)
     }
   }
 }
 assert.equal(cam.sample(13*565+180+1010).blur,0,'stale camera');
}
