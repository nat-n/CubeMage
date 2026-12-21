// Exact case recognition. The lookup keys intentionally ignore pieces that
// the current step is free to move. No optical classification is needed here.
const cfop=(()=>{
 const ring='FRBL',rot=(s,i)=>s.replace(/[FRBL]/g,f=>ring[(ring.indexOf(f)+i)%4]);
 const dTurns=['','D',"D'",'D2'];
 const setup=(s,m)=>m?s+' '+m:s;
 const init=s=>new Cube().move(Cube.inverse(s));
 const orientation=c=>c.eo.slice(4,8).join('')+c.co.slice(4,8).join('');
 const perm=c=>c.ep.slice(4,8).join('')+c.cp.slice(4,8).join('');
 const orient=new Map(),permute=new Map(),yellow=new Map(),corners=new Map();
 function keep(table,k,entry){
   if(!table.has(k)||table.get(k).seq.length>entry.seq.length)table.set(k,entry)
 }
 function index(){
   for(const [id,[alg]] of Object.entries(lastCases)){
     for(let d of upper){
       const a=rot(alg,d);
       if(id.startsWith('O')){
         const c=init(a),k=orientation(c);
         keep(orient,k,{id,seq:split(a)});
         if(['O2','O44','O45'].includes(id))keep(yellow,k.slice(0,4),{id,seq:split(a)})
       }else{
         for(let final of dTurns){
           const s=setup(a,final),key=perm(init(s));
           keep(permute,key,{id,seq:split(s)});
           if(id==='PT'||id==='PY')keep(corners,key.slice(4),{id,seq:split(s)})
         }
       }
     }
   }
   for(let d of dTurns.slice(1)){
     const key=perm(init(d)),entry={id:'align',seq:[d]};
     permute.set(key,entry);corners.set(key.slice(4),entry)
   }
 }
 // Work backwards from a solved slot. Each trigger leaves the cross and
 // the other three slots intact. Include one move of bottom setup as needed.
 const pairKey=(c,i=0)=>{
   const a=c.cp.indexOf(i),b=c.ep.indexOf(8+i);
   return ((a*3+c.co[a])*12+b)*2+c.eo[b]
 };
 const ready=(c,i)=>matches(c,'c',i)&&matches(c,'e',8+i);
 const pairCount=c=>upper.filter(i=>ready(c,i)).length;
 const table=[],triggers=[];
 function pairs(i){
   if(table[i])return table[i];
   const acts=triggers[i]=["R' @ R","F @ F'"].flatMap(p=>dTurns.slice(1).map(d=>rot(p.replace('@',d),mod(-i,4))));
   const steps=[...dTurns.slice(1),...acts].map(s=>({s,inv:Cube.inverse(s),moves:split(s)}));
   const entries=new Map(),queue=[{c:new Cube(),seq:[],blocks:[]}];
   while(queue.length){
     queue.sort((a,b)=>a.seq.length-b.seq.length);
     let item=queue.shift(),key=pairKey(item.c,i);
     if(entries.has(key))continue;
     entries.set(key,item);
     for(let a of steps){
       if(item.seq[0]?.[0]===a.moves.at(-1)[0])continue;
       const c=item.c.clone().move(a.inv);
       if(!entries.has(pairKey(c,i)))queue.push({c,seq:a.moves.concat(item.seq),blocks:[a.moves,...item.blocks]})
     }
   }
   return table[i]=entries
 }
 function catalogue(){
   const seen=new Set(),all=[];
   for(const {c,seq,blocks} of pairs(0).values()){
     if(!seq.length||seen.has(pairKey(c)))continue;
     all.push({seq,blocks,c});
     for(let d of dTurns)seen.add(pairKey(d?c.clone().move(d):c))
   }
   return all
 }
 function f2l(c){
   let best;
   for(let i of upper){
     if(ready(c,i))continue;
     const map=pairs(i);
     function visit(a,moves,blocks){
       if(best&&moves.length>=best.seq.length)return;
       const item=map.get(pairKey(a,i));
       if(item){
         const seq=moves.concat(item.seq);
         if(!best||seq.length<best.seq.length)best={seq,blocks:blocks.concat(item.blocks),pair:i,id:'pair'};
         return
       }
       const corner=a.cp.indexOf(i),edge=a.ep.indexOf(8+i);
       const open=corner<4&&corner!==i?corner:edge-8;
       if(open<0||open>3||blocks.length===2)return;
       pairs(open);
       for(const s of triggers[open])visit(a.clone().move(s),moves.concat(split(s)),[...blocks,split(s)])
     }
     visit(c,[],[])
   }
   return best
 }
 function step(c,path='full',s=stageOf(c)){
   if(s<1)return null;
   if(s<=2)return f2l(c);
   if(!orient.size)index();
   if(s<=4)return path==='two'&&s===3?yellow.get(orientation(c).slice(0,4)):orient.get(orientation(c));
   if(path==='two'&&s===5)return corners.get(perm(c).slice(4));
   return permute.get(perm(c))
 }
 return {step,init,rot,catalogue,pairCount,pairKey,pairs,orientation,perm,ready};
})();
