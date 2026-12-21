// One metric cube in a pinhole camera. Coordinates are in sticker pitches,
// with the main face facing the lens at local z = -1.5. No projected
// colour or position is ever counted as a measured sticker.
const ARPose=(()=>{
 const V=typeof require==='function'?require('./vision.js'):CubeSight;
 const R=typeof require==='function'?require('./inference.js'):Reconstruct;
 const {add,mul,dot,cross,unit,clamp,axes,transform,front,adjacent,planes,sides,
   vertices,cells,project,matrix,area,outline,geometry,distance}=
   typeof require==='function'?require('./ar-geometry.js'):ARGeometry;
 function seeds(d,w,f){
   const [a,b,x,c,e,y,g,h]=d.t,o=w/2;
   const ray=[(x-o)/f,(y-o)/f,1];
   const out=[];
   function pair(u,v){
     const depth=2*f/(Math.hypot(...u)+Math.hypot(...v));
     const B=axes(u,v),axis=unit(ray);
     const reflect=v=>add(v,mul(axis,-2*dot(v,axis)));
     for(const basis of [B,axes(reflect(B[0]),reflect(B[1]))]){
       out.push({B:basis,c:add(mul(ray,depth),mul(basis[2],1.5)),f,o})
     }
   }
   // Homography decomposition and its alternative tilt about the ray.
   pair([a+(x-o)*g,c+(y-o)*g,f*g],[b+(x-o)*h,e+(y-o)*h,f*h]);
   // Foreshortening supplies a separate tilt cue when a small visible
   // patch makes the perspective coefficients unreliable.
   const l=a*a+c*c,r=b*b+e*e,q=a*b+c*e;
   const s=(l+r+Math.hypot(l-r,2*q))/2;
   const z=Math.sqrt(Math.max(0,s-l)),z2=Math.sqrt(Math.max(0,s-r))*(q>0?-1:1);
   if(z+Math.abs(z2)>.12*d.radius)pair([a,c,z],[b,e,z2]);
   return out
 }
 function measurements(d,p,weight=1){
   const list=[];
   for(let i=0;i<9;i++){
     const pt=(d.hits||d.points)[i];if(!pt)continue;
     list.push({local:p.points[i],pt,w:weight*(.48+.52*(d.quality[i]||0))})
   }
   return list
 }
 // Damped robust least squares over translation, rotation and a weakly
 // constrained focal length. The three axes remain orthogonal at every step.
 function optimise(seed,points,steps=6,lens=seed.f){
   let m=seed;
   const rows=Array.from({length:7},()=>new Float64Array(8));
   function accumulate(row,weight){
     for(let j=0;j<7;j++)for(let k=j;k<8;k++)rows[j][k]+=weight*row[j]*row[k]
   }
   for(let step=0;step<steps;step++){
     for(let row of rows)row.fill(0);
     for(const v of points){
       const [a,b,c]=transform(m.B,v.local),z=m.c[2]+c;
       if(z<1)return null;
       const x=(a+m.c[0])/z,y=(b+m.c[1])/z;
       const dx=(v.pt[0]-m.o)*z/m.f-x*z,dy=(v.pt[1]-m.o)*z/m.f-y*z;
       const weight=v.w*clamp((step<2?.36:.12)/Math.hypot(dx,dy),.06,1);
       // A change in focal length scales the centre depth with it.
       const rx=[1,0,-x,-b*x,c+a*x,-b,c*x,dx];
       const ry=[0,1,-y,-c-b*y,a*y,a,c*y,dy];
       if(v.normal){
         const [nx,ny]=v.normal;
         for(let j=0;j<8;j++)rx[j]=rx[j]*nx+ry[j]*ny;
         accumulate(rx,weight)
       }else{
         accumulate(rx,weight);accumulate(ry,weight)
       }
     }
     const prior=points.length>=10?.055:.21;
     rows[6][6]+=prior;rows[6][7]+=prior*Math.log(lens/m.f);
     for(let i=0;i<7;i++){
       rows[i][i]+=.0008;
       for(let j=0;j<i;j++)rows[i][j]=rows[j][i]
     }
     for(let i=0;i<7;i++){
       const p=rows[i],scale=p[i];if(scale<1e-10)return null;
       for(let j=i;j<=7;j++)p[j]/=scale;
       for(let k=0;k<7;k++)if(k!==i){
         const q=rows[k],a=q[i];
         for(let j=i;j<=7;j++)q[j]-=a*p[j]
       }
     }
     const [u,v,z,i,j,k,df]=rows.map(r=>r[7]);
     const omega=[i,j,k],rotate=a=>add(a,cross(omega,a));
     const f=clamp(m.f*Math.exp(clamp(df,-.17,.17)),m.o*1.5,m.o*4.6);
     const c=[m.c[0]+u,m.c[1]+v,(m.c[2]+z)*f/m.f];
     if(!Number.isFinite(c[2])||c[2]<3.3)return null;
     m={B:axes(rotate(m.B[0]),rotate(m.B[1])),c,f,o:m.o};
     if(Math.abs(u)+Math.abs(v)+Math.abs(z)+Math.hypot(...omega)+Math.abs(df)<.0006)break
   }
   return m
 }
 function residual(m,points,pitch){
   let s=0,n=0;
   for(const p of points){
     const d=V.distance(project(m,p.local),p.pt)/pitch;
     s+=p.w*Math.min(.36,d*d);n+=p.w
   }
   return Math.sqrt(s/n)
 }
 function sideOf(base,other){
   const {d}=base,b=other.d;
   if(!R.around[d.f]?.includes(b.f)||d.support?.some(i=>b.support?.includes(i)))return null;
   let best=1.1*Math.min(d.radius,b.radius),side=null;
   for(let i=0;i<4;i++)for(let j=0;j<4;j++){
     const cost=Math.hypot(V.distance(d.shape[i],b.shape[(j+1)%4]),
       V.distance(d.shape[(i+1)%4],b.shape[j]))/Math.SQRT2;
     if(cost<best){best=cost;side=adjacent[i][j]}
   }
   return side
 }

 // Match unused components to projected neighbours. Work in the local
 // cell basis, so a thin foreshortened strip has a narrower search area.
 function fragments(m,available,occupied,used,labels,includeFront=false,minArea=.18){
   const matches=[];
   for(let edge=includeFront?-1:0;edge<4;edge++){
     if(occupied.has(edge))continue;
     const p=planes[edge+1],t=matrix(m,p),a=area(t);
     if(a<52)continue;
     for(let i=0;i<9;i++){
       const [u,v]=cells[i],q=V.proj(t,u,v);
       const [ax,ay]=V.proj(t,u+.5,v),[bx,by]=V.proj(t,u,v+.5);
       const xx=2*(ax-q[0]),xy=2*(ay-q[1]),yx=2*(bx-q[0]),yy=2*(by-q[1]);
       const det=xx*yy-xy*yx;if(det<50)continue;
       for(const f of available){
         if(used.has(f[3])||f[2]**2<det*minArea||f[2]**2>det*1.14)continue;
         const dx=f[0]-q[0],dy=f[1]-q[1];
         const error=Math.hypot(yy*dx-yx*dy,xx*dy-xy*dx)/det;
         if(error>.4)continue;
         if(i===4&&labels[edge]&&f[4]!==labels[edge])continue;
         matches.push({p,i,f,error})
       }
     }
   }
   const taken=new Set(),groups=new Map();
   for(const a of matches.sort((a,b)=>a.error-b.error)){
     const key=a.p.edge*9+a.i;
     if(taken.has(key)||taken.has(a.f))continue;
     taken.add(key);taken.add(a.f);
     if(!groups.has(a.p))groups.set(a.p,[]);
     groups.get(a.p).push(a)
   }
   const points=[],parts=[];
   let support=0;
   for(const [p,list] of groups){
     if(list.length<2)continue;
     const mean=list.reduce((a,h)=>a+h.error,0)/list.length;
     if(mean>.305)continue;
     for(const h of list){
       points.push({local:p.points[h.i],pt:h.f,w:.58});
       support+=1-h.error*1.7
     }
     const cols=new Set(list.map(h=>h.i%3)),rows=new Set(list.map(h=>h.i/3|0));
     parts.push({panel:p,count:list.length,cells:list.map(a=>a.i),corroborated:list.length>=3&&cols.size>=2&&rows.size>=2&&mean<.205})
   }
   return {points,parts,support}
 }
 // At each internal separator search a short distance across the
 // expected gap. A thin dark band flanked by two bright interiors
 // survives even when a finger splits or joins the colour components.
 function separators(m,bits,w){
   const points=[],counts=[0,0,0,0];
   let support=0;
   if(!bits)return {points,counts,support};
   for(const panel of planes){
     const t=matrix(m,panel);
     if(area(t)<110)continue;
     const matches=[],axes=[0,0];
     let total=0;
     for(let axis=0;axis<2;axis++)for(const line of [-.5,.5])for(let i=-1;i<=1;i++){
       const u=axis?i:line,v=axis?line:i;
       const [x,y]=V.proj(t,u,v),[a,b]=V.proj(t,u+(axis?0:.4),v+(axis?.4:0));
       const dx=(a-x)*.1,dy=(b-y)*.1;
       if(Math.hypot(dx,dy)<.48)continue;
       let lo=9,hi=-9;
       for(let j=-8;j<=8;j++){
         const px=Math.round(x+dx*j),py=Math.round(y+dy*j);
         if(px<0||py<0||px>=w||py>=w){lo=-8;break}
         const index=py*w+px;
         if(bits[index>>3]&(1<<(index&7))){lo=Math.min(lo,j);hi=j}
       }
       if(lo<=-8||hi>=8||hi<lo||hi-lo>8)continue;
       const offset=(hi+lo)/2;
       if(Math.abs(offset)>4.5)continue;
       const local=add(panel.c,add(mul(panel.x,u),mul(panel.y,v)));
       matches.push({local,pt:[x+offset*dx,y+offset*dy],w:.32});
       axes[axis]++;total+=1-Math.abs(offset)/6
     }
     if(matches.length<4||!axes[0]||!axes[1])continue;
     points.push(...matches);support+=total;
     if(panel.edge!==-1)counts[panel.edge]=matches.length
   }
   return {points,counts,support}
 }
 // Look perpendicular to a proposed edge for the plastic border. A
 // contour may constrain position along its normal only. A single patch
 // (including a finger) cannot pull a whole edge towards it.
 function borders(m,bits,w){
   const constraints=[],evidence=[0,0,0,0,0];
   let score=0;
   if(!bits)return {constraints,evidence,score};
   const g=geometry(m),pitch=m.f/m.c[2],reach=Math.ceil(pitch*.34);
   for(const {a,b,incident} of g.edges){
     const outer=incident.length===1;
     const dx=g.points[b][0]-g.points[a][0],dy=g.points[b][1]-g.points[a][1];
     const length=Math.hypot(dx,dy);
     if(length<pitch*.95)continue;
     const nx=dy/length,ny=-dx/length,samples=[];
     for(let i=0;i<9;i++){
       const u=(i+1)/10;
       const local=add(mul(vertices[a],1-u),mul(vertices[b],u));
       const [x,y]=project(m,local);
       let first=null,best=Infinity;
       for(let j=-reach;j<=reach;j++){
         const px=Math.round(x+nx*j),py=Math.round(y+ny*j);
         if(px<0||py<0||px>=w||py>=w)break;
         const k=px+py*w;
         if(bits[k>>3]&(1<<(k&7))){first??=j;continue}
         if(first==null)continue;
         const width=j-first,offset=outer?j-.5:(first+j-1)/2;
         if(first>-reach&&width>=Math.max(1,pitch*.025)&&width<=pitch*.27&&
           Math.abs(offset)<Math.min(Math.abs(best),.26*pitch))best=offset;
         first=null
       }
       if(Number.isFinite(best))samples.push({local,x,y,i,offset:best})
     }
     if(samples.length<4)continue;
     const mid=samples.map(s=>s.offset).sort((a,b)=>a-b)[samples.length>>1];
     const inliers=samples.filter(s=>Math.abs(s.offset-mid)<=Math.max(2,pitch*.095));
     if(inliers.length<4||inliers.at(-1).i-inliers[0].i<4)continue;
     const quality=inliers.length/9*(1-Math.abs(mid)/(.37*pitch));
     if(outer)for(const face of incident)evidence[face.index]+=quality;
     score+=quality;
     for(const {local,x,y,offset} of inliers){
       constraints.push({local,pt:[x+nx*offset,y+ny*offset],normal:[nx,ny],w:outer ? .23 : .16})
     }
   }
   return {constraints,evidence,score}
 }
 // Short gaps can still contain plenty of image evidence. Re-register
 // unlabelled patches and internal seams to the last pose, without a
 // single face identity, colour vote or permission to turn the cube.
 function follow(prior,data,w){
   if(!data.dark||!data.fragments||data.fragments.length<5||data.motion>.38)return null;
   const old=prior.m,pitch=old.f/old.c[2];
   const match=fragments(old,data.fragments,new Set(),new Set(),[],true);
   if(match.points.length<5||match.support<3.3)return null;
   const lines=separators(old,data.dark,w);
   if(lines.points.length<5||lines.support<3.2)return null;
   if(match.parts.length===1&&!match.parts[0].corroborated)return null;
   const m=optimise(old,match.points.concat(lines.points),4);
   if(!m||distance(old,m)>.33)return null;
   const error=residual(m,match.points,pitch);
   if(error>.14||Math.abs(Math.log(old.f/m.f))>.16)return null;
   return {m,center:project(m,[0,0,0]),links:[],parts:[],envelope:vertices.map(v=>project(m,v)),
     support:match.points.length,seams:lines.points.length,reliable:false,carried:true,error}
 }
 function solve(poses,data,w,prior=null,lens=1.36*w){
   const rank=({d})=>d.score+.11*d.radius+(d.inferredCentre?-6:0)+(d.partial?-5:0);
   const sorted=poses.filter(({d})=>d.t&&(R.around[d.f]||d.geometryOnly)&&d.n>=4&&d.known>=4&&d.boundary>=.48&&d.radius>0)
     .sort((a,b)=>rank(b)-rank(a)).slice(0,3);
   const base=sorted[0];
   if(!base||base.d.inferredCentre||base.d.n<5||!base.d.geometryOnly&&base.d.quality[4]<.6)return null;
   const d=base.d,main=measurements(d,front);
   if(main.length<5)return null;
   const joins=[];
   for(const other of sorted.slice(1)){
     if(d.geometryOnly||other.d.geometryOnly)continue;
     const p=sideOf(base,other);
     if(!p||joins.some(l=>l.panel.edge===p.edge))continue;
     const obs=measurements(other.d,p);
     if(obs.length>=4)joins.push({pose:other,panel:p,obs})
   }
   const init=seeds(d,w,lens),solutions=[];
   // A wrong edge association should never drag a good face off the
   // image. Try subsets and require independent inliers on every plane.
   for(let subset=(1<<joins.length)-1;subset>=0;subset--){
     const joined=joins.filter((l,j)=>subset&(1<<j));
     const observed=main.concat(...joined.map(l=>l.obs));
     const links=[{pose:base,panel:front},...joined];
     const used=new Set(links.flatMap(l=>l.pose.d.support||[]));
     const occupied=new Set(joined.map(l=>l.panel.edge));
     const rotation=joined.length?(R.around[d.f].indexOf(joined[0].pose.d.f)-joined[0].panel.edge+4)%4:base.k;
     if(joined.some(l=>R.around[d.f][(l.panel.edge+rotation)%4]!==l.pose.d.f))continue;
     const labels=rotation==null?[]:sides.map((_,i)=>R.around[d.f][(i+rotation)%4]);
     const available=data.fragments||[];
     for(const seed of init){
       let m=optimise(seed,observed);
       if(!m||area(matrix(m,front))<64)continue;
       if(residual(m,main,d.radius)>.185)continue;
       const extra=fragments(m,available,occupied,used,labels);
       const lines=separators(m,data.dark,w);
       if(extra.points.length||lines.points.length)m=optimise(m,observed.concat(extra.points,lines.points),4,lens);
       if(!m)continue;
       const rim=borders(m,data.dark,w);
       if(rim.constraints.length){
         m=optimise(m,observed.concat(extra.points,lines.points,rim.constraints),3,lens);
         if(!m)continue
       }
       let err=0,valid=true;
       for(const l of links){
         const face=l.pose.d,t=matrix(m,l.panel),diff=residual(m,l.obs||main,face.radius);
         if(area(t)<.47*face.radius**2||diff>.175||
           V.distance([t[2],t[5]],face.points[4])>.35*face.radius){valid=false;break}
         err+=diff
       }
       if(!valid)continue;
       const center=project(m,[0,0,0]);
       const drift=prior?Math.min(1,distance(prior.m,m)/1.2):0;
       const score=joined.length*1.3+Math.min(extra.support,6)*.075+lines.support*.017+rim.score*.075-err*3-drift*.19;
       solutions.push({m,center,links,extra,lines,rim,score,error:err/links.length,rotation})
     }
     if(solutions.some(s=>s.links.length===joins.length+1))break
   }
   solutions.sort((a,b)=>b.score-a.score);
   const best=solutions[0];
   if(!best)return null;
   // With only a shallow planar view the two tilt directions can be
   // indistinguishable. Protect both silhouettes, draw only supported sides.
   const envelope=vertices.map(p=>project(best.m,p)),tilts=[];
   for(const option of solutions.slice(1)){
     if(best.score-option.score>.105||V.distance(best.center,option.center)<.28*d.radius)continue;
     if(tilts.length<2)tilts.push(option.m);
     envelope.push(...vertices.map(p=>project(option.m,p)))
   }
   const linked=best.links.map(({pose,panel})=>({pose,panel}));
   const parts=best.extra.parts;
   for(const part of parts){
     // A strong two-axis grid can corroborate a very sparse side, but
     // one isolated dark line or a single square cannot produce a trace.
     if(best.lines.counts[part.panel.edge]>=8)part.corroborated=true;
     const pts=best.extra.points.filter(q=>part.panel.points.includes(q.local));
     if(residual(best.m,pts,Math.sqrt(area(matrix(best.m,part.panel))))>.22)part.corroborated=false
   }
   const reliable=best.error<.125&&d.n>=6&&d.known>=5;
   const rejected=sorted.filter(v=>!linked.some(l=>l.pose===v));
   // If another credible surface falls outside the model, leave the
   // whole picture sharp until the estimates agree again.
   const conflict=rejected.some(v=>v.d.n>=6&&v.d.known>=6&&v.d.boundary>.56);
   return {m:best.m,center:best.center,links:linked,parts,envelope,tilts,reliable,conflict,
     borders:best.rim.evidence,sideSeams:best.lines.counts,error:best.error,support:best.extra.points.length,seams:best.lines.points.length,rotation:best.rotation}
 }
 // A centre logo or glare can split a sticker into small components.
 // Count distinct classified samples in its interior, allowing gaps
 // but rejecting mixed colours. Tiny or cropped cells stay unknown.
 function interior(t,i,palette){
   const {step,small,votes}=palette;
   const [u,v]=cells[i],counts=new Uint8Array(7),seen=new Set();
   let ink=0,best=0;
   for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++){
     const [x,y]=V.proj(t,u+a*.095,v+b*.095).map(n=>Math.round(n/step));
     if(x<0||y<0||x>=small||y>=small)continue;
     const j=y*small+x;
     if(seen.has(j))continue;
     seen.add(j);
     const c=votes[j];
     if(!c)continue;
     ink++;counts[c]++;
     if(counts[c]>counts[best])best=c
   }
   return counts[best]>=8&&counts[best]>=.45*seen.size&&counts[best]>=.88*ink?'?URFDLB'[best]:null
 }
 // Reassociate measured patches after the final fit. A side can be
 // readable in part even if a hand or a logo breaks its 3x3 detector.
 // Use no sticker colours, previous pose or predicted labels to fit it.
 function sideReadings(fit,data){
   if(!fit?.reliable||fit.conflict||fit.links.length!==1||fit.error>.115||
      fit.envelope.length!==8||!data.fragments?.length)return [];
   const used=new Set(fit.links[0].pose.d.support);
   const extra=fragments(fit.m,data.fragments,new Set(),used,[],false,.10);
   const sides=[];
   for(const {panel,corroborated} of extra.parts){
     const t=matrix(fit.m,panel);
     if(area(t)<.16*(fit.m.f/fit.m.c[2])**2)continue;
     const cells=[];
     for(const {local,pt} of extra.points){
       const i=panel.points.indexOf(local);
       if(i<0)continue;
       const [x,y]=project(fit.m,local);
       const dx=pt[0]-x,dy=pt[1]-y;
       const miss=Math.hypot(t[4]*dx-t[1]*dy,t[0]*dy-t[3]*dx)/area(t);
       if(miss<(i===4?.22:.31))cells.push({i,color:pt[4]})
     }
     // With a full measured row at the shared edge, look beyond it
     // for the fixed body. These samples never create a standalone
     // grid and cannot enter the initial scan.
     const rim=cells.filter(c=>c.i<3).length;
     if(data.palette&&(rim===3||rim>=2&&corroborated)){
       for(let i=0;i<9;i++){
         if(cells.some(c=>c.i===i))continue;
         const color=interior(t,i,data.palette);
         if(color)cells.push({i,color})
       }
     }
     if(cells.length>=3&&(corroborated||cells.length>=5))sides.push({edge:panel.edge,cells})
   }
   return sides
 }
 // Supply the existing orientation and scan logic with shared boundaries
 // when measured centres and independent sticker sets support a rigid fit.
 // Leave raw t, hits, votes and all unknown stickers untouched. No temporal
 // smoothing here: a previous display pose cannot establish a move.
 function register(faces,data,lens){
   if(faces.length<2||!data.width||data.motion>.42)return {faces};
   const seen=faces.filter(d=>d.quality[4]>=.66&&d.known>=5&&R.around[d.f]);
   if(seen.length<2)return {faces};
   const fit=solve(seen.map(d=>({d})),data,data.width,null,lens);
   if(!fit?.reliable||fit.conflict||fit.links.length<2||fit.error>.105)return {faces};
   const registered=faces.map(d=>{
     const link=fit.links.find(l=>l.pose.d===d);
     if(!link)return d;
     const measured={...d,shape:outline(matrix(fit.m,link.panel))};
     link.pose={d:measured};
     return measured
   });
   return {faces:registered,fit}
 }
 return {solve,register,follow,sideReadings,seeds}
})();
if(typeof module!=='undefined')module.exports=ARPose;
