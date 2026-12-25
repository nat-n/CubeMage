// Camera and Twin share one stream, sensor, puzzle and coach. Neither
// camera mirroring nor framing ever enters the virtual projection.
function arChoice(){
 const twin=prefs.arView==='twin';
 const card=(id,name,glyph,text,selected)=>button(icon(glyph)+'<span><b>'+name+'</b><small>'+text+'</small></span>'+icon('Check'),
   'archoose:'+id,'ar-choice','aria-pressed="'+selected+'"');
 return '<div class="ar-choices" role="group" aria-label="Choose a live view">'+
   card('camera','Camera','Camera','Follow arrows on the live video.',!twin)+
   card('twin','Twin','Box','See a 3D copy from your side of the cube.',twin)+'</div>'
}
function arChoiceHelp(){
 return prefs.arView==='twin'?
   'Twin uses the camera direction to match your view. After scanning, use Angle to fine-tune it.':
   'Push the highlighted row or column along the straight arrow. A curved arrow turns its face. Pause briefly after each turn.'
}
function twinAngles(opposite){
 return {opposite,pitch:opposite?24:0,yaw:0}
}
function twinOptions(a){
 const id=a.twinDevice||'default';
 return prefs.twinAngles?.[id]??twinAngles(a.twinFacing!=='environment')
}
function adjustTwin(a,reset=false){
 const panel=$('#twin-adjust'),pitch=$('#twin-pitch'),yaw=$('#twin-yaw'),side=$('#twin-side');
 if(!reset)panel.hidden=!panel.hidden;
 $('#twin-angle').setAttribute('aria-expanded',String(!panel.hidden));
 if(panel.hidden)return;
 function show(options){
   side.value=options.opposite?'opposite':'same';
   pitch.value=options.pitch;yaw.value=options.yaw
 }
 const current=twinOptions(a);
 show(reset?twinAngles(current.opposite):current);
 function update(save){
   for(const slider of [pitch,yaw])$('output[for="'+slider.id+'"]').textContent=slider.value+'°';
   if(!save)return;
   const id=a.twinDevice||'default';
   prefs.twinAngles={...prefs.twinAngles,[id]:{pitch:+pitch.value,yaw:+yaw.value,opposite:side.value==='opposite'}};
   a.frozen=false;a.still=null
 }
 const store=()=>{
   metrics.send('Twin Adjusted',{},a);
   storeLocal('prefs',prefs)
 };
 pitch.oninput=yaw.oninput=()=>update(true);
 pitch.onchange=yaw.onchange=store;
 side.onchange=()=>{show(twinAngles(side.value==='opposite'));update(true);store()};
 update(reset);if(reset)store()
}
function liveViewUI(a){
 const live=!!a&&a.engine.stage!=='scan',twin=live&&a.twin;
 const lens=$('#lens');
 $('#ar-views').hidden=!live;
 for(const b of $$('#ar-views button'))b.setAttribute('aria-pressed',String(b.dataset.act===(twin?'arview:twin':'arview:camera')));
 $('#twin-angle').hidden=!twin;
 if(!twin){
   $('#twin-adjust').hidden=true;$('#twin-angle').setAttribute('aria-expanded','false');
   lens.removeAttribute('data-peek');lens.removeAttribute('data-edge')
 }
 lens.toggleAttribute('data-live',live);
 lens.toggleAttribute('data-twin',twin);
 $('#camera-picture').setAttribute('aria-label',twin?'Live 3D twin from your viewpoint':'Live camera with cube tracking');
 if(a){a.frozen=false;a.still=null;a.twinInfo=null;a.showSince=a.finderUntil=null;a.orientation=a.arrow=null}
}
// Draw the same coloured model used in 3D, with a read-only view and
// a projected strip when the turning face is too oblique to read.
function twinPainter(canvas){
 const painter=new CubeView(canvas,()=>painter.snapshot.state,()=>({letters:painter.letters}),true);
 return painter
}
function twinStrip(painter,m,previous){
 const axis=normal[m[0]],eye=painter.frame[2];
 const side=[...FACES].filter(f=>!dot(normal[f],axis)).sort((a,b)=>
   dot(normal[b],eye)+(previous===b?.085:0)-dot(normal[a],eye)-(previous===a?.085:0))[0];
 const face=normal[side];
 if(dot(face,eye)<.23)return null;
 const tangent=mul(cross(axis,face),m[1]==="'"?1:-1);
 const layer=sliceTurns[m[0]]?0:1;
 const point=(u,v)=>painter.project(add(mul(face,1.53),add(mul(axis,layer+v),mul(tangent,u))));
 const tail=point(-1.12,0),tip=point(1.12,0),length=Math.hypot(tip[0]-tail[0],tip[1]-tail[1]);
 const band=[point(-1.43,-.46),point(1.43,-.46),point(1.43,.46),point(-1.43,.46)];
 return {face:side,band,tail,tip,length,width:painter.scale*.86,double:m[1]==='2'}
}
// Leave room for the largest finder, even when it's closed. Fit the
// projected bounding sphere under the inside corners of the two controls.
// This way a change of status or cube orientation never moves the camera.
function twinLayout(w,h,tipBelow=false,aspect=1){
 const bottom=h-(tipBelow?8:Math.min(52,h*.2));
 const compact=w<=610;
 const image=compact?Math.min(74,Math.max(52,w*.145)):Math.min(172,Math.max(138,w*.18))-10;
 const finderBottom=(compact?28:58)+image/aspect;
 const dockWidth=w>735?286:238;
 let r=Math.min(w*.49,(bottom-8)/2,158*2.65),y=Math.min(h*.486,bottom-r);
 function avoid(width,height){
   const x=Math.max(0,w/2-width);
   if(x>=r)return;
   // At the limit the sphere touches the bottom and the corner.
   const space=Math.max(1,bottom-height);
   r=Math.min(r,(space+x*x/space)/2);
   y=Math.min(bottom-r,Math.max(y,height+Math.sqrt(Math.max(0,r*r-x*x))))
 }
 avoid(dockWidth,62);
 avoid(compact?image+164:image+30,finderBottom);
 return {scale:r/2.65,y}
}
function drawTwin(painter,snapshot,w,h,dpr,letters,marks,m,previous,layout){
 const c=painter.ctx;
 painter.snapshot=snapshot;painter.frame=snapshot.frame;painter.spin=snapshot.spin;
 painter.w=w;painter.h=h;painter.centerY=layout?.y;
 painter.scale=layout?.scale??Math.min(w/5.44,h/5.84,158);
 painter.letters=letters;painter.marks=marks;
 c.save();c.setTransform(dpr,0,0,dpr,0,0);
 c.clearRect(0,0,w,h);
 painter.draw();
 let cue=null;
 if(m&&!snapshot.spin){
   const facing=dot(normal[m[0]],painter.frame[2]);
   if(facing>.52&&!sliceTurns[m[0]]){painter.guide(m);cue={kind:'face'}}
   else{
     const strip=twinStrip(painter,m,previous);
     if(strip){
       ARRender.drawStrip(c,dpr,strip);
       cue={...strip,kind:'strip',direction:ARRender.pushDirection(strip,false)}
     }
   }
 }
 c.restore();return cue
}
function twinBoundary(a,now){
 const zone=a.visual.backdrop.zone;
 if(!zone||now-zone.seen>370)return '';
 const w=a.visual.w,half=a.landscape?w/a.ratioVideo/2:w/2;
 const {x,y,radius:r}=zone;
 const gaps=[x,w-x,y-w/2+half,w/2+half-y];
 const i=gaps.indexOf(Math.min(...gaps));
 if(gaps[i]>r*(a.edge?1.17:1.04))return '';
 // The person faces the sensor, so its left edge is on their right.
 return (twinOptions(a).opposite?['right','left','top','bottom']:['left','right','top','bottom'])[i]
}
function paintTwin(a,now,dpr){
 const c=a.out,canvas=c.canvas,e=a.engine,lens=$('#lens'),track=a.physical;
 const w=canvas.width/dpr,h=canvas.height/dpr;
 const paused=a.paused||a.manual||a.ended;
 const model=track.sample(paused?a.stoppedAt??now:now,{...twinOptions(a),reduced:a.reduced});
 const good=model?.fresh&&e.stage==='live'&&e.lock.phase==='rest'&&!paused&&!model.spin;
 const m=good&&!goalMet&&level()>=3&&lessonNow&&prefs.guide?hint.seq[hint.pos]:null;
 const edge=paused?'':twinBoundary(a,now);
 if(a.edge!==edge||lens.dataset.edge!==edge){
   a.edge=edge;lens.dataset.edge=edge
 }
 const hidden=m&&Twin.visibility(e,m);
 const held=model?.held||e.stage!=='live';
 // Brief uncertainty should remove the arrow straight away but should
 // not flash the camera at the user between good observations.
 if(!paused&&(held||edge||hidden))a.showSince??=now;
 else a.showSince=null;
 // Keep the finder open through rapid status changes. A new camera,
 // pause or view switch must never inherit a previous preview.
 if(!model||paused)a.finderUntil=null;
 else if(a.showSince!=null&&(now-a.showSince>240||a.finderUntil>now))a.finderUntil=now+460;
 const peek=!model?'find':a.finderUntil>now?'preview':'';
 if(lens.dataset.peek!==peek)lens.dataset.peek=peek;
 const info=a.twinInfo={model,held,edge,hidden,m,reason:track.reason};
 c.resetTransform();
 if(!model){c.clearRect(0,0,canvas.width,canvas.height);a.still=null;return}
 const painter=a.painter??=twinPainter(canvas);
 // No per-frame gradient and path construction when the display has
 // settled. Recognition still runs at its normal camera cadence.
 const marks=good&&level()>=1?view.marks:null;
 const key=[canvas.width,canvas.height,dpr,a.tipBelow,a.aspect,a.landscape,model.state,m,model.spin?.a,prefs.letters,
   ...model.frame.flat().map(x=>Math.round(x*1600))].join('/');
 const burst=a.celebration!=null&&now-a.celebration<1900;
 if(!burst&&a.still===key&&painter.marks===marks)info.cue=a.lastCue;
 else{
   info.cue=drawTwin(painter,model,w,h,dpr,prefs.letters,marks,m,a.lastCue?.face,
     twinLayout(w,h,a.tipBelow,a.landscape?a.aspect:1));
   a.still=burst?null:key;a.lastCue=info.cue;
   const foot=Math.max(...painter.hit.flatMap(tile=>tile.quad.map(q=>q[1])));
   if(Number.isFinite(foot))lens.style.setProperty('--twin-foot',Math.min(h*.92,foot+14).toFixed(0)+'px')
 }
 // Only a live cue on a measured target may favour a guided sweep.
 // Hidden layers still require independent sticker observations.
 if(m&&info.cue&&!hidden&&!edge&&e.pose.some(p=>p.d.f===m[0]&&!p.d.inferredCentre&&p.k!=null)){
   a.arrow={turn:m,state:e.lock.state,epoch:a.epoch,time:now}
 }
 if(burst)ARRender.celebrate(c,a.celebration,now,dpr)
}
function twinTip(a){
 const {model,m,cue,edge,hidden,held,reason}=a.twinInfo;
 if(edge)return 'Move the cube '+({left:'right',right:'left',top:'down',bottom:'up'})[edge];
 if(!model||held){
   if(reason==='roll'||!model&&a.found?.length)return 'Tilt slightly to show another centre';
   return a.found?.length?'Hold one face steady':'Bring the cube into view'
 }
 if(!m)return '';
 if(hidden)return 'Tilt to show the '+COLORS[hidden]+' side before turning';
 const label=pretty(m)+' · '+(COLORS[m[0]]?CAP(COLORS[m[0]]):'Middle');
 const amount=hint.halfAt!=null?'90° more':m[1]==='2'?'180°':'90°';
 if(cue?.kind==='strip')return label+' · Push '+cue.direction+' · '+amount;
 if(!cue)return label+' · Tilt to see the turning layer';
 return label+' · '+(m[1]==='2'?amount:m[1]?"Counterclockwise":"Clockwise")
}
