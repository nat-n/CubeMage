/* Local 3x3 lattice detector. Work on a square preview, in image coordinates.
   Sticker components propose two projected lattice directions. Re-fit the
   best grids with a perspective transform, then sample their interiors. */
const CubeSight=(()=>{
 const names='?URFDLB', all='URFDLB';
 function classify(r,g,b){
   const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
   if(hi<45||hi<72&&d<26)return 0;
   if(d<hi*.245)return hi>=85?1:0;
   const h=(hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d)*60;
   if(h<13||h>300)return 5;
   if(h<41)return 2;
   if(h<79)return 4;
   if(h<172)return 6;
   return 3;
 }
 const diff=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
 // Estimate illuminant from bright, nearly neutral patches surrounded
 // by comparable sticker components. Work in channel ratios, so shadows
 // affect the exposure but don't get counted as a change of hue.
 function balance(points){
   const whites=[];
   for(const p of points){
     const [r,g,b]=p.rgb,hi=Math.max(r,g,b),lo=Math.min(r,g,b);
     if(hi<112||lo<hi*.61||p.density<.68||Math.abs(g-(r+b)/2)>.137*hi)continue;
     // Exclude skin, logos and the background outside the lattice.
     if(r>b*1.29&&g<r*.86)continue;
     let n=0;
     for(const q of points)if(q!==p&&q.side>.52*p.side&&q.side<p.side*1.82&&
          Math.hypot(q.x-p.x,q.y-p.y)<2.48*p.side)n++;
     // A bright gap beside a cube also has neighbours. It lacks the
     // enclosing dark rim of a sticker. Require that rim in the image.
     if(n>=3&&p.rim>=10)whites.push([r/g,b/g])
   }
   if(!whites.length)return;
   const median=i=>whites.map(c=>c[i]).sort((a,b)=>a-b)[whites.length>>1];
   const r=median(0),b=median(1);
   // A red cast with almost equal green and blue is often a hand.
   // Only correct a clear daylight or tungsten slope across channels.
   const cool=r<.93&&b>1.035&&b-r>.165;
   const warm=r>1.055&&b<.89&&r-b>.19&&whites.length>=2;
   if(!cool&&!warm)return;
   if(whites.filter(c=>Math.abs(r-c[0])+Math.abs(b-c[1])<.15).length<whites.length*.6)return;
   const gain=v=>Math.min(1.36,Math.max(.78,1/v));
   return [gain(r),1,gain(b)]
 }
 function balanced(identify,gain){
   if(!gain)return identify;
   return (r,g,b)=>identify(r*gain[0],g,b*gain[2])
 }
 const directions=Array.from({length:12},(_,n)=>[Math.cos(n*Math.PI/6),Math.sin(n*Math.PI/6)]);
 // A warm white sticker can look like a hand near the lens. Colour
 // voting needs several independent patches as a local reference.
 const warmWhite=(r,g,b)=>r>112&&r>=g&&g>r*.755&&b>r*.655&&b<=r&&Math.abs(g-b)<.135*r;
 // Reflected light raises all three channels in the black dividers.
 // Only use these wider colour ranges inside a grid with measured haze.
 // A warm yellow can sit just below 41 degrees. Red and orange compress
 // towards one another, but the orange still has a larger green channel.
 function hazyInk(r,g,b,base){
   const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
   if(hi===r&&d>.40*r){
     if(g>.68*r&&g-b>.59*d&&r>=110)return 4;
     if(g-b>.155*d&&g>.31*r&&b<.41*r)return 2;
     if(g<.52*r&&g-b<=.155*d&&b<.53*r&&Math.abs(g-b)<.14*r)return 5
   }
   if(hi>106&&lo>.735*hi&&g>.81*hi&&Math.abs(g-b)<.115*hi&&r>=g)return 1;
   if(hi===g&&g>85&&d>.21*hi&&g-r>.17*hi&&g-b>.08*hi)return 6;
   return base(r,g,b)
 }
 const floors=new Uint8Array(12);
 const neutral=(r,g,b,hi,lo)=>hi-lo<25||b===hi&&r===lo&&hi-lo<40;
 function rim(data,w,c){
   let count=0,lifted=0,black=0;
   const limit=Math.min(106,Math.max(...c.rgb)-22);
   for(const [u,v] of directions){
     let floor=256,low=0,grey=false;
     for(let k=.32*c.side;k<=1.12*c.side;k+=1.5){
       let x=Math.round(c.x+k*u),y=Math.round(c.y+k*v);
       if(x<0||x>=w||y<0||y>=w)break;
       const i=(w*y+x)*4;
       const r=data[i],g=data[i+1],b=data[i+2],hi=Math.max(r,g,b);
       if(hi>=floor)continue;
       const lo=Math.min(r,g,b);
       const greyPixel=neutral(r,g,b,hi,lo);
       if(hi<64||hi<limit&&greyPixel){floor=hi;low=lo;grey=greyPixel}
     }
     if(floor<256){
       floors[count++]=floor;
       if(floor<64)black++;
       if(low>=19&&grey&&floor<limit)lifted++
     }
   }
   c.haze=lifted>=4&&lifted*2>=count;
   c.floor=c.haze?floors.subarray(0,count).sort()[count>>1]:0;
   c.rim=black;
   c.relative=count
 }
 // A single bright edge near a hand is not an exposure reference.
 // Look for a group of sticker-sized patches with a common black level.
 // Keep the strict dark-plastic test everywhere else.
 function calibrate(data,w,points,base=ink){
   for(const p of points)rim(data,w,p);
   const lifted=points.filter(p=>p.haze&&p.floor>24&&p.relative>=6&&p.side>=10);
   for(const p of lifted){
     const group=lifted.filter(q=>q.side>.53*p.side&&q.side<1.8*p.side&&
       (p.x-q.x)**2+(p.y-q.y)**2<9*p.area);
     if(group.length>=6)for(const q of group)q.adapt=true
   }
   for(const p of points)if(p.adapt)p.rim=p.relative;
   const gain=balance(points);
   const identify=balanced(base,gain);
   const pale=lifted.filter(p=>p.adapt&&p.rim>=9&&p.density>.68&&warmWhite(...p.rgb));
   // The black plastic must separate several similar bright patches.
   // Never relax skin rejection on the strength of one pale region.
   const cluster=pale.some(p=>pale.filter(q=>q.side>.58*p.side&&q.side<1.72*p.side&&
     (p.x-q.x)**2+(p.y-q.y)**2<10*p.area&&diff(p.rgb,q.rgb)<40).length>=4);
   const normal=balanced((r,g,b)=>hazyInk(r,g,b,base),gain);
   const ambient=cluster?(r,g,b)=>warmWhite(r,g,b)?1:normal(r,g,b):normal;
   return {gain,identify,ambient}
 }
 function seamLimit(m){
   let n=0,peak=0;
   for(const p of m.cells)if(p?.adapt){n++;peak=Math.max(peak,p.floor)}
   return n>=Math.max(4,m.n*.55)?Math.min(106,peak+15):0
 }
 function separator(data,i,limit){
   const r=data[i],g=data[i+1],b=data[i+2],hi=Math.max(r,g,b);
   return hi<68||hi<limit&&neutral(r,g,b,hi,Math.min(r,g,b))
 }
 function components(data,w){
   const n=w*w,labels=new Uint8Array(n),queue=new Int32Array(n);
   for(let k=0;k<n;k++){
     const j=k*4;labels[k]=classify(data[j],data[j+1],data[j+2])
   }
   
   // Split stickers joined by shadows or by a thin dark plastic seam.
   for(let i=w*2+2;i<n-w*2-2;i++){
     if(!labels[i])continue;
     const j=i*4,r=data[j],g=data[j+1],b=data[j+2],hi=Math.max(r,g,b);
     // A backlit webcam can tint the black dividers blue enough to
     // connect adjacent blue stickers. Split at the drop in chroma
     // even when the change in brightness is small.
     const cool=labels[i]===3&&hi<115&&r>36&&b-r<48&&i>=4*w&&i<n-4*w&&i%w>=4&&i%w<w-4;
     for(let d=0;d<4;d++){
       let k=j+(d===0?-8:d===1?8:d===2?-8*w:8*w);
       if(Math.max(data[k]-r,data[k+1]-g,data[k+2]-b)>hi*.31+3||
          cool&&data[2*k-j+2]-data[2*k-j]>b-r+17){labels[i]=0;break}
     }
   }
   let pieces=[];
   for(let k=0;k<n;k++){
     const col=labels[k];if(!col)continue;
     let loX=w,loY=w,hiX=0,hiY=0,sx=0,sy=0,xx=0,xy=0,yy=0;
     let head=0,tail=1;queue[0]=k;labels[k]=0;
     while(head<tail){
       const p=queue[head++],y=p/w|0,x=p-y*w;
       if(x<loX)loX=x;if(x>hiX)hiX=x;if(y<loY)loY=y;if(y>hiY)hiY=y;
       sx+=x;sy+=y;xx+=x*x;xy+=x*y;yy+=y*y;
       for(let d=0;d<4;d++){
         const q=d===0?p-1:d===1?p+1:d===2?p-w:p+w;
         if((!x&&d===0)||(x===w-1&&d===1)||labels[q]!==col)continue;
         const a=p*4,b=q*4;
         if(Math.max(Math.abs(data[a]-data[b]),Math.abs(data[a+1]-data[b+1]),Math.abs(data[a+2]-data[b+2]))>41)continue;
         labels[q]=0;queue[tail++]=q;
       }
     }
     const dx=hiX-loX+1,dy=hiY-loY+1,fill=tail/(dx*dy);
     if(tail<64||tail>n*.158||fill<.265||dx<6||dy<6)continue;
     const x=sx/tail,y=sy/tail;
     xx=xx/tail-x*x;yy=yy/tail-y*y;xy=xy/tail-x*y;
     const a=xx+yy,b=Math.hypot(xx-yy,2*xy);
     if(b>.934*a)continue;
     const density=tail/(6*Math.sqrt((a-b)*(a+b)));
     if(density<.49)continue;
     // A logo or a reflection can sit right over the centroid. Use
     // points from the connected component itself for the initial filter.
     let cr=0,cg=0,cb=0;
     for(let j=0;j<9;j++){
       const a=queue[Math.floor((j+.5)*tail/9)]*4;
       cr+=data[a];cg+=data[a+1];cb+=data[a+2]
     }
     pieces.push({x,y,id:k,area:tail,side:Math.sqrt(tail),color:names[col],rgb:[cr/9,cg/9,cb/9],fill,density})
   }
   return pieces.sort((a,b)=>b.area-a.area).slice(0,60)
 }
 const grid=Array.from({length:9},(_,i)=>[i%3-1,(i/3|0)-1]);
 const quad=[[-1.5,-1.5],[1.5,-1.5],[1.5,1.5],[-1.5,1.5]];
 function proj(t,x,y){
   const z=1+t[6]*x+t[7]*y;
   return [(t[0]*x+t[1]*y)/z+t[2],(t[3]*x+t[4]*y)/z+t[5]]
 }
 function distance(p,q){return Math.hypot(p[0]-q[0],p[1]-q[1])}
 // Least squares in local image coordinates. The two projective terms
 // have a small prior toward zero so partial rows don't skew the fit.
 function fit(cells,prior=.035){
   const mat=Array.from({length:8},()=>new Float64Array(9));
   let x0=0,y0=0,n=0,area=0;
   for(let c of cells)if(c){x0+=c.x;y0+=c.y;area+=c.area;n++}
   x0/=n;y0/=n;
   const put=row=>{for(let i=0;i<8;i++)if(row[i])for(let j=0;j<9;j++)mat[i][j]+=row[i]*row[j]};
   cells.forEach((c,i)=>{
     if(!c)return;
     let [a,b]=grid[i],x=c.x-x0,y=c.y-y0;
     put([a,b,1,0,0,0,-x*a,-x*b,x]);put([0,0,0,a,b,1,-y*a,-y*b,y])
   });
   mat[6][6]+=prior*area;mat[7][7]+=prior*area;
   for(let i=0;i<8;i++){
     const row=mat[i],d=row[i];
     if(Math.abs(d)<1e-7)return;
     for(let j=i;j<=8;j++)row[j]/=d;
     for(let k=0;k<8;k++)if(k!==i){
       let f=mat[k][i];for(let j=i;j<=8;j++)mat[k][j]-=f*row[j]
     }
   }
   let t=mat.map(row=>row[8]);
   if(Math.abs(t[6])+Math.abs(t[7])>.215)return;
   t[0]-=t[2]*t[6];t[1]-=t[2]*t[7];t[3]-=t[5]*t[6];t[4]-=t[5]*t[7];t[2]+=x0;t[5]+=y0;
   return t
 }
 function propose(points,partial=false){
   const sets=new Map();
   for(let a of points){
     const near=[];
     for(let b of points){
       if(a===b||b.area<a.area*.36||b.area>a.area*2.8)continue;
       const x=b.x-a.x,y=b.y-a.y,d=Math.hypot(x,y);
       if(partial&&d>a.side*1.70&&d<a.side*3.5)near.push({x:x/2,y:y/2,d:d/2});
       if(d<a.side*.55||d>a.side*2.4)continue;
       near.push({x,y,d})
     }
     near.sort((a,b)=>a.d-b.d);near.length=Math.min(near.length,partial?16:10);
     for(let u of near){
       if(Math.abs(u.y)>Math.abs(u.x)*(partial?1.8:1.22))continue;
       const ux=Math.sign(u.x)*u.x,uy=Math.sign(u.x)*u.y;
       for(let v of near){
         if(Math.abs(v.x)>Math.abs(v.y)*1.85||u===v)continue;
         const vx=Math.sign(v.y)*v.x,vy=Math.abs(v.y),det=ux*vy-uy*vx;
         if(det<(partial?.49:.65)*u.d*v.d||a.area/det<(partial?.225:.3)||a.area/det>1.12||Math.min(u.d,v.d)/Math.max(u.d,v.d)<.32)continue;
         const candidates=[];
         for(let b of points){
           if(b.area<(partial?.185:.26)*det||b.area>1.42*det)continue;
           const dx=b.x-a.x,dy=b.y-a.y,x=(dx*vy-dy*vx)/det,y=(dy*ux-dx*uy)/det,i=Math.round(x),j=Math.round(y);
           if(Math.abs(i)>2||Math.abs(j)>2||(x-i)**2+(y-j)**2>.32**2)continue;
           candidates.push({i,j,b})
         }
         if(candidates.length<(partial?4:5))continue;
         for(let ox=-1;ox<=1;ox++)for(let oy=-1;oy<=1;oy++){
           const cells=Array(9).fill(null);let n=0,cols=0,rows=0;
           for(const {i,j,b} of candidates){
             const x=i-ox+1,y=j-oy+1;
             if(x<0||y<0||x>2||y>2||cells[x+y*3])continue;
             n++;cells[x+y*3]=b;cols|=1<<x;rows|=1<<y
           }
           if(partial?n<4||!(cols&(cols-1))||!(rows&(rows-1)):n<5||cols!==7||rows!==7)continue;
           let key=cells.map(c=>c?.id??'').join(',');
           if(!sets.has(key))sets.set(key,{cells,n})
         }
       }
     }
   }
   return [...sets.values()].sort((a,b)=>b.n-a.n).slice(0,partial?260:70)
 }
 function match(points,t,minimum=6,minArea=.32){
   let cells=[],error=0,n=0;
   let area=t[0]*t[4]-t[1]*t[3];if(area<145)return;
   for(let [x,y] of grid){
     const [px,py]=proj(t,x,y),a=area/(1+t[6]*x+t[7]*y)**3;
     let best=.22**2*a,pick=null;
     for(const p of points){
       const d=(p.x-px)**2+(p.y-py)**2;
       if(d<best&&p.area>minArea*a&&p.area<1.12*a){best=d;pick=p}
     }
     if(pick){error+=best/a;n++}
     cells.push(pick)
   }
   if(n<minimum)return;
   return {cells,n,area,rms:Math.sqrt(error/n)}
 }
 function rgbAt(data,w,p){
   let x=Math.round(p[0]),y=Math.round(p[1]);if(x<0||x>=w||y<0||y>=w)return [0,0,0];
   let k=4*(y*w+x);return [data[k],data[k+1],data[k+2]]
 }
 // A vote comes from a patch, not a pixel. Space patches in face
 // coordinates so perspective and foreshortening do not bias coverage.
 const patches=grid.filter(([x,y])=>x||y).concat([[0,0]]).map(([x,y])=>
   [[0,0],[.052,0],[-.052,0],[0,.052],[0,-.052]].map(([u,v])=>[x*.265+u,y*.265+v]));
 function ink(r,g,b){
   const id=classify(r,g,b);
   // Ignore weak orange/red highlights common on the hand holding the cube.
   return (id===2||id===5)&&g>r*.39&&b>r*.44?0:id
 }
 // Average only pixels with similar chromaticity. Brightness can vary
 // across a shadow. Two colours across a seam must never invent a third.
 // Preallocate patch scratch space, reused synchronously per worker.
 const taps=new Float32Array(5*6),regions=new Float32Array(9*6);
 const votes=new Uint8Array(7),labels=new Uint8Array(9),coverage=new Uint8Array(7);
 const flanks=[5,4,6,1,2,9,8,10,0]; // left, right, top, bottom bitmask
 function stable(group,n){
   let a=0,b=0,c=0,q=0;
   for(let k=0;k<n*6;k+=6){
     const x=group[k+3],y=group[k+4],z=group[k+5];
     a+=x;b+=y;c+=z;q+=x*x+y*y+z*z
   }
   return n*q-(a*a+b*b+c*c)<n*n*.010
 }
 function mean(group,n,keep=0){
   let r=0,g=0,b=0,count=0;
   for(let i=0;i<n;i++){
     if(keep&&labels[i]!==keep)continue;
     const k=i*6;count++;r+=group[k];g+=group[k+1];b+=group[k+2]
   }
   return [r/count,g/count,b/count]
 }
 // For a mixed patch try one local cluster. A single hot pixel or
 // one point over a seam need not discard the entire patch.
 function patchMean(n){
   if(stable(taps,n))return mean(taps,n);
   for(let i=0;i<6*n;i+=6){
     let count=0,r=0,g=0,b=0;
     for(let j=0;j<6*n;j+=6){
       const x=taps[i+3]-taps[j+3],y=taps[i+4]-taps[j+4],z=taps[i+5]-taps[j+5];
       if(x*x+y*y+z*z>.021)continue;
       count++;r+=taps[j];g+=taps[j+1];b+=taps[j+2]
     }
     if(count>=3)return [r/count,g/count,b/count]
   }
 }
 function put(group,i,r,g,b){
   const k=i*6,v=Math.max(r,g,b)||1;
   group[k]=r;group[k+1]=g;group[k+2]=b;
   group[k+3]=r/v;group[k+4]=g/v;group[k+5]=b/v
 }
 const unknown={color:'?',q:0,rgb:null};
 function sample(data,w,t,x,y,center=false,identify=ink,wantRGB=true,partial=false){
   const zones=center?8:9;
   votes.fill(0);coverage.fill(0);
   let valid=0,best=0;
   for(let z=0;z<zones;z++){
     let n=0;
     for(const [a,b] of patches[z]){
       const u=x+a,v=y+b,den=1+t[6]*u+t[7]*v;
       const px=Math.round((t[0]*u+t[1]*v)/den+t[2]),py=Math.round((t[3]*u+t[4]*v)/den+t[5]);
       if(px<0||py<0||px>=w||py>=w)continue;
       const i=(py*w+px)*4,r=data[i],g=data[i+1],blue=data[i+2];
       if(Math.max(r,g,blue)<44)continue;
       put(taps,n++,r,g,blue)
     }
     if(n<3)continue;
     const rgb=patchMean(n);if(!rgb)continue;
     const id=identify(...rgb);
     if(!id)continue;
     put(regions,valid,...rgb);
     labels[valid++]=id;coverage[id]|=flanks[z];
     if(++votes[id]>votes[best])best=id
   }
   if(valid<5){
     // Partial regions carry too little weight to label a scan. Supply
     // them only as weak cues to a previously registered video pose.
     if(!partial||valid<3||votes[best]!==valid||!stable(regions,valid))return unknown;
     return {color:names[best],q:valid===4?.57:.48,rgb:null}
   }
   // A smooth colour can straddle a hue threshold. Pool it before
   // classification. For a mixed surface keep only the majority colour.
   const uniform=stable(regions,valid),count=uniform?valid:votes[best];
   if(count<5||count*3<valid*2||!uniform&&coverage[best]!==15)return unknown;
   const rgb=mean(regions,valid,uniform?0:best),id=identify(...rgb);
   if(!id||!uniform&&id!==best)return unknown;
   return {color:names[id],q:.55*count/zones+.45*count/valid,rgb:wantRGB?rgb:null}
 }
 function inspect(data,w,t,m,identify=ink){
   const shape=quad.map(p=>proj(t,...p));
   if(shape.some(([x,y])=>x<-w*.08||y<-w*.08||x>w*1.08||y>w*1.08))return;
   const radius=Math.sqrt(m.area);
   if(m.rms>.11)return;
   const samples=grid.map(([x,y],i)=>sample(data,w,t,x,y,i===4,identify));
   // A covered sticker can still belong to a sound grid. Keep the
   // outline while withholding uncertain colours from the tracker.
   let agreement=0,conflicts=0;
   for(let i=0;i<9;i++){
     if(!m.cells[i]||!samples[i].rgb)continue;
     if(names[identify(...m.cells[i].rgb)]===samples[i].color)agreement++;else conflicts++
   }
   if(conflicts>1||agreement<(samples[4].rgb?5:6))return;
   // A genuine lattice has separators or colour transitions between
   // neighbours. Check the gaps as well as consistency inside the tiles.
   let boundaries=0,seen=0;
   for(let i=0;i<9;i++)for(let d of [1,3]){
     if(d===1?i%3===2:i>5)continue;
     let a=samples[i].rgb,b=samples[i+d].rgb;if(!a||!b)continue;
     const [x,y]=grid[i],dx=d===1?1:0,dy=1-dx;
     let strength=diff(a,b);
     for(let j=-3;j<=3;j++){
       const f=.5+.025*j,p=proj(t,x+f*dx,y+f*dy),rgb=rgbAt(data,w,p);
       strength=Math.max(strength,Math.min(diff(a,rgb),diff(b,rgb)))
     }
     boundaries+=Math.min(1,strength/50);seen++
   }
   if(seen<3||boundaries/seen<.63)return;
   let colors=samples.map(s=>s.color).join('');
   if(colors.split('?').length>5)return;
   const score=m.n+agreement*.36+boundaries/seen+.1*radius/w-16*m.rms;
   return {f:colors[4],colors,shape,radius,points:grid.map(p=>proj(t,...p)),score,n:m.n,rms:m.rms,rgb:samples.map(x=>x.rgb),quality:samples.map(s=>s.q)}
 }
 function detect(data,w){
   const points=components(data,w);
   if(points.length<6)return [];
   const {identify,ambient}=calibrate(data,w,points);
   let found=[],tested=new Set();
   for(const {cells} of propose(points)){
     const rough=fit(cells),m=rough&&match(points,rough);
     if(!m)continue;
     const key=m.cells.map(c=>c?.id??'').join(',');
     if(tested.has(key))continue;tested.add(key);
     const t=fit(m.cells),refined=t&&match(points,t);
     if(!refined)continue;
     const item=inspect(data,w,t,refined,seamLimit(refined)?ambient:identify);
     if(item){item.support=refined.cells.filter(Boolean).map(p=>p.id);found.push(item)}
   }
   const out=[];
   for(let item of found.sort((a,b)=>b.score-a.score)){
     if(out.some(o=>distance(o.points[4],item.points[4])<Math.max(o.radius,item.radius)*1.92||o.f===item.f||item.support.some(id=>o.support.includes(id))))continue;
     out.push(item);if(out.length===3)break
   }
   return out
 }
 return {detect,sample,components,propose,classify,fit,match,inspect,proj,distance,balance,balanced,calibrate,seamLimit,separator}
})();
if(typeof module!=='undefined')module.exports=CubeSight;
