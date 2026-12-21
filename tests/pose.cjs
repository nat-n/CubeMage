// Controlled pinhole projections. The reference renderer uses independent
// face axes and camera multiplication, never the estimator's projection.
const assert=require('node:assert/strict'),{createCanvas}=require('@napi-rs/canvas');
const G=require('../dist/ar-geometry.js'),P=require('../dist/ar-pose.js'),S=require('../dist/ar-vision.js'),V=require('../dist/vision.js');
const {Background}=require('../dist/ar-render.js');
const {Camera}=require('../dist/ar-view.js'),A=require('../dist/ar-track.js');
const Cube=require('../dist/vendor/cube.js');
const axes={F:(u,v)=>[u,v,-1.5],R:(u,v)=>[1.5,v,u],U:(u,v)=>[u,-1.5,-v]};
const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
function camera(yaw=.68,pitch=.45,roll=.12,tx=0,f=492){
 const c=Math.cos(yaw),s=Math.sin(yaw),b=Math.cos(pitch),a=Math.sin(pitch);
 const u=Math.cos(roll),v=Math.sin(roll);
 return ([x,y,z])=>{
   const X=x*c+z*s,Z=z*c-x*s,Y=y*b-Z*a,k=f/(13+Z*b+y*a);
   return [192+(X*u-Y*v+tx)*k,192+(Y*u+X*v+.20)*k]
 }
}
function surface(f,project,offset=0){
 const pos=(u,v)=>project(axes[f](u,v)),idx='FRU'.indexOf(f);
 const hits=Array.from({length:9},(_,i)=>pos(i%3-1,(i/3|0)-1).map((x,j)=>
   x+offset*(Math.sin(i*3+j*7+idx)+.5*(idx-1))));
 const t=V.fit(hits.map(([x,y])=>({x,y,area:800})));
 const points=hits.map((_,i)=>V.proj(t,i%3-1,(i/3|0)-1));
 return {t,points,hits,f,shape:G.outline(t),quality:Array(9).fill(1),score:34-idx,
   n:9,known:9,boundary:1,radius:Math.sqrt(t[0]*t[4]-t[1]*t[3]),
   support:hits.map((_,i)=>idx*9+i)}
}
const live={stage:'live',lock:{phase:'rest'},feed:faces=>({pose:faces.map(d=>({d,k:0,loss:0}))})};
const present=(cam,faces,t,fragments=[],motion=0)=>{
 cam.process({faces,motion,anchors:[],fragments},live,t,true);
 let out;
 for(let i=0;i<6;i++)out=cam.sample(t+100*i/6);
 return out
};
function seam(f,r,u){
 const dist=V.distance;
 return Math.max(dist(f[1],r[0]),dist(f[2],r[3]),dist(f[0],u[3]),dist(f[1],u[2]),dist(r[1],u[1]))
}
function reprojection(m,project){
 return Math.max(...G.vertices.map(q=>V.distance(G.project(m,q),project(q))))
}
function draw(project,cover=false,state=new Cube().asString()){
 const ctx=createCanvas(384,384).getContext('2d');
 ctx.fillStyle='#b1a598';ctx.fillRect(0,0,384,384);
 for(let i=0;i<384;i+=8){ctx.fillStyle='#9e9387';ctx.fillRect(i,0,3,384)}
 const palette={R:'#ef7220',L:'#ce252b',B:'#239b63',U:'#ece7e4',D:'#f0db2d',F:'#1d55c6'};
 for(const f of 'FRU'){
   function rect(u,v,r,color){
     ctx.fillStyle=color;ctx.beginPath();
     for(const [x,y] of corners)ctx.lineTo(...project(axes[f](u+x*r,v+y*r)));
     ctx.closePath();ctx.fill()
   }
   rect(0,0,1.5,'#151515');
   for(let i=0;i<9;i++)rect(i%3-1,(i/3|0)-1,.418,palette[state['URFDLB'.indexOf(f)*9+i]])
 }
 if(cover){
   const [x,y]=project(axes.R(0,0));
   ctx.beginPath();ctx.lineCap='round';ctx.lineWidth=40;
   ctx.moveTo(x,y);ctx.lineTo(x+119,y+48);ctx.strokeStyle='#edad82';ctx.stroke()
 }
 return ctx.canvas
}
module.exports={camera,draw,surface,axes};
if(require.main===module){
 const cam=new Camera(384);
 let raw=0,gap=0,err=0;
 for(let j=0;j<25;j++){
   const project=camera(.7+.07*Math.sin(.2*j),.51,.02*j,.14*Math.sin(.3*j));
   const faces=[...'FRU'].map(f=>surface(f,project,1.65));
   raw=Math.max(raw,seam(...faces.map(d=>d.shape)));
   // Switch which face supplies local coordinates during interpolation.
   if(j>10)faces[1].score+=20;
   const before=JSON.stringify(faces);
   const joined=P.register(faces,{width:384,motion:.1}).faces;
   assert(seam(...joined.map(d=>d.shape))<1e-8);
   assert(joined.every((d,i)=>d.hits===faces[i].hits&&d.t===faces[i].t));
   assert.equal(P.register(faces,{width:384,motion:.8}).faces,faces);
   cam.process({width:384,faces,anchors:[]},live,100*j,true);
   assert.equal(cam.scene.current?.fit.links.length,3);
   assert(!cam.scene.current.fit.conflict);
   for(let k=0;k<6;k++){
     const {poses}=cam.sample(100*j+100*k/6);
     const shape=f=>poses.find(q=>q.d.f===f).shape;
     gap=Math.max(gap,seam(...[...'FRU'].map(shape)));
     for(const f of 'FRU')for(const [i,[x,y]] of corners.entries()){
       err=Math.max(err,V.distance(project(axes[f](x*1.5,y*1.5)),shape(f)[i]))
     }
   }
   assert.equal(JSON.stringify(faces),before)
 }
 assert(raw>1);assert(gap<1e-8);assert(err<7);
 console.log('150 animation frames, max independently fitted seam gap',raw.toFixed(2),'px, joint gap',gap.toFixed(6),'px, max corner error',err.toFixed(2),'px');
 const project=camera(),front=surface('F',project),right=surface('R',project);
 const missing=[0,2,3,7].map(i=>[...right.hits[i],right.radius*.79,9+i,'R']);
 const hidden=new Camera(384);
 const before=JSON.stringify(missing);
 let out;
 for(let i=0;i<16;i++)out=present(hidden,[front],100*i,missing);
 assert.equal(out.poses.length,1);
 assert.equal(hidden.scene.current.fit.support,4);
 assert.equal(out.wire.visible.length,3);
 assert.equal(JSON.stringify(missing),before);
 assert(reprojection(hidden.scene.current.fit.m,project)<3);
 assert(out.blur>.95);
 assert(out.mask.length>=16);
 for(const q of G.vertices)assert(out.mask.some(p=>V.distance(p,project(q))<3));
 const partial=out.wire.visible.find(p=>p.index===2).corners.map(i=>out.wire.nodes[i].point);
 assert(V.distance(partial[0],out.poses[0].shape[2])<1e-8);
 assert(V.distance(partial[1],out.poses[0].shape[1])<1e-8);
 // Cover all remaining neighbour stickers. Keep the full silhouette
 // and a sharp far side without creating any false readings.
 out=present(hidden,[front],1600);
 assert.equal(out.wire.visible.length,3);assert(out.blur>.95);
 assert.equal(out.poses.length,1);
 const hull=require('node:vm').runInNewContext(require('node:fs').readFileSync(
   require.resolve('../dist/view.js'),'utf8').match(/function hull\(pts\)[\s\S]*?\n}/)[0]+';hull');
 global.document={createElement:()=>createCanvas(1,1)};
 const ctx=createCanvas(384,384).getContext('2d');
 for(let x=0;x<384;x+=2){ctx.fillStyle=x%4?'black':'white';ctx.fillRect(x,0,2,384)}
 new Background().draw(ctx,hull(out.mask.slice()),out.blur,out.margin,1);
 const contrast=([x,y])=>{
   const data=ctx.getImageData(Math.round(x)-4,Math.round(y),8,1).data;
   const v=Array.from({length:8},(_,i)=>data[4*i]);return Math.max(...v)-Math.min(...v)
 };
 for(const f of 'RU')for(const [u,v] of corners)assert.equal(contrast(project(axes[f](u*1.4,v*1.4))),255);
 assert(contrast([9,12])<95);
 // Compare every channel through the actual foreground composite. The
 // independent renderer includes an obstruction crossing a side boundary.
 const color=draw(project,true,new Cube().move("R U2 L' B' D R' F").asString());
 const original=color.getContext('2d').getImageData(0,0,384,384).data;
 const check=color.getContext('2d');
 new Background().draw(check,hull(out.mask.slice()),1,out.margin,1);
 const after=check.getImageData(0,0,384,384).data;
 const solid=hull(G.vertices.map(project));
 let checked=0,outsideChanged=0;
 for(let y=0;y<384;y++)for(let x=0;x<384;x++){
   const inside=solid.every(([a,b],i)=>{
     const [c,d]=solid[(i+1)%solid.length];
     return (c-a)*(y+.5-b)-(d-b)*(x+.5-a)>=0
   });
   const index=4*(x+384*y);
   let different=false;
   for(let j=index;j<index+4;j++)if(original[j]!==after[j])different=true;
   if(inside){
     checked++;assert(!different,'foreground compositing changed a pixel at '+x+','+y)
   }else if(different)outsideChanged++
 }
 assert(checked>15000&&outsideChanged>15000);
 console.log('Unchanged foreground pixels',checked,'modified background pixels',outsideChanged);
 const conflict=surface('R',camera(.67,.46,0,-3));
 out=present(hidden,[front,conflict],1700);
 assert(hidden.scene.current.fit.conflict);assert(!out.mask);assert.equal(out.poses.length,1);
 assert(out.blur>.95,'a momentary conflict flashed the background');
 out=present(hidden,[front],1800,missing,.82);
 assert(!out.mask&&out.poses.length===0&&!out.wire);
 assert(hidden.sample(2050).blur<.8&&hidden.sample(2050).blur>.3);
 assert(hidden.sample(2400).blur>0&&hidden.sample(2400).blur<.2);
 assert.equal(hidden.sample(2610).blur,0);
 const duplicate=missing.map((f,i)=>[...f.slice(0,3),i,'R']);
 assert.equal(P.solve([{d:front}],{fragments:duplicate},384).support,0);
 // End to end including bitmap segmentation and the move estimator.
 for(const cover of [false,true]){
   const canvas=draw(project,cover),data=S.detect(canvas.getContext('2d').getImageData(0,0,384,384).data,384);
   const engine=new A.Session(),visual=new Camera(384),state=new Cube().asString();
   engine.sync(state,0,true);
   for(let i=0;i<10;i++){
     const result=visual.process(data,engine,100*i,true);
     assert(!result.move);
     out=visual.sample(i*100+80)
   }
   const fit=visual.scene.current?.fit;
   assert(fit?.reliable&&!fit.conflict);
   assert(fit.seams>=8);
   if(cover){
     assert(!out.poses.some(p=>p.d.f==='R'));
     assert.equal(out.wire.visible.length,3)
   }
   const e=reprojection(fit.m,project);
   console.log('Synthetic video frame, covered',cover,'faces',fit.links.map(l=>l.pose.d.f),'extra markers',fit.support,'max corner error',e.toFixed(2));
   assert(fit.support>=2||fit.links.length>1);
   assert(e<10);assert(out.blur>.9);assert.equal(engine.lock.state,state)
 }
 console.log('Occlusion, sharp silhouette, incompatible grids, rotation, missing stickers and motion passed')
}
