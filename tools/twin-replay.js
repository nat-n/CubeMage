// Local analysis only. Cache compact measurements, never decoded frames.
// A backward seek reviews history. The detector resumes at its last sample.
(()=>{
 const el=id=>document.getElementById(id);
 const src=el('input'),ref=el('ref'),slider=el('progress'),run=el('play');
 const ctx=el('pixels').getContext('2d',{willReadFrequently:true});
 const sensor=twinPainter(el('sensor')),twin=twinPainter(el('twin'));
 let session,track,cam,stream,frames,log,dt,wide,w,index,active=false,playing=false,version=0;
 const error=message=>el('message').textContent=message;
 const describe=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):'–';
 function stop(){playing=false;run.textContent='Analyse'}
 function busy(on){
   active=on;
   for(const id of ['clip','rate','crop','initial','prev','next','progress','reset'])el(id).disabled=on
 }
 function clear(){
   for(const painter of [sensor,twin])painter.ctx.clearRect(0,0,500,500)
 }
 function reset(){
   version++;stop();error('');frames=[];log=[];index=-1;slider.max=0;slider.value=0;
   dt=1000/+el('rate').value;wide=el('crop').value==='Wide';
   w=wide?Math.max(384,Math.min(576,Math.round(384*(src.videoWidth/src.videoHeight||1)))):384;
   ctx.canvas.width=ctx.canvas.height=w;clear();
   cam=new ARView.Camera(w);stream=new ARSight.Stream();session=new ARTrack.Session();track=new Twin.Track();
   const raw=el('initial').value.trim();
   if(raw){
     let s=raw;
     if(/^solved$/i.test(raw))s=new Cube().asString();
     else if(/^[URFDLB]['2]?(?:\s+[URFDLB]['2]?)*$/.test(raw))s=new Cube().move(raw.split(/\s+/).join(' ')).asString();
     if(!/^[URFDLB]{54}$/.test(s)||legal(s)){session=null;error('Check the initial state or scramble.');return}
     session.sync(s,-dt,true)
   }
   el('clock').textContent='0.00 s';el('diagnostics').textContent=src.videoWidth?'Ready. Select Analyse or Next.':'Choose a camera file to start.'
 }
 function load(id,video){
   el(id).onchange=()=>{
     const file=el(id).files[0];if(!file)return;
     if(video.src)URL.revokeObjectURL(video.src);
     if(video===src)reset();
     video.onerror=()=>{stop();error('The browser could not decode this clip.')};
     video.onloadeddata=()=>{if(video===src)reset();else{el('check').hidden=false;reference()}};
     video.src=URL.createObjectURL(file)
   }
 }
 function reference(){
   if(index>=0&&ref.readyState>=1)ref.currentTime=Math.max(0,Math.min(ref.duration,index*dt/1000+el('delay').value/1000))
 }
 function seek(t){
   if(Math.abs(src.currentTime-t)<.0001&&src.readyState>=2)return Promise.resolve();
   return new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>finish('Seek timed out.'),6000);
     function finish(msg){
       clearTimeout(timer);src.onseeked=src.onerror=null;
       if(msg)reject(Error(msg));else resolve()
     }
     src.onseeked=()=>finish();src.onerror=()=>finish('Could not decode this frame.');src.currentTime=t
   })
 }
 function pixels(){
   const width=src.videoWidth,height=src.videoHeight,k=Math.min(width,height);
   if(wide){
     ctx.fillStyle='#000';ctx.fillRect(0,0,w,w);
     ctx.drawImage(src,0,(w-w*height/width)/2,w,w*height/width)
   }else ctx.drawImage(src,(width-k)/2,(height-k)/2,k,k,0,0,w,w)
 }
 function step(now){
   const begin=performance.now(),pending=cam.scene.feedback(session,now);
   const data=stream.detect(ctx.getImageData(0,0,w,w).data,w,0,now,pending);
   const r=cam.process(data,session,now,!wide,now);
   track.update(cam.scene,session,r,now,now,data);
   const time=now+Math.min(70,.7*dt),model=track.sample(time),display=cam.sample(time,true);
   const elapsed=performance.now()-begin;
   if(r.move)log.push(describe(now/1000)+' '+r.move+(r.inferred?'?':''));
   if(r.retract)log.push(describe(now/1000)+' retract '+r.retract);
   const lock=session.lock,last=lock?.window.at(-1);
   const gain=last?last.gain.map((v,i)=>[lock.choices[i].m,v]).filter(([m,v])=>m&&v>0).sort((a,b)=>b[1]-a[1]).slice(0,4):[];
   const report=[
     [session.stage,session.status,lock?.phase,'·',track.reason,model?.held?'held':model?.fresh?'verified':'',model?'· pose age '+describe(model.age,0)+' ms':'','· '+describe(elapsed,1)+' ms processing'].filter(Boolean).join(' '),
     'Detected centres   '+data.faces.map(d=>d.f+' '+d.known+'/9').join('   '),
     'Measured rolls     '+(r.pose||[]).map(p=>p.d.f+' '+(p.k==null?'?':p.k*90+'°')+' loss '+describe(p.loss)).join('   '),
     'Pose alternatives  '+track.beam.map(h=>h.face+' '+h.k*90+'° Δ'+describe(h.cost)).join('   '),
     'Turn evidence      '+gain.map(([m,v])=>m+' +'+describe(v)).join('   '),
     'Requested face     '+(session.reconnect?.request||lock?.request||'–'),
     'Committed state    '+(lock?.state||'Scanning'),
     'Move log           '+log.join('   ')
   ].join('\n');
   return {model,report,shapes:data.faces.map(d=>d.shape),wire:display.wire?.edges.map(({a,b})=>[a.point,b.point])||[]}
 }
 function project(){
   const model=frames[index]?.model;clear();if(!model)return;
   const user=Twin.perspective(model.camera,+el('pitch').value,el('side').value==='Opposite',+el('yaw').value);
   for(const [painter,frame] of [[sensor,model.camera],[twin,user]])drawTwin(painter,{...model,frame},500,500,1,true,null,null)
 }
 async function show(i){
   if(active||!session)return;
   error('');
   if(!src.videoWidth){stop();error('Select a camera file first.');return}
   if(i<0||i*dt>=src.duration*1000){stop();return}
   busy(true);const id=version;
   try{
     await seek(i*dt/1000);if(id!==version)return;
     pixels();
     if(i===frames.length)frames.push(step(i*dt));
     index=i;reference();project();
     const frame=frames[i];
     ctx.lineWidth=1.6;
     for(const [lines,color] of [[frame.wire,'#fff'],[frame.shapes,'#42ffaf']]){
       ctx.strokeStyle=color;
       for(const points of lines){
         ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);ctx.closePath();ctx.stroke()
       }
     }
     slider.max=frames.length-1;slider.value=i;
     el('diagnostics').textContent=frame.report;
     el('clock').textContent=describe(i*dt/1000)+' / '+describe(src.duration)+' s'
   }catch(err){stop();error(err.message)}
   finally{busy(false)}
 }
 async function loop(){
   if(!playing||!session){stop();return}
   const before=performance.now(),id=version;await show(index+1);
   if(playing&&version===id)setTimeout(loop,Math.max(0,dt-performance.now()+before))
 }
 load('clip',src);load('reference',ref);
 for(const id of ['rate','initial','crop'])el(id).onchange=reset;
 for(const id of ['pitch','yaw','side'])el(id).oninput=project;
 el('delay').onchange=reference;
 el('reset').onclick=reset;
 run.onclick=()=>{if(playing){version++;stop()}else if(!active){playing=true;run.textContent='Pause';loop()}};
 el('next').onclick=()=>{stop();show(index+1)};
 el('prev').onclick=()=>{stop();show(Math.max(0,index-1))};
 slider.onchange=()=>{stop();show(+slider.value)};reset()
})();
