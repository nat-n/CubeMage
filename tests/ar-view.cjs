const assert=require('node:assert/strict');
const {createCanvas}=require('@napi-rs/canvas');
const {Camera,foreground}=require('../dist/ar-view.js');
const {Background}=require('../dist/ar-render.js');
const {proj}=require('../dist/vision.js');
const session={stage:'live',lock:{phase:'rest'}};
function observe(camera,data,session,result,now,tight){
 camera.process(data,{...session,feed:()=>result},now,tight)
}
const grid=(x=130,y=155,p=35,rot=0,f='F')=>{
 const a=p*Math.cos(rot),b=p*Math.sin(rot),t=[a,-b,x,b,a,y,0,0];
 const shape=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>proj(t,1.5*u,1.5*v));
 return {t,shape,points:Array.from({length:9},(_,i)=>proj(t,i%3-1,(i/3|0)-1)),radius:p,
   n:9,known:9,f,score:30,quality:Array(9).fill(.97),boundary:.93}
};
const clutter=Array.from({length:36},(_,i)=>[234+i%6*24,160+(i/6|0)*26,25,8]);
function frame(camera,i,d,anchors=[],trusted=true,motion=0){
 const faces=d?[d]:[];
 const pose=trusted?faces.map(d=>({d,k:0,loss:0})):[];
 observe(camera,{faces,anchors,motion},session,{pose},100*i,true);
 let display;
 for(let k=0;k<6;k++)display=camera.sample(i*100+k*100/6);
 return display
}
const rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);
const cam=new Camera(384);
for(let i=0;i<24;i++){
 const display=frame(cam,i,null,clutter);
 assert.deepEqual(display.box,{x:192,y:192,size:384});
 assert.equal(display.blur,0)
}
frame(cam,24,grid());
assert(!cam.target,'one frame should never zoom');
for(let i=25;i<31;i++)frame(cam,i,grid(295),clutter,false);
assert(!cam.target,'a model mismatch cannot acquire a live crop');
for(let i=31;i<=100;i++)frame(cam,i,grid());
assert(cam.blur>.95);
const lock={...cam.box};
assert(Math.abs(cam.aim.radius*2/lock.size-.68)<.01,'phone target size');
assert(Math.abs(lock.x-130)<2&&Math.abs(lock.y-155)<2);
for(let i=101;i<=124;i++)frame(cam,i,grid(),clutter);
for(const k of ['x','y','size'])assert(Math.abs(lock[k]-cam.box[k])<.1);
// Raw proposals sometimes include a convincing grid beside the cube.
// When only one pose matched, the discarded grid cannot steer even the
// edge-protection logic.
const correct=grid(),lockedSize=cam.target.size;
for(let j=0;j<6;j++){
 observe(cam,{faces:[correct,grid(220,155,28,0,'R')],anchors:clutter,motion:0},
   session,{pose:[{d:correct,k:0,loss:0}]},12400+j*14,true);
 assert.equal(cam.target.x,130);assert.equal(cam.target.size,lockedSize)
}
frame(cam,125,grid(315,286,21));
assert.equal(cam.target.x,130,'a single disconnected grid cannot replace an established lock');
frame(cam,126,null,clutter);
assert(Math.abs(lock.size-cam.box.size)<.1,'hold through a short occlusion');
for(let i=127;i<136;i++)frame(cam,i,null,clutter);
assert(cam.blur<.01);
for(let i=136;i<190;i++)frame(cam,i,null,clutter);
assert(cam.box.size>383,'release smoothly on sustained loss');
const slow=new Camera(384);
for(let i=0;i<7;i++){
 const d=grid();
 observe(slow,{faces:[d],anchors:[],motion:0},session,{pose:[{d,loss:0}]},i*260,true);
 slow.sample(i*260)
}
assert(slow.sample(6*260+255).poses[0].opacity>.9);
assert.equal(slow.sample(6*260+450).poses.length,0);
const steady=new Camera(384),raw=[],filtered=[];
for(let i=0;i<70;i++){
 const dx=(i%2?2:-2);
 const face=grid(150+dx,165,38,(i%4)*Math.PI/2);
 const original=JSON.stringify(face);
 const out=frame(steady,i,face);
 assert.equal(JSON.stringify(face),original,'rendering must never alter a detector input');
 const visual=out.poses[0];
 assert(Math.abs(Math.hypot(visual.t[0],visual.t[3])-38)<.001,'do not collapse the grid when corner order changes');
 if(i>5){raw.push(dx);filtered.push(visual.t[2]-150)}
}
assert(rms(filtered)<rms(raw)*.65);
const next=grid(177,165,38);
observe(steady,{faces:[next],anchors:[]},session,{pose:[{d:next,loss:0}]},7000,true);
const x=steady.sample(7000).poses[0].t[2];
assert(x>150&&x<177,'a translation should ease in');
assert(steady.sample(7080).poses[0].t[2]>175,'follow larger motion quickly');
const other=frame(steady,71,grid(179,166,38,0,'U'));
assert.deepEqual(other.poses.map(p=>p.d.f),['U'],'no ghost of previous face');
assert.equal(frame(steady,72,next,[],true,.9).poses.length,0);
steady.clear();assert.equal(steady.sample(7300).blur,0);
console.log('Display jitter RMS at 10 Hz, raw and smoothed',rms(raw),rms(filtered).toFixed(3));
global.document={createElement:()=>createCanvas(1,1)};
const background=new Background();
for(const [w,h,dpr] of [[390,449,1],[780,898,2],[512,512,1]]){
 const ctx=createCanvas(w,h).getContext('2d');
 for(let j=0;j<w;j+=2){ctx.fillStyle=j%4?'black':'white';ctx.fillRect(j,0,2,h)}
 const contrast=(x,y)=>{
   const data=ctx.getImageData(x,y,32,1).data;
   const red=Array.from({length:32},(_,i)=>data[4*i]);
   return Math.max(...red)-Math.min(...red)
 };
 for(const scale of [1.25,1.6]){
   ctx.setTransform(scale*dpr,0,0,scale*dpr,(180-140*scale)*dpr,(250-150*scale)*dpr);
   const before=ctx.getTransform();
   background.draw(ctx,grid(140,150,30).shape,1,30,dpr);
   const after=ctx.getTransform();
   for(const key of ['a','d','e','f'])assert.equal(after[key],before[key]);
   assert.equal(contrast(170*dpr,250*dpr),255,'cube pixels changed');
   assert(contrast(10,10)<95,'background is still sharp')
 }
}
console.log('Distractors, crop hold and release, roll, motion, sharp foreground and soft background passed')

