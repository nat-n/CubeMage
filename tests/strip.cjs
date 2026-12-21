// Compare the AR overlay with the independent 3D studio's physical
// face axes. Rotating the detector grid must not change the instruction.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const G=require('../dist/ar-geometry'),R=require('../dist/inference'),A=require('../dist/ar-render');
const {Track}=require('../dist/ar-scene'),{Session}=require('../dist/ar-track');
const {surface,camera}=require('./pose.cjs'),{pair,s0}=require('./ar.cjs');
const C=require('../dist/vendor/cube'),{createCanvas}=require('@napi-rs/canvas');
const {normal,right,up,rot,dot}=vm.runInNewContext(
 fs.readFileSync(__dirname+'/../dist/view.js','utf8').split('function frame(')[0]+';({normal,right,up,rot,dot})');
function projected(f,k,roll){
 const r=roll+k*Math.PI/2,c=Math.cos(r),s=Math.sin(r);
 const model={B:G.axes([c,s,0],[-s,c,0]),o:192,f:460,c:[0,0,13]};
 const t=G.matrix(model,G.front);
 const d={f,n:9,known:9,quality:Array(9).fill(1),radius:40};
 const pose={d,t,k,panel:G.front,opacity:1,loss:0,shape:G.outline(t)};
 return {pose,display:{fresh:true,model,poses:[pose]}}
}
let cases=0;
for(const f of R.faces)for(const target of R.faces){
 if(dot(normal[f],normal[target])!==0)continue;
 for(const k of [0,1,2,3])for(const roll of [0,.52,-.86,2.9])for(const suffix of ['',"'","2"]){
   const {pose,display}=projected(f,k,roll),move=target+suffix;
   const cue=A.layerCue([pose],move,display);
   assert.equal(cue?.kind,'strip');assert.equal(cue.double,suffix==='2');
   const axis=normal[target],r=right[f],u=up[f],c=Math.cos(roll),s=Math.sin(roll);
   const project=p=>[dot(p,r)*c+dot(p,u)*s,dot(p,r)*s-dot(p,u)*c];
   const centre=project(axis);
   const next=project(rot(normal[f],axis,suffix==="'"?Math.PI/2:-Math.PI/2));
   const dir=cue.tip.map((x,i)=>(x-cue.tail[i])/cue.length);
   for(let i=0;i<2;i++){
     const mid=(cue.tip[i]+cue.tail[i])/2;
     assert(Math.abs(mid-192-centre[i]*40)<.001,f+' strip location for '+move);
     assert(Math.abs(dir[i]-next[i])<.001,f+' travel for '+move)
   }
   if(roll===0){
     for(const mirror of [false,true]){
       const x=next[0]*(mirror?-1:1),y=next[1];
       const expected=Math.abs(x)>.5?x<0?'left':'right':y<0?'up':'down';
       assert.equal(A.pushDirection(cue,mirror),expected);cases++
     }
   }
 }
}
console.log('Checked',cases,'directions with and without mirroring, plus camera roll.');
{
 const {pose,display}=projected('F',0,0);
 const hint=(p,m='R',d=display)=>A.layerCue([p],m,d);
 for(const key of ['inferredCentre','partial','propagated'])assert(!hint({...pose,d:{...pose.d,[key]:true}}));
 assert(!hint({...pose,k:null}));assert(!hint({...pose,opacity:.2}));
 assert(!hint(pose,'R',{...display,fresh:false}));
 assert(!hint(pose,'R',{...display,model:null}));
 assert(!hint(pose,'F'));assert(!hint(pose,'B'));
 assert.equal(A.layerCue([pose],'U',display,null,.16),null);
}
// The turning centre is behind the cube. Only its outer row on the
// right-hand plane moves. A corroborated patch can also reveal it.
function scene(yaw,faces,fragmentIds=[]){
 const project=camera(yaw,.08,0),track=new Track(384),r=surface('R',project);
 const fragments=fragmentIds.map(i=>[...r.hits[i],r.radius*.8,9+i,'R']);
 const live={stage:'live',lock:{phase:'rest'},feed:faces=>({pose:faces.map(d=>({d,k:0,loss:0}))})};
 const packet={width:384,faces:[...faces].map(f=>surface(f,project)),motion:0,fragments};
 for(let i=0;i<10;i++)track.process(packet,live,i*65);
 return track.sample(613)
}
{
 const d=scene(.68,'FR'),cue=A.layerCue(d.poses,'B',d);
 assert.equal(cue.face,'R');assert.equal(A.pushDirection(cue,false),'up');
 assert.equal(A.layerCue(d.poses,'F',d),null);
 const side=d.poses.map(p=>p.d.f==='R'?{...p,k:1}:p);
 assert.equal(A.layerCue(side,'B',d),null,'conflicting grid axes');
 const partial=scene(.68,'F',[0,2,3,5,7,8]);
 assert.equal(A.layerCue(partial.poses,'B',partial)?.kind,'strip');
 const wrong=scene(.68,'F',[0,1,3,4,6,7]);
 assert(!A.layerCue(wrong.poses,'B',wrong),'unseen far row');
 const angled=scene(.45,'FR');
 assert.equal(A.layerCue(angled.poses,'R',angled)?.face,'F');
 const square=scene(1.02,'FR');assert(!A.layerCue(square.poses,'R',square))
}
// The side arrow itself cannot credit a move. A clear change on the
// three marked cells is sufficient with no view of the turning centre.
let registered=0;
for(const f of R.faces)for(const target of R.around[f])for(const suffix of ['',"'","2"]){
 const move=target+suffix,e=new Session(),log=[];
 e.sync(s0,0,true);
 const state=C.fromString(s0).move(move).asString(),i=9*R.faces.indexOf(f);
 const changed=[...state.slice(i,i+9)].filter((c,j)=>c!==s0[i+j]).length;
 const {pose,display}=projected(f,0,0);
 const cue=A.layerCue([pose],move,display,null,1,e.lock);
 if(changed<2){assert.equal(cue,null);continue}
 assert.equal(cue?.face,f);
 for(let j=1;j<14;j++){
   const result=e.feed(pair(j<7?s0:state,0,f),65*j);
   if(result.move)log.push(result.move)
 }
 assert.deepEqual(log,[move]);assert.equal(e.lock.state,state);registered++
}
console.log('Single-side turns registered',registered);
// The first visible confetti appears at the foot of the canvas. Verify
// canvas transform and high-DPI display path at different frame times.
for(const dpr of [1,2]){
 const ctx=createCanvas(500*dpr,340*dpr).getContext('2d');
 ctx.setTransform(1.6,0,0,1.6,-80,23);
 function sample(time){
   ctx.save();ctx.resetTransform();ctx.clearRect(0,0,500*dpr,340*dpr);ctx.restore();
   A.celebrate(ctx,0,time,dpr);assert.equal(ctx.getTransform().e,-80);
   const rgba=ctx.getImageData(0,0,500*dpr,340*dpr).data;
   const colors=new Set();let top=Infinity;
   for(let i=0;i<rgba.length;i+=4)if(rgba[i+3]>240){
     colors.add(rgba[i]*65536+rgba[i+1]*256+rgba[i+2]);
     top=Math.min(top,Math.floor(i/(4*500*dpr))/dpr)
   }
   return {colors,top}
 }
 assert.equal(sample(0).colors.size,0);
 const early=sample(60),high=sample(470);
 assert(early.top>280&&early.top<340);
 assert(high.top<140&&high.colors.size>=9);
 assert.equal(sample(1500).colors.size,0)
}
console.log('Rear layer, measured patches, angled handoff, and bottom confetti passed.')
