// A one-plane guided estimate is reversible. Exercise both outcomes
// with independently generated views of the other four sides.
const assert=require('node:assert/strict'),A=require('../dist/ar-track');
const C=require('../dist/vendor/cube'),R=require('../dist/inference'),V=require('../dist/vision');
const start=new C().move("B' D2 L' F2 R2 F' R F U F' L2 U' L2 B L2 D' L U'").asString();
const after=m=>C.fromString(start).move(m).asString();
function grid(s,f,a=0){
 const offset=R.faces.indexOf(f)*9,basis=Math.round(a),r=(a-basis)*Math.PI/2;
 const x=Math.cos(r)*32,y=Math.sin(r)*32,t=[x,-y,186,y,x,193,0,0];
 const points=Array.from({length:9},(_,j)=>V.proj(t,j%3-1,(j/3|0)-1));
 return {f,t,n:9,known:9,rms:.02,boundary:.95,score:31,radius:32,points,hits:points,
   colors:R.rotate(s.slice(offset,offset+9),basis),quality:Array(9).fill(.96),
   shape:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>V.proj(t,u*1.5,v*1.5))}
}
function trial(m='F',step=66){
 const e=new A.Session(),log=[];
 let now=0;
 e.sync(start,now,true);e.assist=true;e.shown=m;
 function read(d,dt=step){
   const r=e.feed([d],now+=dt,{motion:.06},()=>[]);
   if(r.move||r.retract){log.push([r.move||'undo',now]);e.shown=null}
   return r
 }
 const turn=(a,dt)=>read(grid(start,'F',a),dt);
 for(let i=0;i<6;i++)turn(0);
 return {e,read,turn,log,t:()=>now}
}
for(const m of ['F',"F'",'F2']){
 const n=m==='F'?1:m==="F'"?-1:2;
 for(const dt of [50,67,100]){
  const {e,turn,read,log,t}=trial(m,dt);
  for(let i=1;i<=6*Math.abs(n);i++)turn(Math.sign(n)*i/6);
  const finished=t();
  for(let j=0;j<7;j++)turn(n);
  assert.deepEqual(log.map(x=>x[0]),[m]);
  assert(log[0][1]-finished<=210);
  assert.equal(e.lock.state,after(m));assert(e.lock.pending);
  for(let j=0;j<4;j++)read(grid(after(m),'R'));
  assert(!e.lock.pending,'a new independent face should validate the estimate');
  assert.equal(e.lock.state,after(m));assert.equal(log.length,1)
 }
}
{
 const {e,turn,log,read}=trial();
 for(let i=1;i<=8;i++)turn(i/8);
 for(let j=0;j<6;j++)turn(1);
 assert(e.lock.pending);
 read(grid(start,'R'));
 assert.equal(log.length,1);
 for(let j=0;j<5;j++)read(grid(start,'R'));
 assert.deepEqual(log.map(x=>x[0]),['F','undo']);
 assert.equal(e.lock.state,start);assert.equal(e.stage,'live')
}
// Visibility loss is not evidence for or against the previous turn.
// Preserve the ability to correct a regrip even when the first clear
// view after a gap is the side that disproves the estimate.
for(const sameFirst of [true,false]){
 const {e,turn,log,read,t}=trial();
 for(let i=1;i<=8;i++)turn(i/8);
 for(let j=0;j<6;j++)turn(1);
 assert(e.lock.pending);
 const original=e.lock.pending.time;
 e.advance(t()+1550);
 read(sameFirst?grid(start,'F',1):grid(start,'R'),1620);
 assert.equal(e.lock.pending.time,original);
 for(let j=0;j<5;j++)read(grid(start,'R'));
 assert.deepEqual(log.map(x=>x[0]),['F','undo']);
 assert.equal(e.lock.state,start);assert.equal(e.stage,'live')
}
for(const kind of ['unguided','wrong','interrupted','missing','noSweep','partial','rolled','cancelled']){
 const {e,turn,read,log}=trial();
 if(kind==='unguided')e.assist=false;
 if(kind==='wrong')e.shown="F'";
 if(kind!=='noSweep')for(let i=1;i<=7;i++){
   if(kind==='interrupted'&&i===4)e.interrupt();
   if(kind==='cancelled'&&i===5)e.shown=null;
   turn(i/8,kind==='missing'&&i===5?350:65)
 }
 for(let j=0;j<8;j++){
   const d=grid(start,'F',1);
   if(kind==='partial')d.partial=true;
   if(kind==='rolled')d.strips=[{edge:1,centre:'U',cells:[{i:0,color:'F'},{i:1,color:'D'},{i:4,color:'U'}]}];
   read(d)
 }
 assert.deepEqual(log,[],kind);assert.equal(e.lock.state,start)
}
{
 const {e,turn,log}=trial('F2');
 for(let j=1;j<=8;j++)turn(j/8);
 for(let j=0;j<3;j++)turn(1);
 assert.deepEqual(log,[]);
 for(let j=0;j<5;j++)turn(1);
 assert.deepEqual(log.map(x=>x[0]),['F']);
 assert.equal(e.lock.state,after('F'))
}
console.log('Guided arc direction, latency, 180° pauses, regrip correction and stale inputs passed.')

// A dim, borderline red/orange centre cannot pin a roll. Correctly
// exposed independent stickers can still confirm the real change.
{
 const e=new A.Session(),log=[];
 e.sync(start,0,true);
 let t=0;
 function sample(grids){
   const r=e.feed(grids,t+=70,{motion:.04});
   if(r.move)log.push(r.move)
 }
 const side=grid(after('F2'),'R');
 side.t[2]+=96;
 for(const xy of [...side.points,...side.shape])xy[0]+=96;
 for(let j=0;j<4;j++)sample([grid(start,'F')]);
 for(let j=0;j<7;j++)sample([grid(after('F2'),'F'),{...side,rgb:{4:[80,30,20]}}]);
 assert.deepEqual(log,[]);
 for(let j=0;j<7;j++)sample([grid(after('F2'),'F'),{...side,rgb:{4:[207,82,18]}}]);
 assert.deepEqual(log,['F2'])
}
console.log('Shadowed centre rejection and recovery in better light passed.')
