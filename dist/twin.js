// Physical orientation in the puzzle's centre-colour frame. Inputs are
// unmirrored observations. Only ARTrack.Session can commit a puzzle move.
const Twin=(()=>{
 const G=typeof require==='function'?require('./ar-geometry.js'):ARGeometry;
 const R=typeof require==='function'?require('./inference.js'):Reconstruct;
 const A=typeof require==='function'?require('./ar-track.js'):ARTrack;
 const P=typeof require==='function'?require('./ar-pose.js'):ARPose;
 const {add,mul,dot,cross,unit,clamp}=G,neg=a=>mul(a,-1);
 const N={R:[1,0,0],U:[0,1,0],F:[0,0,1]};
 N.L=neg(N.R);N.D=neg(N.U);N.B=neg(N.F);
 const deg=Math.PI/180,quarter=Math.PI/2;
 const distance=(a,b)=>Math.acos(clamp((a.reduce((v,r,i)=>v+dot(r,b[i]),0)-1)/2,-1,1));
 // Shortest proper rotation, including a re-lock at exactly 180 degrees.
 function interpolate(a,b,t){
   if(t===0)return a;
   if(t===1)return b;
   const angle=distance(a,b);
   if(angle<1e-6)return b;
   let axis=a.reduce((s,r,i)=>add(s,cross(r,b[i])),[0,0,0]);
   if(Math.hypot(...axis)<1e-6){
     axis=a.map((r,i)=>add(r,b[i])).sort((u,v)=>dot(v,v)-dot(u,u))[0]
   }
   const n=unit(axis),c=Math.cos(angle*t),s=Math.sin(angle*t);
   return a.map(r=>add(add(mul(r,c),mul(cross(n,r),s)),mul(n,(1-c)*dot(n,r))))
 }
 // A fit's local front can change every frame. The raw grid columns
 // and rows correspond to specific physical neighbours after k turns.
 function cameraFrame(model,panel,f,k){
   const around=R.around[f];
   const world=[N[around[(1+k)%4]],N[around[(2+k)%4]],N[f]];
   const basis=[panel.x,panel.y,unit(panel.c)].map(p=>G.transform(model.B,p));
   // Camera +Y down, +Z away. CubeView +Y up, +Z towards the eye.
   return [0,1,2].map(i=>world.reduce((r,n,j)=>add(r,mul(n,basis[j][i]*(i?-1:1))),[0,0,0]))
 }
 function perspective(frame,pitch=0,opposite=true,yaw=0){
   const [x,y,z]=frame,h=(opposite?Math.PI:0)+yaw*deg,a=pitch*deg;
   const side=add(mul(x,Math.cos(h)),mul(z,-Math.sin(h)));
   const forward=add(mul(z,Math.cos(h)),mul(x,Math.sin(h)));
   return [side,add(mul(y,Math.cos(a)),mul(forward,-Math.sin(a))),
     add(mul(forward,Math.cos(a)),mul(y,Math.sin(a)))]
 }
 function mismatch(d,state,k){
   const o=R.faces.indexOf(d.f)*9;
   let loss=0;
   for(let i=0;i<9;i++){
     const j=A.indices[k][i];
     if(d.quality[j]>=.45&&d.colors[j]!=='?'&&state[o+i]!==d.colors[j])loss+=d.quality[j]
   }
   return loss
 }
 // Compare rolls against every measured panel on the same rigid body.
 // A plain face alone leaves four valid rolls, however precise the grid.
 function sideRoll(fit,data,state,face){
   if(!data?.fragments?.length||fit.links[0].panel!==G.front)return null;
   let fixed=null;
   for(const {edge,cells} of P.sideReadings(fit,data)){
     const side=cells.find(c=>c.i===4)?.color;
     const dir=R.around[face].indexOf(side);
     if(dir<0||cells.length<4||!cells.some(c=>c.i<3))continue;
     const map=A.indices[(4-R.around[side].indexOf(face))%4];
     const start=9*R.faces.indexOf(side);
     if(!cells.every(c=>state[start+map[c.i]]===c.color))continue;
     const roll=(dir-edge+4)%4;
     if(fixed!=null&&fixed!==roll)return null;
     fixed=roll
   }
   return fixed
 }
 function hypotheses(fit,poses,state,data){
   const links=fit.links.filter(l=>{
     const {d,loss}=l.pose;
     return poses.some(p=>p.d===d)&&N[d.f]&&!d.inferredCentre&&!d.propagated&&
       d.n>=5&&d.known>=5&&d.quality[4]>=.64&&loss<=.98
   });
   if(!links.length)return [];
   const [base,...others]=links,{d}=base.pose,options=[];
   for(const model of [fit.m,...(fit.tilts||[])]){
     const normals=others.map(l=>G.transform(model.B,unit(l.panel.c)));
     for(let k=0;k<4;k++){
       const frame=cameraFrame(model,base.panel,d.f,k);
       let loss=mismatch(d,state,k),valid=true;
       for(let j=0;j<others.length;j++){
         const l=others[j],v=l.pose.d,F=N[v.f],n=normals[j];
         const projected=frame.map(row=>dot(row,F));
         if(dot(projected,[n[0],-n[1],-n[2]])<.98){valid=false;break}
         const roll=[0,1,2,3].find(i=>distance(cameraFrame(model,l.panel,v.f,i),frame)<.04);
         if(roll==null){valid=false;break}
         loss+=mismatch(v,state,roll)
       }
       if(valid&&loss<=1.15*links.length)options.push({frame,k,face:d.f,pair:links.length>1,loss,
         prior:model===fit.m?0:.12})
     }
   }
   if(options.length>1&&!others.length&&options.some(o=>o.k!==options[0].k)){
     const roll=sideRoll(fit,data,state,d.f);
     if(roll!=null)return options.filter(o=>o.k===roll)
   }
   return options
 }
 class Track{
   constructor(){this.clear()}
   clear(){
     this.last=this.path=this.pending=this.turn=null;this.beam=[];this.seen=-Infinity;
     this.anchor=this.verified=-Infinity;this.reason='search';this.state=null;this.tentative=null;this.stable=false;this.period=0
   }
   // Continue a short rotation only when successive samples agree.
   // The extrapolation saturates instead of spinning through an occlusion.
   camera(now){
     const p=this.path;
     if(!p)return null;
     const age=Math.max(0,now-p.time);
     const target=p.lead?interpolate(p.prev,p.to,1+p.lead*(1-Math.exp(-age/44))):p.to;
     return age>=p.tau*7?target:interpolate(p.from,target,1-Math.exp(-age/p.tau))
   }
   place(best,now,captured){
     const before=this.camera(now),to=best.frame,prev=this.last?.frame;
     const elapsed=now-this.seen;
     const gap=before?distance(before,to):0;
     let lead=0;
     if(prev&&elapsed>18&&elapsed<155&&now-captured<115&&this.path.prev){
       const angle=distance(prev,to),previous=distance(this.path.prev,prev);
       if(angle>.038&&angle<.55&&previous>.035&&previous<.55&&
          distance(this.path.prev,to)>.93*(angle+previous)){
         lead=Math.min(.16/angle,(Math.max(0,now-captured)+24)/elapsed,.85)
       }
     }
     const tau=gap>.96?36:22+63/(1+(gap/.085)**2);
     this.path={from:before||to,to,prev,time:now,tau,lead};
     this.last=best;this.seen=now;
     this.reason='tracking';this.pending=null
   }
   bridge(fit,now,captured){
     // Neutral geometry may carry a recently named body a short way
     // through occlusion. It cannot renew the identity or reveal a cue.
     if(!this.last||!fit||fit.conflict||now-this.verified>380||now-this.seen>220)return false;
     const ref=this.camera(now);
     let nearest,delta=.44;
     for(const f of R.faces)for(let k=0;k<4;k++){
       const frame=cameraFrame(fit.m,G.front,f,k),d=distance(frame,ref);
       if(d<delta){nearest=frame;delta=d}
     }
     if(!nearest)return false;
     this.place({...this.last,frame:nearest},now,captured);this.reason='bridge';return true
   }
   update(scene,engine,result,now,captured=now,data){
     const lock=engine.lock;
     if(!lock||engine.stage==='scan'){this.clear();return}
     const before=this.state;
     this.state=lock.state;
     const move=result.move;
     if(engine.stage!=='live'||this.tentative&&now-this.tentative.time>300)this.tentative=null;
     if(before&&before!==lock.state){
       const current=this.tentative;
       this.turn=null;this.tentative=null;this.reason='checking';this.stable=false;this.period=0;
       if(move&&N[move[0]]&&this.path){
         const start=current?.m===move?current.a:0;
         const end=move[1]==='2'?(start>0?Math.PI:-Math.PI):move[1]==="'"?quarter:-quarter;
         this.turn={m:move,start,end,before,time:now,duration:clamp(Math.abs(end-start)*87,55,205)}
       }
       if(!move||!N[move[0]]){this.beam=[];this.anchor=-Infinity;this.pending=null}
     }
     const layer=lock.layer;
     // A guided, measured sweep is a reversible display hypothesis.
     // Never advance history here, even if the visual angle reaches 90°.
     if(!move&&engine.stage==='live'&&engine.assist&&layer?.active&&layer.intent&&layer.intent===engine.shown&&
        layer.f===engine.shown?.[0]&&!layer.veto&&now-layer.last.time<180&&this.path&&
        (layer.intent[1]==='2'||Math.sign(layer.angle)===(layer.intent[1]==="'"?-1:1))){
       this.tentative={m:layer.intent,a:-clamp(layer.angle,-Math.PI,Math.PI),time:now};
       this.reason='turning';return
     }
     const sample=scene.current;
     let fit=sample?.seen===now&&!scene.coasting?sample.fit:null;
     // A slow device can spend most of a frame budget on recognition.
     // Later observations may only renew an already stationary body.
     const late=now-captured>300;
     const live=engine.stage==='live'&&lock.phase==='rest'&&
       (!late||now-captured<510&&data?.motion<.12&&this.last&&now-this.seen<920);
     // A verified, fast-moving face may have missed the wireframe's
     // stricter motion cutoff. Its homography still gives a local basis.
     if(live&&result.pose?.length&&!fit){
       const p=result.pose.find(({d,loss})=>d.t&&!d.inferredCentre&&!d.partial&&!d.propagated&&d.known>=6&&d.n>=5&&d.boundary>=.5&&loss<.55);
       // A well-read asymmetric face can re-establish the body during
       // a fast regrip, even without a previous pose. The normal scene
       // deliberately drops the wireframe in high motion. Keep arrows
       // off until motion settles, even on a successful registration.
       if(p&&data&&p.k!=null&&p.d.n>=7&&p.d.known>=7&&p.loss<.36&&p.d.boundary>.54){
         const direct=P.solve([p],data,scene.width,null,scene.lens);
         if(direct?.reliable)fit={...direct,moving:true}
       }
       if(p&&!fit&&this.last&&now-this.seen<420){
         const [m,...tilts]=P.seeds(p.d,scene.width,scene.lens);
         if(m.B.every(v=>Math.hypot(...v)>.99))fit={m,tilts,links:[{panel:G.front,pose:p}],weak:true}
       }
     }
     if(!live||!result.pose?.length||!fit||fit.conflict||fit.carried||fit.error>.135){
       if(!this.tentative&&engine.stage==='live'&&now-captured<195&&this.bridge(fit,now,captured))return;
       if(now-this.seen>330)this.reason='hold';
       return
     }
     const options=hypotheses(fit,result.pose,lock.state,data);
     if(!options.length){
       if(!this.bridge(fit,now,captured)&&now-this.seen>320)this.reason='hold';
       return
     }
     const weak=fit.weak||fit.links.every(l=>l.pose.d.partial);
     const recent=this.last&&now-this.seen<(this.stable?800:520)&&now-this.anchor<2400;
     const prediction=recent&&this.camera(now);
     const previous=this.beam;
     for(const h of options){
       const continuity=recent?Math.min(1.6,distance(h.frame,prediction))*1.1:0;
       const prior=recent&&previous.length?Math.min(...previous.map(p=>
         .48*p.cost+.48*Math.min(1.45,distance(h.frame,p.frame)))):0;
       h.cost=h.loss*2.1+h.prior+continuity+prior
     }
     options.sort((a,b)=>a.cost-b.cost);
     const best=options[0],cost=best.cost;
     this.beam=options.slice(0,8);
     for(const h of this.beam)h.cost-=cost;
     const ambiguous=options.some(h=>h.k!==best.k&&h.loss<=best.loss+.30);
     const change=prediction?distance(prediction,best.frame):0;
     if(late&&(!recent||change>.095||weak))return;
     if(ambiguous&&(!recent||change>.69||options.some(h=>h.k!==best.k&&h.cost<.53))){
       this.reason='roll';return
     }
     if(!best.pair&&best.loss>1&&!recent){this.reason='roll';return}
     // Partial grids can move a registered body. Never let one choose a new
     // orientation after a gap or become the source of a coaching cue.
     if(weak&&(!recent||now-this.verified>430||change>.67))return;
     // Ask for a second reading before a large correction. A tilted
     // square can otherwise flip its near edge on a single noisy frame.
     const jump=this.last&&distance(this.last.frame,best.frame)>.68;
     const face=fit.links[0].pose.d;
     const decisive=!weak&&!ambiguous&&best.loss<.32&&(best.pair||
       fit.reliable&&face.known>=7&&face.n>=7&&face.quality[4]>.8&&
       !options.some(o=>o!==best&&distance(o.frame,best.frame)>.35&&o.loss<.65));
     if(jump&&!decisive&&(!this.pending||now-this.pending.time>320||
       distance(this.pending.frame,best.frame)>.42)){
       this.pending={frame:best.frame,time:now};this.reason='checking';return
     }
     if(weak){
       this.place(best,now,captured);this.reason='bridge';return
     }
     const interval=now-this.verified;
     this.stable=!!(this.last&&interval<900&&distance(this.last.frame,best.frame)<.055&&
       (data?.motion??0)<.15&&!move&&before===lock.state);
     this.period=this.stable?Math.max(Math.min(600,interval),.86*this.period):0;
     if(!ambiguous||recent&&now-this.seen<(this.stable?760:220)&&change<.31)this.anchor=now;
     this.verified=now;
     this.tentative=null;
     this.place(best,now,captured);
     if(fit.moving)this.reason='bridge'
   }
   sample(now,config={}){
     const camera=this.camera(now);
     if(!camera)return null;
     let spin=null,state=this.state;
     const turn=this.turn,time=turn&&now-turn.time;
     if(!config.reduced&&turn&&time<turn.duration){
       const t=clamp(time/turn.duration,0,1);
       spin={m:turn.m,a:turn.start+(turn.end-turn.start)*t*t*(3-2*t)};
       state=turn.before
     }else if(!config.reduced&&this.tentative&&now-this.tentative.time<300)spin=this.tentative;
     const age=Math.max(0,now-this.seen);
     const grace=this.stable&&this.reason==='tracking'?clamp(1.35*this.period-245,0,205):0;
     // During a large regrip the settled estimate can be correct while
     // the displayed cube still points another way. Wait for it to catch up.
     const aligning=distance(camera,this.last.frame)>.22;
     return {camera,frame:perspective(camera,config.pitch,config.opposite,config.yaw),age,state,spin,aligning,
       fresh:!aligning&&age<295+grace&&this.reason==='tracking',
       held:!spin&&(age>530+grace||this.reason==='roll'||now-this.verified>650+grace)}
   }
 }
 // Decide whether the camera can see changes, independently of which
 // side is easiest for the person to see.
 function visibility(engine,move){
   const lock=engine.lock,after=lock?.choices.find(c=>c.m===move)?.s;
   if(!after)return null;
   const visible=new Set(),changed=new Set();
   for(const {d,k} of engine.pose){
     if(d.inferredCentre||d.partial||d.propagated||d.quality[4]<.65)continue;
     visible.add(d.f);
     const offset=R.faces.indexOf(d.f)*9;
     if(k==null)continue;
     for(let j=0;j<9;j++)if(d.quality[A.indices[k][j]]>.5&&lock.state[offset+j]!==after[offset+j])changed.add(offset+j)
   }
   if(!visible.size||changed.size>=2)return null;
   const sides=R.around[move[0]];
   if(!sides)return null;
   let best='',count=0;
   for(const f of sides){
     const start=R.faces.indexOf(f)*9;
     let n=0;
     for(let j=start;j<start+9;j++)if(lock.state[j]!==after[j])n++;
     if(n>count&&!visible.has(f)){best=f;count=n}
   }
   return best||null
 }
 return {Track,cameraFrame,perspective,distance,interpolate,visibility,hypotheses}
})();
if(typeof module!=='undefined')module.exports=Twin;
