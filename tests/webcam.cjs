const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createCanvas}=require('@napi-rs/canvas');
const {Tracker}=require('../dist/tracker.js'),V=require('../dist/vision.js'),AR=require('../dist/ar-vision.js');
const R=require('../dist/inference.js'),View=require('../dist/ar-view.js');
const {draw,s0}=require('./ar.cjs');
const names=R.faces;
const face=f=>s0.slice(names.indexOf(f)*9,names.indexOf(f)*9+9);
const game=()=>new Tracker();
const obs=(f,colors,score=19)=>({f,n:9,known:9,quality:Array(9).fill(1),boundary:1,colors,score,rms:.01});
const hold=(t,f,c,score,start=0)=>{for(let i=0;i<6;i++)t.update([obs(f,c,score)],start+i*80)};
for(const f of names){
  // A strong blue daylight cast, interspersed with normal indoor captures.
  for(const factors of [[.68,.88,1.06],[.73,.94,1.1],[1,1,1]]){
    const pixels=draw(s0,f);
    for(let i=0;i<pixels.length;i+=4)for(let j=0;j<3;j++)pixels[i+j]*=factors[j];
    for(const get of [()=>V.detect(pixels,384),()=>AR.detect(pixels,384).faces]){
      const a=get()[0];
      assert(a,f+' face not observed');
      assert.equal(a.colors,face(f),f+' under '+factors)
    }
  }
}
const tracker=game();
for(const [i,f] of [...names].entries()){
 const cells=[...face(f)];
 if(f==='R')cells[0]=cells[0]==='L'?'F':'L';
 hold(tracker,f,cells.join(''),29,i*600);
 tracker.pins[f]=0
}
tracker.compute();
assert.equal(tracker.result.status,'conflict');
assert.equal(tracker.result.retry,'R');
assert(tracker.summary().tiles.R.check.includes(0));
const good={...tracker.reads};
hold(tracker,'R',face('R'),15,6000);
assert.equal(tracker.result.state,s0);
for(const f of names)if(f!=='R')assert.equal(good[f],tracker.reads[f]);
const two=game();
for(const f of names){
 const s=[...face(f)];
 if('LU'.includes(f))s[0]=s[0]==='R'?'F':'R';
 two.set(f,s.join(''),true)
}
assert.equal(two.result.status,'conflict');
for(const f of 'LU')assert(two.result.suspects.includes(f));
const prev=two.reads.L;hold(two,'L',face('L'),40);assert.equal(two.reads.L,prev);
console.log('Daylight, indoor lighting, conflict localisation, rescans and manual locks passed.');
const ctx={window:{innerWidth:1366,navigator:{}},prefs:{},document:{createElement:()=>createCanvas(1,1)},navigator:{mediaDevices:{}},assert,console,storeLocal(){},icon:()=>''};
const sources=['camera','scan'].map(f=>fs.readFileSync('dist/'+f+'.js','utf8')).join('\n');
const {input,sensor,framePixels}=vm.runInNewContext(sources+'\n;({input:CameraInput,sensor,framePixels})',ctx);
const device=(deviceId,facingMode,label)=>({label,getSettings:()=>({deviceId,facingMode})});
assert(input.mirrored(device('a','user')));
assert(input.mirrored(device('b',undefined,'HD webcam')));
assert(!input.mirrored(device('b','environment','Webcam')));
assert(!input.mirrored(device('c',undefined,'Rear lens')));
ctx.prefs.mirror={a:false,b:true};
assert(!input.mirrored(device('a','user')));
assert(input.mirrored(device('b','environment')));
ctx.window.innerWidth=390;
assert(input.mirrored(device('d')));
ctx.window.navigator.userAgent='iPhone';
assert(!input.mirrored(device('d')));
const cam=createCanvas(1280,720),paint=cam.getContext('2d');
for(const x of [5,970]){
 paint.fillStyle='#0f0e15';paint.fillRect(0,0,1280,720);
 const tile=createCanvas(384,384),g=tile.getContext('2d'),img=g.createImageData(384,384);
 img.data.set(draw(s0,'F'));g.putImageData(img,0,0);
 paint.drawImage(tile,x,210,300,300);
 const pixels=framePixels(Object.assign(cam,{videoWidth:1280,videoHeight:720}),sensor(576),true);
 const found=AR.detect(pixels,576).faces[0];
 assert.equal(found.colors,face('F'));
 assert(Math.abs(found.t[2]-(x+150)*576/1280)<2);
 const view=new View.Camera(576);
 const session={stage:'live',lock:{phase:'rest'},feed:faces=>({pose:faces.map(d=>({d,k:0,loss:0}))})};
 for(let t=0;t<=1000;t+=65){
   view.process({width:576,motion:0,faces:[found]},session,t,false);
   view.sample(t+40,false,false,16/9)
 }
 const box=view.box;
 assert(Math.abs(box.x-found.t[2])<12,'edge cube not centred in preview');
 assert(found.points.every(([x,y])=>Math.abs(x-box.x)<box.size/2&&Math.abs(y-box.y)<box.size*9/32))
}
console.log('Mirror preferences, unreflected sensor coordinates and full-width detection passed.');
