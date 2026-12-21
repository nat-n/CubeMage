// Reconstruct the whole sequence even after an undo, reload or partial solve.
// Piece identities, unlike their positions, stay constant while turning.
const tutor=(()=>{
 const pieces=t=>t==='e'?EDGES:CORNERS;
 const roster=['e','c'].flatMap(t=>pieces(t).map((colors,id)=>({t,id,colors,name:pieceName(colors),kind:t==='e'?'edge':'corner'})));
 const find=(t,id)=>roster.find(p=>p.t===t&&p.id===id);
 const slot=(c,p)=>c[p.t+'p'].indexOf(p.id);
 const pos=(c,p)=>pieces(p.t)[slot(c,p)];
 const pose=(c,p)=>{
   const i=slot(c,p),rot=c[p.t+'o'][i],s=pieces(p.t)[i];
   return s.slice(rot)+s.slice(0,rot)
 };
 const slots={UR:'top right',UF:'top front',UL:'top left',UB:'top back',DR:'bottom right',DF:'bottom front',DL:'bottom left',DB:'bottom back',FR:'front right',FL:'front left',BL:'back left',BR:'back right',URF:'top front right',UFL:'top front left',ULB:'top back left',UBR:'top back right',DFR:'bottom front right',DLF:'bottom front left',DBL:'bottom back left',DRB:'bottom back right'};
 const place=(c,p)=>slots[pos(c,p)];
 const location=(c,p)=>[...pos(c,p)].reduce((v,f)=>add(v,normal[f]),[0,0,0]);
 const atHome=(c,p)=>matches(c,p.t,p.id);
 const changed=(a,b,p)=>pose(a,p)!==pose(b,p);
 const impact=(states,p)=>changed(states[0],states.at(-1),p)?'change':states.some(c=>changed(states[0],c,p))?'return':'stay';
 function make(c,h){
   const {stage:s,seq,pos:i}=h,n=seq.length;
   if(s<0||!n)return null;
   if(h.halfAt!=null){
     // Build the lesson on the intact algorithm, then insert the
     // observed intermediate state for markers and the step player.
     const l=make(c.clone().move(inverse(seq[i])),wholeStep(h));
     l.states.splice(i,0,c.clone());
     for(const part of [...new Set([...l.parts,...l.groups])]){
       if(part.start>=i)part.start++;
       if(part.end>=i)part.end++
     }
     return {...l,seq,n,halfAt:h.halfAt}
   }
   const first=c.clone();
   if(i)first.move(reverseSeq(seq.slice(0,i)).join(' '));
   const states=[first];
   for(let m of seq)states.push(states.at(-1).clone().move(m));
   const last=states[n],t=types[s],pool=sets[s].map(j=>find(t,j));
   const changedPieces=roster.filter(p=>changed(first,last,p));
   const returned=roster.filter(p=>impact(states,p)==='return');
   if(h.custom||h.combined)return customLesson(first,last,states,h,changedPieces,returned);
   const gain=pool.filter(p=>!atHome(first,p)&&atHome(last,p));
   const active=pool.filter(p=>changed(first,last,p));
   let subject=h.subject!=null?find(t,h.subject):null;
   if(!subject){
     if(s===3||s===4)subject=pool.find(p=>pose(first,p)[0]!=='D'&&pose(last,p)[0]==='D')||active[0];
     if(s===5&&n>1)subject=active.find(p=>changed(states[n-14],last,p)&&atHome(last,p))||active.find(p=>changed(states[n-14],last,p));
     subject??=gain[0]||active.find(p=>!pos(first,p).includes('D')&&pos(last,p).includes('D'))||active[0]||changedPieces[0]
   }
   const groups=[];
   if(s===0){
     let a=0;
     while(a<n){
       let b=a+1,chosen;
       for(;b<=n;b++){
          let done=pool.filter(p=>!atHome(states[a],p)&&atHome(states[b],p));
          if(done.length){chosen=done.find(p=>changed(states[a],states[a+1],p))||done[0];break}
       }
       if(!chosen){if(groups.length)groups.at(-1).end=n;break}
       groups.push({start:a,end:b,p:chosen});a=b
     }
   }
   if(!groups.length)groups.push({start:0,end:n,p:subject});
   const blockSize=[0,3,8,6,7,14,11][s];
   const blocks=h.blocks||((blockSize&&n===blockSize+1)?[seq.slice(0,1),seq.slice(1)]:[seq]);
   const parts=[];
   if(s===0){
     for(let g of groups)parts.push({...g,title:'Place '+g.p.name,role:'cross'})
   }else{
     let start=0;
     for(let b of blocks){
       const end=start+b.length;
       let title,role;
       if(b.length===1){title=n===1?'Align the bottom':'Set up the turn';role='setup'}
       else if(s<3){
         const isOut=pos(states[end],subject).includes('D'),isIn=atHome(states[end],subject);
         role=isIn?'insert':isOut&&!pos(states[start],subject).includes('D')?'free':'prepare';
         title=role==='free'?'Free the '+subject.kind:role==='prepare'?'Reorient below':'Insert the '+subject.kind
       }else{
         title=['','','','Flip the edges','Twist the corners','Swap two pairs','Cycle three edges'][s];role='algorithm'
       }
       parts.push({start,end,p:subject,title,role});start=end;
     }
   }
   const lesson={s,n,seq,states,first,last,pool,changedPieces,returned,subject,groups,parts};
   return Object.assign(lesson,method(lesson))
 }
 function method(l){
   const {s,n,seq,states,first,last,subject:p,groups,parts}=l;
   const out=parts.some(part=>part.role==='free');
   let name,why;
   if(!s){
     const lost=Math.max(...states.map(c=>upper.filter(i=>matches(first,'e',i)&&!matches(c,'e',i)).length));
     const saved=upper.filter(i=>matches(first,'e',i)).length;
     const gap=n-3;
     if(gap>=0&&seq[gap][0]==='U'&&count(states[gap],0)===3&&seq.at(-1)===inverse(seq[gap])&&count(states[gap+2],0)===0){
       name='Move the gap';
       const q=groups.at(-1).p;
       why=(gap===1&&groups[0].end===1?'First, place the '+groups[0].p.name+' edge. ':'')+'Shift the gap to the '+NAMES[seq[gap+1][0]]+', lift the '+q.name+' edge into it, then reverse the top turn to line up all four arms.'
     }else{
       name=n===1?'Direct placement':n===2?'Two-turn placement':'Build the cross';
       why=n===1?'This turn puts white on top and matches the side colours to their centres. Both stickers have to match for an edge to count.':
         'Place '+(saved===3?'the last edge':(4-saved)+' more white edges')+' so each side sticker matches its centre. '+(lost?'Some aligned edges move temporarily. They all return by the final turn.':saved?'The '+(saved===1?'aligned edge stays':'aligned edges stay')+' in place throughout.':'The corners can move freely until the cross is complete.')
     }
   }else if(s===1){
     name=out?'Corner extraction & insertion':parts.filter(a=>a.end-a.start>1).length>1?'Corner reorientation':'Corner insertion';
     why=(out?'The corner is trapped in the top layer. Bring it down first. ':pose(first,p)[0]==='D'?'White faces down, so first turn it sideways. ':'')+'Open a slot with a side turn, slide the corner across the bottom, then undo the side turn. The cross comes back with the corner in place.'
   }else if(s===2){
     name=out?'Edge extraction & insertion':'Middle-layer insertion';
     why=(out?'Free the edge into the bottom layer first. ':'')+'Use a top corner to guide the edge into its slot. The corner moves out and back, bringing the edge with it. The white layer returns intact.'
   }else if(s===3){
     name='Yellow cross';
     const shape=c=>{const down=lower.filter(i=>c.eo[i]===0);return down.length===0?'a dot':down.length===4?'a cross':Math.abs(down[0]-down[1])===2?'a line':'an L'};
     why='The yellow edges go from '+shape(first)+' to '+shape(last)+'. The first and last turns undo each other around four inner moves. The first two layers return intact. Side colours can wait.'
   }else if(s===4){
     name=seq[1].endsWith('2')?'Anti-Sune':'Sune';
     why='Turn the side out and back twice, shifting the bottom between turns. This twists three corners while preserving the yellow cross. '+(count(last,4)===4?'All four corners finish yellow down.':'This sets up another corner twist.')
   }else if(s===5){
     if(n===1){name='Bottom alignment';why='The corners are already in the right order. One bottom turn matches them to their centres without disturbing either upper layer.'}
     else{
       name='T-permutation';
       const start=states[n-14];
       const swaps=t=>roster.filter(p=>p.t===t&&changed(start,last,p)).map(p=>place(start,p).replace('bottom ','')).join(' and ');
       why=(n>14?'After the bottom setup turn, swap ':'On the bottom, swap ')+'the '+swaps('c')+' corners and the '+swaps('e')+' edges. A lone swap is impossible. The second swap lets the other 16 pieces finish unchanged'+(n>14?' from the setup.':'.')
     }
   }else{
     name='U-permutation';
     const fixed=l.pool.find(q=>!changed(first,last,q));
     why='Three bottom edges trade places in a loop. The '+(fixed?fixed.name+' ':'')+'edge and every corner finish exactly where they started. '+(count(last,6)===4?'This completes the cube.':'Another cycle will finish the layer.')
   }
   return {name,why}
 }
 function focus(l,index){
   if(l.liveFocus?.index===index)return l.liveFocus;
   return l.groups.find(g=>index>=g.start&&index<g.end)||l.groups.at(-1)
 }
 function describe(l,i){
   if(i===l.halfAt)return 'Start the half turn with a quarter turn.';
   if(i===l.halfAt+1)return 'Finish the half turn with another 90° in the same direction.';
   if(l.custom)return explainTurn(l,i);
   const {states,seq,s,n}=l;
   const g=focus(l,i),p=g.p,a=states[i],b=states[i+1],m=seq[i];
   const part=l.parts.find(q=>i>=q.start&&i<q.end);
   const j=i-part.start,len=part.end-part.start;
   const moving=changed(a,b,p),arrives=atHome(b,p)&&!atHome(a,p);
   const facing=pose(b,p)[0],color=COLORS[p.colors[0]],other=COLORS[p.colors[1]];
   const match=()=>s===1?'The corner meets all three centres and the white cross is back.':s===2?'The edge fits between '+other+' and '+color+'. The white layer is back.':'White goes on top and '+other+' matches its centre.';
   if(!s){
     const gained=count(b,0)-count(a,0);
     if(arrives&&gained>1)return 'Realign all '+count(b,0)+' arms with their centres in one turn.';
     if(arrives)return match();
     if(m[0]==='U'&&gained<0){
       if(count(a,0)===3&&i+1<n&&seq[i+1][0]!=='U'&&pose(states[i+2],p)[0]==='U')return 'Move the gap to the '+NAMES[seq[i+1][0]]+' so the '+other+' edge can come up.';
       return 'Shift the cross to make room. The displaced arms will line up again.'
     }
     if(moving&&facing==='U'&&seq.at(-1)[0]==='U')return 'Lift white to the top. The final top turn will align the side colours.';
     if(moving&&pose(a,p)[0]!==facing)return 'Turn white towards the '+NAMES[facing]+' to set up the '+other+' edge.';
     if(moving)return 'Move this edge to the '+place(b,p)+' so it can line up with '+other+'.';
     const otherPiece=l.pool.find(q=>changed(a,b,q));
     return otherPiece?'Move the '+otherPiece.name+' edge aside to clear the way.':'Clear the path to the '+place(l.last,p)+' slot.'
   }
   if(part.role==='setup'){
     if(n===1)return 'Match the bottom corners to their side centres in one turn.';
     if(s===5)return 'Line up the two corners that need to trade places.';
     return 'Move the '+p.kind+' along the bottom to line it up for insertion.'
   }
   if(s===1){
     if(j===0)return part.role==='free'?'Bring the trapped corner down so you can reinsert it.':'Open the corner slot. The cross will be restored in two turns.';
     if(j===1)return part.role==='insert'?'Slide the corner into the path of the returning side.':part.role==='free'?'Move the corner clear so it stays below when the side returns.':'Change which sticker will face up when the corner goes in.';
     return arrives?match():'Close the side to restore the cross. The corner is ready for the next insertion.'
   }
   if(s===2){
     if(arrives&&i===n-1)return match();
     if(j===len-1)return part.role==='free'?'The freed edge is now below the middle layer. The white layer is back.':'Restore the last displaced pieces and check the side colours.';
     if(part.role==='free'&&j===0)return 'Use a bottom edge to push the misplaced edge out of its slot.';
     if(moving)return 'Carry the '+p.name+' edge to the '+place(b,p)+'.';
     if(!j&&m[0]==='D')return 'Move the edge aside so the corner can come down.';
     if(j<len/2)return 'Open space for the edge by moving the corner out temporarily.';
     return 'Rebuild the white layer around the new edge.'
   }
   const restored=l.returned.filter(q=>!changed(l.first,b,q)&&changed(a,b,q)).length;
   if(i===n-1)return [
     '','','','Close the side to restore both upper layers. Check the yellow edges below.',
     'Finish the twist. The yellow cross is back and '+count(b,4)+' of 4 corners face down.',
     'Complete the two swaps and restore the upper layers.',
     'Finish the edge cycle. All corners return to their starting positions.'
   ][s];
   if(!j)return ['','','','Open the '+NAMES[m[0]]+' side so two edges can flip.','Open the '+NAMES[m[0]]+' side to begin the corner twist.','Lift a corner out of the bottom layer to start the swap.','Open the '+NAMES[m[0]]+' side to start the three-edge cycle.'][s];
   if(moving&&pose(a,p)[0]!==facing&&(s===3||s===4))return 'The yellow sticker turns towards the '+NAMES[facing]+'.';
   if(moving)return 'Follow the '+p.kind+' to the '+place(b,p)+'.';
   if(restored)return 'Bring '+restored+(restored>1?' pieces back to their starting positions.':' piece back to its starting position.');
   if(m[0]==='D')return 'Change which pieces the next side turn picks up.';
   return s===6?'Move the other edges through the cycle.':s===5?'Move the other pair into position for the swap.':'Prepare the next turn while the marked piece stays still.'
 }
 return {make,find,pose,place,pos,location,focus,describe,impact,changed,roster,atHome,slots}
})();
