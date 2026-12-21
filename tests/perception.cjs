const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {Sensor,Palette,sideStrips}=require('../dist/ar-perception');
const V=require('../dist/vision'),Sight=require('../dist/ar-vision');
const {Session,indices}=require('../dist/ar-track'),R=require('../dist/inference');
const {Track}=require('../dist/ar-scene'),Cube=require('../dist/vendor/cube');
const {s0,draw}=require('./ar.cjs');

// A patch of blue sky near a red/yellow face should not calibrate the cube.
const sky={rgb:[161,206,240],x:45,y:45,side:26,density:.95,rim:6};
const neighbours=[[-25,0],[0,-25],[-26,-26],[3,25]].map(([x,y])=>({
  x:45+x,y:45+y,side:28,rim:12,density:.98,rgb:[215,166,47]
}));
assert.equal(V.balance([sky,...neighbours]),undefined);
assert(V.balance([{...sky,rim:12},...neighbours])[0]>1.2);
const palette=new Palette();
for(let i=0;i<8;i++)palette.learn([['R',220,84,32],['D',215,166,47]]);
assert(palette.likelihood('R',[165,128,38])[4]>.94);
assert.equal(palette.likelihood('?',null),undefined);

// Sensor feedback follows physical motion and resets across gaps.
const session=new Session(),scene=new Track(384),stream=new Sight.Stream();
session.sync(s0,0,true);
const pixels=draw(s0,'F');
let packet;
for(let i=0;i<7;i++){
  const t=i*65;
  packet=stream.detect(pixels,384,2,t,scene.feedback(session,t));
  scene.process(packet,session,t+10,t)
}
assert(packet.flow.count>=5&&packet.flow.lines>=7);
assert(packet.faces[0].prob?.some(Boolean));
const shifted=new Uint8Array(pixels.length);
shifted.set(pixels.subarray(0,pixels.length-16),16);
packet=stream.detect(shifted,384,2,455,scene.feedback(session,455));
assert(Math.abs(packet.flow.dx-4)<=1);
assert.equal(packet.flow.dy,0);
assert.equal(stream.detect(shifted,384,2,1300).flow,undefined);
const blank=stream.detect(new Uint8Array(384*384*4),384,3,1400);
assert.equal(blank.flow,undefined);assert.deepEqual(blank.faces,[]);assert(!blank.local);
assert.equal(scene.feedback(session,1400).search,true);

// A stable lock should crop work. The next large displacement still
// triggers an immediate full-frame search and a fresh measurement.
{
 const sight=new Sight.Stream(),w=576;
 function render(x){
   const result=new Uint8Array(w*w*4);
   for(let y=0;y<192;y++)for(let j=0;j<192;j++){
     const p=((2*y)*384+j*2)*4;result.set(pixels.subarray(p,p+4),((y+180)*w+x+j)*4)
   }
   return result
 }
 const left=render(20),right=render(340);
 let d;
 for(let i=0;i<6;i++)d=sight.detect(left,w,0,i*60);
 assert(d.local);
 d=sight.detect(right,w,0,360);
 assert(!d.local);assert(d.faces[0].t[2]>400)
}

// Rotate the SAME face about its normal, with a detector axis change
// halfway through. The neighbouring centre is revealed only afterwards.
function twist(move,{side=true,regrip=false,interrupt=false,show=move,strip=false}={}){
 const e=new Session(),log=[];
 e.sync(s0,0,true);e.shown=show;
 const next=Cube.fromString(s0).move(move).asString();
 const sign=move==="F'"?-1:1,amount=move==='F2'?2:1;
 const tiles=(s,f)=>s.slice(9*R.faces.indexOf(f),9*(R.faces.indexOf(f)+1));
 let time=0;
 function frame(turns,anchor){
   const basis=Math.round(turns),a=(turns-basis)*Math.PI/2;
   const x=Math.cos(a)*35,y=Math.sin(a)*35;
   const d={t:[x,-y,182,y,x,186,0,0],f:'F',colors:R.rotate(tiles(s0,'F'),basis),
     n:9,known:9,quality:Array(9).fill(1),radius:35,score:30,boundary:.94,rms:.023};
   d.points=d.hits=Array.from({length:9},(_,j)=>V.proj(d.t,j%3-1,(j/3|0)-1));
   d.shape=[[-1.5,-1.5],[1.5,-1.5],[1.5,1.5],[-1.5,1.5]].map(p=>V.proj(d.t,...p));
   const f=regrip?R.around.F[(1-basis+8)%4]:'R';
   const map=indices[(4-R.around[f].indexOf('F'))%4];
   const cells=[0,2,4].map(i=>({i,color:tiles(regrip?s0:next,f)[map[i]]}));
   const extra=anchor?[{edge:1,cells,centre:f}]:[];
   if(strip)d.strips=extra;
   const r=e.feed([d],time+=65,{motion:.03},()=>strip?[]:extra);
   if(r.move)log.push(r.move)
 }
 for(let i=0;i<6;i++)frame(0,false);
 for(let i=1;i<=amount*10;i++)frame(sign*i/10,false);
 for(let i=0;i<7;i++)frame(sign*amount,false);
 assert(e.lock.layer.ready);assert.equal(e.lock.layer.move,move);
 assert.deepEqual(log,[],'rotation alone must never change the puzzle');
 if(interrupt){e.interrupt();assert(!e.lock.layer.active)}
 for(let i=0;i<6;i++)frame(sign*amount,side);
 return log
}
for(const m of ['F',"F'",'F2']){
 assert.deepEqual(twist(m),[m]);
 assert.deepEqual(twist(m,{strip:true}),[m]);
 for(const opts of [{regrip:true},{side:false},{interrupt:true},{show:'R'}])
   assert.deepEqual(twist(m,opts),[])
}

// A thin neighbouring panel needs both sets of dividers. A smooth wall
// or the outer edge of one dark object cannot create a witness.
{
 const w=320,img=new Uint8Array(w*w*4),d={shape:[[100,140],[220,140],[220,260],[100,260]]};
 function panel(dividers){
   for(let y=0;y<24;y++)for(let x=0;x<120;x++){
     const j=((139-y)*w+219-x)*4;
     const dark=dividers&&(x%40<4||x%40>35||y%8<1||y%8>6);
     img.set(dark?[24,24,24,255]:[38,140,65,255],j)
   }
 }
 panel(false);assert.deepEqual(sideStrips(img,w,d,V.classify),[]);
 panel(true);assert(sideStrips(img,w,d,V.classify).some(s=>s.edge===0&&s.centre==='B'))
}

// Exercise the actual classic worker path with browser-style arrays.
let result;
const context=vm.createContext({importScripts(...files){
 for(const file of files)vm.runInContext(fs.readFileSync('dist/'+file,'utf8'),context)
},postMessage(packet,transfer){result=structuredClone(packet,{transfer:transfer||[]})}});
vm.runInContext(fs.readFileSync('dist/ar-worker.js','utf8'),context);
for(let i=0;i<4;i++){
 context.onmessage({data:{pixels,width:384,captured:i*66,stamp:5}});
 assert.equal(result.stamp,5);assert.equal(result.out.faces[0].f,'F')
}
assert(result.out.flow.count>=5);
console.log('Colour calibration, bidirectional flow, recovery, delayed partial turns and worker messages passed.');
