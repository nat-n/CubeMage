// Pure metric geometry. B contains orthonormal local axes, c is the
// camera-space centre, f the focal length and o the principal point
// in the square sensor crop. Lengths are measured in sticker pitches.
const ARGeometry=(()=>{
 const V=typeof require==='function'?require('./vision.js'):CubeSight;
 const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
 const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const unit=a=>mul(a,1/(Math.hypot(...a)||1));
 const neg=a=>mul(a,-1);
 const clamp=(x,l,h)=>Math.max(l,Math.min(x,h));
 const X=[1,0,0],Y=[0,1,0],Z=[0,0,1];
 const sides=[neg(Y),X,Y,neg(X)];
 const corners=[[-1.5,-1.5],[1.5,-1.5],[1.5,1.5],[-1.5,1.5]];
 const cells=Array.from({length:9},(_,i)=>[i%3-1,(i/3|0)-1]);
 const vertices=[-1.5,1.5].flatMap(x=>corners.map(([y,z])=>[x,y,z]));
 function axes(x,y){
   const z=unit(cross(x,y)),u=unit(add(unit(x),cross(unit(y),z)));
   return [u,cross(z,u),z]
 }
 function transform(B,[x,y,z]){
   return [0,1,2].map(j=>B[0][j]*x+B[1][j]*y+B[2][j]*z)
 }
 function panel(c,x,y,edge=-1,join=-1){
   const point=([u,v])=>add(c,add(mul(x,u),mul(y,v)));
   return {c,x,y,edge,join,points:cells.map(point),corners:corners.map(point)}
 }
 const front=panel(mul(Z,-1.5),X,Y);
 // The paired edges run in opposite directions. These bases put the
 // two endpoints at identical 3D coordinates, even after a 90° reindex.
 const adjacent=sides.map((normal,i)=>{
   let x=neg(sides[(i+1)%4]),y=Z;
   return [0,1,2,3].map(j=>{
     const p=panel(mul(normal,1.5),x,y,i,j);
     [x,y]=[neg(y),x];return p
   })
 });
 // Use vertex indices as the identity of an edge. A shared edge then
 // exists exactly once irrespective of the order of the face detectors.
 const planes=[front,...adjacent.map(row=>row[0])];
 const topology=planes.map(p=>p.corners.map(c=>
   vertices.findIndex(v=>v.every((x,i)=>x===c[i]))));
 function project(m,p){
   const [x,y,z]=add(m.c,transform(m.B,p));
   return [m.o+m.f*x/z,m.o+m.f*y/z]
 }
 function matrix(m,p){
   const [x,y,z]=add(m.c,transform(m.B,p.c));
   const u=transform(m.B,p.x),v=transform(m.B,p.y),s=m.f/z;
   return [s*(u[0]-x*u[2]/z),s*(v[0]-x*v[2]/z),m.o+s*x,
     s*(u[1]-y*u[2]/z),s*(v[1]-y*v[2]/z),m.o+s*y,u[2]/z,v[2]/z]
 }
 function area(t){return t[0]*t[4]-t[1]*t[3]}
 const outline=t=>corners.map(([x,y])=>V.proj(t,x,y));
 // The projected topology is shared by the silhouette measurement and the
 // renderer. Face corners are clockwise in screen space. An edge with two
 // visible incident faces is a ridge, one is part of the outside contour.
 function geometry(m){
   const points=vertices.map(p=>project(m,p)),edges=new Map(),panels=[];
   for(const [index,panel] of planes.entries()){
     const ratio=area(matrix(m,panel))*(m.c[2]/m.f)**2;
     if(ratio<=0)continue;
     const corners=topology[index],face={index,ratio,corners};
     panels.push(face);
     for(let i=0;i<4;i++){
       const a=corners[i],b=corners[(i+1)%4],id=Math.min(a,b)*8+Math.max(a,b);
       if(!edges.has(id))edges.set(id,{id,a,b,incident:[]});
       edges.get(id).incident.push(face)
     }
   }
   return {points,panels,edges:[...edges.values()]}
 }
 // Measure continuity in the image across the entire solid. The centre
 // alone cannot distinguish a reversed tilt or a change of depth.
 function distance(old,m){
   const before=align(old,m);
   const sum=vertices.reduce((s,v)=>s+V.distance(project(before,v),project(m,v))**2,0);
   return Math.sqrt(sum/8)*m.c[2]/m.f
 }
 // A new reference face or grid roll changes only the coordinate names.
 // Pick the closest of the 24 proper symmetries before interpolating.
 function align(old,m){
   let best=-Infinity,B;
   for(const u of old.B)for(const v of old.B){
     if(u===v)continue;
     for(const i of [-1,1])for(const j of [-1,1]){
       const a=mul(u,i),b=mul(v,j),z=cross(a,b);
       const score=dot(a,m.B[0])+dot(b,m.B[1])+dot(z,m.B[2]);
       if(score>best){best=score;B=[a,b,z]}
     }
   }
   return {...old,B}
 }
 function blend(a,b,t){
   if(t>=1)return b;
   const mix=(p,q)=>add(mul(p,1-t),mul(q,t));
   const B=axes(mix(a.B[0],b.B[0]),mix(a.B[1],b.B[1]));
   const f=a.f*(1-t)+b.f*t;
   const c=mix(a.c,b.c);
   c[2]=f*((1-t)*a.c[2]/a.f+t*b.c[2]/b.f);
   return {o:b.o,c,B,f}
 }
 return {add,mul,dot,cross,unit,clamp,axes,transform,front,adjacent,planes,sides,
   vertices,cells,project,matrix,area,outline,geometry,distance,align,blend}
})();
if(typeof module!=='undefined')module.exports=ARGeometry;
