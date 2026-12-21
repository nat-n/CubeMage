// Physical pose estimates are in unmirrored sensor coordinates. Only
// measured poses can seed the next camera sample. Rendering never feeds back.
const ARScene=(()=>{
 const R=typeof require==='function'?require('./inference.js'):Reconstruct;
 const P=typeof require==='function'?require('./ar-pose.js'):ARPose;
 const G=typeof require==='function'?require('./ar-geometry.js'):ARGeometry;
 const clamp=(v,low=0,high=1)=>Math.min(high,Math.max(low,v));
 const empty=()=>({poses:[],wire:null,opacity:0,mask:null,margin:0});

 function observations(data,result,scan,registration){
   const input=scan?(registration?.faces||data.faces).map(d=>({d})):result.geometry||result.pose||[];
   return input.filter(({d})=>d.t&&(d.f!=='?'||d.geometryOnly)&&d.boundary>=.48&&
     (!scan||d.quality[4]>=.60&&d.n>=5&&d.known>=5))
 }
 // The recognition pass may already have solved a simultaneous pair.
 // Reuse its entire geometry even if only one face matched the puzzle.
 // Unmatched panels supply geometry only, never coaching targets.
 function measured(input,registration,data,w,prior,lens){
   if(!input.length)return null;
   const fit=registration?.fit;
   if(fit&&input.every(p=>fit.links.some(l=>l.pose.d===p.d))){
     const links=fit.links.flatMap(({pose,panel})=>{
       const reading=input.find(p=>p.d===pose.d);
       return reading?[{pose:reading,panel}]:[]
     });
     return {...fit,links,planes:fit.links.length}
   }
   const single=registration?.single;
   if(input.length===1&&single?.links[0].pose.d===input[0].d&&
      single.reliable&&single.envelope.length===8){
     return {...single,links:[{pose:input[0],panel:G.front}]}
   }
   return P.solve(input,data,w,prior,lens)
 }
 function visualPose(track,now){
   if(!track.tau)return track.fit.m;
   const age=Math.max(0,now-track.seen);
   const amount=1-Math.exp(-(age+track.lead)/track.tau);
   const m=G.blend(track.start,track.fit.m,amount);
   if(!track.velocity)return m;
   // Interpolate from the last displayed position. Advance by only the
   // unrendered part of the camera delay and at most one sample period.
   const dt=Math.min(age,track.horizon)+amount*clamp(track.seen-track.captured,0,50);
   const delta=dt*m.c[2]/m.f;
   return {...m,c:[m.c[0]+delta*track.velocity[0],m.c[1]+delta*track.velocity[1],m.c[2]]}
 }
 function translation(prev,fit,captured,pitch){
   const dt=captured-prev.captured;
   if(dt<25||dt>145||fit.carried||prev.fit.carried)return {};
   const rate=fit.center.map((x,i)=>(x-prev.fit.center[i])/dt);
   const last=prev.rate;
   if(!last)return {rate};
   const speed=Math.hypot(...rate),before=Math.hypot(...last);
   const agree=(rate[0]*last[0]+rate[1]*last[1])/(speed*before||1);
   // Reject isolated jumps, tiny shifts and reversals. Predict only
   // translation, never rotation, sticker positions or a puzzle move.
   if(agree<.7||speed*dt>.58*pitch||speed>before*2.4||before>speed*2.4)return {rate};
   const horizon=Math.min(90,dt);
   const gain=clamp((speed*80/pitch-.035)/.065)*Math.min(1,.32*pitch/(speed*(horizon+50)));
   return {rate,horizon,velocity:rate.map((v,i)=>gain*(.72*v+.28*last[i]))}
 }
 function solidConfidence(fit,previous,now,linked){
   const multi=(fit.planes||fit.links.length)>1;
   if(multi)return fit.reliable&&!fit.conflict ? 1 : .76;
   if(fit.conflict)return 0;
   const support=fit.support>=2||fit.sideSeams.some(n=>n>=5);
   if(fit.reliable&&support&&fit.envelope.length===8)return 1;
   const recent=linked?previous.confidence*clamp(1-(now-previous.seen)/540):0;
   // One face can constrain the other two by foreshortening. With
   // competing tilt signs, only continue a recently confirmed view.
   if(fit.envelope.length>8)return recent;
   if(fit.reliable&&fit.error<.10){
     const sparse=fit.links[0].pose.d.n<7&&!support;
     return Math.max(sparse ? .43 : .74,recent)
   }
   return Math.max(recent,support&&fit.error<.12 ? .68 : 0)
 }
 // Construct one visible edge graph from the 3D pose. A neighbouring
 // plane does not need a sticker reading to exist. Its projected area
 // determines visibility and fades its outer edges near grazing angles.
 function wire(m,fit,confidence){
   const g=G.geometry(m);
   const z=G.vertices.map(p=>G.transform(m.B,p)[2]);
   const lo=Math.min(...z),span=Math.max(...z)-lo;
   const nodes=g.points.map((point,i)=>({point,depth:(z[i]-lo)/span}));
   const visible=[],edges=[];
   for(const p of g.panels){
     const edge=p.index-1;
     p.reading=fit.links.find(l=>l.panel.edge===edge)?.pose;
     const part=fit.parts.find(l=>l.panel.edge===edge);
     if(part?.corroborated&&fit.reliable&&!fit.conflict&&fit.envelope.length===8&&
        fit.error<.10&&confidence>.85&&p.ratio>.29)p.cells=part.cells;
     const facing=clamp((p.ratio-.015)/.13,0,1);
     const observed=part?.corroborated||fit.borders?.[p.index]>.5||fit.sideSeams?.[edge]>=5;
     p.amount=p.reading?1:confidence*facing*(observed ? .96 : .86);
     if(p.amount>.01)visible.push(p)
   }
   for(const {id,a,b,incident} of g.edges){
     const [u,v]=incident.map(p=>p.amount);
     const alpha=Math.max(u,v||0);
     if(alpha<=.01)continue;
     const faces=incident.filter(p=>p.reading).map(p=>p.reading.d.f);
     edges.push({id,a:nodes[a],b:nodes[b],alpha,ridge:Math.min(u,v||0),faces})
   }
   return {nodes,edges,visible}
 }
 class Track{
   constructor(width){this.width=width;this.clear()}
   clear(){
     this.current=null;this.coasting=false;this.lens=1.36*this.width;this.lastHint=null
   }
   // The field of view belongs to the physical camera, not the hand.
   // Learn in log space only from well-constrained observations with
   // depth. A flat view can use this calibration but cannot rewrite it.
   calibrate(fit){
     if(!fit.reliable||fit.conflict||fit.error>.085||fit.envelope.length>8)return;
     const pair=(fit.planes||fit.links.length)>=2;
     if(!pair&&!(fit.support>=4&&fit.parts.some(p=>p.corroborated)))return;
     const gain=pair ? .38 : .17;
     const step=clamp(Math.log(fit.m.f/this.lens),-.17,.17);
     this.lens*=Math.exp(gain*step)
   }
   // Compact feedback for the next sensor frame. Never feed the display
   // interpolation, predicted sticker colours or synthetic observations back.
   feedback(session,now){
     const h=this.lastHint;
     if(!h||now-h.time>185||h.stage!==session.stage||session.stage==='recover')return {search:true};
     return h
   }
   remember(session,result,data,sighting,captured){
     const scan=session.stage==='scan',fit=sighting.fit,planes=[],samples=[];
     const clear=!result.move&&!result.geometry&&!sighting.moving&&data.motion<.18&&
       (scan||session.stage==='live'&&session.status==='tracking');
     if(clear&&fit?.reliable&&!fit.conflict&&!fit.carried&&fit.error<.105){
       for(const {pose:{d,k,loss},panel} of fit.links){
         if(d.partial||d.propagated||d.inferredCentre||d.displaced||d.n<6||d.quality[4]<.7)continue;
         const t=G.matrix(fit.m,panel);
         planes.push({f:d.f,t,radius:d.radius});
         if(!d.rgb||d.known<7||d.boundary<.65||d.rms>.075)continue;
         // Train only on samples that agree with a registered puzzle or
         // a scan accepted across several frames, including orientation.
         let expected;
         if(scan){
           const read=session.scan.reads?.[d.f];
           if(read&&!read.includes('?')&&[0,1,2,3].some(r=>R.rotate(read,r)===d.colors))expected=d.colors
         }else if(k!=null&&loss<.3&&session.lock?.state){
           const i=9*R.faces.indexOf(d.f);
           expected=R.rotate(session.lock.state.slice(i,i+9),-k)
         }
         if(!expected)continue;
         for(let i=0;i<9;i++)if(d.rgb[i]&&d.quality[i]>.88&&d.hits?.[i]&&expected[i]===d.colors[i])
           samples.push([d.colors[i],...d.rgb[i]])
       }
     }
     // Even if tilt is underconstrained a measured face can be reliable.
     // Use that exact observation to avoid following a shifted runner-up.
     const face=clear&&!scan&&result.pose?.find(p=>p.loss<.35&&p.k!=null&&p.d.t&&
       !p.d.inferredCentre&&!p.d.partial&&!p.d.propagated&&p.d.n>=6&&p.d.known>=6&&p.d.boundary>.66)?.d;
     const measured=face?{f:face.f,t:face.t,colors:face.colors,n:face.n,known:face.known,
       quality:face.quality,rms:face.rms,radius:face.radius,boundary:face.boundary}:null;
     const layer=session.lock?.layer;
     const probe=layer?.ready&&layer.intent===layer.move&&session.shown===layer.move?layer.f:null;
     this.lastHint={stage:session.stage,time:captured,planes,samples,measured,probe,search:!clear||!planes.length}
   }
   process(data,session,now,captured=now){
     const registration=P.register(data.faces,data,this.lens);
     // A partial neighbour may be beside an alternate grid. Wait until
     // the puzzle selects the main face, then fit just that measurement.
     // Never use the filtered display or a previous pose to read colours.
     const readSide=d=>{
       if(!data.fragments?.length||registration.fit)return [];
       const fit=P.solve([{d}],data,this.width,null,this.lens);
       if(!fit)return [];
       registration.single=fit;
       return P.sideReadings(fit,data)
     };
     const result=session.feed(registration.faces,now,data,readSide);
     const sighting=this.observe(data,session,result,now,captured,registration);
     this.remember(session,result,data,sighting,captured);
     return {result,sighting}
   }
   observe(data,session,result,now,captured=now,registration){
     const scan=session.stage==='scan';
     // A stationary grid can locate the body while its sticker evidence
     // is being checked. It cannot orient an arrow or calibrate the lens.
     const outlineOnly=!!result.geometry;
     const moving=data.motion>.58||!outlineOnly&&!scan&&['turning','settling'].includes(session.lock?.phase);
     const active=scan||session.stage==='live'||outlineOnly;
     if(moving||!active||result.move||result.initial)this.current=null;
     if(moving||!active)return {moving,poses:[]};

     const prev=this.current,gap=prev?now-prev.seen:Infinity;
     const prior=gap<430&&prev.fit&&!prev.fit.conflict?prev.fit:null;
     const input=observations(data,result,scan,registration);
     let fit=measured(input,registration,data,this.width,prior,this.lens);
     // Briefly bridge a lost centre using current, unlabelled image
     // evidence. The deadline belongs to the last measured lock. A
     // continuation cannot extend the deadline.
     if(!fit&&prior&&prev.confidence>.4&&now-prev.fixed<320&&
       !input.length&&session.status!=='mismatch'){
       fit=P.follow(prior,data,this.width)
     }
     this.coasting=false;
     if(!fit){
       if(input.length){
         this.current={single:input[0],seen:now,lifetime:195};
         return {poses:input.slice(0,1)}
       }
       if(data.motion>.38||session.status==='mismatch'||gap>430)this.current=null;
       else this.coasting=true;
       return {poses:[]}
     }
     const poses=fit.links.map(l=>l.pose);
     const safe=fit.reliable&&!fit.conflict;
     const start=prior&&G.align(visualPose(prev,now),fit.m);
     const error=start?G.distance(start,fit.m):Infinity;
     // A single bad fit can jump a whole row on a nearly static image.
     // Bridge it for one sample without extending the old lock or using
     // the rejected measurement to calibrate the lens.
     if(!fit.carried&&prev?.strong&&gap<145&&data.motion<.14&&error>.82&&
        !prev.outlier&&fit.links.length===1){
       prev.outlier=true;this.coasting=true;
       return {poses:[]}
     }
     if(!outlineOnly)this.calibrate(fit);
     const linked=error<(gap<230?1.05:.32);
     const strong=safe&&poses.some(({d,loss})=>!d.partial&&!d.propagated&&!d.inferredCentre&&
       d.n>=6&&d.known>=6&&d.boundary>=.55&&d.quality[4]>=.65&&d.score>=20&&(scan||loss<=.75));
     const steady=strong&&linked&&prev.strong&&error<.58;
     const lifetime=fit.carried?Math.min(190,360-(now-prev.fixed)):
       steady&&error<.30?clamp(gap*1.6,245,420):245;
     const confidence=fit.carried?prev.confidence:solidConfidence(fit,prev,now,linked);
     const fixed=fit.carried?prev.fixed:now;
     const pitch=fit.m.f/fit.m.c[2];
     const motion=linked&&safe&&prev.strong&&now-captured<110?translation(prev,fit,captured,pitch):{};
     const travelling=motion.velocity&&Math.hypot(...motion.velocity)*80>.05*pitch;
     const tau=linked?clamp(165/(1+48*error**2),23,travelling?44:160):0;
     // If two tilt signs are plausible, protect their entire union.
     // Neither geometry may supply fresh observations on its own.
     // Rolling to the next face can change the tilt estimate abruptly
     // even with a well-located cube. The background only needs a safe
     // silhouette. Protect both fresh measurements through that handoff.
     const nearby=strong&&prev?.strong&&gap<185&&data.motion<.36&&
       Math.abs(Math.log(pitch/prev.pitch))<.25&&
       Math.hypot(fit.center[0]-prev.fit.center[0],fit.center[1]-prev.fit.center[1])<1.12*pitch;
     const protect=(steady||nearby)&&now-captured<155&&fit.envelope.length>=8;
     // The protection envelope includes the actual measurement and the
     // path between consecutive estimates, independently of the outline.
     const envelope=protect?fit.envelope.concat(prev.fit.envelope):null;
     this.current={fit,start,seen:now,captured,fixed,tau,...motion,lead:travelling?0:Math.min(10,gap*.16),
       confidence,strong,lifetime,envelope,pitch,outlineOnly};
     return {poses,fit,safe,protect,moving}
   }
   sample(now){
     const track=this.current;
     if(!track)return empty();
     const age=Math.max(0,now-track.seen);
     if(age>=track.lifetime)return empty();
     const {fit,single,confidence,pitch}=track;
     const opacity=clamp((track.lifetime-age)/125);
     if(single)return {...empty(),opacity,poses:[{...single,t:single.d.t,shape:single.d.shape,opacity,age}]};
     const m=visualPose(track,now);
     const graph=wire(m,fit,confidence);
     const poses=fit.links.map(({pose,panel})=>{
       const t=G.matrix(m,panel);
       return {...pose,panel,t,shape:G.outline(t),opacity,age}
     });
     const mask=track.envelope&&!this.coasting&&now-track.captured<Math.min(290,track.lifetime-50)
       ?track.envelope.concat(graph.nodes.map(n=>n.point),poses.flatMap(p=>p.d.shape)):null;
     const strength=fit.carried ? .76*clamp((360-now+track.fixed)/200) : 1;
     return {poses,wire:graph,model:fit.conflict?null:m,opacity:opacity*strength,mask,margin:pitch,
       fresh:!track.outlineOnly&&!this.coasting&&!fit.carried&&age<195}
   }
 }
 return {Track}
})();
if(typeof module!=='undefined')module.exports=ARScene;
