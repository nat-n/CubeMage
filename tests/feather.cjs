// Pixel tests for the camera aperture. Synthetic source pixels only.
const assert=require('node:assert/strict');
const {createCanvas}=require('@napi-rs/canvas');
const {Background}=require('../dist/ar-render');
global.document={createElement:()=>createCanvas(1,1)};
const background=new Background();
for(const [w,h,dpr] of [[840,472,1],[390,532,2],[360,360,1.5]]){
 const ctx=createCanvas(w*dpr,h*dpr).getContext('2d');
 const side=Math.min(w,h),x=w/2,y=h/2;
 const alpha=(u,v)=>ctx.getImageData(Math.floor(u*dpr),Math.floor(v*dpr),1,1).data[3];
 const edges=d=>[alpha(d,y),alpha(w-1-d,y),alpha(x,d),alpha(x,h-1-d)];
 const draw=(focus,spot=null,keep=[])=>{
   ctx.resetTransform();
   ctx.fillStyle='#101014';ctx.fillRect(0,0,w*dpr,h*dpr);
   ctx.scale(dpr,dpr);
   background.draw(ctx,keep,focus,20,dpr,spot)
 };
 draw(0);
 // Untracked, the clear interior follows even the longest side. The
 // feather has an equal width in CSS pixels along all four edges.
 assert.equal(alpha(x,y),255);
 assert(alpha(side*.18,side*.18)<255,'corner should be round');
 const rim=edges(2),half=edges(side*.08),inside=edges(side*.19);
 assert(Math.max(...half)-Math.min(...half)<14,'unequal edge widths');
 for(let i=0;i<4;i++){
   assert(rim[i]<=2);
   assert(half[i]>15&&half[i]<180);
   assert.equal(inside[i],255)
 }
 // The aperture physically expands. A simple crossfade could not
 // both clear the inner sample and keep the outer one fully washed.
 const spot={x,y,radius:side*.13};
 draw(1,spot);
 assert(alpha(x+w*.3,y)<60);assert.equal(alpha(x,y),255);
 draw(.5,spot);
 assert(alpha(x+w*.18,y)>225);assert(alpha(x+w*.41,y)<80);
 let prev=255;
 for(let j=0;j<=32;j++){
   draw(j/32,spot);
   const value=alpha(x+w*.28,y);
   assert(value<=prev+2&&prev-value<54,'aperture jumped or reversed');
   assert(edges(2).every(x=>x<=3),'perimeter flashed');
   prev=value
 }
 // If a new reading arrives at the rim, keep the measured stickers
 // sharp even while the matte is still in the search configuration.
 const hull=[[-8,y-33],[45,y-33],[45,y+33],[-8,y+33]];
 for(const k of [0,.2,.7,1]){
   draw(k,{x:24,y,radius:55},hull);
   assert.equal(alpha(3,y),255);
   assert(alpha(w-4,y)<4)
 }
 // Large subject, close to one side of the picture. Once the spot
 // expires, its last coordinates must have no effect on the room.
 draw(0);
 draw(1,{x:side*.1,y,radius:side*.28});
 assert.equal(alpha(side*.215,y),255);
 draw(0);assert.deepEqual(edges(side*.08),half);
 // The feather starts at the projected outline, even with camera pan,
 // magnification and fractional DPR. Verify the straight edge AND corner.
 const square=[[-40,-40],[40,-40],[40,40],[-40,40]];
 for(const zoom of [1,1.6]){
   ctx.resetTransform();ctx.fillStyle='#fa4617';ctx.fillRect(0,0,w*dpr,h*dpr);
   ctx.setTransform(dpr*zoom,0,0,dpr*zoom,x*dpr,y*dpr);
   const at=d=>alpha(x+40*zoom+d,y);
   background.draw(ctx,square,1,20,dpr,{x:0,y:0,radius:56});
   assert(at(13)>=253&&at(16)>=250,'15px margin changed with scale');
   assert(at(30)<246&&at(50)<at(30),'too much clear background');
   assert(alpha(x+40*zoom+9,y+40*zoom+9)>=253,'blurred corner');
   assert(alpha(x+40*zoom+24,y+40*zoom+24)<235,'corner feather missing');
   const profile=[0,12,28,49,68,87].map(at);
   ctx.fillRect(-w,-h,2*w,2*h);
   background.draw(ctx,[],1,20,dpr,{x:0,y:0,radius:56});
   assert.deepEqual([0,12,28,49,68,87].map(at),profile,'a missed frame changed the opening')
 }
 // Translate the sensor edge INTO the viewport. It should blend to
 // the page while leaving the nearby foreground unchanged.
 ctx.setTransform(dpr,0,0,dpr,x*dpr,y*dpr);
 ctx.clearRect(-w,-h,2*w,2*h);ctx.fillRect(-82,-100,210,200);
 background.draw(ctx,square,1,20,dpr,{x:0,y:0,radius:56},[-82,-100,128,100]);
 assert(alpha(x-90,y)===0&&alpha(x-81,y)<8);
 assert(alpha(x-66,y)>alpha(x-76,y)&&alpha(x-66,y)<225);
 assert(alpha(x-52,y)>=250,'border crossed the 15px margin');
 assert.equal(alpha(x,y),255);
 assert.equal(ctx.globalCompositeOperation,'source-over')
}
console.log('Portrait, square and wide aperture, moving boundary, sharp edge stickers and resize passed.')

