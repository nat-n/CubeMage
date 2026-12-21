// Frame a tracked object without changing its estimated pose. The crop
// and the camera image share one transform, in the original sensor space.
const ARView=(()=>{
 const Scene=typeof require==='function'?require('./ar-scene.js'):ARScene;
 const T=typeof require==='function'?require('./tracker.js'):FaceTracker;
 const ease=(dt,tau)=>1-Math.exp(-dt/tau);
 const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 // Measure only the surfaces selected by the visual tracker. A pile of
 // isolated sticker-like regions can never aim or resize the camera.
 function framing(result,w,prev,tight=false){
   const valid=result.faces.filter(d=>!d.inferredCentre&&(d.geometryOnly||d.f!=='?'&&d.quality[4]>=.6)&&
     d.n>=(result.continuation?4:5)&&d.known>=5&&d.boundary>=.48&&d.score>=17);
   if(!valid.length)return null;
   const score=d=>d.score-(prev?Math.min(18,20*Math.hypot(d.t[2]-prev.x,d.t[5]-prev.y)/prev.size):0);
   const main=valid.reduce((a,b)=>score(a)>=score(b)?a:b);
   // A second face is part of this cube only if it shares an edge.
   const group=valid.filter(d=>d===main||T.neighbour(main,d)!=null);
   const edges=main.shape.map(([x,y],i)=>{
     const b=main.shape[(i+1)%4];return Math.hypot(b[0]-x,b[1]-y)
   });
   // Use the projected length of a side, not the bounding-box diagonal.
   // Rolling a cube by 45 degrees should not make it look farther away.
   const side=Math.max((edges[0]+edges[2])/2,(edges[1]+edges[3])/2,3*main.radius);
   const points=group.flatMap(d=>d.shape);
   const bounds=[0,1].map(k=>[Math.min(...points.map(p=>p[k])),Math.max(...points.map(p=>p[k]))]);
   const span=Math.max(...bounds.map(([a,b])=>b-a));
   const size=Math.min(w,Math.max(w*(tight?.42:.45),side*(tight?1.56:1.85),span*(tight?1.17:1.32)));
   // A slanted face can be well off the cube centre. Allow adjoining
   // stickers to bias the aim by less than one pitch, never the zoom.
   const mid=bounds.map(([a,b])=>(a+b)/2);
   const r=main.radius;
   const pointDistance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
   const nearby=(result.anchors||[]).filter(([x,y,s])=>s>.38*r&&s<1.38*r&&
     Math.hypot(x-main.t[2],y-main.t[5])<3.65*r);
   const neighbours=nearby.filter(a=>nearby.filter(b=>pointDistance(a,b)<1.52*r).length>=3&&
     main.points.some(p=>pointDistance(a,p)<1.92*r));
   if(neighbours.length>=6&&main.points.filter(p=>neighbours.some(a=>pointDistance(a,p)<.32*r)).length>=3){
     for(const k of [0,1]){
       const lo=Math.min(bounds[k][0],...neighbours.map(p=>p[k]-.6*p[2]));
       const hi=Math.max(bounds[k][1],...neighbours.map(p=>p[k]+.6*p[2]));
       mid[k]+=clamp((lo+hi)/2-mid[k],-.9*r,.9*r)
     }
   }
   return {x:mid[0],y:mid[1],size,side}
 }
 // The portrait view reuses the area above the detector's square.
 // Leave the square at full scale, with the spare pixels above it.
 // As the view expands further the square returns to the middle.
 function portraitCentre(width,height,dpr,follow=0){
   const top=Math.max((height-width)/2,Math.min(height-width,.15*width,64*dpr));
   return height/2+(top-(height-width)/2)*(1-follow)
 }
 // The room can stay out of focus when an arrow has to disappear.
 // The spotlight and the crop share one display clock. Only a fresh,
 // registered measurement can steer the camera. These estimates never
 // enter the detector, puzzle state or move recogniser.
 const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
 const hold=220,release=784,expiry=hold+release;
 // Solve a critically damped spring analytically between observations.
 // The next measurement changes the target, never the displayed velocity.
 // Sampling at 30, 60 or 120 Hz therefore traces the same path.
 function glide(start,velocity,target,dt,tau){
   const offset=start-target,rate=velocity+offset/tau,decay=Math.exp(-dt/tau);
   return [target+(offset+rate*dt)*decay,(velocity-rate*dt/tau)*decay]
 }
 class Backdrop{
   sample(now){
     const z=this.zone;
     if(!z)return null;
     const age=Math.max(0,now-z.seen);
     if(age>=expiry)return null;
     const fade=smooth((age-z.hold)/(expiry-z.hold));
     const opacity=(z.start+(1-z.start)*smooth((now-z.entered)/370))*(1-fade);
     const [x,vx]=glide(z.x0,z.vx,z.toX,age,z.tau);
     const [y,vy]=glide(z.y0,z.vy,z.toY,age,z.tau);
     const b=ease(age,z.radius>z.r0?74:135);
     return {x,y,vx,vy,radius:z.r0+(z.radius-z.r0)*b,opacity}
   }
   observe(data,sighting,confirmed,box,now,captured){
     const {fit,safe,moving,poses}=sighting,old=this.zone;
     // The effect only needs approximate position and size. The tighter
     // deadline for a crisp 3D silhouette still belongs to the scene.
     if(now-captured>380||old&&captured<=old.captured)return;
     const recent=old&&now-old.seen<expiry;
     const direct=!moving&&!fit?.carried&&poses.some(({d})=>
       !d.propagated&&!d.partial&&!d.inferredCentre&&d.n>=5&&d.known>=5&&d.boundary>=.48);
     const solid=direct&&safe&&fit;
     let x,y,radius;
     const timely=now-captured<=155;
     if(solid){
       // The projected centre can sit off the middle of a strongly
       // foreshortened cube. Aim between its actual outermost edges.
       // Alternative single-face tilt solutions can extend in opposite
       // directions. They describe uncertainty, not a bigger cube.
       const points=fit.envelope.slice(0,8);
       const mid=k=>(Math.min(...points.map(p=>p[k]))+Math.max(...points.map(p=>p[k])))/2;
       x=mid(0);y=mid(1);
       const pitch=fit.m.f/fit.m.c[2];
       radius=clamp(Math.max(...points.map(([a,b])=>Math.hypot(a-x,b-y))),2.24*pitch,3.15*pitch);
     }else if(direct&&confirmed){
       // A registered plane still gives us a box when tilt is ambiguous.
       // Keep it generous so the whole foreground remains clear.
       x=box.x;y=box.y;radius=.8*box.side;
       const close=recent&&Math.hypot(x-old.x,y-old.y)<.72*old.radius&&
         Math.abs(Math.log(radius/old.radius))<.42;
       if(fit?.conflict){
         // Only sustain a prior lock with repeated overlapping readings.
         // A conflicting plane cannot acquire or relocate the spotlight.
         if(!close)return;
         const last=old.conflictAt;old.conflictAt=now;
         if(!(now-last<380))return;
         x=old.x;y=old.y;radius=old.radius
       }else if(close&&Math.abs(radius-old.radius)<.15*old.radius)radius=old.radius
     }else{
       // A real sticker lattice can maintain an existing effect during
       // a regrip. It cannot acquire a new object or prolong a loss
       // indefinitely. Require observations near the last reliable fit.
       const late=now-captured>155;
       if(!recent||now-old.lock>850||data.motion>(late?.35:.58)||fit?.conflict)return;
       const points=(data.fragments||[]).filter(([a,b,s])=>s>.11*old.radius&&s<.52*old.radius&&
         Math.hypot(a-old.x,b-old.y)<1.32*old.radius);
       if(points.length<6||!data.faces.some(d=>d.n>=5&&d.known>=4&&d.boundary>=.48&&
         Math.hypot(d.t[2]-old.x,d.t[5]-old.y)<old.radius))return;
       // Patches can preserve presence but must never steer the camera.
       x=old.x;y=old.y;radius=old.radius
     }
     const same=recent&&Math.hypot(x-old.x,y-old.y)<1.25*old.radius&&
       Math.abs(Math.log(radius/old.radius))<.5;
     const measured=direct&&!fit?.conflict&&(solid||confirmed);
     // A slower device can still follow repeated, overlapping
     // registrations. Never extrapolate a late pose or chase a jump.
     const repeated=same&&confirmed&&now-old.seen<780&&
       Math.hypot(x-old.x,y-old.y)<.40*old.radius&&Math.abs(Math.log(radius/old.radius))<.20;
     const follow=measured&&(timely&&(confirmed||same&&solid)||repeated);
     // A late or conflicting reading may sustain presence. Keep the
     // previous destination until another measurement confirms the move.
     let toX=recent&&!follow?old.toX:x,toY=recent&&!follow?old.toY:y;
     if(!same){
       if(!confirmed||!measured)return;
       const from=this.sample(now)||{x,y,radius,opacity:0};
       this.zone={x,y,radius,x0:from.x,y0:from.y,r0:from.radius,
         vx:from.vx||0,vy:from.vy||0,toX,toY,tau:58,follow,
         lock:now,seen:now,captured,hold,entered:now,start:from.opacity};
       return
     }
     const dt=now-old.seen,current=this.sample(now);
     if(dt>old.hold){old.start=current.opacity;old.entered=now}
     // On a very slow display a matching observation can land more
     // than half a second later. Adapt only to a repeated cadence,
     // never extend expiry on the basis of one delayed frame.
     if(repeated&&dt>=400&&old.interval>=400&&old.interval<780){
       old.hold=Math.min(780,Math.max(dt,old.interval)+65)
     }else if(dt>0&&dt<520){
       const normal=old.hold+.35*(clamp(2*dt,hold,520)-old.hold);
       old.hold=clamp(Math.max(dt+40,normal),hold,520)
     }
     old.interval=dt;
     const elapsed=captured-old.captured;
     // A changing face or a single bad tilt can look like a jump in
     // position. Accelerate only if successive translations agree.
     let rate=null,travel=0;
     if(timely&&follow&&old.follow&&elapsed>=22&&elapsed<=160){
       const dx=(x-old.x)/elapsed,dy=(y-old.y)/elapsed;
       const speed=Math.hypot(dx,dy),prev=old.rate;
       if(speed*elapsed<.65*radius)rate={dx,dy,speed};
       if(prev&&rate&&dx*prev.dx+dy*prev.dy>.81*speed*prev.speed&&
          speed<prev.speed*2.3&&prev.speed<speed*2.3){
         travel=smooth((speed*80/radius-.025)/.085);
         const lead=travel*Math.min(80,.65*elapsed+clamp(now-captured,0,50),.24*radius/speed);
         toX+=lead*(.75*dx+.25*prev.dx);
         toY+=lead*(.75*dy+.25*prev.dy)
       }
     }
     const tau=follow&&timely?68-34*travel:86;
     if(measured)old.lock=now;
     Object.assign(old,{x,y,radius,x0:current.x,y0:current.y,r0:current.radius,
       vx:current.vx,vy:current.vy,tau,toX,toY,rate,follow,captured,seen:now})
   }
 }
 class Camera{
   constructor(w){
     this.w=w;this.full={x:w/2,y:w/2,size:w};
     this.scene=new Scene.Track(w);this.clear()
   }
   clear(){
     this.scene.clear();this.backdrop=new Backdrop();this.blur=0;
     this.box={...this.full};this.aim=null;this.time=null;this.mix=null;
     this.pending=this.target=null;this.last=-Infinity;this.samples=[]
   }
   acquire(measure,now){
     const prev=this.target;
     const same=prev&&now-this.last<1350&&distance(prev,measure)<.45*prev.size&&
       Math.abs(Math.log(measure.size/prev.size))<.45;
     if(!same){
       const p=this.pending;
       const consistent=p&&now-p.time<=780&&distance(p.box,measure)<.32*measure.size&&
         Math.abs(Math.log(measure.size/p.box.size))<.32;
       this.pending={box:measure,time:now};
       if(!consistent)return false;
       this.samples=[]
     }
     this.pending=null;this.last=now;this.target=measure;
     return true
   }
   process(data,session,now,tight,captured=now){
     const {result,sighting}=this.scene.process(data,session,now,captured);
     this.frame(data,session.stage==='scan',sighting,now,tight,captured);
     return result
   }
   frame(data,scan,sighting,now,tight,captured=now){
     const {moving,poses}=sighting;
     if(now-captured>380||captured<=this.backdrop.zone?.captured)return;
     const faces=poses.map(p=>p.d).filter(d=>!d.propagated&&!d.partial&&
       (!scan||d.known>=6&&d.n>=6&&d.boundary>=.55));
     const recent=now-this.last<1350?this.target:null;
     const box=!moving&&framing({faces,anchors:data.anchors},this.w,recent,tight);
     const confirmed=box&&this.acquire(box,now);
     this.backdrop.observe(data,sighting,confirmed,box,now,captured);
     const z=this.backdrop.zone;
     if(!z?.follow||z.seen!==now)return;
     // Stabilise distance independently. A single noisy corner or a
     // switch of the most visible face should not pump the zoom.
     this.samples=this.samples.filter(p=>now-p.time<235).slice(-2);
     this.samples.push({time:now,r:z.radius});
     const radii=this.samples.map(p=>p.r).sort((a,b)=>a-b);
     const radius=radii[Math.floor(radii.length/2)];
     if(!this.aim||now-this.aim.last>=expiry){
       this.aim={radius,goal:radius}
     }
     const aim=this.aim;
     if(Math.abs(radius-aim.goal)>.035*aim.goal)aim.goal=radius;
     aim.last=now
   }
   sample(now,wide=false,frozen=false,ratio=0){
     const dt=this.time==null?0:clamp(now-this.time,0,120);
     this.time=now;
     const scene=this.scene.sample(now),spot=this.backdrop.sample(now);
     this.blur=spot?.opacity||0;
     const {box,aim,full,w}=this;
     const mode=wide?0:1;
     this.mix=frozen||this.mix==null?mode:this.mix+(mode-this.mix)*ease(dt,115);
     if(Math.abs(mode-this.mix)<.001)this.mix=mode;
     const follow=spot&&aim?this.mix*this.blur:0;
     if(!spot||!aim||!this.mix){
       Object.assign(box,full);
       if(!spot)this.aim=null
     }else{
       // Keep moving along the same path through a missed observation.
       // Stopping and restarting here would introduce a crop jump.
       aim.radius+=(aim.goal-aim.radius)*(frozen?1:ease(dt,aim.goal>aim.radius?118:185));
       // The transparent matte can end inside the viewport. The camera
       // can therefore follow right to the sensor edge and zoom out as
       // the hand approaches, without introducing black padding.
       const fraction=ratio ? .57 : .68;
       const size=clamp(2*aim.radius*(ratio||1)/fraction,w/2.45,w*1.6);
       box.x=full.x+(spot.x-full.x)*follow;box.y=full.y+(spot.y-full.y)*follow;
       box.size=w*(size/w)**follow;
       // The zoom already rejects isolated corners. Use its filtered
       // scale for the halo too, so a roll cannot resize the opening
       // independently of the image. Foreground protection stays exact.
       spot.radius+=(aim.radius-spot.radius)*follow
     }
     return {...scene,box,spot,follow,blur:this.blur}
   }
 }
 // A possible back corner can jump by a whole face when the estimated
 // tilt flips. Bound these projections to the stabilised cube. Always
 // protect actual measured surfaces, even beyond the moving spotlight.
 function foreground({mask,poses,wire,spot}){
   const points=mask||poses.flatMap(p=>p.shape);
   if(!mask&&wire)for(const edge of wire.edges){
     if(edge.alpha>=.28)points.push(edge.a.point,edge.b.point)
   }
   const measured=poses.flatMap(p=>p.d.propagated?[]:p.d.shape);
   if(!spot)return points.concat(measured);
   const {x,y,radius}=spot;
   const limit=1.04*radius;
   const bounded=points.map(p=>{
     const dx=p[0]-x,dy=p[1]-y,r=Math.hypot(dx,dy);
     return r>limit?[x+dx*limit/r,y+dy*limit/r]:p
   });
   return bounded.concat(measured)
 }
 return {Camera,framing,portraitCentre,foreground}
})();
if(typeof module!=='undefined')module.exports=ARView;
