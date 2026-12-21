/* Associate observations by centre. A face can turn in the picture between
   frames. Align every observation before combining independent samples. */
const FaceTracker=(()=>{
 const R=typeof require==='function'?require('./inference.js'):Reconstruct;
 const indexes='012345678';
 function orient(a,n){return [...R.rotate(indexes,n)].map(i=>a[+i])}
 function align(pattern,input){
   let best=Infinity,offset=0;
   for(let n=0;n<4;n++){
     let x=R.rotate(input,n),cost=0;
     for(let j=0;j<9;j++)if(pattern[j]!=='?'&&x[j]!=='?')cost+=x[j]===pattern[j]?-1:4;
     if(cost<best){best=cost;offset=n}
   }
   return offset
 }
 const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
 function neighbour(a,b){
   const direction=R.around[a.f].indexOf(b.f);
   if(direction<0)return;
   // Shared boundaries run in opposite directions around adjacent faces.
   let best=.58*Math.min(a.radius,b.radius),rotation=null;
   for(let i=0;i<4;i++)for(let j=0;j<4;j++){
     const d=Math.max(dist(a.shape[i],b.shape[(j+1)%4]),dist(a.shape[(i+1)%4],b.shape[j]));
     if(d<best){best=d;rotation=(direction-i+4)%4}
   }
   return rotation
 }
 class Tracker{
   constructor(){this.tracks={};this.reads={};this.pins={};this.manual={};this.directed={};this.quality={};this.compute()}
   clear(f){
     for(const entry of ['tracks','reads','pins','manual','directed','quality'])delete this[entry][f];
     this.compute()
   }
   set(f,s,fixed=false){
     if(s[4]!==f)return;
     this.clear(f);this.reads[f]=s;this.manual[f]=true;
     if(fixed)this.directed[f]=0;
     this.compute()
   }
   compute(){
     this.checked=new Set();
     this.reviewFrom=Math.max(0,...Object.values(this.tracks).map(t=>t.time));
     let pinned={...this.pins,...this.directed};
     let res=R.analyze(this.reads,pinned);
     if(res.status==='conflict'&&Object.keys(this.pins).length){
       // Never let a bad perspective estimate make an otherwise legal
       // colour scan impossible. User-specified directions still apply.
       const loose=R.analyze(this.reads,this.directed);
       if(loose.status!=='conflict'){res=loose;this.pins={}}
     }
     if(res.status==='conflict'){
       const precise=Object.keys(res.checkCells||{});
       const options=precise.length?precise:res.suspects.length?res.suspects:Object.keys(this.reads);
       const priority=f=>100*!!this.manual[f]-30*!!res.checkCells?.[f]+
         (this.quality[f]||0)/30+options.indexOf(f);
       res.suspects=[...options].sort((a,b)=>priority(a)-priority(b));
       res.retry=res.suspects[0]
     }
     this.result=res
   }
   update(detections,now){
     let changed=false,justAdded=[],progress={};
     const visible=detections.filter(d=>R.faces.includes(d.f)&&d.n>=7&&d.rms<(d.n===7 ? .055 : .08)&&d.score>=8&&d.quality[4]>.58);
     for(const d of visible){
       const f=d.f;
       if(this.manual[f]&&this.directed[f]!=null)continue;
       let track=this.tracks[f];
       if(!track||now-track.time>1300){
         track=this.tracks[f]={time:now,frames:[],base:this.reads[f]||d.colors};
       }
       track.time=now;
       let k=align(this.reads[f]||track.base,d.colors);
       const s=R.rotate(d.colors,k),q=orient(d.quality,k);
       const rotations=visible.filter(b=>b!==d).map(b=>neighbour(d,b)).filter(n=>n!=null).map(n=>(n+4-k)%4);
       let pin=rotations.length&&rotations.every(c=>c===rotations[0])?rotations[0]:null;
       track.frames=track.frames.filter(x=>now-x.time<1650).slice(-6);
       track.frames.push({s,q,pin,time:now,score:d.score});
       const frames=track.frames;
       progress[f]=Math.min(1,frames.length/3);
       if(frames.length<3||now-frames[0].time<125)continue;
       let fused='';
       for(let j=0;j<9;j++){
         let counts={},best='?',n=0;
         for(let frame of frames){
           let c=frame.s[j];if(c==='?'||frame.q[j]<.6)continue;
           counts[c]=(counts[c]||0)+1;
           if(counts[c]>n){best=c;n=counts[c]}
         }
         if(n>=Math.max(3,Math.ceil(frames.length*.69))){fused+=best}
         else fused+='?'
       }
       if(fused[4]!==f||fused.split('?').length>3)continue;
       const old=this.reads[f],score=frames.reduce((a,b)=>a+b.score,0)/frames.length;
       if(!this.manual[f]){
         if(old){
           let replaces=0;
           for(let j=0;j<9;j++)if(old[j]!==fused[j]&&old[j]!=='?'&&fused[j]!=='?')replaces++;
           if(replaces){
             // A later, sustained view can correct glare or an occlusion.
             const retry=this.result.suspects?.includes(f);
             if(this.result.status==='conflict'&&!retry)continue;
             if(frames.length<5||fused.includes('?'))continue;
             // Good geometry is not proof of good colour. A fresh,
             // consistent view can supersede a sharper but impossible
             // reading. Manual edits are never overwritten.
             if(!retry&&score<this.quality[f]-.28)continue;
             if(retry){
               if(!frames.slice(-4).every(x=>x.s===fused))continue;
               const attempt={...this.reads,[f]:fused};
               if(!R.solve(attempt,this.directed,true)){
                 if(!this.result.suspects.some(g=>{
                   if(g===f)return false;
                   const other={...attempt};delete other[g];
                   return R.solve(other,this.directed,true)
                 }))continue
               }
             }
             delete this.pins[f]
           }
           fused=[...fused].map((x,j)=>x==='?'?old[j]:x).join('')
         }
         if(fused!==old){
           changed=true;this.reads[f]=fused;this.quality[f]=score;track.base=fused;
           if(!old)justAdded.push(f)
         }
       }
       if(pin!=null&&this.pins[f]!==pin&&frames.filter(x=>x.pin===pin).length>=3&&s===this.reads[f]){
         this.pins[f]=pin;changed=true
       }
     }
     if(changed)this.compute();
     else if(this.result.suspects?.length>1){
       // A consistent second look can clear the current face from the
       // retry queue without discarding a reading or marking it solved.
       const r=this.result,f=r.retry,t=this.tracks[f];
       if(!this.manual[f]&&t?.time===now&&t.frames.length>=5&&
          t.frames.slice(-5).every(x=>x.time>this.reviewFrom&&x.s===this.reads[f])){
         this.checked.add(f);
         const next=r.suspects.find(g=>!this.checked.has(g));
         if(next){r.retry=next;this.reviewFrom=now;changed=true}
       }
     }
     return {changed,justAdded,progress}
   }
   summary(){
     const r=this.result,tiles={},unknown=[],seen=Object.keys(this.reads).length;
     let observed=0,inferred=0;
     for(let f of R.faces){
       const s=this.reads[f],raw=s||R.empty(f);
       observed+=raw.replaceAll('?','').length-1;
       const oriented=!s||r.fixed?.[f],cells=oriented&&r.possible?r.possible[f]:raw;
       const mask=oriented&&r.inferred?r.inferred[f]:Array(9).fill(false);
       const missing=[...cells].filter(c=>c==='?').length;
       let count=mask.filter(Boolean).length;inferred+=count;
       if(missing)unknown.push({f,missing});
       tiles[f]={cells,mask,count,missing,read:!!s,oriented:!!oriented,check:r.checkCells?.[f]};
     }
     unknown.sort((a,b)=>b.missing-a.missing);
     return {tiles,unknown,observed,inferred,seen,missing:48-observed-inferred}
   }
 }
 return {Tracker,align,neighbour}
})();
if(typeof module!=='undefined')module.exports=FaceTracker;
