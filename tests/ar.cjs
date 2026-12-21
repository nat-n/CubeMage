const assert=require('node:assert/strict'),{createCanvas}=require('@napi-rs/canvas');
const A=require('../dist/ar-track.js'),V=require('../dist/ar-vision.js'),R=require('../dist/inference.js'),Cube=require('../dist/vendor/cube.js');
const colors={R:[240,114,32],L:[206,37,43],B:[35,155,99],U:[236,231,228],D:[240,219,45],F:[29,85,198]};
const s0=new Cube().move("B' D2 L' F2 R2 F' R F U F' L2 U' L2 B L2 D' L U'").asString();
function tiles(state,f,k=0){let i=9*R.faces.indexOf(f);return R.rotate(state.slice(i,i+9),k)}
function draw(state,faces,rotation=0){
 const c=createCanvas(384,384),p=c.getContext('2d');
 p.fillStyle='#8e8282';p.fillRect(0,0,384,384);
 const size=faces.length>1?48:68;
 for(const [i,f] of [...faces].entries()){
   const left=192+size*3*(i-faces.length/2),top=192-1.5*size;
   p.fillStyle='#19191d';p.fillRect(left,top,size*3,size*3);
   for(const [j,letter] of [...tiles(state,f,rotation)].entries()){
     let x=left+size*(j%3+.5),y=top+size*((j/3|0)+.5);
     p.fillStyle='rgb('+colors[letter].join(',')+')';
     p.fillRect(x-size*.41,y-size*.41,size*.82,size*.82);
     if(j===4){p.fillStyle='#282834';p.fillRect(x-.14*size,y-.14*size,.28*size,.28*size)}
   }
 }
 return p.getImageData(0,0,384,384).data
}
function pair(state,rot=0,faces='FR'){
 return [...faces].map((f,j)=>{
   const quad=[[0,0],[120,0],[120,120],[0,120]].map(([x,y])=>[x+j*120,y]);
   const shape=quad.map((_,i)=>quad[(i+4-rot)%4]);
   return {f,colors:tiles(state,f,rot),quality:Array(9).fill(1),shape,radius:40,n:9,known:9,boundary:1,score:22,rms:.01}
 })
}
function test(){
 let s=new A.Session(),now=0,log=[];
 // A small central occlusion should not flip a sticker. A larger one
 // should leave the surface visible but withhold the obscured colour.
 for(const size of [15,22]){
   const img=draw(s0,'F');
   for(let x=-size;x<=size;x++)for(let y=-size;y<=size;y++)
     img.set([246,170,147,255],4*((124+x)+(192+y)*384));
   const expected=size===15?'F':'?';
   for(const faces of [require('../dist/vision.js').detect(img,384),V.detect(img,384).faces]){
     assert.equal(faces.length,1);assert.equal(faces[0].colors[3],expected)
   }
 }
 function hold(faces,n=6){
   for(let j=0;j<n;j++){
     let reply=s.feed(faces,now+=100);
     if(reply.initial||reply.move)log.push(reply.initial||reply.move)
   }
 }
 for(let [k,f] of [...R.faces].entries()){
   const {faces}=V.detect(draw(s0,f,k%4),384);
   assert.equal(faces.length,1);assert.equal(faces[0].f,f);
   assert(!faces[0].colors.includes('?'));
   hold(faces,8);
   if(k<5)assert.equal(s.stage,'scan')
 }
 assert.equal(s.stage,'live');
 assert.deepEqual(log,[s0]);
 for(let k of [0,1,3,2]){
   hold(pair(s0,k));
   assert.equal(s.pose[0].k,(4-k)%4);
   assert.equal(log.length,1);
 }
 const turn=(s,m)=>{let c=Cube.fromString(s).move(m);if('MES'.includes(m[0]))c.move(c.upright());return c.asString()};
 const a=turn(s0,'R');
 hold(pair(a),1);hold(pair(s0),4);assert.equal(log.length,1);
 const both=V.detect(draw(a,'FR'),384).faces;
 assert.equal(both.length,2);
 hold(both);assert.deepEqual(log,[s0,'R']);assert.equal(s.lock.state,a);
 hold([],15);assert.equal(s.stage,'recover');assert.equal(s.pose.length,0);
 hold(pair(a,0,'F'));assert.equal(s.stage,'recover');
 hold(pair(a,0,'R'));assert.equal(s.stage,'live');
 hold(pair(turn(turn(a,'F'),'B')));hold([],15);assert.equal(s.stage,'recover');assert.equal(log.length,2);
 s=new A.Session();s.sync(new Cube().asString(),now,true);log=[];
 hold(pair(new Cube().move('F').asString(),1,'F'));assert.deepEqual(log,[]);
 let count=0;
 for(let m of A.moves){
   const after=turn(s0,m);
   // Always include a neighbouring strip, so the direction can be verified.
   const centres='FB'.includes(m[0])?(m[0]==='F'?'FR':'BL'):'RL'.includes(m[0])?(m[0]==='R'?'FR':'LF'):'FR';
   s=new A.Session();s.sync(s0,now,true);log=[];
   const faces=pair(after,1,centres);
   hold(faces);
   assert.deepEqual(log,[m],m+' '+s.status);
   assert.equal(s.lock.state,after);count++
 }
 console.log('AR initialization from image pixels, pose, no false turns, interruption, recovery and',count,'individual turns passed')
}
if(require.main===module)test();
module.exports={draw,pair,s0};
