/* Piece coordinates. The world frame never changes when orbiting the view. */
const FACES="URFDLB", COLORS={U:"white",R:"orange",F:"blue",D:"yellow",L:"red",B:"green"};
// Keep the solver in the centre-colour frame. A middle slice is a
// rotation of the centres plus the inverse motion of both outer layers.
const sliceTurns={M:['R','L'],E:['U','D'],S:['B','F']};
function inCentreFrame(m){
 const axes=sliceTurns[m[0]];
 return axes?axes[0]+m.slice(1)+' '+inverse(axes[1]+m.slice(1)):m
}
const NAMES={U:"top",R:"right",F:"front",D:"bottom",L:"left",B:"back"};
const CAP=s=>s[0].toUpperCase()+s.slice(1);
const PAL={U:"#fafbff",F:"#2778fd",L:"#fa394f",B:"#08c78c",D:"#ffd325",R:"#ff8327"};
const EDGES="UR UF UL UB DR DF DL DB FR FL BL BR".split(" ");
const CORNERS="URF UFL ULB UBR DFR DLF DBL DRB".split(" ");
const pieceName=p=>p.split("").map(x=>COLORS[x]).join("–");
const mod=(a,n)=>(a%n+n)%n;
function inverse(m){return m.endsWith("2")?m:m.length===1?m+"'":m[0]}
function reverseSeq(seq){return [...seq].reverse().map(inverse)}
const split=s=>s.trim().split(/\s+/).filter(Boolean);
const equals=(a,b)=>a.asString()===b.asString();
function legal(s){
  for(let i=0;i<6;i++){
    let f=FACES[i],n=s.split(f).length-1;
    if(n!==9)return "Found "+n+" "+COLORS[f]+" stickers. There should be 9. Check the colours before loading.";
    if(s[9*i+4]!==f)return "Check the centre colours.";
  }
  const c=Cube.fromString(s);
  if(c.asString()!==s||new Set(c.ep).size!==12||new Set(c.cp).size!==8)
    return "These stickers don’t form a complete set of edges and corners. Check the top edge of each face and rotate any misaligned scans.";
  const sum=a=>a.reduce((x,y)=>x+y,0);
  if(sum(c.eo)%2||sum(c.co)%3)return "An edge is flipped or a corner is twisted. Check the colours and orientation of each face.";
  const parity=a=>sum(a.map((v,i)=>a.slice(i+1).filter(w=>w<v).length))%2;
  if(parity(c.ep)!==parity(c.cp))return "Two pieces appear to be swapped. Review the facing directions and sticker colours.";
  return "";
}
const range=(a,b)=>Array.from({length:b-a},(_,i)=>i+a), upper=range(0,4), lower=range(4,8), belt=range(8,12);
const matches=(c,t,i)=>c[t+'p'][i]===i&&!c[t+'o'][i];
const sets=[upper,upper,belt,lower,lower,lower,lower], types="eceecce";
const good=(c,s,i)=>s===3?!c.eo[i]:s===4?!c.co[i]:matches(c,types[s],i);
const count=(c,s)=>sets[s].filter(i=>good(c,s,i)).length;
const stageOf=c=>sets.findIndex((_,s)=>count(c,s)<4);
const stages=[
 {name:'White cross',unit:'edges aligned',info:'Match the four white edges to their side centres.',strategy:'A white plus is only half the goal. Each edge’s other sticker has to line up with its side centre too.'},
 {name:'White corners',unit:'corners placed',info:'Complete the first layer around the white cross.',strategy:'Bring the corner below its slot. Open the slot, move the corner in, then close it to restore the cross.'},
 {name:'Middle layer',unit:'edges placed',info:'Insert the four edges with no yellow sticker.',strategy:'Use the bottom layer as a workspace. Move the edge aside, lower a corner and reinsert the pair together.'},
 {name:'Yellow cross',unit:'edges facing down',info:'Orient the four bottom edges, keeping the first two layers.',strategy:'Look at the yellow edges from below. A dot becomes an L or a line, then a cross. The side colours can wait.'},
 {name:'Yellow face',unit:'corners facing down',info:'Turn all four yellow corners towards the bottom.',strategy:'This corner twist is called Sune or its inverse. It turns three corners while keeping the yellow cross intact.'},
 {name:'Place corners',unit:'corners placed',info:'Line up each yellow corner with both side centres.',strategy:'Turn the bottom layer to align corners. A T-permutation swaps two corners along with two edges, without twisting them.'},
 {name:'Solve the cube',unit:'edges aligned',info:'Work through every remaining stage to a solved cube.',strategy:'A U-permutation cycles three edges while leaving every corner in place. Check the fourth edge as an anchor.'}
];
function variants(seq){
  let ring='FRBL',out=[];
  for(let d=0;d<4;d++){
    let moves=split(seq.replace(/[FRBL]/g,f=>ring[(ring.indexOf(f)+d)%4]));
    out.push(moves,reverseSeq(moves))
  }
  return out;
}
let bottom=[['D'],["D'"],['D2']];
const algorithms=[
 [..."RFLBUD"].flatMap(f=>['',"'",'2'].map(x=>[f+x])),
 [...bottom,...variants("R' D R"),...variants("R D R'"),...variants("R' D2 R"),...variants("R D2 R'")],
 [...bottom,...variants("D R D' R' D' B' D B"),...variants("D' L' D L D B D' B'")],
 variants("B R D R' D' B'"),
 variants("R D R' D R D2 R'"),
 [...bottom,...variants("R D R' D' R' B R2 D' R' D' R D R' B'")],
 variants("R D' R D R D R D' R' D' R2")
];
// A reverse breadth-first search on the four relevant pieces. Each digit
// encodes one position and orientation. Macros leave earlier layers intact.
const tables=[];
function coordinate(c,s){
  const t=types[s],base=t==='c'?3:2;
  let x=0;
  for(let i of sets[s]){
    let n=c[t+'p'].indexOf(i);
    x=x*24+n*base+c[t+'o'][n];
  }
  return x;
}
function build(s){
  const t=types[s], base=t==='c'?3:2;
  const actions=algorithms[s].map(seq=>{
    const c=new Cube().move(reverseSeq(seq).join(' '));
    return Uint8Array.from(range(0,24),v=>{
      const n=c[t+'p'].indexOf(Math.floor(v/base));
      return n*base+(c[t+'o'][n]+v%base)%base
    })
  });
  const table=new Uint8Array(24**4),queue=new Uint32Array(table.length);
  let k=0,end=1;
  queue[0]=coordinate(new Cube(),s);table[queue[0]]=255;
  while(k<end){
    const x=queue[k++],a=x/13824|0,b=(x/576|0)%24,c=(x/24|0)%24,d=x%24;
    for(let j=0;j<actions.length;j++){
      const m=actions[j],v=m[a]*13824+m[b]*576+m[c]*24+m[d];
      if(!table[v]){table[v]=j+1;queue[end++]=v}
    }
  }
  return tables[s]=table
}
function lastLayer(c,s){
  const key=k=>s===3?k.eo.join(''):s===4?k.co.join(''):s===5?k.cp.join(','):k.ep.join(',');
  const seen=new Set([key(c)]),q=[[c,[]]];
  for(let [current,path] of q){
    for(let seq of algorithms[s]){
      const next=current.clone().move(seq.join(' ')),id=key(next);
      if(seen.has(id))continue;
      if(count(next,s)===4)return [...path,seq];
      seen.add(id);q.push([next,[...path,seq]])
    }
  }
  throw Error('Unreachable last layer');
}