// A roll around a fixed centre should move the opening much less than
// the corners themselves. Exercise the real display clock and mask cache.
{
 const fx=new Background(),w=840,h=472,x=w/2,y=h/2,r=132;
 fx.resize(60,34);
 const roll=a=>[0,1,2,3].map(i=>[x+r*Math.cos(a+i*Math.PI/2),y+r*Math.sin(a+i*Math.PI/2)]);
 const paint=(angle,t)=>{
   fx.shape(w,h,[0,0,w,h],roll(angle),x,y,r,1,t);
   return fx.visibility.data.slice()
 };
 let last=paint(0,0),mass=0,movement=0;
 for(let j=1;j<=52;j++){
   const next=paint(j*.024,j*16);
   for(let i=3;i<next.length;i+=4){
     mass+=next[i];movement+=Math.abs(next[i]-last[i])
   }
   last=next
 }
 assert(movement/mass<.0033,'halo follows every corner through a roll');
 assert(mass/(52*120*68*255)<.24,'excess room around cube');
 const at=(map,u,v)=>map.data[4*(Math.floor(v/h*68)*120+Math.floor(u/7))+3];
 paint(0,848);
 assert.equal(at(fx.visibility,x+r+8,y),255,'new corner masked');
 assert.equal(at(fx.softness,x+r+8,y),0,'new corner blurred');
 const immediate=paint(Math.PI/4,864);
 let settled;
 for(let t=880;t<1900;t+=16)settled=paint(Math.PI/4,t);
 assert.notDeepEqual(immediate,settled,'filter did not settle between readings');
 assert.deepEqual(paint(Math.PI/4,1912),settled);
 assert(!fx.settling,'stopped cube should release the mask cache');
 // A corner appears suddenly and then recedes. The aperture must
 // protect it at once and return smoothly, even for a one-frame spike.
 const probe=()=>at(fx.softness,x+r+7,y);
 const before=probe();
 assert(before>45,'feather should reach the background');
 paint(0,1928);
 assert.equal(probe(),0);
 paint(Math.PI/4,1944);
 assert(probe()<before*.15,'abrupt rebound after a single geometry change');
 let lastValue=probe();
 for(let t=1960;t<=3060;t+=16){
   paint(Math.PI/4,t);
   assert(probe()>=lastValue,'unsteady blur after a roll');
   lastValue=probe()
 }
 assert(Math.abs(probe()-before)<3,'trace of a stale corner');
 assert(!fx.settling)
}
