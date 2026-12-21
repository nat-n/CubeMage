// Backlit webcam fixtures. All inputs are synthetic, including the
// lifted and blue-tinted plastic dividers and the near-black background.
const assert=require('node:assert/strict'),{createCanvas}=require('@napi-rs/canvas');
const V=require('../dist/vision'),Sight=require('../dist/ar-vision'),View=require('../dist/ar-view');
const {Background}=require('../dist/ar-render'),{Session}=require('../dist/ar-track');
const {s0}=require('./ar.cjs'),{faces,rotate}=require('../dist/inference');
const rgb={F:[49,78,126],B:[72,118,92],L:[156,72,70],R:[211,93,68],U:[185,155,143],D:[184,142,65]};
function frame(colors,{roll=0,divider=[71,74,78],offset=0,hide=false,size=28}={}){
 const canvas=createCanvas(384,384),ctx=canvas.getContext('2d');
 ctx.fillStyle='#202026';ctx.fillRect(0,0,384,384);
 ctx.fillStyle='#e7eff5';ctx.fillRect(0,0,100,384);
 ctx.translate(192,183);ctx.rotate(roll);
 ctx.fillStyle='rgb('+divider.join(',')+')';ctx.fillRect(-size*1.5,-size*1.5,3*size,3*size);
 for(const [i,c] of [...colors].entries()){
   const x=(i%3-1)*size,y=((i/3|0)-1)*size;
   ctx.fillStyle='rgb('+rgb[c].map(v=>v+offset+(i%3-1)*4).join(',')+')';
   ctx.fillRect(x-size*.37,y-size*.37,size*.74,size*.74);
   if(i===4){
     ctx.fillStyle='#3c4043';ctx.fillRect(x-size*.11,y-size*.11,size*.22,size*.22)
   }
 }
 if(hide){ctx.fillStyle='#202026';ctx.fillRect(-2*size,.5*size,4*size,2*size)}
 return ctx.getImageData(0,0,384,384).data
}
const detector=new Sight.Stream(),camera=new View.Camera(384),session=new Session();
let time=0;
for(const [index,f] of [...faces].entries()){
 const cells=s0.slice(index*9,index*9+9);
 for(let i=0;i<8;i++){
   const image=frame(cells,{roll:.08*i,offset:i-3});
   const packet=detector.detect(image,384);
   for(const face of [V.detect(image,384)[0],packet.faces[0]]){
     assert([0,1,2,3].some(k=>rotate(cells,k)===face?.colors),'wrong colours in '+f+' at '+i);
     assert(Math.abs(face.points[4][1]-183)<2)
   }
   camera.process(packet,session,time+=90,false);
   camera.sample(time+10)
 }
}
assert.equal(session.stage,'live');
assert.equal(session.lock.state,s0);
for(const roll of [0,.15,-.32,.55]){
 for(const c of ['U','F']){
   const data=frame(c.repeat(9),{roll,divider:c==='F'?[59,71,89]:[75,78,81]});
   const d=Sight.detect(data,384).faces[0];
   assert.equal(d?.colors,c.repeat(9));
   assert(d.n>=8&&d.known===9&&Math.abs(d.points[4][1]-183)<2);
 }
}
const hidden=new Session(),stream=new Sight.Stream();
for(let t=0;t<800;t+=80){
 const d=stream.detect(frame('UUUUUUUUU',{roll:.15,hide:true}),384);
 hidden.feed(d.faces,t,d)
}
assert.deepEqual(hidden.scan.reads,{},'a hidden row must not become an observed face');
console.log('Warm whites, muted colours, tinted separators, dark backdrop and occlusion passed.');
global.document={createElement:()=>createCanvas(1,1)};
const fx=new Background();
for(const dpr of [1,1.5,2]){
 const ctx=createCanvas(600*dpr,360*dpr).getContext('2d');
 ctx.scale(dpr,dpr);
 ctx.fillStyle='#101014';ctx.fillRect(0,0,600,360);
 ctx.fillStyle='#fff';ctx.fillRect(423,0,177,360);
 const red=x=>ctx.getImageData(Math.round(x*dpr),180*dpr,1,1).data[0];
 const matte=[[240,120],[360,120],[360,240],[240,240]];
 fx.draw(ctx,matte,1,40,dpr);
 assert.equal(red(250),16);
 const alpha=x=>ctx.getImageData(Math.round(x*dpr),180*dpr,1,1).data[3];
 assert.equal(alpha(20),0,'dark room should blend fully into the page');
 assert.equal(alpha(580),0,'bright room should blend fully into the page');
 assert(alpha(110)<alpha(150)&&alpha(150)<alpha(190),'camera contribution should decrease with distance');
 assert(alpha(190)<alpha(222)&&alpha(190)>alpha(60),'mask needs a soft transition');
 assert.equal(alpha(250),255);
 assert(red(429)>red(417)&&red(429)-red(417)<120,'a hard edge should blur across several CSS pixels');
 ctx.fillStyle='#09090a';ctx.fillRect(0,0,600,360);
 fx.draw(ctx,matte,1,40,dpr);
 assert.equal(red(250),9);
 assert(Math.abs(red(580)-red(20))<3,'the previous matte must not leak into the next frame')
 // With no outline available, a circular fallback follows the
 // translated camera. Mask opacity is independent of scene colour.
 ctx.fillStyle='#000';ctx.fillRect(0,0,600,360);
 ctx.translate(40,-25);
 const fallback=new Background();
 fallback.draw(ctx,[],1,0,dpr,{x:260,y:205,radius:80});
 assert.equal(alpha(300),255);assert.equal(alpha(90),0);
 assert(alpha(140)>10&&alpha(140)<100,'2 radii is inside the feather');
 assert.equal(alpha(40),0);assert.equal(alpha(560),0);
 assert(alpha(140)<alpha(180)&&alpha(180)<alpha(205));
 assert(Math.abs(alpha(140)-alpha(460))<7)
}
console.log('Sharp cube, stronger feathered blur, transparent backdrop and fresh frame passed.');
