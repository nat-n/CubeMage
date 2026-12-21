// Canvas-only presentation. All inputs are read-only snapshots in sensor
// space. Thickness is in CSS pixels, independent of lens zoom and DPR.
const ARRender=(()=>{
 const V=typeof require==='function'?require('./vision.js'):CubeSight;
 const R=typeof require==='function'?require('./inference.js'):Reconstruct;
 const G=typeof require==='function'?require('./ar-geometry.js'):ARGeometry;
 // A single aperture controls both blur and camera alpha. The video
 // remains a live image throughout. Only the small geometric masks are
 // cached. No camera pixels are read back to build them.
 const smoothstep=t=>t*t*(3-2*t);
 function segments(points){
   const edges=[];
   let area=0;
   for(let i=0;i<points.length;i++){
     const [x,y]=points[i],[u,v]=points[(i+1)%points.length];
     const dx=u-x,dy=v-y,len=dx*dx+dy*dy;
     area+=x*v-y*u;
     if(len>1e-6)edges.push({x,y,dx,dy,inv:1/len})
   }
   if(area<0)for(const e of edges){
     e.x+=e.dx;e.y+=e.dy;e.dx=-e.dx;e.dy=-e.dy
   }
   return edges
 }
 // Euclidean distance to the outside of a convex projection. Round
 // offsets at the corners leave as much clear space there as on a side.
 function outside(edges,x,y){
   let best=Infinity;
   for(let i=0;i<edges.length;i++){
     const e=edges[i],a=x-e.x,b=y-e.y;
     if(e.dx*b>=e.dy*a)continue;
     const t=Math.max(0,Math.min(1,(a*e.dx+b*e.dy)*e.inv));
     const dx=a-t*e.dx,dy=b-t*e.dy;
     best=Math.min(best,dx*dx+dy*dy)
   }
   return best===Infinity?0:Math.sqrt(best)
 }
 class Background{
   constructor(){
     const surface=()=>document.createElement('canvas').getContext('2d');
     this.small=surface();this.layer=surface();
     this.alpha=surface();this.blur=surface()
   }
   resize(x,y){
     const w=x*2,h=y*2;
     this.small.canvas.width=x;this.small.canvas.height=y;
     for(const ctx of [this.layer,this.alpha,this.blur]){
       ctx.canvas.width=w;ctx.canvas.height=h
     }
     this.visibility=this.alpha.createImageData(w,h);
     this.softness=this.blur.createImageData(w,h);
     this.distance=new Float32Array(w*h);
     this.small.imageSmoothingQuality='medium';
     this.previous=null
   }
   shape(width,height,frame,points,cx,cy,r,focus,now){
     const key=[width,height,...frame,cx,cy,r,...points.flat()];
     // Subpixel settling below the mask resolution can reuse the last
     // geometry. The underlying live picture is always composited anew.
     const dt=now-this.time;
     this.time=now;
     const still=focus===this.focus&&this.previous?.length===key.length&&
       key.every((v,i)=>Math.abs(v-this.previous[i])<.25);
     if(still&&!this.settling)return;
     if(!still)this.changed=now;
     // Smooth the opening in display space after pan and zoom. A sustained
     // movement can sweep the full frame, so let a travelling spot catch up
     // faster. The search transition already has its own easing.
     const stable=this.previous&&focus>.92&&this.focus>.92&&dt>=0&&dt<250;
     const travel=stable?Math.hypot(cx-this.cx,cy-this.cy)/r:0;
     this.cx=cx;this.cy=cy;
     // Finish settling promptly when the input actually stops changing.
     const tau=now-this.changed>270?85:235;
     const memory=stable?Math.exp(-dt/tau-5*travel):0;
     this.settling=false;
     this.previous=key;this.focus=focus;
     const {width:w,height:h,data:alpha}=this.visibility,blur=this.softness.data;
     const sx=width/w,sy=height/h;
     const [l,t,right,bottom]=frame;
     const mx=(l+right)/2,my=(t+bottom)/2,rx=mx-l,ry=my-t;
     const side=2*Math.min(rx,ry);
     const feather=.18*side,round=.30*side*(1-focus);
     const edges=segments(points);
     // Without a measured outline, keep the wider circular fallback
     // until the corners can be protected individually.
     const span=edges.length?Math.max(62,.94*r):Math.max(54,1.13*r);
     const reach=focus/span;
     const limit=focus>0?15+(1/reach+(1-focus)*side/2)/focus:Infinity;
     const left=Math.min(...points.map(p=>p[0]),cx-r)-limit;
     const rightmost=Math.max(...points.map(p=>p[0]),cx+r)+limit;
     for(let j=0,i=3;j<h;j++){
       const y=(j+.5)*sy;
       const dy=Math.abs(y-my)-ry+round;
       for(let k=0;k<w;k++,i+=4){
         const x=(k+.5)*sx,dx=Math.abs(x-mx)-rx+round;
         if(x<left||x>rightmost){alpha[i]=0;blur[i]=255;this.distance[i>>2]=Infinity;continue}
         // Distance left in the real video. The boundary constrains
         // a single gradient, so no fixed stripe crosses the spotlight.
         const room=round-(dx>0&&dy>0?Math.sqrt(dx*dx+dy*dy):Math.max(dx,dy));
         let d=feather-room;
         if(focus>0||edges.length){
           const u=x-cx,v=y-cy;
           const radial=Math.sqrt(u*u+v*v);
           const gap=edges.length?outside(edges,x,y):radial-r;
           // Protect the current projection immediately, including a new
           // corner, but don't let each change in tilt reshape the halo.
           const pad=Math.min(15,.55*Math.max(0,gap+room)),clear=gap-pad;
           let start=clear;
           if(focus>0){
             if(clear<=0)this.distance[i>>2]=0;
             else{
               // Filter the falloff in units of feather width so small
               // changes in zoom don't stretch the whole mask at once.
               const rounded=edges.length ? .12*gap+.88*(radial-.80*r)-pad : clear;
               const cap=clear*(1.1+Math.min(1,clear/18));
               const target=Math.min(cap,1.75*clear,Math.max(.36*clear,rounded));
               const prev=this.distance[i>>2]*span;
               const eased=memory&&Number.isFinite(prev)?target+(prev-target)*memory:target;
               // Clear incoming corners immediately. Remember the actual
               // opening so a retreating corner fades back gradually.
               start=Math.min(cap,eased);
               this.distance[i>>2]=start/span;
               if(Math.abs(start-target)>.18&&start*reach<1&&room>0)this.settling=true
             }
           }
           d=Math.min(start,d+(start-d)*focus)
         }
         if(d<=0&&x>=l&&x<=right&&y>=t&&y<=bottom){alpha[i]=255;blur[i]=0;continue}
         if(room<=0||d<=0){alpha[i]=0;blur[i]=255;continue}
         // Smoothly shorten the falloff towards a nearby boundary.
         // At zero focus this is just the rounded frame's own distance.
         const q=d/(d+room),p=d*reach;
         const fade=Math.min(1,Math.sqrt(Math.sqrt(q*q*q*q+p*p*p*p)));
         const a=1-fade;
         alpha[i]=255*a*a*a*(1+3*fade);
         blur[i]=255*smoothstep(Math.min(1,2.45*fade))
       }
     }
     this.alpha.putImageData(this.visibility,0,0);
     this.blur.putImageData(this.softness,0,0)
   }
   draw(ctx,hull,focus,margin,dpr,spot,bounds,now){
     const {width:w,height:h}=ctx.canvas,width=w/dpr,height=h/dpr;
     const t=ctx.getTransform(),scale=t.a/dpr,tx=t.e/dpr,ty=t.f/dpr;
     const map=([x,y])=>[x*scale+tx,y*scale+ty];
     const frame=bounds?[Math.max(0,bounds[0]*scale+tx),Math.max(0,bounds[1]*scale+ty),
       Math.min(width,bounds[2]*scale+tx),Math.min(height,bounds[3]*scale+ty)]:[0,0,width,height];
     if(!spot&&focus>0&&hull.length>=3){
       const mid=k=>(Math.min(...hull.map(p=>p[k]))+Math.max(...hull.map(p=>p[k])))/2;
       const x=mid(0),y=mid(1);
       spot={x,y,radius:Math.max(...hull.map(([a,b])=>Math.hypot(a-x,b-y)))}
     }
     if(!(spot?.radius>0&&Number.isFinite(spot.radius)))focus=0;
     // Carry the last contour across a missed observation, in sensor
     // space. Releasing the spotlight must never replace it with a disk.
     if(!focus)this.contour=null;
     else if(hull.length>=3)this.contour=hull.map(([x,y])=>[(x-spot.x)/spot.radius,(y-spot.y)/spot.radius]);
     else if(this.contour)hull=this.contour.map(([x,y])=>[spot.x+x*spot.radius,spot.y+y*spot.radius]);
     const a=this.small,b=this.layer;
     const x=Math.ceil(width/14),y=Math.ceil(height/14);
     if(a.canvas.width!==x||a.canvas.height!==y||!this.visibility)this.resize(x,y);
     this.shape(width,height,frame,hull.map(map),focus?spot.x*scale+tx:0,
       focus?spot.y*scale+ty:0,focus?spot.radius*scale:0,focus,now);
     // Downsample BEFORE annotations. Copy replaces all pixels, even
     // where panning or zooming out left transparent parts of the frame.
     a.globalCompositeOperation='copy';
     a.drawImage(ctx.canvas,0,0,x,y);
     b.clearRect(0,0,2*x,2*y);
     b.save();
     let total=0;
     for(const dy of [0,-2,2])for(const dx of [0,-2,2]){
       const weight=(dx?1:2)*(dy?1:2);
       total+=weight;
       b.globalAlpha=weight/total;
       b.drawImage(a.canvas,dx,dy,2*x,2*y)
     }
     b.globalAlpha=1;
     b.globalCompositeOperation='destination-in';
     b.drawImage(this.blur.canvas,0,0);
     b.restore();
     ctx.save();ctx.resetTransform();
     ctx.globalAlpha=1;
     ctx.drawImage(b.canvas,0,0,w,h);
     ctx.globalCompositeOperation='destination-in';
     ctx.drawImage(this.alpha.canvas,0,0,w,h);
     ctx.restore()
   }
 }
 function line(ctx,points,shade,width,close=false){
   ctx.beginPath();
   for(const p of points)ctx.lineTo(...p);
   if(close)ctx.closePath();
   ctx.strokeStyle=shade;ctx.lineWidth=width;ctx.stroke()
 }
 // Render the edges of the solid, not the perimeters of its faces.
 // Both ends of an edge inherit the depth of their shared vertices.
 function outline(ctx,display,dpr,scan,turn){
   if(!display.opacity)return;
   const unit=dpr/ctx.getTransform().a;
   ctx.save();
   ctx.lineCap='round';ctx.lineJoin='round';
   ctx.globalAlpha=display.opacity;
   const wire=display.wire;
   if(!wire){
     const single=display.poses[0];
     if(single)line(ctx,single.shape,'rgba(255,255,255,.48)',unit,true);
     ctx.restore();return
   }
   // One neutral, low-contrast under-stroke across the entire graph.
   // No double seams, blue shadows, coloured veils or filled polygons.
   ctx.beginPath();
   for(const {a,b,alpha} of wire.edges){
     if(alpha<.28)continue;
     ctx.moveTo(...a.point);ctx.lineTo(...b.point)
   }
   ctx.strokeStyle='rgba(0,0,0,.16)';ctx.lineWidth=2.45*unit;ctx.stroke();
   for(const {a,b,alpha,ridge,faces} of wire.edges){
     const guided=turn&&faces.includes(turn[0]);
     const color=!scan||!faces.length?'255,255,255':
       faces.every(f=>scan.has(f))?'142,255,217':'255,231,166';
     const gradient=ctx.createLinearGradient(...a.point,...b.point);
     for(const [i,node] of [a,b].entries()){
       const strength=alpha*(.74-.38*node.depth+(guided ? .095 : 0)-.048*ridge);
       gradient.addColorStop(i,'rgba('+color+','+strength+')')
     }
     const width=1.24+.18*(1-(a.depth+b.depth)*.5)+.13*ridge+(guided ? .18 : 0);
     line(ctx,[a.point,b.point],gradient,width*unit)
   }
   ctx.restore()
 }
 function instructions(ctx,pose,guide,unit){
   const {t,d,opacity}=pose,s=d.radius;
   const project=(x,y)=>V.proj(t,x,y);
   ctx.globalAlpha=opacity;
   for(const {index,goal,piece} of guide.marks){
     const x=index%3-1,y=(index/3|0)-1;
     drawPins(ctx,project(x,y),Math.max(4*unit,s*(piece&&goal ? .09 : .12)),piece,goal)
   }
   if(!guide.turn)return;
   const dir=guide.turn[1]==="'"?-1:1,span=guide.turn[1]==='2'?Math.PI:Math.PI*.64;
   // Keep the arc at the top of the projected face even when the grid
   // detector changes which of the four corners it calls top left.
   const up=Math.atan2(-t[0],t[1]);
   const points=Array.from({length:37},(_,i)=>{
     const angle=up+dir*span*(i/36-.5);
     return project(Math.cos(angle)*1.18,Math.sin(angle)*1.18)
   });
   const end=points.at(-1),ref=points.at(-4),theta=Math.atan2(end[1]-ref[1],end[0]-ref[0]);
   const arrow=[-.68,.68].map(k=>[end[0]-Math.cos(theta+k)*s*.35,end[1]-Math.sin(theta+k)*s*.35]);
   for(const [color,width] of [['rgba(0,0,0,.55)',.214],['#fff',.162],['#6535fc',.088]]){
     line(ctx,points,color,s*width);line(ctx,[arrow[0],end,arrow[1]],color,s*width)
   }
 }
 // The selected layer intersects each neighbouring plane in one strip.
 // Resolve its physical normal before choosing the most legible plane.
 // Keep all geometry in unmirrored sensor space, including arrowheads.
 function layerCue(poses,move,display,previous,scale=1,lock){
   const target=move[0],model=display.model;
   if(!display.fresh||!model||!R.around[target])return null;
   const last=previous?.target===target?previous:null;
   const usable=poses.filter(({d,t,panel,opacity,loss})=>panel&&t&&R.around[d.f]&&
     !d.inferredCentre&&!d.partial&&!d.propagated&&d.n>=6&&d.known>=6&&
     d.quality[4]>=.7&&opacity>=.72&&loss<=.65&&G.area(t)>0);
   let normal,front=0;
   for(const {d,k,panel,t} of usable){
     const side=R.around[d.f].indexOf(target);
     let axis;
     if(side<0){
       axis=G.mul(panel.c,(d.f===target?2:-2)/3);
       if(d.f===target)front=G.area(t)
     }else{
       if(k==null)continue;
       const [u,v]=G.sides[(side-k+4)%4];
       axis=G.add(G.mul(panel.x,u),G.mul(panel.y,v))
     }
     if(normal&&G.dot(normal,axis)<.99)return null;
     normal=axis
   }
   if(!normal)return null;
   const after=lock?.choices?.find(c=>c.m===move)?.s;
   let best=null,totalChanges=0;
   function consider(panel,t,face,cells){
     // A visible patch must be on an adjoining plane, with support
     // on the moving strip itself for a partially observed side.
     if(Math.abs(G.dot(normal,panel.c))>.01)return;
     const nx=Math.round(G.dot(normal,panel.x)),ny=Math.round(G.dot(normal,panel.y));
     if(cells&&cells.filter(i=>G.cells[i][0]*nx+G.cells[i][1]*ny===1).length<2)return;
     const sign=move[1]==="'"?-1:1;
     // On the front face U moves the top row left, R moves the right
     // column up. This tangent holds under any proper camera rotation.
     const point=(u,v)=>V.proj(t,nx*v+sign*ny*u,ny*v-sign*nx*u);
     const tail=point(-1.11,1),tip=point(1.11,1);
     const length=V.distance(tail,tip),width=G.area(t)*2.22/length;
     if(!(length*scale>=33&&width*scale>=11&&width/length>.117&&width/length<1.04))return;
     // Prefer a face on which the turn will change recognisable colours.
     let changes=0;
     if(after&&face){
       const start=R.faces.indexOf(face)*9;
       for(let i=start;i<start+9;i++)if(after[i]!==lock.state[i])changes++;
       totalChanges+=changes
     }
     const continuing=last?.kind==='strip'&&face&&last.face===face;
     const area=G.area(t);
     const score=area*(continuing?1.5:1)*(cells ? .74 : 1)*(after&&face&&changes<2 ? .6 : 1);
     if(best&&score<=best.score)return;
     const band=[point(-1.42,.56),point(1.42,.56),point(1.42,1.44),point(-1.42,1.44)];
     best={kind:'strip',target,face,tail,tip,width,length,band,score,area,double:move[1]==='2'}
   }
   for(const {d,panel,t} of usable)consider(panel,t,d.f);
   // The matcher requires two distinct changed stickers. If only one
   // could be seen, ask for a tilt before inviting a hard-to-read turn.
   if(best&&after&&totalChanges<2)return null;
   // The face opposite the target gives a unique axis even when its
   // rotation is unknown. Independent sticker matches can locate the
   // far row on a neighbouring panel without labelling its centre.
   if(!best&&!front)for(const p of display.wire?.visible||[]){
     if(!p.cells||p.reading)continue;
     const panel=G.planes[p.index];
     consider(panel,G.matrix(model,panel),null,p.cells)
   }
   if(!best||front&&front>best.area*(last?.kind==='strip'?.92:.65))return null;
   return best
 }
 function pushDirection(cue,mirror,previous){
   const dx=cue.tip[0]-cue.tail[0],dy=cue.tip[1]-cue.tail[1];
   const a=Math.atan2(dy,mirror?-dx:dx);
   const names=['right','down-right','down','down-left','left','up-left','up','up-right'];
   const old=names.indexOf(previous);
   if(old>=0&&Math.cos(a-old*Math.PI/4)>Math.cos(.54))return previous;
   return names[(Math.round(a*4/Math.PI)+8)%8]
 }
 function drawStrip(ctx,dpr,cue){
   const {tail,tip,band,length,width}=cue;
   const unit=dpr/ctx.getTransform().a;
   const weight=G.clamp(Math.min(width*.12,length*.047),2.7*unit,5.8*unit);
   const size=Math.min(length*(cue.double?.13:.18),width*.34,weight*3.4);
   const dx=(tip[0]-tail[0])/length,dy=(tip[1]-tail[1])/length;
   const shift=(u,v=0)=>[tip[0]+dx*u-dy*v,tip[1]+dy*u+dx*v];
   ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
   // A quiet strip identifies the three moving stickers. One high
   // contrast arrow carries the direction, with two heads for 180°.
   line(ctx,band,'rgba(31,15,63,.5)',2.7*unit,true);
   ctx.fillStyle='rgba(106,52,255,.19)';ctx.fill();
   line(ctx,band,'rgba(239,230,255,.96)',1.35*unit,true);
   for(const [color,stroke] of [['rgba(15,9,41,.76)',weight+5.4*unit],['#fff',weight+3*unit],['#6535fc',weight]]){
     line(ctx,[tail,tip],color,stroke);
     for(let i=0;i<(cue.double?2:1);i++){
       const u=-i*size*1.56;
       line(ctx,[shift(u-size,-size*.76),shift(u),shift(u-size,size*.76)],color,stroke)
     }
   }
   ctx.restore()
 }
 // All accepted readings must point at the same physical plane. In
 // particular an opposite centre locates the target even on a uniform
 // face where the roll is unknowable. No arbitrary left/right choice.
 function rotation(poses,target,model,previous){
   if(!model||!R.around[target]||poses.some(p=>p.d.f===target))return null;
   const last=previous?.target===target?previous:null;
   let normal=null,best=null,full=false;
   for(const {d,k,panel,t,shape,opacity,loss} of poses){
     if(!panel||!R.around[d.f]||d.inferredCentre||d.propagated||
        d.n<5||d.quality[4]<.65||opacity<.7||!t)continue;
     const side=R.around[d.f].indexOf(target);
     // A thumb can interrupt a full grid. A freshly measured partial
     // grid may confirm the same instruction, never establish a new one.
     const continuing=side<0?last?.kind==='back':last?.face===d.f;
     if(d.partial&&!(continuing&&d.n>=7&&d.known>=7&&d.quality[4]>=.75&&
        d.boundary>=.7&&d.rms<.125&&loss===0))continue;
     let axis;
     if(side<0)axis=G.mul(panel.c,-2/3);
     else{
       if(k==null)continue;
       const edge=(side-k+4)%4,[u,v]=G.sides[edge];
       axis=G.add(G.mul(panel.x,u),G.mul(panel.y,v));
       // Keep the mark on the same real edge when two candidate faces
       // swap detector order or have almost identical projected areas.
       const score=G.area(t)*(last?.face===d.f?1.45:1);
       if(score>0&&(!best||score>best.score)){
         best={face:d.f,edge,score,ends:[shape[edge],shape[(edge+1)%4]]}
       }
     }
     if(normal&&G.dot(normal,axis)<.99)return null;
     if(!d.partial)full=true;
     normal=axis
   }
   if(!normal)return null;
   // Positive depth means the target points away from the camera.
   // Distinct enter/exit angles avoid oscillating at the halfway point.
   const depth=G.dot(G.transform(model.B,normal),G.unit(model.c));
   const threshold=last?.kind==='back' ? .58 : best&&last?.face===best.face ? .79 : .70;
   if(depth>threshold||!best&&depth>.45){
     if(!full&&last?.kind!=='back')return null;
     return {kind:'back',target}
   }
   // An exposed but unreadable centre needs verification, not another
   // rotation. Never substitute a predicted centre for a real turn cue.
   if(!best||depth<-.53)return null;
   const {face,edge,ends}=best;
   return {kind:'edge',target,face,edge,ends}
 }
 // A label sits on the far side of the marked edge. It names the
 // destination, so there's no screen motion to interpret in reverse.
 function drawRotation(ctx,display,dpr,cue){
   const tr=ctx.getTransform(),w=ctx.canvas.width/dpr,h=ctx.canvas.height/dpr;
   const screen=([x,y])=>[(x*tr.a+tr.e)/dpr,(y*tr.d+tr.f)/dpr];
   const label=cue.name;
   ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);
   ctx.lineCap='round';ctx.lineJoin='round';ctx.globalAlpha=display.opacity;
   ctx.font='700 14px DM, system-ui, sans-serif';
   const half=Math.ceil(ctx.measureText(label).width/2)+22;
   const clamp=(v,r,max)=>Math.max(r,Math.min(max-r,v));
   const [[ax,ay],[bx,by]]=cue.ends.map(screen);
   const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy)||1;
   const mx=(ax+bx)/2,my=(ay+by)/2;
   const nx=dy/len,ny=-dx/len;
   const gap=14+Math.abs(nx)*half+Math.abs(ny)*15;
   const cx=clamp(mx+nx*gap,half+6,w),cy=clamp(my+ny*gap,21,h);
   const span=Math.min(.42,80/len);
   const bar=[[mx-span*dx,my-span*dy],[mx+span*dx,my+span*dy]];
   for(const [color,width] of [['#0b1629e6',9],['#94fff2',5]]){
     line(ctx,bar,color,width);
     line(ctx,[[mx,my],[cx,cy]],color,width-2)
   }
   // Video and physical geometry flip together. Counter-reflect the
   // written label around its own centre so it stays readable.
   if(cue.mirror){ctx.translate(2*cx,0);ctx.scale(-1,1)}
   ctx.beginPath();ctx.roundRect(cx-half,cy-15,half*2,30,15);
   ctx.fillStyle='#0b1629f5';ctx.fill();
   ctx.lineWidth=1.5;ctx.strokeStyle='#94fff2';ctx.stroke();
   ctx.beginPath();ctx.arc(cx-half+15,cy,5.5,0,2*Math.PI);
   ctx.fillStyle=cue.color;ctx.fill();ctx.strokeStyle='#fff';ctx.stroke();
   ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.fillText(label,cx+9,cy+.5);
   ctx.restore()
 }
 function draw(ctx,display,dpr,scan,turn,guides,rotate){
   outline(ctx,display,dpr,scan,turn);
   if(display.fresh&&rotate){
     if(rotate.kind==='strip')return drawStrip(ctx,dpr,rotate);
     if(rotate.kind==='edge')return drawRotation(ctx,display,dpr,rotate);
     // Looking straight at the opposite centre. Leave the cube itself
     // unobstructed and let the status line ask for a small tilt.
     return
   }
   if(!display.fresh||!guides?.size)return;
   ctx.save();
   ctx.lineCap='round';ctx.lineJoin='round';
   const unit=dpr/ctx.getTransform().a;
   for(const pose of display.poses){
     const guide=guides.get(pose.d);
     if(guide)instructions(ctx,pose,guide,unit)
   }
   ctx.restore()
 }
 function celebrate(ctx,start,now,dpr){
   const s=(now-start)/1000;
   if(!(s>=0&&s<1.46))return;
   const w=ctx.canvas.width/dpr,h=ctx.canvas.height/dpr;
   const colors=['#ff346c','#00c897','#ffae00','#7650ff','#09baff','#ff6128','#d731f9','#b4ec24','#2d6cff'];
   ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);
   ctx.globalAlpha=Math.min(1,(1.46-s)*3);
   // Two low launch points. Time and height define each parabola so
   // the burst reaches the same fraction of a phone or webcam view.
   for(let i=0;i<72;i++){
     const side=i%2?1:-1,u=i*.618034%1,v=i*.414214%1;
     const t=s-.14*(i*.732051%1);if(t<0)continue;
     const x=w*(.5+side*(.34+.085*v-(.04+.65*u)*t))+6*Math.sin(10*t+i);
     const y=h+10+h*(1.93*t*t-(1.43+1.08*v)*t);
     if(y>h+8)continue;
     ctx.save();ctx.translate(x,y);ctx.rotate(t*(6+u*8)*side+i);
     ctx.fillStyle=colors[i%colors.length];
     if(i%5===0){ctx.beginPath();ctx.arc(0,0,2.5+u,0,Math.PI*2);ctx.fill()}
     else{
       const half=.6+2.3*Math.abs(Math.cos(i+9*t)),len=3+v*3;
       ctx.fillRect(-half,-len,2*half,2*len)
     }
     ctx.restore()
   }
   ctx.restore()
 }
 return {Background,outline,draw,rotation,layerCue,pushDirection,drawStrip,celebrate}
})();
if(typeof module!=='undefined')module.exports=ARRender;
