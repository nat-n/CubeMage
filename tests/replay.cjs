/* Offline replay of the 61.57 s handheld session. The operator supplies
   the video locally. No footage or pixel samples are saved.
   node tests/replay.cjs /path/to/clip.mp4 [10|12] [path/to/other/dist] [--feedback]
   Requires ffmpeg. Approximate labels made by stepping through frames.
   Keep these outside the detector and never consult them during tracking. */
const {spawn}=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict');
const feedback=process.argv.includes('--feedback');
const [file,hz='10',root=path.join(__dirname,'../dist')]=process.argv.slice(2).filter(s=>s!=='--feedback');
if(!file){console.log('Replay skipped. Pass the path to the handheld clip to evaluate it.');process.exit(0)}
if(!['10','12'].includes(hz))throw Error('Provide the local clip and optionally 10 or 12 fps');
const fps=+hz,lib=name=>require(path.resolve(root,name+'.js'));
const Cube=lib('vendor/cube'),A=lib('ar-track'),V=lib('ar-vision'),R=lib('inference');
const Scene=require('node:fs').existsSync(path.join(root,'ar-scene.js'))?lib('ar-scene'):null;
// White at the start, the orange, red and green views before 4 s,
// and partial blue and yellow views after reversing the observed turns.
const readings={U:'UUUUUUUUU',R:'RRRRRLBRL',L:'LLLLLDFDL',B:'BBBDBBFDD',F:'FFF?F?DFR',D:'BLDFD?RRD'};
const initial=R.analyze(readings,Object.fromEntries([...R.faces].map(f=>[f,0])));
assert.equal(initial.status,'unique');
const start=initial.state;
const labels=[
 [41,44,'U'],[58,61,'B'],[106,109,"B'"],[139,142,'D'],[151,153,'F'],
 [181,183,'D'],[187,189,"D'"],[197,199,"F'"],[204,206,"D'"],[224,226,'R'],
 [232,235,'L'],[247,249,"B'"],[253,255,'F'],[314,318,'B'],[323,325,"F'"],
 [337,339,"L'"],[369,371,"R'"],[474,477,"U'"]
].map(([a,b,m])=>[Math.round(a*fps/10),Math.round(b*fps/10),m]);
// Independent visual landmarks. Decisecond, centre identity, location
// of that centre in the contact sheet (269 px wide, cropped at y=40),
// and direction of the canonical top edge (0 up, 1 right, 2 down, 3 left).
const landmarks=[
 [37,'R',101,96,1],[46,'R',84,109,1],[55,'R',78,100,0],[74,'U',98,96,1],
 [94,'R',106,121,0],[101,'L',92,83,2],[128,'B',126,135,3],[149,'L',73,106,3],
 [159,'L',74,109,3],[185,'L',64,105,3],[211,'D',103,101,0],[227,'D',83,140,0],
 [237,'D',90,105,0],[255,'D',98,64,3],[265,'B',127,113,1],[298,'L',117,119,3],
 [326,'U',65,93,3],[340,'U',59,117,2],[354,'D',102,89,1],[465,'L',86,76,0],
 [472,'B',46,76,0],[478,'L',93,103,0],[499,'F',81,78,0],[509,'R',57,70,0]
];
async function* frames(){
 const decoder=spawn('ffmpeg',['-v','error','-i',file,'-an','-vf','fps='+fps+',crop=512:512,scale=384:384','-pix_fmt','rgba','-f','rawvideo','-'],{stdio:['ignore','pipe','inherit']});
 const done=new Promise((res,rej)=>{decoder.on('error',rej);decoder.on('close',res)});
 const size=384*384*4;
 let data=Buffer.allocUnsafe(size),used=0;
 for await(const chunk of decoder.stdout){
   let i=0;
   while(i<chunk.length){
     const n=Math.min(chunk.length-i,size-used);chunk.copy(data,used,i,i+n);i+=n;used+=n;
     if(used===size){yield data;data=Buffer.allocUnsafe(size);used=0}
   }
 }
 assert.equal(await done,0);assert.equal(used,0)
}
function run(data,lo,hi,state){
 const engine=new A.Session(),scene=Scene?new Scene.Track(384):null,log=[],poses=new Map();
 if(state)engine.sync(state,(lo-1)*1000/fps,true);
 let init,tracking=0,correct=0,wrong=0,total=0,cost=0;
 for(let j=lo;j<hi;j++){
   const d=data[j],t=performance.now(),now=j*1000/fps;
   const r=scene?scene.process(d,engine,now).result:engine.feed(d.faces,now,d);
   cost+=performance.now()-t;
   if(r.initial)init=r.initial;
   if(r.move)log.push([j,r.move]);
   if(engine.status==='tracking')tracking++;
   if(r.pose)poses.set(j,r.pose)
 }
 for(const [ds,f,x,y,side] of landmarks){
   const j=Math.round(ds*fps/10);
   if(j<lo||j>=hi)continue;
   total++;
   const p=poses.get(j)?.find(v=>v.d.f===f&&v.k!=null);if(!p)continue;
   const [cx,cy]=p.d.points[4],q=p.d.points[A.indices[p.k][1]];
   const a=Math.atan2(q[1]-cy,q[0]-cx);
   if(Math.hypot(cx-x*384/269,cy-40-y*384/269)<.69*p.d.radius&&Math.cos(a-(side-1)*Math.PI/2)>.72)correct++;
   else wrong++
 }
 return {log,tracking,init,engine,correct,wrong,total,cost}
}
// Model a 210 × 32 cue on a 390 × 844 portrait phone, at the replay
// cadence. The same top-left label is tested on both camera layouts.
// These are overlaps with estimated surfaces, not labelled ground truth.
function cueOverlap(frames,live){
 const View=Scene?lib('ar-view'):A;
 if(!View.portraitCentre)return;
 const width=390,dt=1000/fps;
 const cue=[[10,9],[220,9],[220,41],[10,41]];
 const layouts=[width/2,View.portraitCentre(width,449,1)].map(y=>({y,edges:0,centres:0}));
 function intersects(quad){
   // Convex polygons overlap unless an edge normal separates them.
   const normals=quad.map(([x,y],i)=>[y-quad[(i+1)%4][1],quad[(i+1)%4][0]-x]);
   return [[1,0],[0,1],...normals].every(([a,b])=>{
     const project=([x,y])=>a*x+b*y;
     const u=cue.map(project),v=quad.map(project);
     return Math.max(...u)>=Math.min(...v)&&Math.max(...v)>=Math.min(...u)
   })
 }
 // Same elapsed time and six/five display refreshes per detector step
 // for either version. Older builds applied a second filter in ar.js.
 const modern=require('node:fs').existsSync(path.join(root,'ar-view.js'));
 const camera=modern?new (lib('ar-view').Camera)(384):null;
 const engine=new A.Session();
 if(live)engine.sync(start,-dt,true);
 const steps=60/fps,zoom=[],pan=[];
 const twin=live&&camera&&require('node:fs').existsSync(path.join(root,'twin.js'))?new (lib('twin').Track)():null;
 const summary={unregistered:0,following:0,settled:0,held:0,registered:0,matching:0,offAxis:0};
 // Landmarks are independent rough directions. They only evaluate a
 // displayed frame. Neither the pose tracker nor the solver sees them.
 function assess(model,i){
   if(!model){summary.unregistered++;return}
   if(model.held)summary.held++;
   else if(model.fresh)summary.settled++;
   else summary.following++;
   const mark=landmarks.find(([ds])=>Math.round(ds*fps/10)===i);
   if(!mark||!model.fresh||model.spin)return;
   const [,face,,,side]=mark;
   const n={R:[1,0,0],L:[-1,0,0],F:[0,0,1],B:[0,0,-1],U:[0,1,0],D:[0,-1,0]};
   const top=n[R.around[face][0]],[x,y,z]=model.camera;
   const dot=(u,v)=>u.reduce((a,b,k)=>a+b*v[k],0);
   const angle=Math.atan2(-dot(y,top),dot(x,top));
   summary.registered++;
   if(dot(z,n[face])>.24&&Math.cos(angle-(side-1)*Math.PI/2)>.72)summary.matching++;
   else summary.offAxis++
 }
 let crop,box,last=-Infinity,seen=0,prev,blurred=0;
 const poseFit={reliable:0,joined:0,usedFragments:0,projectedThird:0,continued:0,maxGap:0,protected:0};
 const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 for(const [i,d] of frames.entries()){
   const now=i*dt;
   if(camera?.process){
     const result=camera.process(d,engine,now,true);
     if(twin){
       twin.update(camera.scene,engine,result,now,now,d);
       assess(twin.sample(now+Math.min(70,dt*.7)),i)
     }
   }
   else if(camera)camera.observe(d,engine,engine.feed(d.faces,now,d),now,true);
   else if(d.faces.length||d.anchors.length>=4){crop=A.framing(d,384,crop,true);last=i}
   let display;
   for(let j=0;j<steps;j++){
     if(camera){
       display=camera.sample(now+j*dt/steps);box=display.box
     }else{
       const target=crop&&(i-last+j/steps)*dt<850?crop:{x:192,y:192,size:384};
       box??={...target};
       for(const k of ['x','y','size'])box[k]+=(target[k]-box[k])*(1-Math.exp(-dt/(68*steps)))
     }
   }
   if(display?.blur>.35)blurred++;
   const track=camera?.scene?.current;
   const fit=track?.seen===now&&track.fit;
   if(fit?.carried)poseFit.continued++;
   if(fit?.reliable&&!fit.conflict){
     poseFit.reliable++;
     if(fit.support)poseFit.usedFragments++;
     if(display.wire?.visible.length===3&&fit.links.length<3)poseFit.projectedThird++;
     if(display.blur>.35&&display.mask&&fit.envelope.every(p=>display.mask.includes(p)))poseFit.protected++;
     if(fit.links.length>1){
       poseFit.joined++;
       const quad=l=>display.poses.find(p=>p.d===l.pose.d).shape;
       const a=quad(fit.links[0]);
       for(const link of fit.links.slice(1)){
         const {edge:i,join:j}=link.panel,b=quad(link);
         poseFit.maxGap=Math.max(poseFit.maxGap,gap(a[i],b[(j+1)%4]),gap(a[(i+1)%4],b[j]))
       }
     }
   }
   if(prev){
     zoom.push(Math.abs(Math.log(box.size/prev.size)));
     pan.push(Math.hypot(box.x-prev.x,box.y-prev.y))
   }
   prev={...box};
   const faces=d.faces.filter(v=>v.f!=='?'&&v.boundary>=.48&&v.known>=5);
   if(!faces.length)continue;
   seen++;
   for(const l of layouts){
     const project=([x,y])=>[width/2+(x-box.x)*width/box.size,l.y+(y-box.y)*width/box.size];
     if(faces.some(v=>intersects(v.shape.map(project))))l.edges++;
     if(faces.some(v=>v.points.map(project).some(([x,y])=>x>=10&&y>=9&&x<=220&&y<=41)))l.centres++;
   }
 }
 const sum=items=>+items.reduce((s,x)=>s+x,0).toFixed(3);
 return {seen,poseFit,twin:twin?summary:undefined,square:layouts[0],portrait:layouts[1],blurred,panTotal:sum(pan),
   logZoomTotal:sum(zoom),largeChanges:zoom.filter(d=>d>Math.log(1.05)).length}
}
async function main(){
 const data=[],stream=V.Stream&&new V.Stream();
 let last=[],ms=0;
 for await(const pixels of frames()){
   const t=performance.now();
   const d=stream?stream.detect(pixels,384,0,data.length*1000/fps):V.detect(pixels,384,last);
   ms+=performance.now()-t;last=d.faces;data.push(d)
 }
 assert(Math.abs(data.length/fps-61.57)<.12,'Unexpected clip length');
 // Keep unseeded and isolated tests independent of the live session.
 // No labels or known turn times go into either camera loop.
 let continuous=data;
 if(feedback){
   const sensor=new V.Stream(),scene=new Scene.Track(384),session=new A.Session();
   session.sync(start,-1000/fps,true);
   continuous=[];
   for await(const pixels of frames()){
     const now=continuous.length*1000/fps;
     const frame=sensor.detect(pixels,384,0,now,scene.feedback(session,now));
     scene.process(frame,session,now+20,now);
     continuous.push(frame)
   }
   assert.equal(continuous.length,data.length)
 }
 const fresh=run(data,0,data.length),whole=run(continuous,0,continuous.length,start);
 const intervals=[],turns=[];
 let lo=0,position=start,hit=0,late=0,incorrect=0;
 for(let i=0;i<labels.length;i++){
   const [a,b,m]=labels[i],next=labels[i+1]?.[0]??data.length;
   intervals.push(run(data,lo,a,position));
   const event=run(data,Math.max(lo,a-Math.round(.8*fps)),Math.min(next,b+Math.round(1.7*fps)),position);
   const matched=event.log.length===1&&event.log[0][0]>=a&&event.log[0][1]===m;
   const detected=whole.log.find(([j,v])=>j>=a&&j<next&&v===m);
   if(detected){if(detected[0]-b<=fps)hit++;else late++}
   if(!matched&&event.log.length)incorrect++;
   turns.push({at:a/fps,move:m,isolated:matched,continuous:detected?(detected[0]/fps).toFixed(2):'-'});
   position=Cube.fromString(position).move(m).asString();lo=b
 }
 intervals.push(run(data,lo,data.length,position));
 assert.equal(position,start);
 const sum=k=>intervals.reduce((acc,r)=>acc+r[k],0);
 console.table(turns);
 console.log(JSON.stringify({fps,feedback,frames:data.length,liveView:cueOverlap(continuous,true),scanView:cueOverlap(data,false),unseeded:fresh.init?(fresh.init===start?'correct':'wrong'):'incomplete',
   continuous:{withinOneSecond:hit,late,missed:labels.length-hit-late,extra:whole.log.length-hit-late,
     finalMatches:whole.engine.lock.state===position,log:whole.log.map(([i,m])=>[+(i/fps).toFixed(2),m])},
   isolated:{correct:turns.filter(t=>t.isolated).length,incorrect},
   noTurn:{tracked:sum('tracking'),frames:data.length-labels.reduce((n,[a,b])=>n+b-a,0),falseMoves:intervals.flatMap(r=>r.log)},
   landmarks:{total:whole.total,continuous:whole.correct,continuousWrong:whole.wrong,isolated:sum('correct'),isolatedWrong:sum('wrong')},
   meanMs:{detect:+(ms/data.length).toFixed(2),recognition:+(whole.cost/data.length).toFixed(2)}}))
}
main().catch(err=>{console.error(err);process.exitCode=1});
