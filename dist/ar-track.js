/* Score all legal turns against camera observations. A displayed face
   turn may also supply a reversible prior during a measured sweep. */
const ARTrack=(()=>{
 const R=typeof require==='function'?require('./inference.js'):Reconstruct;
 const T=typeof require==='function'?require('./tracker.js'):FaceTracker;
 const CubeModel=typeof require==='function'?require('./vendor/cube.js'):Cube;
 const rotations=[0,1,2,3],indices=rotations.map(k=>[...R.rotate('012345678',k)].map(Number));
 const moves=[...'URFDLBMES'].flatMap(f=>['',"'",'2'].map(x=>f+x));
 const clamp=(a,l,h)=>Math.max(l,Math.min(h,a));
 function enumerate(state){
   const c=CubeModel.fromString(state);
   return ['',...moves].map(m=>{
     const b=c.clone();
     if(m){b.move(m);if('MES'.includes(m[0]))b.move(b.upright())}
     return {m,s:b.asString()}
   })
 }
 // Compare all legal one-turn neighbours to the same camera evidence.
 // Costs are measured in reliable stickers, not in numbers of pixels.
 // Keep the no-move hypothesis alive when the cube is simply regripped.
 const faces=R.faces, quarter=Math.PI/2;
 function angle(d){
   if(d.t)return Math.atan2(d.t[3],d.t[0]);
   const [a,b]=d.shape;return Math.atan2(b[1]-a[1],b[0]-a[0])
 }
 function centre(d){
   return d.center||d.points?.[4]||[0,1].map(k=>d.shape.reduce((s,p)=>s+p[k],0)/4)
 }
 function separation(a,b){
   const x=centre(a),y=centre(b);
   return Math.hypot(x[0]-y[0],x[1]-y[1])/Math.max(a.radius,b.radius)
 }
 function continuity(d,last,now){
   if(!last||now-last.time>1020||last.k==null||separation(d,last.d)>1.55||
      Math.abs(Math.log(d.radius/last.d.radius))>.4)return null;
   const k=last.k+Math.round((angle(d)-angle(last.d))/quarter);
   return (k+8)%4
 }
 function view(d,f,pin,prior,previous){
   const offset=faces.indexOf(f)*9,weights=[],seen=[];
   let total=0;
   for(let i=0;i<9;i++){
     if(i===4||d.colors[i]==='?'||d.quality[i]<.4)continue;
     const q=d.prob?.[i];
     const w=d.quality[i];
     // Poor class separation lowers vote strength even if every pixel
     // in a patch voted identically on one side of a hue threshold.
     const confidence=q?.[1+faces.indexOf(d.colors[i])]??1;
     weights[i]=w*(.4+.6*w)*(.6+.4*confidence);seen.push(i);total+=weights[i]
   }
   const ks=pin==null?rotations:[pin];
   return {d,f,offset,pin,prior,previous,weights,seen,total,ks}
 }
 function fit(v,choice){
   let cost=Infinity,other=Infinity,k=null,matched=0;
   const {d,ks,offset,prior,seen,weights}=v;
   for(const r of ks){
     const ix=indices[(4-r)%4];
     let wrong=0,n=0;
     for(const i of seen){
       const want=choice.s[offset+ix[i]],got=d.colors[i];
       if(want!==got){
         const plausible=d.prob?.[i]?.[1+faces.indexOf(want)]||0;
         wrong+=weights[i]*('RL'.includes(want)&&'RL'.includes(got)?.63:1)*(1-.36*plausible)
       }
       else n++
     }
     const score=wrong+(prior==null||r===prior?0:.38);
     if(score<cost){other=cost;cost=score;k=r;matched=n}
     else if(score<other)other=score
   }
   const loss=cost-(prior==null||prior===k?0:.38);
   return {k:other-cost<.27?null:k,loss,cost,matched}
 }
 function register(d,choices,memory,now,pin=null){
   if(d.n<(d.partial?3:4)||d.rms>(d.partial?.19:.11)||d.boundary<.39||d.known<3)return;
   let options=[];
   const labelled=faces.includes(d.f)&&d.quality[4]>=.64;
   for(const f of labelled?[d.f]:faces){
     const prior=continuity(d,memory[f],now);
     if(!labelled&&prior==null&&d.known<6)continue;
     if(!labelled&&prior!=null&&separation(d,memory[f].d)>.94)continue;
     // The opposite centre cannot replace a stationary face in the
     // same region between two adjacent frames.
     const opposite=memory[faces[(faces.indexOf(f)+3)%6]];
     if(opposite&&now-opposite.time<750&&separation(d,opposite.d)<1.55)continue;
     const v=view(d,f,pin,prior,memory[f]);
     if(v.total<2.65)continue;
     const scores=choices.map(c=>fit(v,c)),base=scores[0];
     let min=base.cost;
     for(let a of scores)min=Math.min(min,a.cost);
     if(min>1.13||v.total-min<2.5)continue;
     // Missing centres may borrow an identity temporarily. Require
     // either the previous pose or a distinctive, unchanged pattern.
     if(!labelled&&prior==null&&(base.cost>.26||base.k==null))continue;
     let score=v.total-2.25*min+.13*(d.score-20)+(labelled?.8:0)+(prior==null?0:1.15);
     if(prior!=null&&d.n>=7&&d.boundary>.72)score+=.045*(d.affinity||0);
     if(base.cost<=min+.18)score+=.58;
     options.push({...v,scores,min,score,labelled})
   }
   options.sort((a,b)=>b.score-a.score);
   if(options.length>1&&options[0].score-options[1].score<.75)return;
   return options[0]
 }
 function atEdge(a,b){
   const [x,y]=centre(a);
   return [1,3,5,7].some(j=>Math.hypot(b.points[j][0]-x,b.points[j][1]-y)<.48*b.radius)
 }
 function select(grids,choices,memory,now){
   // Deep shade can push an orange centre across the red boundary.
   // These are opposite faces, so using the ambiguous centre as an
   // orientation anchor can manufacture a 180° turn on the bright face.
   // Reject the narrow, low-light overlap for live move inference only.
   grids=grids.filter(d=>{
     if(d.displaced)return false;
     const rgb=d.rgb?.[4];
     if(!rgb||!'RL'.includes(d.f)||rgb[0]>=114)return true;
     const [r,g,b]=rgb,hue=60*(g-b)/Math.max(1,r-b);
     return hue<5||hue>18
   });
   const visible=grids.filter(d=>d.quality[4]>=.66&&d.f!=='?'&&d.known>=5);
   let pool=[];
   for(let d of grids){
     const pins=visible.filter(c=>c!==d&&c.f!==d.f&&separation(d,c)>1.65&&d.f!=='?')
       .map(c=>T.neighbour(d,c)).filter(x=>x!=null);
     const pin=pins.length&&pins.every(x=>x===pins[0])?pins[0]:null;
     let v=register(d,choices,memory,now,pin);
     if(!v&&pin!=null)v=register(d,choices,memory,now);
     if(v)pool.push(v)
   }
   // An overlapping grid can slide across the ridge and borrow the
   // neighbouring row. If another face stayed fixed in the image, a
   // layer turn cannot move this centre to its old edge position.
   const fixed=pool.filter(v=>v.labelled&&v.d.hits&&v.previous&&now-v.previous.time<420&&
     v.d.known>=6&&v.scores[0].matched>=4&&v.scores[0].loss<.85&&
     separation(v.d,v.previous.d)<.32);
   let chosen=[];
   for(let v of pool.sort((a,b)=>b.score-a.score)){
     if(v.score<2.2||chosen.some(b=>v.f===b.f||separation(v.d,b.d)<1.8||
        v.d.support?.some(i=>b.d.support?.includes(i))))continue;
     if(v.labelled&&v.d.hits&&v.d.points&&v.previous?.d.points&&now-v.previous.time<550&&
        v.scores[0].loss>1&&separation(v.d,v.previous.d)>.54&&
        (fixed.some(a=>a.f!==v.f&&separation(a.d,v.d)>1.8)||
         v.pin==null&&choices[0].s.slice(v.offset,v.offset+9)===v.f.repeat(9))&&
        (atEdge(v.d,v.previous.d)||atEdge(v.previous.d,v.d)))continue;
     if(chosen.length&&(v.score<3.1||v.min>.7))continue;
     chosen.push(v);if(chosen.length===3)break
   }
   return chosen
 }
 // A face turning in place and the entire cube rolling give the same
 // pattern. Even the first row around the corner travels with the face.
 // Find the roll from measured stickers farther back on the adjacent
 // plane. Require independent support beyond the moving strip and
 // agreement with the stickers along the shared edge.
 // A measured sticker pattern carries an angle even when the lattice
 // detector renumbers its rows. Unwrap it around the camera axis and
 // compare to the fixed part of the cube. Pure roll is only a hypothesis.
 const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
 class LayerMotion{
   clear(){this.path=[];this.veto=false;this.origin=this.last=this.move=null;this.settled=0;this.f=null;this.active=this.ready=false;this.angle=0;this.intent=null}
   constructor(){this.clear()}
   observe(views,now,shown){
     const v=views.find(v=>v.f===this.f)||views.find(v=>v.f===shown?.[0])||views[0];
     if(!v||!v.d.t||!v.labelled||v.d.partial||v.d.propagated||v.d.n<6||
        v.d.known<6||v.scores[0].loss>.6||v.scores[0].k==null){
       if(this.last&&now-this.last.time>420)this.clear();
       return
     }
     const {d,f}=v,k=v.scores[0].k;
     const a=angle(d)-k*quarter;
     const fresh={d,f,k,a,time:now,shown,loss:v.scores[0].loss,travel:0};
     const older=this.last;
     // A measured neighbour agreeing with the unchanged puzzle is a
     // regrip. Use that view as the new reference for subsequent motion.
     const rigid=v.pin===k&&views.some(u=>u!==v&&u.labelled&&u.scores[0].loss<.55&&u.scores[0].matched>=4);
     if(!older||this.f!==f||now-older.time>420||separation(d,older.d)>.82||
        Math.abs(Math.log(d.radius/older.d.radius))>.26||rigid||
        Math.abs(wrap(a-older.a))>1.05||now-this.origin.time>11000){
       this.clear();this.path.push(fresh);this.f=f;this.origin=this.last=fresh;this.still=0;this.swept=0;
       return
     }
     this.last=fresh;
     const step=wrap(a-older.a);
     this.angle+=step;
     fresh.travel=older.travel+step;
     this.path.push(fresh);
     while(now-this.path[0].time>2600||this.path.length>60)this.path.shift();
     const travel=Math.abs(this.angle);
     if(shown?.[0]===f&&travel<.5)this.intent=shown;
     if(travel<.10||!this.active&&travel<.52&&this.still>=3&&Math.abs(step)<.03&&now-this.origin.time>380){
       this.active=this.ready=false;this.move=null;this.swept=0;this.settled=0;this.veto=false;
       if(Math.abs(step)<.04&&now-this.origin.time>240){this.origin=fresh;this.angle=0}
       this.still=Math.abs(step)<.04?this.still+1:0;
       return
     }
     if(travel>.32&&travel<1.25&&Math.abs(step)>.018)this.swept++;
     const fast=this.swept===1&&travel>1.26&&this.path.some(p=>now-p.time<400&&
       Math.abs(p.travel-this.origin.travel)>.47&&Math.abs(p.travel-this.origin.travel)<1.1);
     this.active=(this.swept>=2||fast||this.active&&this.swept>=1)&&travel>.38;
     this.still=Math.abs(step)<.045?this.still+1:0;
     const n=Math.round(this.angle/quarter);
     this.ready=this.active&&this.still>=2&&Math.abs(this.angle-n*quarter)<.35&&Math.abs(n)>=1&&Math.abs(n)<=2;
     this.move=this.ready?f+(Math.abs(n)===2?'2':n<0?"'":''):null;
     if(this.ready&&!this.settled)this.settled=now;
     if(!this.ready)this.settled=0;
     if(this.settled&&now-this.settled>8500)this.clear()
   }
   // A displayed instruction is a prior, never a measurement. Check the
   // path of the actual pattern through the arc, including a quiet start
   // and a settled endpoint. A different face will test this estimate.
   estimate(v,choices,shown,now,motion){
     if(!shown||!this.active||shown!==this.intent||this.f!==shown[0]||
        this.last?.d!==v.d||v.pin!=null||motion>.32||this.veto)return;
     const {d,f}=v,end=this.last,path=this.path;
     if(d.n<7||d.known<8||d.boundary<.63||d.quality[4]<.8||end.loss>.18)return;
     const n=Math.round(this.angle/quarter);
     if(!n||Math.abs(n)>2||Math.abs(this.angle-n*quarter)>.34)return;
     const m=f+(Math.abs(n)===2?'2':n<0?"'":'');
     const halfway=shown[1]==='2'&&Math.abs(n)===1;
     if(m!==shown&&!halfway)return;
     const i=choices.findIndex(c=>c.m===m);
     const k=(end.k+n+4)%4;
     const result=fit({...v,prior:null,ks:[k]},choices[i]);
     if(result.loss>.18||result.matched<7)return;
     // Final measurements must be fresh, sharp and stationary. Allow
     // extra dwell at 90° when the requested turn is 180°.
     let j=path.length-1;
     while(j>0){
       const p=path[j-1];
       if(path[j].time-p.time>155||Math.abs(p.travel-end.travel)>.098||
          p.loss>.26||p.d.known<7||separation(p.d,d)>.43)break;
       j--
     }
     if(path.length-j<3||now-path[j].time<(halfway?260:94))return;
     const sign=Math.sign(n),sweep=Math.abs(n)*quarter;
     // Walk back to the last approach. Reject a disappearance followed
     // by a rotated still, a reversal, or a camera-scale jump.
     let peak=0,middle=0,far=0;
     for(let h=j-1;h>=0;h--){
       const p=path[h],next=path[h+1],a=sign*(end.travel-p.travel);
       if(now-p.time>2250||next.time-p.time>205||peak-a>.245||
          Math.abs(next.travel-p.travel)>.92||Math.abs(Math.log(p.d.radius/d.radius))>.24||
          separation(p.d,d)>1.45)break;
       peak=Math.max(peak,a);
       if(a>.38&&a<1.19)middle++;
       if(a>1.95&&a<2.76)far++;
       if(a<sweep-.27||a>sweep+.27||!middle||Math.abs(n)===2&&!far||
          p.shown!==shown||p.d.known<7||p.d.n<7||p.loss>.21||p.d.boundary<.61)continue;
       const prev=path[h-1];
       if(!prev||p.time-prev.time>180||Math.abs(prev.travel-p.travel)>.135)continue;
       // Compare the colours against the old and new puzzle in the
       // common body frame. A uniform or rotationally ambiguous face
       // is insufficient, regardless of how well the lattice rotated.
       let changes=0;
       for(let b=0;b<9;b++){
         const x=indices[p.k][b],y=indices[k][b],z=v.offset+b;
         if(p.d.quality[x]<.7||d.quality[y]<.7||p.d.colors[x]===d.colors[y])continue;
         if(p.d.colors[x]===choices[0].s[z]&&d.colors[y]===choices[i].s[z])changes++
       }
       if(changes<3)continue;
       // A recognised side consistent with a whole-object roll vetoes
       // the inference even if it arrived only at the end of the arc.
       if(d.strips?.some(s=>R.around[f][(s.edge+end.k)%4]===s.centre)){
         this.veto=true;return
       }
       return {i,view:{...v,scores:v.scores.map((s,j)=>j===i?result:s)}}
     }
   }
   reference(v,pin,shown){
     if(!this.ready||this.move!==shown||this.intent!==shown||this.f!==v.f||!this.origin||
        this.last.d!==v.d||this.origin.d.known<7||this.origin.d.n<7)return;
     // Reindex the old face into the axes observed after the turn. A
     // quarter turn of the entire object would move the anchor as well.
     const before=this.origin;
     const delta=Math.round((angle(v.d)-angle(before.d))/quarter);
     if((before.k+delta+8)%4!==pin)return;
     return before
   }
 }

 function anchored(v,choices,readSide,shown,layer){
   const {d,f,scores}=v;
   if(!readSide||v.pin!=null||!v.labelled||!d.t||d.partial||d.propagated||
      d.n<6||d.known<6||scores[0].loss>.6||scores[0].k==null)return;
   let sides=readSide(d);
   // Only supplement a measured angular sweep, and prefer an actual
   // registered side whenever it contains both the centre and the rim.
   let strip=false;
   if(layer.ready&&layer.move===shown&&layer.intent===shown&&d.strips?.length===1&&
      !sides.some(s=>s.cells.some(c=>c.i===4)&&s.cells.filter(c=>c.i<3).length>=2)){
     const extra=d.strips[0];
     const center=extra.centre;
     if(!sides.some(s=>s.edge===extra.edge&&s.cells.some(c=>c.i===4&&c.color!==center))){
       sides=[extra];strip=true
     }
   }
   let pin=null,observed=[],body=false,anchor='';
   for(const {edge,cells} of sides){
     const center=cells.find(a=>a.i===4);
     const fixed=cells.filter(a=>a.i>=3);
     if(!center||cells.length-fixed.length<2)continue;
     const direction=R.around[f].indexOf(center.color);
     if(direction<0)continue;
     const k=(direction-edge+4)%4;
     if(pin!=null&&pin!==k)return;
     if(k===scores[0].k){
       if(layer.active&&layer.f===f)layer.veto=true;
       if(!strip&&layer.f===f&&cells.length>=4)layer.clear();
       return
     }
     const side=center.color,offset=9*faces.indexOf(side);
     const map=indices[(4-R.around[side].indexOf(f))%4];
     const matches=choices.some((choice,i)=>{
       if(choice.m[0]!==f||scores[i].k!==k||scores[i].loss>.48)return false;
       return cells.every(a=>choice.s[offset+map[a.i]]===a.color)
     });
     if(matches){
       pin=k;
       anchor+=side;
       // A misclassified centre alone could suggest the wrong roll.
       // Look for another fixed sticker that rules out a regrip.
       const old=R.around[f][(edge+scores[0].k)%4];
       const start=9*faces.indexOf(old),ix=indices[(4-R.around[old].indexOf(f))%4];
       if(fixed.some(a=>a.i!==4&&choices[0].s[start+ix[a.i]]!==a.color))body=true;
       for(const a of cells)observed.push({index:offset+map[a.i],color:a.color})
     }else return
   }
   if(pin==null)return;
   const pinned={...v,pin,ks:[pin],anchored:true,body};
   pinned.scores=choices.map(c=>{
     const score=fit(pinned,c);
     // A middle slice, reoriented to the centre frame, can reproduce
     // the near two rows. The far row separates the two hypotheses.
     score.sideLoss=observed.filter(a=>c.s[a.index]!==a.color).length;
     return score
   });
   // A slice plus a regrip can give the same near rows as a face turn.
   // Only break this particular tie for an arrow actually on screen.
   // Require an independently measured roll before the turn, the same
   // centre beside it now, and distinct stickers changing as predicted.
   const origin=layer.reference(v,pin,shown);
   const before=origin||(v.prior===pin?v.previous:null);
   if(shown?.[0]===f&&before?.d.known>=7&&
      d.known>=7&&d.n>=7&&d.boundary>=.55&&d.quality[4]>=.8&&
      (origin||separation(d,before.d)<1.1)&&scores[0].loss<.21){
     const i=choices.findIndex(c=>c.m===shown),s=pinned.scores[i];
     if(s&&s.loss<.18&&!s.sideLoss&&s.matched>=6){
       const old=before.d;
       let changed=0;
       for(let j=0;j<9;j++){
         const a=indices[pin][j],b=indices[before.k][j],pos=v.offset+j;
         if(d.quality[a]<.7||old.quality[b]<.7)continue;
         if(old.colors[b]!==d.colors[a]&&old.colors[b]===choices[0].s[pos]&&d.colors[a]===choices[i].s[pos])changed++
       }
       if(changed>=3)pinned.turnProof={i,anchor}
     }
   }
   // A grazing strip is valid only in a guided trial with a measured
   // start and end. It cannot become a generic puzzle observation.
   if(strip&&(!origin||!pinned.turnProof))return;
   return pinned
 }
 // Near a ridge, a detector can centre the grid one row too far
 // across the cube. Check whether the overlapping hand-held pattern
 // is actually unchanged. A uniform face needs an extra check even
 // when a neighbouring grid appears to fit.
 function displaced(v,state,half){
   const {d,offset}=v;
   // On a previously uniform face the two matching rows carry no
   // information about the centre position. Even nine confident
   // colours could include a neighbouring stripe. Require a centred
   // observation or a separately verified change on another face.
   if(d.hits&&state.slice(offset,offset+9)===v.f.repeat(9)&&v.scores[0].loss>1){
     const changed=v.seen.filter(j=>d.colors[j]!==v.f);
     if(changed.length&&[[0,1,2],[6,7,8],[0,3,6],[2,5,8]].some(row=>changed.every(j=>row.includes(j)))){
       if(!v.previous||half&&v.previous.loss>.24||separation(d,v.previous.d)>.48)return true
     }
   }
   if(v.pin!=null||!d.hits||d.n>=8&&d.known>=8)return false;
   // With no contrasting colour there is no displaced strip to locate.
   if(!v.seen.some(j=>d.colors[j]!==v.f))return false;
   // Without a previous orientation, two plain columns and a
   // contrasting rim could be two different faces sharing an edge.
   const plain=new Set([v.f,...v.seen.map(j=>d.colors[j])]).size===2;
   if(plain&&(d.known<=5||v.prior==null&&d.known<8))return true;
   for(const map of indices)for(const step of [1,-1,3,-3]){
     let hits=0,misses=0,rim=0;
     for(let j=0;j<9;j++){
       const k=j+step;
       if(d.colors[j]==='?')continue;
       if(k<0||k>=9||Math.abs(k%3-j%3)>1){
         if(d.colors[j]!==v.f)rim++;
         continue
       }
       if(d.colors[j]===state[offset+map[k]])hits++;
       else misses++
     }
     if(plain&&rim===3&&hits>=3&&misses<=1&&d.known<8)return true;
     if(hits>=5&&(!misses||misses===1&&d.n<=5))return true
   }
   return false
 }
 // Compare a changed strip against the last registered image too.
 // A persistent colour cast at the same sticker isn't a new move.
 function difference(v,state,before,r){
   if(!v.previous||r==null||r!==v.prior)return 0;
   const prev=v.previous,old=prev.d,idx=indices[(4-r)%4];
   let balance=0;
   for(const j of v.seen){
     const t=idx[j],i=v.offset+t,k=indices[prev.k][t];
     if(old.colors[k]==='?'||state[i]===before[i])continue;
     const w=v.weights[j]*old.quality[k];
     if(old.colors[k]===v.d.colors[j])balance-=1.08*w;
     else if(state[i]===v.d.colors[j]&&before[i]===old.colors[k])balance+=.22*w
   }
   return balance
 }
 function evidence(views,n,choices){
   const gain=new Float32Array(n),bad=new Float32Array(n);
   let count=0;
   for(let v of views){
     const weight=v.labelled?1:.68;
     const base=v.scores[0].cost;
     count+=v.total;
     for(let i=0;i<n;i++){
       const s=v.scores[i];
       const change=choices&&i?difference(v,choices[i].s,choices[0].s,s.k):0;
       const side=s.sideLoss||0;
       gain[i]+=weight*(clamp(base-s.cost,-3,3)+change-side*.85);
       bad[i]+=weight*(Math.max(0,s.cost-.38)+side*.85)
     }
   }
   return {gain,bad,count}
 }
 // Ask for a view that can actually separate the remaining candidates.
 // Account for all four possible image rotations. A rotated face alone
 // is uninformative when the difference is a twist of that very face.
 function informativeSide(choices,views){
   let best=0,side=null;
   for(const f of faces){
     if(views.some(v=>v.f===f))continue;
     const start=9*faces.indexOf(f);
     let sum=0;
     for(let i=1;i<choices.length;i++)for(let j=0;j<i;j++){
       let min=9;
       for(const map of indices){
         let diff=0;
         for(let a=0;a<9;a++)if(choices[i].s[start+a]!==choices[j].s[start+map[a]])diff++;
         min=Math.min(min,diff)
       }
       sum+=min
     }
     if(views.some(v=>R.around[v.f].includes(f)))sum*=1.25;
     if(sum>best){side=f;best=sum}
   }
   return side
 }

 class Match{
   constructor(state){this.reset(state)}
   reset(state,synced=false){
     this.state=state;this.choices=enumerate(state);this.locked=synced;
     this.forget()
   }
   forget(){
     this.layer=new LayerMotion();this.pending=null;
     this.memory={};this.visible=[];this.window=[];this.phase='rest';this.confirm=null;this.movingAt=-Infinity;
     this.request=null
   }
   pose(views,i,now){
     const poses=[];
     for(const v of views){
       const {k,loss,matched}=v.scores[i];
       if(loss>.98||matched<4||!v.labelled&&v.prior==null)continue;
       const d=v.labelled?v.d:{...v.d,f:v.f,inferredCentre:true};
       const p={d,k,loss};
       if(v.labelled&&loss<.83)this.memory[v.f]={...p,time:now};
       poses.push(p)
     }
     return poses
   }
   commit(views,i,now,guided,inferred=false){
     const {m:move,s:state}=this.choices[i];
     this.pending=inferred?{state:this.state,move,time:now}:null;
     if('MES'.includes(move[0]))this.memory={};
     const pose=this.pose(views,i,now);
     this.layer.clear();
     this.state=state;this.choices=enumerate(state);
     this.window=[];this.request=null;
     return {move,status:'tracking',pose,guided,inferred}
   }
   // Compare the first independent view to both histories. Do not score
   // a correction as a new inverse move or let a single bad read undo it.
   verify(views,now,motion){
     const p=this.pending;
     if(!p)return;
     if(now-p.time>8500){this.pending=null;return}
     if(motion>.42)return;
     let verdict=0,face;
     for(const v of views){
       const {d,f}=v;
       if(!R.around[p.move[0]].includes(f)||!v.labelled||d.partial||d.propagated||
          d.known<8||d.n<7||d.quality[4]<.8||d.boundary<.62)continue;
       const free={...v,prior:null,ks:rotations};
       const before=fit(free,{s:p.state}),after=fit(free,this.choices[0]);
       const vote=before.loss<.19&&after.loss>1.3?-1:after.loss<.19&&before.loss>1.3?1:0;
       if(!vote)continue;
       if(verdict&&verdict!==vote){p.votes=0;return}
       verdict=vote;face=f
     }
     if(!verdict)return;
     if(p.face!==face||p.verdict!==verdict||now-p.last>220){
       p.face=face;p.verdict=verdict;p.votes=0;p.first=now
     }
     p.last=now;p.votes++;
     if(p.votes<3||now-p.first<90)return verdict<0?{status:'steady'}:undefined;
     this.pending=null;
     if(verdict>0)return;
     this.reset(p.state,true);
     return {status:'tracking',pose:[],retract:p.move}
   }
   update(grids,now,motion=0,readSide,shown,assist=false){
     const result=this.observe(grids,now,motion,readSide,shown,assist);
     const status=result.status;
     this.phase=status==='tracking'?'rest':status==='turning'?'turning':status==='steady'?'settling':'uncertain';
     if(this.phase==='rest')this.request=null
     return result
   }
   observe(grids,now,motion,readSide,shown,assist){
     if(!this.window.length||now-this.window.at(-1).time>640)this.request=null;
     this.window=this.window.filter(e=>now-e.time<950);
     if(motion>.42){
       this.movingAt=now
     }
     const moving=motion>.72;
     let views=select(grids,this.choices,this.memory,now);
     this.visible=views;
     const rollback=this.verify(views,now,motion);
     if(rollback)return rollback;
     this.layer.observe(views,now,shown);
     if(!views.length){
       if(now-this.movingAt<310)return {status:'turning'};
       const conflict=grids.some(d=>d.known>=7&&d.quality[4]>.68&&d.n>=7&&d.boundary>.58);
       return {status:conflict?'mismatch':grids.length?'tilt':'search'}
     }
     if(views.length===1&&this.locked&&!moving){
       const fixed=anchored(views[0],this.choices,readSide,shown,this.layer);
       if(fixed)views=[fixed];
       else if(assist&&this.layer.active){
         const trial=this.layer.estimate(views[0],this.choices,shown,now,motion);
         if(trial)return this.commit([trial.view],trial.i,now,true,true)
       }
     }
     const {gain,bad,count}=evidence(views,this.choices.length,this.choices);
     const clean=bad[0]<.48&&count>=3.1;
     const consistent=views.some(v=>(v.labelled||v.prior!=null&&v.scores[0].k===v.prior)&&v.scores[0].loss<.9&&v.scores[0].matched>=4);
     if(!this.locked){
       if(!clean||!consistent||moving||!views.some(v=>v.labelled)){this.confirm=null;return {status:'mismatch'}}
       if(!this.confirm||now-this.confirm.time>330)this.confirm={n:0,first:now};
       this.confirm.time=now;
       if(++this.confirm.n<3||now-this.confirm.first<115)return {status:'steady'};
       this.locked=true
     }
     if(clean&&consistent){
       // One missed side between two agreeing reads does not refute
       // a twist. Keep the previous vote briefly, without adding one.
       const last=this.window.at(-1),v=views[0];
       if(views.length===1&&v.pin==null&&last?.views[0].anchored&&
          last.views[0].f===v.f&&now-last.time<(this.layer.ready&&this.layer.move===shown?460:275)&&
          last.gain.some((g,i)=>g>1&&v.scores[i].loss<.48))return {status:'steady'};
       // Re-observing a strip unchanged rules out a move of that
       // strip. An unrelated face does not cancel earlier evidence.
       this.window=this.window.filter(e=>{
         if(e.views.some(a=>views.some(b=>a.f===b.f)))return false;
         for(let i=1;i<gain.length;i++)if(gain[i]<-.55)e.gain[i]=-1;
         return e.gain.some(x=>x>.55)
       });
       return {status:'tracking',pose:this.pose(views,0,now)}
     }
     if(moving&&count<8)return {status:'turning'};
     const frame={time:now,views,gain,bad,count};
     const high=Math.max(...gain);
     if(high<.64){
       if(clean)return {status:'tilt',pose:this.pose(views,0,now)};
       return {status:bad[0]>1.6?'lost':'tilt'}
     }
     if(!this.window.length||now-this.window.at(-1).time>=45)this.window.push(frame);
     else return {status:'steady'};
     if(this.window.length>10)this.window.shift();
     // Decay old observations, normalise cadence and require distinct
     // changed sticker positions. A repeated bad pixel is one observation.
     const rank=[];
     for(let i=1;i<this.choices.length;i++){
       let value=0,frames=0,first=now;
       for(let h=this.window.length-1;h>=0;h--){
         const e=this.window[h],dt=now-e.time;
         if(h<this.window.length-1&&this.window[h+1].time-e.time>640)break;
         if(e.gain[i]<-.55||e.bad[i]>1.25)break;
         if(e.gain[i]<.4)continue;
         const wt=Math.exp(-dt/600);
         value+=wt*(e.gain[i]-.77*e.bad[i]);frames++;first=e.time
       }
       rank.push({i,value,frames,first})
     }
     rank.sort((a,b)=>b.value-a.value);
     const tied=rank.filter(r=>rank[0].value-r.value<.84).slice(0,3);
     let winner=rank[0],guided=false;
     const proof=views.length===1&&views[0].turnProof;
     if(proof&&motion<.32&&tied.length<=2&&tied.some(r=>r.i===proof.i)&&
        tied.every(r=>r.i===proof.i||'MES'.includes(this.choices[r.i].m[0]))){
       const votes=this.window.filter(e=>{
         const p=e.views[0].turnProof;
         return p?.i===proof.i&&p.anchor===proof.anchor&&now-e.time<440&&e.bad[p.i]<.2
       });
       if(votes.length>=3&&now-votes[0].time>=155){
         winner=tied.find(r=>r.i===proof.i);guided=true
       }
     }
     const {i,value,frames,first}=winner;
     if(value>.65)this.request=informativeSide([this.choices[0],...tied.map(r=>this.choices[r.i])],views);
     if(!value||tied.length>1&&!guided)return {status:'ambiguous'};
     const move=this.choices[i].m;
     let changed=new Set(),familiar=false,confirmed=0,observed=0,matched=0,centres=new Set();
     let located=false,corner=false;
     for(let e of this.window)if(e.time>=first&&e.gain[i]>.45&&e.bad[i]<1.1){
       for(let v of e.views){
         const s=v.scores[i];
         // A uniform resulting face has no observable roll. Its old
         // orientation can still identify the strip that disappeared,
         // without inventing a rotation for the overlay.
         const k=s.k??(s.loss===0&&s.matched===v.seen.length?v.scores[0].k:null);
         if(v.labelled)centres.add(v.f);
         if(v.prior!=null)familiar=true;
         if(k==null||s.loss>1.1)continue;
         // A half-turn can also "match" an unchanged pattern if the
         // matcher quietly reverses its interpretation of the grid.
         const half=move[1]==='2';
         const positioned=v.labelled&&v.d.known>=5&&
           (v.anchored?v.body||guided:!displaced(v,this.state,half)&&
             (!v.d.hits||!half||v.scores[0].loss-s.loss>.5||v.prior===k));
         if(v.anchored)corner=true;
         matched=Math.max(matched,s.matched);
         if(v.labelled&&v.total>=3.3)confirmed++;
         const map=indices[(4-k)%4];
         for(const j of v.seen){
           const key=v.offset+map[j],c=v.d.colors[j];
           if(this.state[key]!==c&&this.choices[i].s[key]===c&&v.weights[j]>.42&&
              (v.d.prob?.[j]?.[1+faces.indexOf(c)]??1)>.35){
             // Only the plane showing the change can locate it. An
             // unrelated stationary face cannot validate a shifted row.
             if(positioned)located=true;
             changed.add(key);observed++
           }
         }
       }
     }
     if(changed.size<2||!confirmed||matched<4||!located||centres.size===1&&!familiar&&matched<5||
        'MES'.includes(move[0])&&(centres.size<2||corner&&views.length<2))return {status:'tilt'};
     // A single weak, unanchored centre near a ridge can be the edge
     // of the adjacent face. Require a clear centre in at least one vote.
     if(move[1]==='2'&&!familiar&&centres.size===1&&!this.window.some(e=>
       e.time>=first&&e.gain[i]>.45&&e.views.some(v=>v.labelled&&v.d.quality[4]>=.8&&
         (!v.d.hits||v.d.hits[4]&&v.d.boundary>=.55))))return {status:'tilt'};
     const strict=centres.size===1&&(!familiar||move[1]==='2')&&(changed.size<3||matched<6);
     if(centres.size===1&&move[1]==='2'&&!familiar&&changed.size<3&&now-first<400)return {status:'steady'};
     if(value<2.25||gain[i]<.55||bad[i]>.86||frames<(strict?3:2)||now-first<(strict?165:corner?75:85)||observed<3)return {status:'steady'};
     // A plausible intermediate quarter-turn could still be a half-turn.
     // Keep its evidence, but do not advance the cube mid-swing.
     if(moving)return {status:'turning'};
     if(!views.some(v=>(v.labelled||v.prior!=null)&&v.scores[i].matched>=4&&v.scores[i].loss<=.98))return {status:'tilt'};
     return this.commit(views,i,now,guided)
   }
 }

 // Object location and puzzle verification have different lifetimes.
 // Only a directly measured, accepted pose establishes the reference.
 // A plausible grid can keep the outline alive during a turn, but it
 // can't train the sensor, count as a move or renew its own reference.
 const returnLimit=5000;
 function direct(d){
   return !d.inferredCentre&&!d.partial&&!d.propagated&&!d.displaced&&faces.includes(d.f)&&
     d.quality[4]>=.68&&d.n>=6&&d.known>=6&&d.boundary>=.48&&d.rms<=.11
 }
 function region(d){
   return {center:centre(d),radius:d.radius,f:d.f}
 }
 class Presence{
   constructor(){this.seen=this.fixed=this.located=-Infinity;this.reference=[]}
   // A mismatched puzzle can still be a clearly visible cube. Require a
   // repeat of a real primary grid. Keep this position out of nearby(),
   // the motion history and the clock used to verify a one-face return.
   locate(primary,now,motion){
     const old=this.grid;
     this.grid=null;
     if(motion>.42)return;
     const clean=primary.filter(d=>direct(d)&&d.n>=7&&d.known>=7&&d.quality[4]>=.74&&
       d.score>=20&&d.rms<=.09&&d.boundary>=.62&&(!d.hits||d.hits[4]));
     // Glare can make a red sticker look pink without disturbing a
     // single grid point. A repeated, well supported lattice can then
     // carry the outline alone. Never assign it a guessed centre.
     const d=clean[0]||primary.find(d=>!d.partial&&!d.propagated&&!d.displaced&&!d.inferredCentre&&
       d.t&&d.n>=8&&d.known>=6&&d.score>=26&&d.boundary>=.78&&d.rms<=.065&&
       d.hits?.filter(Boolean).length>=8);
     if(!d)return;
     this.grid={...region(d),time:now};
     if(!old||now<=old.time||now-old.time>360||Math.abs(Math.log(old.radius/d.radius))>.32)return;
     const close=now-this.located<420;
     if(separation(d,old)>(close?2.1:.8)||!close&&old.f!==d.f)return;
     this.located=now;
     if(!clean.length)return [{d:{...d,geometryOnly:true},k:null,loss:Infinity}];
     return clean.filter(v=>v===d||T.neighbour(d,v)!=null).map(d=>({d,k:null,loss:Infinity}))
   }
   accept(pose,now,changed){
     const refs=pose.filter(p=>direct(p.d)&&p.loss<=.75).map(p=>region(p.d));
     if(changed||refs.length)this.reference=refs;
     if(refs.length)this.fixed=this.seen=now;
     this.trial=null
   }
   nearby(d,now,limit=returnLimit){
     if(now-this.fixed>limit)return false;
     // A regrip can bring the adjacent face into the same part of the
     // sensor. Compare distances in sticker pitches, independent of zoom.
     return this.reference.some(q=>separation(d,q)<1.85&&Math.abs(Math.log(d.radius/q.radius))<.47)
   }
   outline(views,primary,now,motion){
     if(motion>.42)return;
     const geometry=[];
     for(const {d,labelled,min,scores} of views){
       const plausible=min<.7||scores[0].matched>=7&&scores[0].loss<=1;
       const clear=scores[0].matched>=7&&scores[0].loss<.25&&d.n>=7&&d.boundary>=.6;
       if(labelled&&primary.includes(d)&&direct(d)&&(clear||plausible&&this.nearby(d,now)))
         geometry.push({d,k:null,loss:Infinity})
     }
     if(geometry.length){this.seen=now;return geometry}
   }
   // A changed face is a different question. The normal matcher must
   // have already nominated a turn. Require two more clear reads of a
   // strip that rules out staying still AND every other legal turn,
   // over every possible roll. A spin of the facing layer cannot pass.
   provesTurn(check,views,primary,choices,now,motion){
     const last=check.proof;check.proof=null;
     const {d,offset,scores}=views[0];
     if(motion>.25||views.length!==1||primary.length!==1||primary[0]!==d||
        !direct(d)||!this.nearby(d,now)||now-this.fixed>3000||scores[0].loss!==0||
        d.known!==9||d.n<8||d.quality.some(q=>q<.7)||d.boundary<.65||d.hits&&!d.hits[4])return false;
     for(const {s,m} of choices){
       if(m===check.move)continue;
       for(const map of indices){
         let different=0;
         for(let i=0;i<9&&different<2;i++)if(s[offset+i]!==d.colors[map[i]])different++;
         if(different<2)return false
       }
     }
     if(!last||now-last.time>250||d.colors!==last.colors||separation(d,last.d)>.42){
       check.proof={d:region(d),colors:d.colors,time:now};return false
     }
     check.proof=last;
     return now-last.time>=50&&now-check.time>=120
   }
   // Reacquire from the current pixels. Match all rotations independently
   // of the old pose. A uniform face establishes identity but has no roll.
   confirm(pose,primary,state,now,motion,conflict){
     const previous=this.trial;this.trial=null;
     if(motion>.42||pose.length!==1)return false;
     const {d,loss}=pose[0];
     if(loss!==0||!primary.includes(d)||!direct(d)||d.quality[4]<.75||
        d.n<7||d.known<8||d.hits&&!d.hits[4]||!this.nearby(d,now,15000)||
        primary.some(q=>q!==d&&direct(q)&&separation(q,d)>1.65))return false;
     const offset=9*faces.indexOf(d.f),expected=state.slice(offset,offset+9);
     const good=[...d.colors].map((c,i)=>c!=='?'&&d.quality[i]>=.55);
     const count=good.filter(Boolean).length;
     const matches=indices.filter(map=>map.every((j,i)=>!good[j]||expected[i]===d.colors[j]));
     if(count<8||!matches.length)return false;
     // After the short continuity window, require fresh physical
     // measurements of a distinctive, unchanged pattern in one roll.
     // Explicit interruptions have already erased the spatial reference.
     if(now-this.fixed>returnLimit){
       if(conflict||primary.length!==1||motion>.28||count!==9||matches.length!==1||
          new Set(d.colors).size<3||d.quality.some(q=>q<.65)||d.n<8||d.score<26||
          d.boundary<.74||d.rms>.065||!(d.hits?.filter(Boolean).length>=8))return false;
       const repeat=previous?.colors===d.colors&&now>previous.time&&now-previous.time<=270&&
         separation(d,previous.d)<.52&&Math.abs(Math.log(d.radius/previous.d.radius))<.18;
       this.trial={d:region(d),time:now,colors:d.colors,
         first:repeat?previous.first:now,n:repeat?previous.n+1:1};
       return this.trial.n>=3&&now-this.trial.first>=150
     }
     // A sharp, complete match near the recent lock is enough. A missing
     // sticker, a longer gap or a grazing view needs a repeat measurement.
     if(count===9&&d.boundary>=.6&&motion<=.3&&now-this.fixed<3000)return true;
     this.trial={d:region(d),time:now};
     return previous&&previous.d.f===d.f&&now-previous.time>0&&now-previous.time<=260&&
       separation(d,previous.d)<.55&&Math.abs(Math.log(d.radius/previous.d.radius))<.22
   }
 }

 class Session{
   constructor(){
     this.scan=new T.Tracker();this.stage='scan';this.lock=null;
     this.status='search';this.touched=0;this.resetView()
   }
   sync(state,now,verified=false){
     this.lock=new Match(state);this.lock.locked=verified;
     this.stage='live';this.touched=now;this.status=verified?'tracking':'steady';
     this.pose=[];this.presence=new Presence();this.reconnect=null;this.rescan=null
   }
   clear(f){this.scan.clear(f);this.readyAt=null;this.readyState=null}
   resetView(){
     this.pose=[];this.presence=new Presence();this.reconnect=null;this.rescan=null;
     this.lock?.forget()
   }
   interrupt(){
     this.resetView();
     if(this.lock){this.stage='recover';this.status='search'}
   }
   advance(now){
     if(this.stage!=='live'||!this.stale(now))return;
     // A visual dropout ends motion and removes all old arrows and
     // votes. Keep the body reference and a reversible turn's history
     // only within the same camera session.
     const pending=this.lock.pending;
     this.pose=[];this.stage='recover';this.status='search';this.reconnect=null;
     this.lock.forget();
     this.presence.trial=null;
     if(pending&&now-this.presence.fixed<returnLimit){
       this.lock.pending={state:pending.state,move:pending.move,time:pending.time}
     }
   }
   accept(r,now){
     this.stage='live';this.status='tracking';this.reconnect=null;
     this.touched=now;this.pose=r.pose;this.rescan=null;
     this.presence.accept(r.pose,now,r.move||r.retract);
     if(!r.move&&!r.retract&&!r.pose.some(p=>!p.d.inferredCentre)&&this.presence.body)
       r.geometry=this.presence.body;
     return r
   }
   // Reuse the scanner when several missed turns leave every one-turn
   // explanation impossible. This is a separate proposal. Never replace
   // the studio puzzle, history or an in-flight turn with these readings.
   collect(primary,now,motion){
     if(this.rescan&&now-this.rescan.last>5000)this.rescan=null;
     if(this.stage!=='recover'||motion>.38||this.reconnect?.move)return;
     const clear=primary.filter(d=>direct(d)&&d.n>=7&&d.known>=8&&d.quality[4]>=.74&&
       d.rms<.075&&d.boundary>=.68&&(!d.hits||d.hits[4]));
     if(!clear.length)return;
     if(!this.rescan){
       if(!clear.some(d=>this.unsupported(d.f,d.colors)))return;
       this.rescan=new T.Tracker()
     }
     const scan=this.rescan;
     scan.last=now;
     if(!scan.update(clear,now).changed)return;
     // Wait for fused readings. A single bad sticker can never solicit
     // a new scan, even when its grid is convincing.
     scan.conflict=Object.entries(scan.reads).some(([f,s])=>this.unsupported(f,s));
     scan.since=now
   }
   unsupported(f,s){
     const start=9*faces.indexOf(f);
     return !this.lock.choices.some(choice=>indices.some(map=>{
       let wrong=0;
       for(let i=0;i<9;i++){
         const c=s[map[i]];
         if(c!=='?'&&c!==choice.s[start+i]&&++wrong>=2)return false
       }
       return true
     }))
   }
   recovery(now){
     const s=this.rescan;
     if(!s?.conflict||now-s.last>5000||this.stage!=='recover'||this.reconnect?.move)return;
     const count=Object.keys(s.reads).length;
     const next=[...'FRBLUD'].find(f=>!s.reads[f])||s.result.retry;
     const ready=count===6&&s.result.status==='unique'&&now-s.since>=280;
     return {count,next,ready:ready?s.result.state:null}
   }
   checking(views,primary,now,motion,alternates=[]){
     const scan=this.rescan;
     if(scan&&now-scan.last<=5000&&scan.result.status==='unique'&&
        Object.keys(scan.reads).length===6&&!this.reconnect?.move&&motion<=.38){
       // A grid can straddle a ridge. Once we have a complete proposal,
       // an overlapping measurement that matches it can refine the wire.
       // It can't enter the scan or the active puzzle's verification.
       const measured=primary.filter(d=>direct(d)&&d.n>=7&&d.known>=7);
       const local=alternates.filter(d=>direct(d)&&d.n>=7&&d.known>=8&&
         measured.some(p=>separation(p,d)<1.45));
       const match=select(measured.concat(local),[{s:scan.result.state}],{},now)
         .filter(v=>v.labelled&&v.scores[0].matched>=6&&v.scores[0].loss<.3);
       if(match.length){
         this.presence.located=now;
         if(match.some(v=>measured.includes(v.d)))scan.last=now;
         scan.disagree=null;
         return {geometry:match.map(v=>({d:v.d,k:null,loss:Infinity}))}
       }
       // Repeated contrary readings after a successful scan may mean
       // the layers moved again. Don't keep offering the old snapshot.
       if(measured.some(d=>d.known>=8&&d.rms<.065&&d.boundary>=.72)){
         scan.disagree??=now;
         if(now-scan.disagree>410)this.rescan=null
       }
     }
     this.collect(primary,now,motion);
     const geometry=this.presence.outline(views,primary,now,motion)||this.presence.body;
     return geometry?{geometry}:{}
   }
   stale(now){
     // A turn in progress may temporarily obscure all centres.
     // Give a pending explanation a bounded chance to settle.
     const end=this.lock?.window.at(-1)?.time;
     return now-this.touched>1350&&(!(now-end<430)||now-this.touched>2050)&&
       (now-this.presence.seen>500||now-this.presence.fixed>returnLimit)
   }
   feed(faces,now,frame={},readSide){
     if(this.stage==='scan'){
       const candidates=frame.motion>.57?[]:faces.filter(d=>d.f!=='?'&&d.known>=7&&
         d.boundary>.55&&d.n>=7&&!d.propagated&&!d.partial);
       const report=this.scan.update(candidates,now);
       const count=Object.keys(this.scan.reads).length;
       this.status=count===6?'check':candidates.length?'steady':'search';
       if(count===6&&this.scan.result.status==='unique'&&!(frame.motion>.57)){
         if(this.readyState!==this.scan.result.state){
           this.readyState=this.scan.result.state;this.readyAt=now
         }
         this.readyAt??=now;
         if(now-this.readyAt>=280){
           const state=this.scan.result.state;
           this.sync(state,now,true);return {initial:state}
         }
       }else this.readyAt=null;
       return report
     }
     this.advance(now);
     const was=this.lock.state,grids=faces.concat(frame.alternates||[]);
     // A tentative turn after a gap is quarantined from the studio.
     // Check additional views against it, even if those views alone
     // would not reveal the move. Expire it if the evidence conflicts.
     const check=this.reconnect,motion=frame.motion||0;
     this.presence.body=this.presence.locate(faces,now,motion);
     if(check?.move){
       if(now-check.time>2100)this.reconnect=null;
       else{
         const views=select(grids,check.choices,{},now).filter(v=>v.labelled);
         const good=views.filter(v=>v.scores[0].loss<.55&&v.scores[0].matched>=5);
         if(good.length===views.length&&good.length){
           for(const v of good)if(direct(v.d))check.faces.add(v.f);
           if(check.faces.size>=2||this.presence.provesTurn(check,good,faces,this.lock.choices,now,motion)){
             this.sync(check.state,now,true);
             return this.accept({move:check.move,status:'tracking',pose:this.lock.pose(good,0,now)},now)
           }
           this.status='verify';return this.checking(views,faces,now,motion,frame.alternates)
         }
         check.proof=null;
         if(views.length&&!good.length)this.reconnect=null
       }
     }
     const live=this.stage==='live';
     if(!live&&this.lock.pending&&now-this.presence.fixed>returnLimit)this.lock.pending=null;
     const r=this.lock.update(grids,now,motion,live?readSide:null,live?this.shown:null,live&&this.assist);
     this.status=r.status;
     if(r.status==='tracking'){
       if(live||r.retract)return this.accept(r,now);
       const candidate=this.lock.state;
       if(!r.move&&!this.reconnect?.move&&!this.lock.window.length&&
          this.presence.confirm(r.pose,faces,was,now,motion,this.rescan?.conflict)){
         r.continued=true
       }else{
         if(!this.reconnect||now-this.reconnect.time>3000||this.reconnect.state!==candidate){
           this.reconnect={state:candidate,time:now,faces:new Set(),votes:0}
         }
         const a=this.reconnect;
         if(r.move){
           a.move=r.move;a.choices=this.lock.choices;this.presence.trial=null;
           a.request=informativeSide([{s:was},{s:candidate}],this.lock.visible)
         }
         for(const {d} of r.pose)if(direct(d))a.faces.add(d.f);
         a.votes++;
         if(a.faces.size<2||a.votes<2){
           const views=this.lock.visible;
           if(r.move)this.lock.reset(was,true);
           this.status='verify';return this.checking(views,faces,now,motion,frame.alternates)
         }
       }
       return this.accept(r,now)
     }
     this.presence.trial=null;
     if(now-this.touched>210||this.lock.phase==='turning'||this.lock.phase==='settling')this.pose=[];
     return this.checking(this.lock.visible,faces,now,motion,frame.alternates)
   }
 }
 return {Match,Session,LayerMotion,indices,moves,enumerate}
})();
if(typeof module!=='undefined')module.exports=ARTrack;