// Solve one piece all the way home using layer-preserving triggers.
// Other solved slots are never used as temporary storage between triggers.
const insertActions={};
function insertPlan(c,s,preferred){
 const kind=types[s],slots=sets[s],base=kind==='c'?3:2;
 const perm=kind+'p',ori=kind+'o';
 const actions=insertActions[s]??=algorithms[s].map(moves=>{
   const effect=new Cube().move(moves.join(' '));
   const opened=slots.filter(i=>!matches(effect,kind,i));
   const dest=effect[perm].map((_,i)=>effect[perm].indexOf(i));
   return {moves,opened,dest,turn:effect[ori]}
 });
 let best=null;
 for(const id of slots){
   if((preferred!=null&&id!==preferred)||matches(c,kind,id))continue;
   const at=c[perm].indexOf(id),queue=[{slot:at,twist:c[ori][at],seq:[],blocks:[]}],visited=new Set();
   while(queue.length){
     queue.sort((a,b)=>a.seq.length-b.seq.length);
     const q=queue.shift(),key=q.slot*base+q.twist;
     if(visited.has(key)||best&&q.seq.length>=best.seq.length)continue;
     visited.add(key);
     if(q.slot===id&&!q.twist){
       best={stage:s,pos:0,subject:id,seq:q.seq,blocks:q.blocks};break
     }
     for(const a of actions){
       if(a.opened.some(i=>i!==id&&i!==q.slot))continue;
       if(q.seq.at(-1)?.[0]===a.moves[0][0])continue;
       const k=a.dest[q.slot],o=(q.twist+a.turn[k])%base;
       if(visited.has(k*base+o))continue;
       queue.push({slot:k,twist:o,seq:q.seq.concat(a.moves),blocks:[...q.blocks,a.moves]})
     }
   }
 }
 return best
}
function plan(c){
  const s=stageOf(c);
  if(s===-1)return {stage:s,seq:[],pos:0};
  if(s===1||s===2){
    const placement=insertPlan(c,s);
    if(placement)return placement
  }
  let seq=[],blocks=[];
  if(s<3){
    const table=tables[s]||build(s),work=c.clone();
    while(count(work,s)<4){
      const step=algorithms[s][table[coordinate(work,s)]-1];
      if(!step||seq.length>100)throw Error('Invalid piece coordinates');
      work.move(step.join(" "));seq.push(...step);blocks.push(step);
      if(s&&step.length>1)break
    }
  }else{
    const path=lastLayer(c,s);
    blocks=path.slice(0,s===5&&path[0].length===1&&path[1]?2:1);
    seq=blocks.flat()
  }
  return {stage:s,seq,pos:0,blocks}
}
function scramble(n=24){
 let a=[],prev=-1;
 while(a.length<n){
   let r=Math.floor(Math.random()*6);
   if(r%3===prev)continue;
   prev=r%3;a.push(FACES[r]+["","'","2"][Math.floor(Math.random()*3)])
 }
 return a
}
if(typeof module!=='undefined')module.exports={legal,plan,stageOf,count,scramble,stages,reverseSeq,algorithms};
