const assert=require('node:assert/strict');
const {createCanvas}=require('@napi-rs/canvas');
const Cube=require('../dist/vendor/cube.js'),R=require('../dist/inference.js'),V=require('../dist/vision.js'),T=require('../dist/tracker.js');
let seed=83142;function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const turns=['','2',"'"];
function mix(){
 const c=new Cube();
 for(let j=0;j<28;j++)c.move(R.faces[rand()*6|0]+turns[rand()*3|0]);
 return c.asString()
}
const sides=s=>Object.fromEntries([...R.faces].map((f,i)=>[f,R.rotate(s.slice(9*i,9*i+9),rand()*4|0)]));
let fifth=0,sixth=0;
for(let j=0;j<250;j++){
 const orig=mix(),faces=sides(orig),partial={};
 let order=[...R.faces];order.push(order.splice(j%6,1)[0]);
 for(let f of order){
   partial[f]=faces[f];
   let r=R.analyze(partial);
   assert.ok(r.state);
   assert.ok([...r.state].every((x,k)=>x==='?'||x===orig[k]),'inferred values must be forced');
   if(r.status==='unique'){
     assert.equal(r.state,orig);
     if(Object.keys(partial).length===5)fifth++;
     if(Object.keys(partial).length===6)sixth++
   }
 }
 const uncertain={...faces};
 for(let f in uncertain)uncertain[f]='?'+uncertain[f].slice(1);
 const r=R.analyze(uncertain);
 assert.ok([...r.state].every((x,k)=>x==='?'||x===orig[k]))
}
console.log('250 shuffled inputs, uniquely identified after 5 / 6 faces:',fifth,sixth);
const solved=sides(new Cube().asString());delete solved.U;
assert.equal(R.analyze(solved).state,new Cube().asString());
let bad=new Cube();bad.eo[3]=1;
assert.equal(R.analyze(sides(bad.asString())).status,'conflict');
let amb=new Cube().move('R').asString();
let tr=new T.Tracker(),time=0;
for(let [f,s] of Object.entries(sides(amb))){
 for(let i=0;i<4;i++)tr.update([{f,n:9,colors:R.rotate(s,i),quality:Array(9).fill(1),score:12,rms:.01}],time+=100)
}
assert.ok(tr.result.status==='open'||tr.result.state===amb);
const ink={R:[240,114,32],L:[206,37,43],B:[35,155,99],U:[236,231,228],D:[240,219,45],F:[29,85,198]};
function capture(face,w=384){
 let canvas=createCanvas(w,w),p=canvas.getContext('2d');
 p.fillStyle='#b5afa3';p.fillRect(0,0,w,w);p.fillStyle='#353333';p.fillRect(0,0,w,20);
 let a=rand()*Math.PI*2,skew=(rand()-.5)*.43,pitch=40+rand()*39,short=.60+.4*rand(),light=.67+rand()*.35;
 const basis=[pitch*Math.cos(a),-pitch*short*Math.sin(a+skew),w*(.45+.1*rand()),pitch*Math.sin(a),pitch*short*Math.cos(a+skew),w*(.44+.12*rand()),(rand()-.5)*.1,(rand()-.5)*.1];
 function polygon(x,y,t,color){
   p.fillStyle=color;p.beginPath();
   for(let [i,j] of [[-1,-1],[1,-1],[1,1],[-1,1]])p.lineTo(...V.proj(basis,x+t*i,y+t*j));
   p.closePath();p.fill()
 }
 polygon(0,0,1.5,'#16161a');
 for(let i=0;i<9;i++){
   let col=ink[face[i]].map(v=>Math.floor(light*v+rand()*6));
   polygon(i%3-1,(i/3|0)-1,.426,'rgb('+col.join(',')+')');
 }
 return p.getImageData(0,0,w,w).data
}
let ok=0,none=0,err=0;
for(let j=0;j<120;j++){
 const face=Object.values(sides(mix()))[j%6],pixels=capture(face);
 let detections=V.detect(pixels,384);
 if(!detections.length)none++;
 for(let x of detections){
  if([0,1,2,3].some(k=>R.rotate(x.colors,k)===face))ok++;
  else{err++;if(err<5)console.log('wrong',x.colors,face,x.n,x.rms)}
 }
}
console.log('120 projected faces', {ok,none,err});
assert.ok(ok>=112);assert.equal(err,0);
console.log('Live tests passed');
// With a single layer turned, all six isolated face photographs can
// still be ambiguous. One shared border resolves the two configurations.
const adjacent=new T.Tracker();
const pairState=new Cube().move('R').asString();
const square=[[0,0],[120,0],[120,120],[0,120]];
const front={f:'F',shape:square,radius:40},right={f:'R',shape:square.map(([x,y])=>[x+120,y]),radius:40};
const observe=(d,k)=>{
 const i=R.faces.indexOf(d.f)*9;
 return {...d,shape:d.shape.map((_,j)=>d.shape[(j+4-k)%4]),n:9,rms:.005,quality:Array(9).fill(1),score:12,colors:R.rotate(pairState.slice(i,i+9),k)}
};
for(let i=0;i<6;i++)for(let n=0;n<3;n++)adjacent.update([observe({...front,f:R.faces[i]},i%4)],i*500+n*110);
assert.equal(adjacent.result.status,'open');
for(let n=0;n<4;n++)adjacent.update([observe(front,2),observe(right,1)],4000+n*130);
assert.equal(adjacent.result.state,pairState);
console.log('Shared-edge evidence correctly resolves the ambiguous six-face case');
// Multiple valid edge arrangements with five views, even given the true orientations.
const partialState=new Cube().move("R U F' L D' B L'").asString();
const partial=Object.fromEntries([...'URFDL'].map((f,i)=>[f,partialState.slice(i*9,i*9+9)]));
assert.equal(R.analyze(partial).status,'open');
assert.equal(R.analyze(partial).possible.B,'F?L?B?F?B');
console.log('Ambiguous hidden side retains all four uncertain edges');
