// Face turns in the centre frame. Run only inside the solver worker or
// the offline test harness. All transition tables derive from the same
// cubie permutations as the player, independent of the teaching plans.
const CubeMageSolver=(()=>{
'use strict';
const Model=typeof require==='function'?require('./vendor/cube.js'):Cube;
const F='URFDLB',names=[...F].flatMap(f=>[f,f+'2',f+"'"]);
const moves=names.map(m=>new Model().move(m));
const phase2=[0,1,2,9,10,11,4,7,13,16];
const all=moves.map((_,i)=>i);
const allowed=Array.from({length:7},(_,prev)=>all.filter(m=>{
  const f=m/3|0;
  // Opposite faces commute. Order them by face index.
  return prev===6||f!==prev&&prev!==f+3
}));
const allowed2=allowed.map(row=>row.filter(m=>phase2.includes(m)));
const edges='UR UF UL UB DR DF DL DB FR FL BL BR'.split(' ');
const corners='URF UFL ULB UBR DFR DLF DBL DRB'.split(' ');
const axes=['URFDLB','RFULBD','FURBDL'];
const translated=axes.map(map=>all.map(m=>3*F.indexOf(map[m/3|0])+m%3));
const undo=m=>m+2-2*(m%3);
const back=(row,a,inv)=> {
  const out=row.map(m=>translated[a].indexOf(m));
  return inv?out.reverse().map(undo):out
};
const strings=row=>row.map(m=>names[m]);
function transform(list,map){
  const pos=[],shift=[];
  for(const label of list){
    const next=[...label].map(k=>map[F.indexOf(k)]);
    const i=list.findIndex(s=>next.every(c=>s.includes(c)));
    pos.push(i);shift.push(list[i].indexOf(next[0]))
  }
  return {pos,shift}
}
function rotate(c,map){
  const out=new Model();
  for(const [list,key,n] of [[edges,'e',2],[corners,'c',3]]){
    const {pos,shift}=transform(list,map);
    for(let i=0;i<pos.length;i++){
      const id=c[key+'p'][i];
      out[key+'p'][pos[i]]=pos[id];
      out[key+'o'][pos[i]]=(c[key+'o'][i]+shift[i]-shift[id]+n)%n
    }
  }
  return out
}
function inverse(c){
  const out=new Model();
  for(const k of ['c','e']){
    const n=k==='e'?2:3;
    c[k+'p'].forEach((id,i)=>{
      out[k+'p'][id]=i;out[k+'o'][id]=(n-c[k+'o'][i])%n
    })
  }
  return out
}
function maskIndex(){
  const masks=[],index=new Uint16Array(4096);
  for(let i=4095;i>=0;i--){
    let n=0;
    for(let j=i;j;j&=j-1)n++;
    if(n===4){index[i]=masks.length;masks.push(i)}
  }
  return {masks,index}
}
const {masks,index}=maskIndex();
function digits(x,n,b){
  const a=[],last=n-1;
  let sum=0;
  for(let j=0;j<last;j++){a[j]=x%b;x=x/b|0;sum+=a[j]}
  a[last]=(b-sum%b)%b;
  return a
}
function number(a,b){
  let x=0;
  for(let i=a.length-2;i>=0;i--)x=x*b+a[i];
  return x
}
function coord(c){
  let mask=0;
  for(let i=0;i<12;i++)if(c.ep[i]>=8)mask|=1<<i;
  return [number(c.co,3),number(c.eo,2),index[mask]]
}
function permutation(x,n){
  const pool=Array.from({length:n},(_,i)=>i),out=[];
  for(let j=n;j>0;j--){out.push(pool.splice(x%j,1)[0]);x=x/j|0}
  return out
}
function rank(a,n=a.length,offset=0){
  let x=0;
  for(let i=n-2;i>=0;i--){
    let below=0;
    for(let j=i+1;j<n;j++)below+=a[offset+j]<a[offset+i];
    x=x*(n-i)+below
  }
  return x
}
function orientationTable(count,key,n,b){
  const table=new Uint16Array(count*18);
  for(let i=0;i<count;i++){
    const a=digits(i,n,b);
    for(let m=0;m<18;m++){
      const move=moves[m],p=move[key+'p'],o=move[key+'o'];
      let x=0;
      for(let j=n-2;j>=0;j--)x=x*b+(a[p[j]]+o[j])%b;
      table[18*i+m]=x
    }
  }
  return table
}
function sliceTable(){
  const table=new Uint16Array(495*18);
  for(let i=0;i<495;i++)for(let m=0;m<18;m++){
    let next=0;
    for(let j=0;j<12;j++)next|=((masks[i]>>moves[m].ep[j])&1)<<j;
    table[18*i+m]=index[next]
  }
  return table
}
function permTable(key,n,offset=0){
  const count=n===8?40320:24,table=new Uint16Array(count*18),out=[];
  const row=key==='cp'?all:phase2;
  for(let i=0;i<count;i++){
    const a=permutation(i,n);
    for(const m of row){
      const p=moves[m][key];
      for(let j=0;j<n;j++)out[j]=a[p[j+offset]-offset];
      table[18*i+m]=rank(out,n)
    }
  }
  return table
}
// BFS switches to examining the remaining unvisited vertices when the
// frontier has filled most of the space. No queue or object per state.
function distances(a,b,row){
  const n=b.length/18,sz=a.length/18*n,dist=new Uint8Array(sz).fill(255);
  dist[0]=0;
  let left=sz-1;
  for(let d=0;left;d++){
    const before=left,reverse=left<sz*.45,find=reverse?255:d;
    for(let i=0;i<sz;i++)if(dist[i]===find){
      const x=i/n|0,u=x*18,v=(i-x*n)*18;
      for(let j=0;j<row.length;j++){
        const m=row[j],idx=a[u+m]*n+b[v+m];
        if(reverse){
          if(dist[idx]!==d)continue;
          dist[i]=d+1;left--;break
        }
        if(dist[idx]===255){dist[idx]=d+1;left--}
      }
    }
    if(before===left)throw Error('Disconnected coordinate table')
  }
  return dist
}
let co,eo,sl,cs,es,ce,cp,ep,sp,cps,eps,cpd;
function init(){
  if(eps)return;
  co=orientationTable(2187,'c',8,3);eo=orientationTable(2048,'e',12,2);sl=sliceTable();
  cs=distances(co,sl,all);es=distances(eo,sl,all);ce=distances(co,eo,all);
  cp=permTable('cp',8);ep=permTable('ep',8);sp=permTable('ep',4,8);
  cpd=distances(cp,new Uint16Array(18),all);
  cps=distances(cp,sp,phase2);eps=distances(ep,sp,phase2)
}
const lower=(a,b,c)=>Math.max(cs[a*495+c],es[b*495+c],ce[a*2048+b]);
function verify(c,seq){
  return Array.isArray(seq)&&seq.every(m=>names.includes(m))&&c.clone().move(seq.join(' ')).isSolved()
}
// Search both the cube and its inverse with three choices of middle
// slice. The budget limits improvement work, never solution validity.
function fast(c,{budget=3500000,goal=19,progress=()=>{}}={}){
  if(c.isSolved())return [];
  init();
  const path=new Int8Array(32);
  let best=null,used=0,limit=0,root,axis,inv,cut;
  function found(n){
    const row=back(Array.from(path.subarray(0,n)),axis,inv);
    if(best&&row.length>=best.length)return;
    best=strings(row);
    if(!verify(c,best))throw Error('Invalid two-phase path');
    progress(best)
  }
  function finish(a,b,s,r,p,prev){
    if(!r){if(!(a|b|s))found(p);return}
    const row=allowed2[prev],next=r-1;
    for(let j=0;j<row.length;j++){
      if(++used>limit)return;
      const m=row[j],x=cp[a*18+m],z=sp[s*18+m];
      if(cps[x*24+z]>next)continue;
      const y=ep[b*18+m];
      if(eps[y*24+z]>next)continue;
      path[p]=m;
      finish(x,y,z,next,p+1,m/3|0);
      if(best&&p+r>=best.length)return
    }
  }
  function bridge(p,prev){
    const cube=root.clone();
    for(let i=0;i<p;i++)cube.multiply(moves[path[i]]);
    const a=rank(cube.cp),b=rank(cube.ep,8),s=rank(cube.ep,4,8);
    const max=Math.min(cut,(best?best.length-1:30)-p);
    for(let d=Math.max(cps[a*24+s],eps[b*24+s]);d<=max&&used<limit;d++){
      finish(a,b,s,d,p,prev);
      if(best&&p+d>=best.length)return
    }
  }
  function first(a,b,s,r,p,prev,dist){
    if(!r){bridge(p,prev);return}
    const row=allowed[prev],next=r-1;
    for(let j=0;j<row.length;j++){
      if(++used>limit||best&&best.length<=goal)return;
      const m=row[j],x=co[a*18+m],z=sl[s*18+m];
      if(cs[x*495+z]>next)continue;
      const y=eo[b*18+m];
      if(es[y*495+z]>next||ce[x*2048+y]>next)continue;
      if(!(x|y|z)&&next>0&&next<5)continue;
      path[p]=m;
      const dist2=packed?strong(x,y,z,dist):0;
      if(dist2<=next)first(x,y,z,next,p+1,m/3|0,dist2)
    }
  }
  const variants=[];
  for(const flip of [false,true])for(let a=0;a<3;a++){
    const position=rotate(flip?inverse(c):c,axes[a]),start=coord(position);
    variants.push({position,start,flip,a,min:packed?strong(...start):lower(...start)})
  }
  variants.sort((a,b)=>a.min-b.min);
  for(const cap of [11,13,15,18]){
    cut=cap;
    for(const v of variants){
      if(best&&(best.length<=goal||used>=budget))return best;
      root=v.position;axis=v.a;inv=v.flip;
      limit=used+(cap===11?budget/7:cap===13?budget/3:cap===15?budget:Infinity);
      if(best)limit=Math.min(limit,budget);
      for(let d=v.min;d<=12&&used<limit;d++){
        first(...v.start,d,0,6,v.min);
        if(best&&(best.length<=goal||used>=budget))return best;
        if(cap===18&&best)return best
      }
    }
  }
  if(!best)throw Error('No two-phase route');
  return best
}

// Joint flip, slice and twist distances. Reduce the first two coordinates
// by the 16 symmetries preserving the U/D axis. A reflection reverses
// twists. Exchanging R and F changes the flip convention of slice edges.
const classes=64430,size=classes*2187;
let canonical,conjugate,reps,stabilizers,packed;
function symmetry(){
  if(canonical)return;
  const syms=[];
  for(const u of ['U','D'])for(const r of ['R','L','F','B']){
    const side='RFLB',j=side.indexOf(r);
    for(const sign of [1,-1]){
      const map=u+r+side[(j+sign+4)%4]+(u==='U'?'D':'U')+side[(j+2)%4]+side[(j+sign+2)%4];
      syms.push({map,e:transform(edges,map),c:transform(corners,map),sign:sign*(u==='U'?1:-1)})
    }
  }
  canonical=new Uint32Array(495*2048).fill(0xffffffff);
  conjugate=new Uint16Array(2187*16);
  reps=[];stabilizers=[];
  const flip=new Uint16Array(16*2048),slice=new Uint32Array(16*495);
  const inverses=syms.map(s=>syms.findIndex(t=>[...F].every((f,i)=>t.map[F.indexOf(s.map[i])]===f)));
  for(let k=0;k<16;k++){
    const {e,c,sign}=syms[k];
    for(let i=0;i<2187;i++){
      const src=digits(i,8,3),dst=[];
      for(let j=0;j<8;j++)dst[c.pos[j]]=(3+src[j]*sign)%3;
      conjugate[16*i+k]=number(dst,3)
    }
    for(let i=0;i<2048;i++){
      const src=digits(i,12,2);
      let bits=0;
      for(let j=0;j<12;j++)bits|=src[j]<<e.pos[j];
      flip[16*i+k]=bits&2047
    }
    for(let i=0;i<495;i++){
      let bits=0,offset=0;
      for(let j=0;j<12;j++){
        const inSlice=(masks[i]>>j)&1;
        bits|=inSlice<<e.pos[j];
        offset|=(e.shift[j]^(inSlice&e.shift[8]))<<e.pos[j]
      }
      slice[16*i+k]=(index[bits]<<11)|(offset&2047)
    }
  }
  for(let i=0;i<canonical.length;i++)if(canonical[i]===0xffffffff){
    const row=reps.length,base=row*2187*16;
    reps.push(i);
    let sym=0;
    for(let k=0;k<16;k++){
      const v=slice[(i>>>11)*16+k]^flip[(i&2047)*16+k];
      if(v===i&&k)sym|=1<<k;
      if(canonical[v]===0xffffffff)canonical[v]=base+inverses[k]
    }
    stabilizers.push(sym)
  }
  if(reps.length!==classes)throw Error('Incorrect slice symmetry')
}
function build(progress=()=>{}){
  init();symmetry();
  const steps=new Uint32Array(classes*18),turn=new Uint16Array(2187*18*16);
  for(let i=0;i<classes;i++){
    const q=reps[i],a=(q>>>11)*18,b=(q&2047)*18;
    for(let m=0;m<18;m++)steps[i*18+m]=canonical[(sl[a+m]<<11)|eo[b+m]]
  }
  for(let t=0;t<2187;t++)for(let m=0;m<18;m++){
    const a=co[t*18+m]*16;
    for(let k=0;k<16;k++)turn[(t*18+m)*16+k]=conjugate[a+k]
  }
  // Two distances per byte while building. Use 15 for unseen, then
  // retain only their low two bits when the table is complete.
  const dist=new Uint8Array(size/2).fill(255);
  dist[0]=0xf0;
  const get=i=>(dist[i>>>1]>>>((i&1)*4))&15;
  const put=(i,d)=>{dist[i>>>1]^=(d^15)<<((i&1)*4)};
  let left=size-1;
  for(let d=0;left;d++){
    const before=left,reverse=d>=9;
    for(let i=0;i<classes;i++){
      const base=i*2187,j=i*18;
      for(let t=0;t<2187;t++){
        if(get(base+t)!==(reverse?15:d))continue;
        const b=t*288;
        for(let m=0;m<18;m++){
          const s=steps[j+m],u=turn[b+m*16+(s&15)],offset=s>>>4,idx=offset+u;
          if(reverse){
            if(get(idx)!==d)continue;
            put(base+t,d+1);left--;break
          }
          if(get(idx)!==15)continue;
          put(idx,d+1);left--;
          // A symmetric representative can be reached in several frames.
          for(let mask=stabilizers[offset/2187|0];mask;mask&=mask-1){
            const k=31-Math.clz32(mask&-mask),at=offset+conjugate[u*16+k];
            if(get(at)===15){put(at,d+1);left--}
          }
        }
      }
    }
    progress(d+1,size-left);
    if(before===left||d>=12)throw Error('Incomplete search table')
  }
  const out=new Uint8Array(Math.ceil(size/4));
  for(let i=0;i<dist.length;i++)out[i>>>1]|=((dist[i]&3)|((dist[i]>>2)&12))<<((i&1)*4);
  packed=out;
  return packed
}
function attach(bytes){
  init();symmetry();
  if(bytes.length!==Math.ceil(size/4))throw Error('Invalid solver table');
  packed=bytes
}
// A move changes a projection distance by at most one. Its two low
// bits uniquely recover that change. At the root walk downhill instead.
function strong(a,b,s,parent){
  const h=canonical[(s<<11)|b],i=(h>>>4)+conjugate[(a<<4)|(h&15)];
  const d=packed[i>>>2]>>>((i&3)*2);
  if(parent!==undefined)return parent+1-((parent+1-d)&3);
  if(!(a|b|s))return 0;
  for(let m=0;m<18;m++){
    const A=co[a*18+m],B=eo[b*18+m],S=sl[s*18+m];
    if(strong(A,B,S,d&3)===(d&3)-1)return strong(A,B,S)+1
  }
  throw Error('Missing descent')
}


// IDA* in the face-turn metric. Every real solution reaches the subgroup
// in all three coordinate frames. One axis is still in its subgroup just
// before the last turn, so three equal nonzero bounds can be raised by 1.
// The intersection alone is NOT the identity. Check the full permutation
// before accepting a leaf, including positions composed of half turns.
function optimal(c,{candidate=null,progress=()=>{},maxDepth=20,light=false}={}){
  if(c.isSolved())return [];
  init();
  if(!light&&!packed)throw Error('Optimal table not ready');
  if(candidate&&!verify(c,candidate))throw Error('Invalid bound');
  const h=light?lower:strong;
  const root=axes.flatMap(map=>coord(rotate(c,map))),perm=rank(c.cp);
  let count=0,depth=0,last=0;
  const path=new Int8Array(21);
  const a1=translated[1],a2=translated[2];
  // Test the tightest projection first. The three powers of one face
  // are one turn apart, so a miss by two rejects its remaining powers.
  function search(i,a,b,s,x,y,t,j,k,u,p,prev,d1,d2,d3,aa,bb,cc){
    const r=depth-i-1,row=allowed[prev];
    if((++count&262143)===0){
      const now=performance.now();
      if(now-last>260){last=now;progress(depth,count)}
    }
    for(let z=0;z<row.length;z++){
      const m=row[z];
      const m0=aa[m],A=co[18*a+m0],B=eo[18*b+m0],S=sl[18*s+m0];
      const v=light?lower(A,B,S):strong(A,B,S,d1);
      if(v>r){if(v>r+1)z+=2-m%3;continue}
      const m1=bb[m],X=co[18*x+m1],Y=eo[18*y+m1],T=sl[18*t+m1];
      const w=light?lower(X,Y,T):strong(X,Y,T,d2);
      if(w>r){if(w>r+1)z+=2-m%3;continue}
      const m2=cc[m],J=co[18*j+m2],K=eo[18*k+m2],U=sl[18*u+m2];
      const l=light?lower(J,K,U):strong(J,K,U,d3);
      if(l>r){if(l>r+1)z+=2-m%3;continue}
      if(r&&v===r&&w===r&&l===r)continue;
      const P=cp[18*p+m];
      if(cpd[P]>r)continue;
      path[i]=m;
      if(r===0){
        const seq=strings(Array.from(path.subarray(0,depth)));
        if(verify(c,seq))return seq
      }else{
        const solution=w>v&&w>=l?search(i+1,X,Y,T,J,K,U,A,B,S,P,m/3|0,w,l,v,bb,cc,aa):
          l>v?search(i+1,J,K,U,A,B,S,X,Y,T,P,m/3|0,l,v,w,cc,aa,bb):
          search(i+1,A,B,S,X,Y,T,J,K,U,P,m/3|0,v,w,l,aa,bb,cc);
        if(solution)return solution
      }
    }
    return null
  }
  const bounds=[0,3,6].map(i=>h(root[i],root[i+1],root[i+2]));
  const start=Math.max(1,cpd[perm],...bounds);
  for(depth=start;depth<=maxDepth;depth++){
    progress(depth,count);
    if(candidate&&depth>=candidate.length)return candidate;
    if(bounds.every(v=>v===depth))continue;
    const result=search(0,...root,perm,6,...bounds,all,a1,a2);
    if(result)return result
  }
  return candidate&&candidate.length<=Math.min(20,maxDepth+1)?candidate:null
}
return {init,fast,optimal,verify,build,attach,coord,rotate,axes,inverse,lower,strong}
})();
if(typeof module!=='undefined')module.exports=CubeMageSolver;
