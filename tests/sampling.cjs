const assert=require('node:assert/strict');
const V=require('../dist/vision.js'),AR=require('../dist/ar-vision.js');
const faces='?URFDLB',ink={U:[230,231,226],R:[236,113,35],F:[35,91,210],D:[225,208,43],L:[222,32,41],B:[36,166,88]};
const arID=(r,g,b)=>faces.indexOf(AR.colour(r,g,b));
const w=128,t=[125,0,64,0,125,64,0,0],img=new Uint8ClampedArray(w*w*4);
function fill(fn){
 for(let y=0;y<w;y++)for(let x=0;x<w;x++){
   const [r,g,b]=fn(x-64,y-64),k=(y*w+x)*4;
   img[k]=r;img[k+1]=g;img[k+2]=b;img[k+3]=255;
 }
}
for(const [f,rgb] of Object.entries(ink)){
 for(const occlusion of [[10,10,10],[255,255,255],[245,173,145],f==='R'?ink.F:ink.R]){
   fill((x,y)=>Math.hypot(x,y)<24?occlusion:rgb);
   for(const center of [false,true])for(const model of [undefined,arID]){
     const pick=V.sample(img,w,t,0,0,center,model);
     assert.equal(pick.color,f);assert(pick.q>.8)
   }
 }
 fill((x,y)=>Math.abs(x)<12?[255,255,255]:rgb);
 assert.equal(V.sample(img,w,t,0,0).color,f);
 fill((x,y)=>rgb.map(c=>c*(.75+x/330)));
 assert.equal(V.sample(img,w,t,0,0).color,f)
}
for(const model of [undefined,arID]){
 fill((x,y)=>x<0?ink.L:ink.D);
 assert.equal(V.sample(img,w,t,0,0,false,model).color,'?');
 fill((x,y)=>x<15?[244,169,147]:ink.F);
 assert.equal(V.sample(img,w,t,0,0,false,model).color,'?');
 fill((x,y)=>Math.max(Math.abs(x),Math.abs(y))>39?ink.R:ink.F);
 assert.equal(V.sample(img,w,t,0,0,false,model).color,'F');
 assert.equal(V.sample(img,w,[125,0,-4,0,125,60,0,0],0,0,true,model).color,'?')
}
// Moderate sensor noise on an orange near the red/orange boundary.
let seed=8587;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
let results={ok:0,unknown:0,wrong:0};
for(let i=0;i<160;i++){
 fill(()=>[230,79+(rand()-.5)*42,29]);
 const col=V.sample(img,w,t,0,0,false).color;
 results[col==='R'?'ok':col==='?'?'unknown':'wrong']++
}
console.log('Noisy orange, 160 frames',results);
assert(results.ok>=150);
console.log('Logos, glare, occlusion, shadows, mixed patches, borders and off-frame tests passed.');
