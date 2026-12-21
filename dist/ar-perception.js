// The sensor loop runs in the worker or in the synchronous fallback.
// Coordinates always refer to the original, unmirrored sensor image.
const ARPerception=(()=>{
 const V=typeof require==='function'?require('./vision.js'):CubeSight;
 const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
 const median=a=>a.sort((a,b)=>a-b)[a.length>>1];
 const names='?URFDLB';
 const near=(a,b)=>Math.hypot(a.t[2]-b.t[2],a.t[5]-b.t[5])/b.radius;
 const solid=d=>d&&d.n>=7&&d.known>=7&&d.boundary>.67&&d.rms<.085&&
   !d.partial&&!d.propagated&&d.f!=='?'&&d.quality[4]>.72;
 // Sparse, zero-mean block flow. Sample 49 pixels on a 13 px window.
 // A forward match must return to its origin in the other direction.
 function cost(a,b,x,y,offsets){
   let sum=0,square=0;
   for(let j=0;j<49;j++){
     const p=offsets[j],diff=a[x+p]-b[y+p];sum+=diff;square+=diff*diff
   }
   return square-sum*sum/49
 }
 function search(a,b,p,w,offsets){
   let best=Infinity,dx=0,dy=0;
   for(let i=-8;i<=8;i+=2)for(let j=-8;j<=8;j+=2){
     const e=cost(a,b,p,p+i*w+j,offsets);
     if(e<best){best=e;dx=j;dy=i}
   }
   const x=dx,y=dy;
   for(let i=y-1;i<=y+1;i++)for(let j=x-1;j<=x+1;j++){
     const e=cost(a,b,p,p+i*w+j,offsets);
     if(e<best){best=e;dx=j;dy=i}
   }
   return [dx,dy,best/49]
 }
 function flow(a,b,w,d,offsets){
   const pts=[];
   for(let i=-1.5;i<=1.5;i++)for(let j=-1.5;j<=1.5;j++){
     const [x,y]=V.proj(d.t,i,j).map(Math.round);
     if(Math.min(x,y,w-x,w-y)<26)continue;
     const p=y*w+x;
     let lo=255,hi=0;
     for(const o of offsets){const v=a[p+o];if(v<lo)lo=v;if(v>hi)hi=v}
     if(hi-lo<25)continue;
     const [dx,dy,c]=search(a,b,p,w,offsets);
     if(c>600)continue;
     const [rx,ry]=search(b,a,p+dy*w+dx,w,offsets);
     if((rx+dx)**2+(ry+dy)**2<=2)pts.push([x-d.t[2],y-d.t[5],dx,dy])
   }
   if(pts.length<5)return;
   const dx=median(pts.map(p=>p[2])),dy=median(pts.map(p=>p[3]));
   let xy=0,xx=0,count=0;
   for(const [x,y,u,v] of pts){
     if((u-dx)**2+(v-dy)**2>16)continue;
     count++;xy+=x*(v-dy)-y*(u-dx);xx+=x*x+y*y
   }
   if(count<5||count<pts.length*.55)return;
   return {dx,dy,roll:clamp(xy/(xx||1),-.15,.15),count}
 }
 // Search on short normals to the two horizontal and two vertical
 // dividers. Relative contrast tolerates raised black levels. Opposite
 // sides of the line must both brighten, excluding a lone shadow edge.
 function seams(grey,w,t){
   const shifts=[[],[]];
   for(let axis=0;axis<2;axis++)for(let edge of [-.5,.5])for(let cell=-1;cell<=1;cell++){
     const u=axis?cell:edge,v=axis?edge:cell;
     const [x,y]=V.proj(t,u,v),[a,b]=V.proj(t,u+(axis?0:.1),v+(axis?.1:0));
     const dx=a-x,dy=b-y;
     if(Math.hypot(dx,dy)<1)continue;
     const sample=s=>{
       const i=Math.round(x+dx*s),j=Math.round(y+dy*s);
       return i<0||i>=w||j<0||j>=w?NaN:grey[j*w+i]
     };
     let score=14,shift=null;
     for(let i=-4;i<=4;i++){
       const s=i*.55;
       const val=Math.min(sample(s-2.8),sample(s+2.8))-sample(s)-Math.abs(i)*1.6;
       if(val>score){score=val;shift=[dx*s,dy*s]}
     }
     if(shift)shifts[axis].push(shift)
   }
   const delta=[0,0];
   for(const group of shifts)if(group.length>=3){
     for(let i=0;i<2;i++)delta[i]+=median(group.map(p=>p[i]))
   }
   return {delta,lines:shifts[0].length+shifts[1].length}
 }
 function warp(d,dx,dy,roll){
   const t=d.t.slice(),c=Math.cos(roll),s=Math.sin(roll);
   for(let j=0;j<2;j++){
     const x=t[j],y=t[j+3];t[j]=x*c-y*s;t[j+3]=x*s+y*c
   }
   t[2]+=dx;t[5]+=dy;
   return {...d,t}
 }
 // Learn chromaticities from confirmed readings only. Keep the model
 // local to a camera epoch. A likelihood can soften a hard threshold,
 // but can't fill a missing observation or prove a changed sticker.
 function chroma(rgb){
   const [r,g,b]=rgb,s=r+g+b;
   return s>105?[r/s,g/s]:null
 }
 class Palette{
   constructor(){this.classes=Array.from({length:7},()=>({n:0,x:0,y:0,v:.0016}))}
   learn(samples){
     for(const [label,...rgb] of samples||[]){
       const q=chroma(rgb),a=this.classes[names.indexOf(label)];
       if(!q||!a||label==='?')continue;
       const dx=q[0]-a.x,dy=q[1]-a.y,err=dx*dx+dy*dy;
       if(a.n>=4&&err>Math.max(.007,9*a.v))continue;
       const rate=1/Math.min(60,++a.n);
       a.x+=rate*dx;a.y+=rate*dy;
       if(a.n>2)a.v=clamp(a.v+rate*(err-a.v),.0003,.003)
     }
   }
   likelihood(label,rgb){
     const pos=names.indexOf(label),q=rgb&&chroma(rgb);
     if(!q||pos<1||this.classes[pos].n<4)return;
     let sum=0;
     const scores=this.classes.map((a,i)=>{
       if(!i||a.n<4)return 0;
       const score=Math.exp(-((q[0]-a.x)**2+(q[1]-a.y)**2)/(2*a.v));
       sum+=score;return score
     });
     if(sum<.08)return;
     return scores.map(s=>s/sum)
   }
 }
 function sharesEdge(a,b){
   if(b.f==='?'||a.f===b.f||Math.abs(names.indexOf(a.f)-names.indexOf(b.f))===3||
      a.support.some(i=>b.support.includes(i)))return false;
   const limit=Math.min(a.radius,b.radius)*.5;
   for(let i=0;i<4;i++)for(let j=0;j<4;j++)
     if(V.distance(a.shape[i],b.shape[(j+1)%4])<limit&&V.distance(a.shape[(i+1)%4],b.shape[j])<limit)return true;
   return false
 }
 // At grazing angles a row can be just 4-8 pixels deep. Resolve
 // its dividers at sensor resolution, independently of predicted colours.
 // Adjacent panel u runs opposite the clockwise front edge, v outwards.
 function sideStrips(data,w,d,identify){
   const sides=[];
   for(let edge=0;edge<4;edge++){
     const [x,y]=d.shape[(edge+1)%4],[a,b]=d.shape[edge];
     const ux=(a-x)/3,uy=(b-y)/3,pitch=Math.hypot(ux,uy);
     if(pitch<17)continue;
     let best,runner;
     for(let h=Math.max(4,Math.round(.13*pitch));h<=pitch*.5;h++)
     for(let skew of [0,-.12,.12,-.24,.24]){
       const vx=-uy*h/pitch+ux*skew,vy=ux*h/pitch+uy*skew;
       function point(u,v){
         // Mild perspective contraction towards the far edge.
         const col=1.5+(u-1.5)*(1-.033*v);
         const i=Math.round(x+col*ux+v*vx),j=Math.round(y+col*uy+v*vy);
         return i<0||j<0||i>=w||j>=w?-1:4*(j*w+i)
       }
       function light(u,v){
         const i=point(u,v);
         return i<0?NaN:Math.max(data[i],data[i+1],data[i+2])
       }
       function divider(u,v,across){
         const dx=across?.30:0,dy=across?0:.42;
         const high=Math.min(light(u-dx,v-dy),light(u+dx,v+dy));
         const low=Math.min(light(u,v),light(u-dx*.23,v-dy*.23),light(u+dx*.23,v+dy*.23));
         return low<110&&high-low>19?Math.min(1,(high-low)/48):0
       }
       let along=0,cross=0;
       for(let j=0;j<3;j++)for(let q of [.32,.68])along+=divider(j+q,1,false);
       if(along<2.5)continue;
       for(let j=1;j<=2;j++)for(let v of [.5,1.5,2.5])cross+=divider(j,v,true);
       if(cross<2.45)continue;
       let far=0;
       for(let j=0;j<3;j++)far+=divider(j+.5,2,false);
       if(far<.68)continue;
       const cells=[];
       for(const i of [0,1,2,4]){
         const counts=new Uint8Array(7);
         let winner=0;
         for(const u of [.26,.38,.50,.62,.74])for(const v of [.34,.5,.66]){
           const at=point(i%3+u,(i/3|0)+v);
           if(at<0)continue;
           const c=identify(data[at],data[at+1],data[at+2]);
           if(c&&++counts[c]>counts[winner])winner=c
         }
         if(counts[winner]>=(i===4?12:10))cells.push({i,color:names[winner]})
       }
       if(cells.length<3||cells.at(-1).i!==4)continue;
       const score=along+cross+far+cells.length*.35;
       const candidate={edge,cells,score,strip:true,centre:cells.at(-1).color};
       if(!best||score>best.score){
         if(best&&best.centre!==candidate.centre)runner=best;
         best=candidate
       }else if(candidate.centre!==best.centre&&(!runner||runner.score<score))runner=candidate
     }
     if(best&&(!runner||best.score-runner.score>1))sides.push(best)
   }
   return sides
 }
 class Sensor{
   constructor(w){
     this.w=w;this.stable=0;this.frame=0;this.velocity=[0,0,0];this.variance=1;
     this.grey=new Uint8Array(w*w);this.old=new Uint8Array(w*w);
     this.offsets=Int32Array.from({length:49},(_,i)=>((i/7|0)-3)*2*w+(i%7-3)*2);
     this.colours=new Palette()
   }
   begin(data,now,hint){
     const w=this.w,dt=now-this.time;
     this.time=now;this.frame++;
     if(!(dt>0&&dt<225)){this.last=null;this.stable=0;this.velocity=[0,0,0];this.variance=1}
     this.dt=dt;this.predicted=null;this.local=false;
     this.search=!!hint?.search;
     const tmp=this.old;this.old=this.grey;this.grey=tmp;
     for(let j=0;j<w*w;j++)this.grey[j]=(data[4*j]+2*data[4*j+1]+data[4*j+2])>>2;
     const d=dt>0&&dt<225&&hint?.measured||this.last;
     if(hint?.measured&&d===hint.measured)this.search=false;
     this.colours.learn(hint?.samples);
     if(!d||d.partial||d.propagated||d.n<5)return;
     // The most recent registered 3D plane supplies a geometrically
     // constrained seed. Reject feedback about an older view or epoch.
     const plane=hint?.planes?.find(p=>p.f===d.f&&near(p,d)<.35);
     const basis=plane?{...d,t:plane.t}:d;
     const move=flow(this.old,this.grey,w,d,this.offsets);
     const delta=this.velocity.map(v=>v*Math.min(110,dt));
     const [dx,dy,roll]=move?[move.dx,move.dy,move.roll]:delta;
     const p=warp(basis,dx,dy,roll);
     const {lines,delta:shift}=seams(this.grey,w,p.t);
     this.variance=Math.min(1,this.variance+.025*dt/65+(move?0:.12));
     if(lines<7&&!move)return;
     if(lines>=7){p.t[2]+=shift[0];p.t[5]+=shift[1]}
     this.predicted={...p,move,lines};
     this.local=!!(this.frame%10&&this.stable>=2&&move&&lines>=7&&
       this.variance<.2&&d.radius<w*.09&&!hint?.search)
   }
   components(data){
     const w=this.w,d=this.predicted;
     if(!this.local)return V.components(data,w);
     const side=Math.min(w,Math.max(192,8*Math.round(d.radius)));
     const x=clamp(Math.round(d.t[2]-side/2),0,w-side),y=clamp(Math.round(d.t[5]-side/2),0,w-side);
     if(this.crop?.length!==4*side*side)this.crop=new Uint8Array(4*side*side);
     for(let i=0;i<side;i++){
       const at=4*((y+i)*w+x);this.crop.set(data.subarray(at,at+4*side),i*4*side)
     }
     const points=V.components(this.crop,side);
     for(const p of points){p.x+=x;p.y+=y;p.id=x+p.id%side+w*(y+Math.floor(p.id/side))}
     return points
   }
   rank(all){
     const p=this.predicted;
     if(this.search||!p||!p.move||p.lines<5||p.boundary<.69||p.n<6||p.known<6)return;
     const list=all.filter(d=>d.n>=5&&d.boundary>.48&&d.rms<=.11&&!d.partial&&!d.propagated)
       .sort((a,b)=>b.score-a.score).slice(0,16);
     for(const d of list){
       const dist=near(d,p),close=dist<.52&&Math.abs(Math.log(d.radius/p.radius))<.28;
       const paired=d.f!=='?'&&list.some(b=>sharesEdge(d,b));
       // A repeated colour can hide a one-row shift. Without a
       // distinctive reference, let the independent grid score decide.
       const distinct=new Set(p.colors.replaceAll('?','')).size>=3;
       const prior=!distinct||d.f==='?'||p.f==='?'?0:d.f===p.f?(close?9-16*dist:-8):close?-5:0;
       d.affinity=(prior+(paired?10:0))*(p.move?1:.45);
       if(p.move&&p.lines>=7&&this.stable>=2&&p.f===d.f&&dist>.6&&dist<1.42&&
          list.some(b=>b.f===d.f&&near(b,p)<.32&&b.quality[4]>.68))d.displaced=true
     }
   }
   finish(found,motion){
     const d=found.faces[0],p=this.predicted,last=this.last;
     const match=last&&d&&d.f===last.f&&near(d,last)<.35&&solid(d)&&motion<.1;
     this.stable=match?this.stable+1:0;
     found.local=this.local;
     if(p)found.flow={f:p.f,lines:p.lines,count:p.move?.count||0,roll:p.move?.roll||0,dx:p.move?.dx||0,dy:p.move?.dy||0};
     if(match){
       const gain=this.variance/(this.variance+.055);
       const angle=Math.atan2(d.t[3],d.t[0])-Math.atan2(last.t[3],last.t[0]);
       const diff=[d.t[2]-last.t[2],d.t[5]-last.t[5],angle-Math.round(angle/(Math.PI/2))*Math.PI/2];
       this.velocity=this.velocity.map((v,i)=>v+gain*(diff[i]/this.dt-v));
       this.variance=(1-gain)*this.variance
     }else{this.velocity=[0,0,0];this.variance=1}
     this.last=d;
     for(const grid of found.faces.concat(found.alternates)){
       grid.prob=grid.rgb.map((c,i)=>this.colours.likelihood(grid.colors[i],c));
       if(!grid.prob.some(Boolean))delete grid.prob
     }
   }
 }
 return {Sensor,Palette,flow,seams,solid,sideStrips}
})();
if(typeof module!=='undefined')module.exports=ARPerception;
