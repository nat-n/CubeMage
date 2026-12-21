/* Camera-only path. Keep geometry for reframing even when colours are
   covered. Only send well-supported stickers to the state estimator. */
const ARSight=(()=>{
 const V=typeof require==='function'?require('./vision.js'):CubeSight;
 const Perception=typeof require==='function'?require('./ar-perception.js'):ARPerception;
 const grid=Array.from({length:9},(_,i)=>[i%3-1,(i/3|0)-1]);
 const corners=[[-1.5,-1.5],[1.5,-1.5],[1.5,1.5],[-1.5,1.5]];
 function colour(r,g,b){
   const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
   if(hi<42)return '?';
   if(d<.215*hi&&hi>92)return 'U';
   // Warm highlights on a thumb often score as an orange or red tile.
   // Accept warm colours only when a primary channel is very saturated.
   if(hi===r&&b>.44*r&&g>.39*r)return '?';
   if(d<.28*hi)return '?';
   let h=(hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d)*60;
   if(h<0)h+=360;
   if(h>334||h<12)return 'L';
   if(h<41&&b<r*.36)return 'R';
   if(h>=41&&h<81)return 'D';
   if(h>=81&&h<171)return 'B';
   if(h>=171&&h<258)return 'F';
   return '?'
 }
 const ink=(r,g,b)=>'?URFDLB'.indexOf(colour(r,g,b));
 function vote(data,w,t,x,y,identify){
   const {color,q,rgb}=V.sample(data,w,t,x,y,!x&&!y,identify,true,true);
   return {f:color,q,rgb}
 }
 // A grid of nearby sticker centroids can cut diagonally across rows
 // or across a cube corner. Check projected seams along all four sides
 // of each cell so those accidental grids do not become observations.
 function seams(data,w,t,limit=68){
   let inner=0,outer=0;
   for(let axis=0;axis<2;axis++){
     for(let line=-1.5;line<=1.5;line++)for(let cell=-1;cell<=1;cell++){
       let hits=0;
       for(const y of [cell-.25,cell,cell+.25]){
         for(let u=-2;u<=2;u++){
           const x=line+u*.049;
           const [px,py]=V.proj(t,axis?y:x,axis?x:y);
           if(px<0||py<0||px>w-1||py>w-1)continue;
           const h=4*(w*Math.round(py)+Math.round(px));
           if(V.separator(data,h,limit)){hits++;break}
         }
       }
       if(Math.abs(line)>1)outer+=hits;else inner+=hits
     }
   }
   return (inner+.70*outer)/61.2
 }
 function analyse(data,w,t,m,partial=false,identify,ambient){
   const shape=corners.map(p=>V.proj(t,...p)),radius=Math.sqrt(m.area);
   if(m.rms>(partial?.19:m.n<7?.107:.11)||radius<Math.min(w,384)*.034||radius>w*.34||
     shape.some(([x,y])=>x<-w*.1||x>w*1.1||y<-w*.1||y>w*1.1))return;
   const haze=V.seamLimit(m),limit=Math.max(68,haze);
   let boundary=seams(data,w,t,limit);
   if(boundary<(m.n===4?.44:m.n<7?.39:.28))return;
   const points=grid.map(p=>V.proj(t,...p));
   let support=[],rgb=[],known=0,quality=[],colors='';
   for(let i=0;i<9;i++){
     const [x,y]=grid[i],p=m.cells[i],v=vote(data,w,t,x,y,haze?ambient:identify);
     // A visible fragment can help with orientation, but it cannot
     // by itself prove a colour change or enter the initialization scan.
     rgb.push(v.rgb);
     if(v.f==='?'&&p&&p.ink!=='?'&&p.rim>=6&&p.area>m.area*.23){
       v.f=p.ink;v.q=.47
     }
     const accepted=v.f!=='?'&&(p||v.q>.75||v.q<.6);
     if(p)support.push(p.id);
     if(accepted&&v.q>=.6)known++;
     colors+=accepted?v.f:'?';quality.push(accepted?v.q*(p?1:.82):0)
   }
   if(known<4&&colors.replaceAll('?','').length<5)return;
   let score=m.n*.82+.62*known+boundary*14-16*m.rms;
   // The gaps must align with each individual sticker, not just a
   // grid somewhere within a crowded patch of stickers.
   let consistent=0;
   for(let i=0;i<9;i++)if(m.cells[i]){
     const [x,y]=grid[i];let spans=0;
     const threshold=haze?Math.min(limit,Math.max(...m.cells[i].rgb)-18):70;
     for(let step=0;step<4;step++){
       const a=step===0?1:step===2?-1:0,b=step===1?1:step===3?-1:0;
       let hit=0;
       for(let r of [-.22,0,.22]){
         for(let k of [.46,.52,.40,.58]){
           const [u,v]=V.proj(t,x+a*k+b*r,y+b*k-a*r);
           if(u<0||v<0||u>w-1||v>w-1)continue;
           let j=4*(w*Math.round(v)+Math.round(u));
           if(haze?V.separator(data,j,threshold):Math.max(data[j],data[j+1],data[j+2])<70){hit++;break}
         }
       }
       if(hit>=2)spans++
     }
     if(spans>=3)consistent++
   }
   if(consistent<Math.min(4,m.n-2)&&boundary<.64)return;
   score+=consistent*.9;
   // A dark sleeve or shirt can get a perfect seam score. Count the
   // actual stickers in the two outer rows and columns independently.
   if(haze)for(const [first,step] of [[0,1],[6,1],[0,3],[2,3]]){
     if(![first,first+step,first+2*step].some(i=>m.cells[i]&&quality[i]>=.6))score-=5
   }
   // Keep the measured centroids separate from the 2D grid predictions.
   // A missing sticker contributes no measurement to the 3D fit.
   const hits=m.cells.map(p=>p?[p.x,p.y]:null);
   return {colors,rgb,f:colors[4],quality,n:m.n,known,points,radius,shape,t,score,rms:m.rms,support,boundary,hits,haze}
 }
 // With thumbs over two columns it can be impossible to fit a full
 // homography. Propose nearly frontal grids from pairs of visible
 // squares. Require independent support from the other row and the
 // projected black separators before using a partial lattice.
 function frontal(data,w,points,identify,ambient){
   const candidates=[],seen=new Set();
   const good=points.filter(p=>p.ink!=='?'&&p.rim>=4&&p.side>Math.min(w,384)*.038&&p.side<w*.19).slice(0,18);
   for(let i=0;i<good.length;i++)for(let j=i+1;j<good.length;j++){
     let a=good[i],b=good[j],dx=b.x-a.x,dy=b.y-a.y;
     if(Math.abs(dy)>Math.abs(dx))[dx,dy]=[dy,-dx];
     if(dx<0){dx=-dx;dy=-dy}
     let dist=Math.hypot(dx,dy),size=Math.max(a.side,b.side);
     if(dist<size*.94||dist>size*3.6)continue;
     let pitch=dist/(dist>size*1.93?2:1);
     if(pitch>size*1.76||pitch<size*.99)continue;
     dx*=pitch/dist;dy*=pitch/dist;
     for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){
       const cx=a.x+dx*x-dy*y,cy=a.y+dy*x+dx*y;
       if(cx<pitch||cy<pitch||cx>w-pitch||cy>w-pitch)continue;
       let t=[dx,-dy,cx,dy,dx,cy,0,0],m=V.match(good,t,3,.093);
       if(!m)continue;
       let rows=0,cols=0;
       m.cells.forEach((p,h)=>{if(p){rows|=1<<(h/3|0);cols|=1<<(h%3)}});
       if(!(rows&(rows-1))||!(cols&(cols-1)))continue;
       const key=m.cells.map(p=>p?.id??'').join();
       if(seen.has(key))continue;
       seen.add(key);
       const quality=seams(data,w,t);
       if(quality<.34)continue;
       candidates.push({t,score:quality+.038*m.n})
     }
   }
   const out=[];
   for(let {t} of candidates.sort((a,b)=>b.score-a.score).slice(0,6)){
     const pitch=Math.hypot(t[0],t[3]);
     let high=seams(data,w,t);
     for(const k of [2,5,0,4,1,3,2,5]){
       let best=t;
       for(const step of [-.085,.085]){
         const q=t.slice();q[k]+=pitch*step;
         let score=seams(data,w,q);
         if(score>high+.008){high=score;best=q}
       }
       t=best
     }
     if(high<.48)continue;
     const m=V.match(good,t,3,.093);if(!m)continue;
     const d=analyse(data,w,t,m,true,identify,ambient);
     if(d){d.partial=true;out.push(d)}
   }
   return out
 }

 // One bit per sample is enough to check the separators of a proposed
 // neighbour later, after registration against the tracked sticker state.
 function darkMap(data,w,regions){
   const bits=new Uint8Array(Math.ceil(w*w/8));
   for(let i=0;i<w*w;i++){
     const j=4*i;
     if(data[j]<68&&data[j+1]<68&&data[j+2]<68)bits[i>>3]|=1<<(i&7)
   }
   // Projected neighbouring planes must see the same dividers as the
   // primary measurement. Limit the extra tests to the cube vicinity.
   for(const {x0,x1,y0,y1,limit} of regions)if(limit>68){
     for(let y=y0;y<=y1;y++)for(let i=y*w+x0;i<=y*w+x1;i++){
       if(V.separator(data,4*i,limit))bits[i>>3]|=1<<(i&7)
     }
   }
   return bits
 }
 function detect(data,w,last=[],sampling,sensor){
   const points=(sensor?sensor.components(data):V.components(data,w)).filter(p=>p.side<w*.26&&p.density>.60);
   const {gain,identify,ambient}=V.calibrate(data,w,points,ink);
   const likely=points.filter(p=>{
     p.ink='?URFDLB'[(p.adapt?ambient:identify)(...p.rgb)];
     return (p.ink!=='?'&&p.rim>=3)||p.rim>=6
   });
   let all=[],tried=new Set();
   function test(t,prior=false){
     if(!t)return;
     const m=V.match(likely,t,4,.18);
     if(!m)return;
     const key=m.cells.map(p=>p?.id||'').join(',');
     if(tried.has(key))return;tried.add(key);
     const refined=V.fit(m.cells,m.n<7?.22:.05);
     if(!refined)return;
     const next=V.match(likely,refined,4,.18);
     if(!next)return;
     const d=analyse(data,w,refined,next,false,identify,ambient);
     if(d){d.propagated=prior&&next.n<6;all.push(d)}
   }
   for(let prev of last)if(prev.t&&!prev.propagated)test(prev.t,true);
   for(let {cells} of V.propose(likely,true))test(V.fit(cells,.15));
   if(sensor?.predicted&&!sensor.search&&sensor.predicted.lines>=7&&!all.some(d=>d.n>=7&&d.known>=7&&d.boundary>.7))test(sensor.predicted.t,true);
   if(!all.some(d=>d.n>=8&&d.known>=8&&d.boundary>.72))all.push(...frontal(data,w,likely,identify,ambient));
   sensor?.rank(all);
   let faces=[];
   for(let d of all.sort((a,b)=>(b.score+(b.affinity||0))-(a.score+(a.affinity||0)))){
     if(d.partial)continue;
     if(faces.some(old=>V.distance(old.points[4],d.points[4])<Math.max(old.radius,d.radius)*1.96||
       old.f===d.f&&d.f!=='?'||d.support.some(i=>old.support.includes(i))))continue;
     faces.push(d);if(faces.length===3)break
   }
   const anchors=likely.filter(p=>p.rim>=6&&p.ink!=='?'&&p.density>.75);
   const alternates=[];
   // Keep independent alternatives available to the puzzle matcher.
   // A pose prediction must not crowd out conflicting measurements.
   for(const d of all.sort((a,b)=>b.score-a.score)){
     if(faces.includes(d)||[...faces,...alternates].some(o=>o.colors===d.colors&&V.distance(d.points[4],o.points[4])<d.radius*.43))continue;
     alternates.push(d);if(alternates.length===10)break
   }
   // Fragments outside a complete grid can still support a neighbouring
   // plane. IDs prevent counting a single patch on two different planes.
   const fragments=likely.filter(p=>p.rim>=4&&p.ink!=='?').map(p=>[p.x,p.y,p.side,p.id,p.ink]);
   const regions=faces.filter(d=>d.haze&&d.known>=6&&d.n>=6).map(d=>{
     const [x,y]=d.points[4],r=d.radius*3.8;
     return {x0:Math.max(0,Math.floor(x-r)),x1:Math.min(w-1,Math.ceil(x+r)),
       y0:Math.max(0,Math.floor(y-r)),y1:Math.min(w-1,Math.ceil(y+r)),limit:d.haze}
   });
   const dark=faces.length||alternates.length||fragments.length>=5?darkMap(data,w,regions):null;
   if(sampling)Object.assign(sampling,{regions,identify,ambient});
   return {width:w,faces,alternates,fragments,dark,gain,anchors:anchors.map(p=>[p.x,p.y,p.side,p.rim])}
 }
 // Reuse the motion samples for a coarse map of sticker votes. Raw
 // colour data stays inside the detector. Each entry is a palette ID.
 class Stream{
   constructor(){this.last=[];this.history=null}
   detect(data,w,epoch=0,captured=(this.sensor?.time??-65)+65,hint){
     if(this.epoch!==epoch||this.sensor?.w!==w){
       this.epoch=epoch;this.history=null;this.last=[];this.sensor=new Perception.Sensor(w)
     }
     const sensor=this.sensor;
     if(captured-sensor.time>225){this.history=null;this.last=[]}
     sensor.begin(data,captured,hint);
     const sampling={};
     let found=detect(data,w,this.last,sampling,sensor);
     // A crop is only an optimisation. Recover immediately if it fails.
     if(sensor.local&&!found.faces.some(d=>d.n>=6&&d.known>=5&&d.boundary>.55)){
       sensor.local=false;found=detect(data,w,this.last,sampling,sensor)
     }
     const {regions,identify,ambient}=sampling;
     const prev=this.history,step=6,small=Math.ceil(w/step);
     const frame=new Uint8Array(small*small*3);
     const palette=new Uint8Array(small*small);
     let all=0,diff=0,j=0;
     const ref=this.last[0]||found.faces[0];
     const [cx,cy]=ref?ref.points[4]:[w/2,w/2],size=ref?Math.max(w*.16,ref.radius*1.7):w*.26;
     for(let y=0;y<w;y+=step)for(let x=0;x<w;x+=step){
       const i=(y*w+x)*4;
       frame[j]=data[i];frame[j+1]=data[i+1];frame[j+2]=data[i+2];
       let read=identify;
       for(const q of regions)if(x>=q.x0&&x<=q.x1&&y>=q.y0&&y<=q.y1){read=ambient;break}
       palette[j/3]=read(data[i],data[i+1],data[i+2]);
       if(prev&&Math.abs(x-cx)<=size&&Math.abs(y-cy)<=size){
         all++;
         if(Math.max(Math.abs(frame[j]-prev[j]),Math.abs(frame[j+1]-prev[j+1]),Math.abs(frame[j+2]-prev[j+2]))>55)diff++
       }
       j+=3
     }
     found.motion=diff/(all||1);
     found.palette={step,small,votes:palette};
     sensor.finish(found,found.motion);
     if(hint?.probe&&found.motion<.28){
       const d=found.faces.find(d=>d.f===hint.probe&&Perception.solid(d));
       if(d)d.strips=Perception.sideStrips(data,w,d,d.haze?ambient:identify)
     }
     this.history=frame;this.last=found.faces;
     return found
   }
 }

 return {Stream,detect,colour}
})();
if(typeof module!=='undefined')module.exports=ARSight;