// A freely translated camera can follow all the way to the sensor
// boundary. Its real image limits now live in the alpha compositor.
for(const ratio of [16/9,4/3]){
 const cam=new Camera(576);
 function sample(i,x=288,pitch=44,wide=false,snap=false,y=288){
   const d=x==null?null:grid(x,y,pitch);
   const faces=d?[d]:[],pose=d?[{d,k:0,loss:0}]:[];
   const t=i*65;
   observe(cam,{faces,anchors:[],motion:0},session,{pose},t,false);
   let b;
   for(let j=0;j<4;j++)b={...cam.sample(t+j*16,wide,snap,ratio).box};
   return b
 }
 assert.deepEqual(sample(0),cam.full);
 for(let i=1;i<15;i++)sample(i);
 assert(Math.abs(2*cam.aim.radius*ratio/cam.box.size-.57)<.01);
 const held=cam.box.size;
 let worst=0;
 for(let i=15;i<=30;i++){
   const x=288+12*(i-14),b=sample(i,x);
   worst=Math.max(worst,Math.abs(b.x-x));
   assert(Math.abs(b.size/held-1)<.08,'lateral motion pumped the zoom')
 }
 assert(worst<18,'lag behind steady hand '+worst);
 for(let i=31;i<40;i++)sample(i,480);
 const xs=cam.scene.current.fit.envelope.map(p=>p[0]);
 const projected=(Math.min(...xs)+Math.max(...xs))/2;
 assert(Math.abs(cam.box.x-projected)<2,'failed to centre the whole projected cube at the sensor edge');
 const edge={...cam.box};
 for(let i=40;i<43;i++)assert(Math.abs(sample(i,null).x-edge.x)<3);
 for(let i=43;i<63;i++)sample(i,null);
 assert.deepEqual(cam.box,cam.full);
 for(let i=63;i<84;i++)sample(i,342,24);
 const small={...cam.box};
 assert(small.size<.70*576,'a distant cube should zoom in');
 for(let i=84;i<105;i++)sample(i,342,58);
 const big={...cam.box};
 assert(big.size>small.size*2,'approaching camera should zoom out');
 assert(Math.abs((58/big.size)/(24/small.size)-1)<.1,'size changed with distance');
 assert.deepEqual(sample(105,342,58,true,true),cam.full);
 for(let i=106;i<120;i++)assert.deepEqual(sample(i,342,58,true),cam.full);
 cam.clear();
 assert.deepEqual(cam.sample(13000,false,true,ratio).box,cam.full)
}
console.log('Continuous pan, sensor edges, consistent size, dropout and full frame passed.')

// A single ambiguous tilt moves an inferred corner even when the
// measured face stays put. Replay that change at different display rates.
{
 const fast=new Camera(384),slow=new Camera(384);
 const read=(camera,t,x,ambiguous=false)=>{
   const d=grid(x,192,32),poses=[{d}];
   const envelope=d.shape.concat(d.shape);
   if(ambiguous)envelope.push(...envelope.map(([u,v])=>[u+74,v-32]));
   camera.frame({anchors:[]},false,{poses,safe:true,fit:{m:{f:320,c:[0,0,10]},envelope}},t,true);
 };
 for(let t=0;t<1000;t+=50)for(const cam of [fast,slow]){
   read(cam,t,192);cam.sample(t)
 }
 const radius=fast.backdrop.zone.radius;
 for(const cam of [fast,slow]){
   read(cam,1000,192,true);
   assert.equal(cam.backdrop.zone.radius,radius);
   assert.equal(cam.backdrop.zone.x,192)
 }
 for(const [i,x] of [221,192,222,196,198,192,192].entries()){
   const time=1050+50*i;
   const before=fast.backdrop.sample(time);
   for(const cam of [fast,slow])read(cam,time,x);
   const after=fast.backdrop.sample(time);
   assert(Math.abs(after.x-before.x)<1e-6&&Math.abs(after.vx-before.vx)<1e-6,'follow jumped at sensor update');
   for(let k=0;k<6;k++){
     const d=fast.sample(time+k*50/6);
     if(!i&&k===2)assert(d.box.x<194,'isolated change jerked the camera');
     if(k%3===0)assert(Math.abs(d.box.x-slow.sample(time+k*50/6).box.x)<1e-6,'refresh-dependent pan')
   }
 }
 const mask=[[40,30],[0,64],[0,0]],spot={x:0,y:0,radius:50};
 const measured=[60,20],points=foreground({mask,spot,poses:[{d:{shape:[measured]}}]});
 assert(points.includes(measured),'a measured corner must clear the halo immediately');
 assert(points.slice(0,mask.length).every(p=>Math.hypot(...p)<=52.001),'inferred extent escaped spotlight');
 assert.deepEqual(mask[1],[0,64],'mask changed the tracker geometry')
}
console.log('Continuous follow, refresh-independent motion and ambiguous corners passed.')
