const View=require('../dist/ar-view.js');
// Deterministic observation-level stress tests. No recording required.
const assert=require('node:assert/strict'),A=require('../dist/ar-track.js'),Cube=require('../dist/vendor/cube.js');
const {s0,pair,draw}=require('./ar.cjs'),V=require('../dist/ar-vision.js');
const moved=(s,m)=>Cube.fromString(s).move(m).asString();
let seed=17342;
const int=n=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296*n)|0;
function hide(d,j){
 d.colors=d.colors.slice(0,j)+'?'+d.colors.slice(j+1);d.quality[j]=0;d.known--;d.n--;
 if(j===4)d.f='?'
}
function noise(d,j,q){
 const value='URFDLB'[('URFDLB'.indexOf(d.colors[j])+1+int(5))%6];
 d.colors=d.colors.slice(0,j)+value+d.colors.slice(j+1);d.quality[j]=q
}
let t=0;
function trial(state=s0,verified=true){
 const a=new A.Session();a.sync(state,t,verified);let moves=[];
 function observe(views,motion=0,dt=100){
   let r=a.feed(views,t+=dt,{motion});
   if(r.move)moves.push(r.move);
   return r
 }
 return {a,moves,observe}
}
{
 const {a,moves,observe}=trial();
 const quarter=moved(s0,'R'),half=moved(s0,'R2');
 for(let i=0;i<4;i++)observe(pair(s0));
 for(let i=0;i<3;i++)observe(pair(quarter),.87);
 assert.equal(a.lock.phase,'turning');assert.deepEqual(moves,[]);
 for(let i=0;i<5;i++)observe(pair(half));
 assert.deepEqual(moves,['R2']);
 assert.equal(a.lock.state,half)
}
{
 const {a,moves,observe}=trial();
 observe(pair(s0));let seen=pair(s0,0,'F');
 hide(seen[0],4);
 const result=observe(seen);
 assert.equal(result.pose?.[0]?.k,0);assert.equal(result.pose[0].d.f,'F');
 assert.equal(result.pose[0].d.inferredCentre,true);
 observe([],0,1600);assert.equal(a.stage,'recover');
 for(let i=0;i<3;i++)observe(seen);
 assert.equal(a.stage,'recover');assert.deepEqual(moves,[]);
 observe(pair(s0));observe(pair(s0));assert.equal(a.stage,'live')
}
{
 const {a,observe,moves}=trial();
 const s=moved(s0,'R');a.interrupt();
 for(let i=0;i<6;i++)observe(pair(s,0,'F'));
 assert.equal(a.stage,'recover');assert.equal(a.lock.state,s0);assert.deepEqual(moves,[]);
 for(let i=0;i<3;i++)observe(pair(s,0,'U'));
 assert.equal(a.stage,'live');assert.deepEqual(moves,['R']);assert.equal(a.lock.state,s)
}
{
 const {a,observe,moves}=trial();
 const corrupted=pair(moved(s0,'R'),0,'F')[0];
 const before=pair(s0,0,'F')[0];
 for(let j=0;j<9;j++)if(j!==5)corrupted.colors=corrupted.colors.slice(0,j)+before.colors[j]+corrupted.colors.slice(j+1);
 assert.notEqual(corrupted.colors,before.colors);
 observe([before]);
 for(let i=0;i<10;i++)observe([corrupted]);
 assert.deepEqual(moves,[]);assert.equal(a.lock.state,s0)
}
{
 const {a,observe,moves}=trial();
 const post=moved(s0,'R'),view=pair(post,0,'F')[0];
 observe(pair(s0,0,'F'));hide(view,8);
 for(let j=0;j<5;j++)observe([view]);
 assert.deepEqual(moves,[]);
 assert.equal(a.lock.phase,'uncertain');assert(a.lock.request&&a.lock.request!=='F');
 for(let j=0;j<4;j++)observe(pair(post));
 assert.deepEqual(moves,['R']);assert.equal(a.lock.request,null)
}
{
 const stream=new V.Stream(),old=draw(s0,'FR'),changed=draw(moved(s0,'R'),'FR');
 assert.equal(stream.detect(old,384).motion,0);
 assert.equal(stream.detect(old,384).motion,0);
 assert(stream.detect(changed,384).motion>0);
 assert.equal(stream.detect(old,384,1).motion,0)
}
// Corner feedback uses real camera pixels outside the tracked square.
// At normal and expanded heights the complete square must remain visible.
for(const width of [300,320,375,390,428,600]){
 for(const ratio of [1.30,4/3,16/9]){
   for(const dpr of [1,1.5,2]){
     const w=Math.round(width*dpr);
     for(const extra of [42,Math.min(.15*width,64),width*(ratio-1)]){
       const h=Math.round((width+extra)*dpr);
       const y=View.portraitCentre(w,h,dpr);
       assert.equal(View.portraitCentre(w,h,dpr,1),h/2,'centre followed cube in portrait');
       assert(y-w/2>=41*dpr);
       assert(y+w/2<=h+.5);
       assert(y<=w*ratio/2+1&&h-y<=w*ratio/2+1);
       if(extra>width*.29)assert(Math.abs(y-h/2)<=1)
     }
   }
 }
}
// The phone crop should enlarge the cube and leave every detected
// corner on screen, including both faces when their outer anchors vanish.
for(const sides of ['F','FR']){
 const data=V.detect(draw(s0,sides),384);
 assert.equal(data.faces.length,sides.length);
 const wide=View.framing(data,384);
 for(const sparse of [false,true]){
   const anchors=sparse?data.anchors.filter(([x])=>Math.abs(x-192)<90):data.anchors;
   const crop=View.framing({...data,anchors},384,null,true);
   assert(crop.size<wide.size);
   for(const d of data.faces)for(const [x,y] of d.shape){
     assert(Math.max(Math.abs(x-crop.x),Math.abs(y-crop.y))<crop.size/2)
   }
   for(const c of [crop.x,crop.y])assert(c>=crop.size/2&&c<=384-crop.size/2)
 }
}
let correct=0,wrong=0,missed=0,falseMoves=0;
for(let run=0;run<120;run++){
 const s=Array.from({length:17},()=>A.moves[int(18)]).reduce(moved,s0);
 const {observe,moves}=trial(s);
 for(let k=0;k<20;k++){
   const d=pair(s,k%4,['FR','RB','BL','LF'][int(4)]);
   for(let v of d){
     if(int(2))hide(v,[0,1,2,3,5,6,7,8][int(8)]);
     if(int(3)===0)noise(v,[0,1,2,3,5,6,7,8][int(8)],.49);
     if(int(6)===0)hide(v,4)
   }
   observe(d,int(90)/100,75+int(65));
 }
 falseMoves+=moves.length;
 const m=A.moves[run%18],post=moved(s,m),centres='BF'.includes(m[0])?(m[0]==='B'?'BL':'FR'):m[0]==='L'?'LF':'FR';
 const b=trial(s);
 b.observe(pair(s,0,centres));
 b.observe([],1);
 for(let j=0;j<7;j++){
   let d=pair(post,0,centres);
   hide(d[j%2],[0,2,3,7][int(4)]);
   if(int(2))noise(d[1-j%2],[0,1,2,3,5,6,7,8][int(8)],.48);
   b.observe(d,.06,72+int(66))
 }
 if(!b.moves.length)missed++;
 else if(b.moves.length===1&&b.moves[0]===m)correct++;
 else wrong++;
}
console.log({regripFrames:120*20,falseMoves,correct,missed,wrong});
assert.equal(falseMoves,0);assert.equal(wrong,0);assert(correct>=112);
