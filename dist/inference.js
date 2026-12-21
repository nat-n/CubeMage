/* Exact face reconstructor. The only observations are sticker colours and
   optional directions for the faces. '?' never constrains a sticker. */
const Reconstruct=(()=>{
 const faces='URFDLB';
 const around={U:'BRFL',R:'UBDF',F:'URDL',D:'FRBL',L:'UFDB',B:'ULDR'};
 const turn=s=>[6,3,0,7,4,1,8,5,2].map(i=>s[i]).join('');
 function rotate(s,n){if(Array.isArray(s))s=s.join('');for(let i=0;i<(n+4)%4;i++)s=turn(s);return s}
 const empty=f=>'????'+f+'????';
 const parity=new Uint8Array(4096);
 for(let i=1;i<4096;i++)parity[i]=1^parity[i&(i-1)];
 const solved=[...faces].map(f=>f.repeat(9)).join('');
 const cornerSlots=[[8,9,20],[6,18,38],[0,36,47],[2,45,11],[29,26,15],[27,44,24],[33,53,42],[35,17,51]];
 const edgeSlots=[[5,10],[7,19],[3,37],[1,46],[32,16],[28,25],[30,43],[34,52],[23,12],[21,41],[50,39],[48,14]];
 function group(slots){
   const base=slots[0].length;
   let cache=new Map();
   const options=slots.flatMap((slot,i)=>slot.map((_,o)=>({
     i,bit:1<<i,o,colors:slot.map((__,j)=>solved[slot[(j-o+base)%base]])
   })));
   return function domains(data){
     const list=[];let taken=0;
     for(let i=0;i<slots.length;i++){
       const slot=slots[i],str=slot.map(j=>data[j]).join('');
       let d=cache.get(str);
       if(!d){d=options.filter(opt=>opt.colors.every((x,k)=>str[k]==='?'||x===str[k]));cache.set(str,d)}
       if(!d.length)return null;
       if(d.length===1){if(taken&d[0].bit)return null;taken|=d[0].bit}
       list.push({i,slot,d})
     }
     list.sort((a,b)=>a.d.length-b.d.length);
     // Moving a slot in the search order changes the initial parity.
     let p=0;
     for(let i=0;i<list.length;i++)for(let j=0;j<i;j++)p^=+(list[j].i>list[i].i);
     return {base,list,p}
   }
 }
 const corners=group(cornerSlots),edges=group(edgeSlots);
 // Find a witness with this permutation parity and zero total twist/flip.
 // A second query can forbid one sticker value to prove that it is forced.
 function witness(g,want,ban=-1,color=''){
   const {base,list,p}=g,n=list.length,selected=[],failed=new Set();
   const blocked=ban<0?-1:list.findIndex(x=>x.slot.includes(ban));
   const j=blocked<0?-1:list[blocked].slot.indexOf(ban);
   function go(k,used,orientation,par){
     if(k===n)return orientation===0&&par===want;
     const id=(used*base+orientation)*2+par;
     if(failed.has(id))return false;
     for(const x of list[k].d){
       if(used&x.bit||k===blocked&&x.colors[j]===color)continue;
       selected[k]=x;
       if(go(k+1,used|x.bit,(orientation+x.o)%base,par^parity[used>>(x.i+1)]))return true;
     }
     failed.add(id);return false
   }
   return go(0,0,0,p)?selected:null
 }
 function solve(readings,pins={},fast=false){
   const seen=[...faces].filter(f=>readings[f]);
   const options={},orientations={},fromObs={},positions={};
   let raw=[...faces].flatMap(f=>[...empty(f)]),consensus=null,valid=0,done=false;
   for(let f of seen){
     let s=Array.from(readings[f]).join('');
     if(s.length!==9||s[4]!==f||/[^URFDLB?]/.test(s))return {status:'conflict'};
     options[f]=[...new Set((Number.isInteger(pins[f])?[pins[f]]:[0,1,2,3]).map(n=>rotate(s,n)))];
     positions[f]=faces.indexOf(f)*9
   }
   function check(){
     const a=corners(raw);if(!a)return;
     const b=edges(raw);if(!b)return;
     let accepted=false;
     for(let p=0;p<2;p++){
       const ca=witness(a,p);if(!ca)continue;
       const eb=witness(b,p);if(!eb)continue;
       if(fast){done=true;valid++;return}
       if(!accepted){
         valid++;accepted=true;
         for(let f of seen){
           let s=raw.slice(positions[f],positions[f]+9).join('');
           (orientations[f]??=new Set()).add(s);
           if(!fromObs[f])fromObs[f]=[...s];
           else for(let j=0;j<9;j++)if(s[j]!==fromObs[f][j])fromObs[f][j]='?'
         }
       }
       let v=raw.slice();
       for(const [g,path] of [[a,ca],[b,eb]])g.list.forEach(({slot},i)=>slot.forEach((j,k)=>v[j]=path[i].colors[k]));
       if(!consensus)consensus=v.slice();
       for(let j=0;j<54;j++){
         if(consensus[j]!==v[j])consensus[j]='?';
         if(consensus[j]==='?'||raw[j]!=='?')continue;
         // Reject an inference whenever any other colour is legal.
         if(witness((j%9)%2===0?a:b,p,j,v[j]))consensus[j]='?';
       }
     }
   }
   function visit(i){
     if(done)return;
     if(i===seen.length){check();return}
     const f=seen[i],offset=positions[f];
     for(const s of options[f]){
       for(let k=0;k<9;k++)raw[offset+k]=s[k];
       visit(i+1);if(done)return;
     }
   }
   visit(0);
   if(fast)return !!valid;
   if(!valid)return {status:'conflict',valid:0};
   const state=consensus.join(''),possible={},fixed={},inferred={},uncertain=[];
   for(let f of faces){
     const idx=faces.indexOf(f)*9;
     possible[f]=state.slice(idx,idx+9);
     fixed[f]=orientations[f]?.size===1;
     if(orientations[f]?.size>1)uncertain.push(f);
     inferred[f]=[...possible[f]].map((c,j)=>c!=='?'&&j!==4&&(!fromObs[f]||fromObs[f][j]==='?'))
   }
   return {status:state.includes('?')?'open':'unique',state,valid,possible,fixed,inferred,uncertain}
 }
 function analyze(reads,pins={}){
   let result=solve(reads,pins);
   if(result.status==='conflict'){
     const suspects=[];
     for(let f in reads){
       const remaining={...reads};delete remaining[f];
       if(solve(remaining,pins,true))suspects.push(f)
     }
     // A second bad face can make every single-face retry look useless.
     // Find the smallest pairs whose removal admits a legal cube. Rank
     // common members first. This diagnosis never fills in any readings.
     const keys=Object.keys(reads),hits={};
     if(!suspects.length){
       for(let i=0;i<keys.length;i++)for(const b of keys.slice(i+1)){
         const a=keys[i],remaining={...reads};delete remaining[a];delete remaining[b];
         if(solve(remaining,pins,true))for(const f of [a,b])hits[f]=(hits[f]||0)+1
       }
       suspects.push(...Object.keys(hits))
     }
     const all=Object.values(reads).join('');
     const excess=[...faces].filter(f=>all.split(f).length-1>9);
     const cells={};
     for(const f of suspects)cells[f]=[...reads[f]].flatMap((c,j)=>j!==4&&excess.includes(c)?[j]:[]);
     // With a single excess colour, test possible culprit stickers in
     // the original observed orientation. Bound the work on unpinned scans.
     if(!Object.keys(hits).length&&excess.length===1&&keys.filter(f=>pins[f]==null).length<=4){
       const possible={};
       for(const f of suspects)for(const j of cells[f]){
         const s=[...reads[f]];s[j]='?';
         if(solve({...reads,[f]:s.join('')},pins,true))(possible[f]??=[]).push(j)
       }
       result.checkCells=possible
     }
     const rank=f=>(result.checkCells?.[f]?30:0)+(hits[f]||0)+(cells[f]?.length?1:0);
     result.suspects=suspects.sort((a,b)=>rank(b)-rank(a));
     result.excess=excess;
     if(Object.keys(pins).length&&solve(reads,{},true))result.release=true
   }
   return result
 }
 return {analyze,solve,rotate,around,empty,faces}
})();
if(typeof module!=='undefined')module.exports=Reconstruct;
