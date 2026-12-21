// Independent 3D projections, rendered pixels and the production display path.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createCanvas,Path2D}=require('@napi-rs/canvas');
const {camera,draw,surface}=require('./pose.cjs');
const T=require('../dist/twin'),G=require('../dist/ar-geometry'),R=require('../dist/inference');
const A=require('../dist/ar-track'),S=require('../dist/ar-vision'),V=require('../dist/ar-view');
const Cube=require('../dist/vendor/cube');
const {cross,dot,mul}=G;
const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],I=[X,Y,Z],neg=a=>mul(a,-1);
const directions=[Y,X,Z,neg(Y),neg(X),neg(Z)];
const canonicalUp=[neg(Z),Y,Y,Z,Y,Y];
const close=(a,b,eps=1e-6)=>assert(T.distance(a,b)<eps,JSON.stringify({a,b,error:T.distance(a,b)}));
const rightHand=f=>assert(Math.abs(dot(cross(f[0],f[1]),f[2])-1)<1e-6);
const state=new Cube().move("R U F' D2 L R U' B F R D'").asString();
const solved=new Cube().asString();
function link(f,k,state,panel=G.front){
 const start=R.faces.indexOf(f)*9;
 return {panel,pose:{k,loss:0,d:{f,colors:R.rotate(state.slice(start,start+9),-k),
   n:9,known:9,quality:Array(9).fill(1)}}}
}
const eye={B:I},track=new T.Track();
const engine={stage:'live',lock:{state,phase:'rest'}};
function update(t,links,now,m=eye,extra={}){
 t.update({current:{seen:now,fit:{m,links}}},engine,{pose:links.map(l=>l.pose),...extra},now)
}
// At every one of the 24 axis-aligned attitudes, a change in which corner
// the detector calls top left must leave the same physical orientation.
for(const [i,f] of [...R.faces].entries()){
 const toward=directions[i],up=canonicalUp[i],right=cross(up,toward);
 const expected=[right,up,toward],inverse=[neg(right),up,neg(toward)];
 for(let k=0;k<4;k++){
   const u=[X,Y,neg(X),neg(Y)][k],v=cross(Z,u);
   const raw={B:[u,v,Z]};
   close(T.cameraFrame(raw,G.front,f,k),expected);
   const t=new T.Track();
   update(t,[link(f,k,state)],0);
   close(t.sample(60).camera,[v[1]===0?mul(up,-u[1]):mul(right,u[0]),
      v[1]===0?mul(right,u[1]):mul(up,u[0]),toward]);
   const observed=T.cameraFrame(eye,G.front,f,k);
   rightHand(observed);
   close(T.perspective(observed,0,false),observed);
   close(T.perspective(raw.B,0,false),raw.B);
   const target=T.perspective(observed);
   close(target,[neg(observed[0]),observed[1],neg(toward)]);
   rightHand(T.perspective(observed,27,true,-18));
   if(!k)close(target,inverse)
 }
}
for(const p of [0,.1,.5,.95,1]){
 const middle=T.interpolate(I,T.perspective(I),p);rightHand(middle);
 assert(Math.abs(T.distance(I,middle)-Math.PI*p)<1e-6)
}
close(T.perspective(I,90),[neg(X),Z,Y]);
engine.lock.state=solved;
const front=link('F',0,solved);
update(track,[front],0);assert.equal(track.sample(0),null);
const side=link('R',0,solved,G.adjacent[1][3]);
update(track,[front,side],100);close(track.sample(150).camera,I);
update(track,[front],200);assert(track.sample(230).fresh);
const freeze=track.sample(1000);assert(freeze.held&&!freeze.fresh);
update(track,[front],1210);assert(!track.sample(1210).fresh);
update(track,[front,side],1310);assert(track.sample(1310).fresh);
engine.pose=[front.pose];engine.lock.choices=A.enumerate(solved);
assert(T.visibility(engine,'B'));assert(!T.visibility(engine,'R'));
engine.assist=true;engine.shown='F';engine.lock.layer={active:true,intent:'F',f:'F',angle:.7,last:{time:1410}};
update(track,[],1410);assert.equal(track.sample(1440).spin.a,-.7);
assert.equal(track.sample(1440).state,solved);assert.equal(track.sample(1440,{reduced:true}).spin,null);
engine.assist=false;engine.lock.layer=null;engine.lock.state=new Cube().move('F').asString();
update(track,[front],1510,eye,{move:'F'});assert.equal(track.sample(1510).spin.a,-.7);
assert.equal(track.sample(1810).state,engine.lock.state);assert(!track.sample(1810).spin);
track.clear();assert(!track.sample(1900));
// One uniform face with a few patches of its neighbour can anchor roll.
for(const covered of [false,true]){
 const project=camera(.68,.21,0),d=surface('F',project),side=surface('R',project);
 d.colors='FFFFFFFFF';
 const fragments=[0,3,6,4,2,5,8].filter(i=>!covered||i!==4).map(i=>[...side.hits[i],side.radius*.8,9+i,'R']);
 const data={width:384,faces:[d],fragments,motion:.02};
 const e=new A.Session(),cam=new V.Camera(384),t=new T.Track();e.sync(solved,0,true);
 for(let i=0;i<4;i++){
   const now=100*i,r=cam.process(data,e,now,true);
   t.update(cam.scene,e,r,now,now,data)
 }
 assert.equal(!!t.sample(310)?.fresh,!covered);
 if(!covered)assert.equal(t.last.k,0)
}
// Compare the actual detector and registration with the pinhole renderer.
let count=0,worst=0;
for(const [yaw,pitch,roll] of [[.68,.45,.12],[.72,.44,-.20],[.68,.45,1.68],[.68,.45,-1.45],[.68,.45,3.26]]){
 const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.sin(pitch),b=Math.cos(pitch),u=Math.cos(roll),v=Math.sin(roll);
 const expected=[[u*c-v*a*s,v*b,-u*s-v*a*c],[-v*c-u*a*s,u*b,v*s-u*a*c],[s*b,a,c*b]];
 rightHand(expected);
 const bitmap=draw(camera(yaw,pitch,roll),false,state);
 const data=S.detect(bitmap.getContext('2d').getImageData(0,0,384,384).data,384);
 const e=new A.Session(),cam=new V.Camera(384),t=new T.Track();e.sync(state,0,true);
 for(let i=0;i<4;i++){
   const r=cam.process(data,e,100*i,true);t.update(cam.scene,e,r,100*i,100*i,data);
   assert(!r.move);assert.equal(e.lock.state,state)
 }
 const pose=t.sample(360);assert(pose?.fresh,JSON.stringify([yaw,pitch,roll,t.reason,data.faces.map(d=>d.f)]));
 close(pose.camera,expected,.15);close(pose.frame,[neg(expected[0]),expected[1],neg(expected[2])],.15);
 worst=Math.max(worst,T.distance(pose.camera,expected));count++
}
const src=['coach','view','twin-ui'].map(f=>fs.readFileSync(__dirname+'/../dist/'+f+'.js','utf8')).join('\n');
const canvas=createCanvas(800,800);
const paint=vm.runInNewContext(src+'\n;({drawTwin,twinPainter,twinLayout})',{Cube,Path2D,ARRender:require('../dist/ar-render')});
// Check the projected footprint with both a portrait phone and the
// split desktop view. No position or scale is conditional on a status.
for(const [w,h,below,aspect] of [[325,367,false,1],[390,448,false,1],[390,390,true,1],[615,346,false,16/9],[817,460,false,16/9],[650,650,false,1]]){
 const {y,scale}=paint.twinLayout(w,h,below,aspect),r=2.65*scale;
 assert(r>Math.min(w,h)*.32&&r<=w/2);
 assert(y+r<=h-(below?8:52)+1e-6);
 const near=(width,height)=>Math.hypot(Math.max(0,w/2-width),Math.max(0,y-height));
 assert(near(w>735?280:232,58)>=r);
 const image=w<=610?Math.min(74,Math.max(52,w*.145)):Math.min(172,Math.max(138,w*.18))-10;
 assert(near(image+(w<=610?158:26),(w<=610?24:54)+image/aspect)>=r)
}
const painter=paint.twinPainter(canvas);
const render=m=>paint.drawTwin(painter,{state,frame:I},400,400,2,true,null,m);
assert.equal(render('F').kind,'face');assert.equal(render('R').direction,'up');
assert.equal(render("R'").direction,'down');assert.equal(render('U').direction,'left');
assert.equal(render('L2').double,true);assert.equal(render('B'),null);
assert(painter.hit.length>=9);
console.log('All 24 orientations, ambiguity, turn continuity, visibility and rendering passed.',count,'pixel tests, worst angular error', (worst*180/Math.PI).toFixed(2),'degrees.');
// A clear, non-symmetric grid can register the cube while the normal
// silhouette is hidden by the scene's threshold for fast motion.
{
 const t=new T.Track(),s=new A.Session(),cam=new V.Camera(384);
 const d=surface('F',camera(.4,.2,.1));d.colors=state.slice(18,27);
 s.sync(state,0,true);
 const frame={width:384,faces:[d],motion:.66,fragments:[]};
 const r=cam.process(frame,s,50,true);
 t.update(cam.scene,s,r,50,50,frame);
 assert(t.sample(80)&&!t.sample(80).fresh);assert.equal(t.reason,'bridge');
 assert.equal(s.lock.state,state);
 const old=t.sample(2000);assert(old.held&&!old.fresh);
 t.update(cam.scene,s,r,2100,1200,frame);
 assert(t.sample(2101).held,'late frames cannot reset an old position')
}
// A confirmed change in grip must settle on screen before showing a cue.
{
 const track=new T.Track(),live={stage:'live',lock:{phase:'rest',state}};
 const l=link('F',0,state);
 const observe=(B,seen)=>track.update({current:{seen,fit:{m:{B},links:[l],reliable:true}}},live,{pose:[l.pose]},seen);
 observe(I,0);observe([neg(X),neg(Y),Z],100);
 assert(track.sample(130).aligning&&!track.sample(130).fresh);
 assert(track.sample(285).fresh)
}
// Slow matching reads sustain a stationary pose. A real gap clears
// coaching cues promptly before showing a small camera inset.
{
 const t=new T.Track(),e={stage:'live',pose:[],lock:{state,phase:'rest',choices:A.enumerate(state)}};
 const front=link('F',0,state);
 const lens={style:{setProperty(k,v){this[k]=v}},dataset:{}};
 const local={Cube,Path2D,Twin:T,ARRender:require('../dist/ar-render'),view:{marks:null},goalMet:false,
   level:()=>3,lessonNow:{},hint:{seq:['R'],pos:0},prefs:{guide:true,letters:true},$:()=>lens};
 const run=vm.runInNewContext(src+'\n;paintTwin',local);
 const a={engine:e,visual:{w:384,backdrop:{}},physical:t,out:canvas.getContext('2d')};
 for(const now of [0,400,800]){
   t.update({current:{seen:now,fit:{m:eye,links:[front]}}},e,{pose:[front.pose]},now);
   run(a,now,2)
 }
 run(a,1210,2);
 assert(a.twinInfo.cue);assert.equal(lens.dataset.peek,'');
 run(a,1670,2);assert(!a.twinInfo.cue);assert.equal(lens.dataset.peek,'');
 run(a,1930,2);assert.equal(lens.dataset.peek,'preview');assert.equal(lens.style['--peek-x'],undefined);
 // A momentary return should not repeatedly open and close the finder.
 for(const now of [2000,2300,2490]){
   t.update({current:{seen:now,fit:{m:eye,links:[front]}}},e,{pose:[front.pose]},now);
   run(a,now,2);
   assert.equal(lens.dataset.peek,now<2390?'preview':'')
 }
 t.clear();run(a,2550,2);assert.equal(lens.dataset.peek,'find')
}
console.log('Fast registration, stale frame rejection and live preview checks passed.');
