const course=(()=>{
 const tracks=[
  ['Fundamentals','Triggers, setup moves and piece cycles','Box'],
  ['Beginner','Solve a cube layer by layer','Layers'],
  ['Intermediate','Plan the cross, pair pieces and solve in two looks','Waypoints'],
  ['Advanced','Full CFOP, recognition and speed practice','GraduationCap']
 ];
 const list=[],byId={},sections=[],family={};
 for(const [label,nums] of [
  ['Dot',[1,2,3,4,17,18,19,20]],['Square',[5,6]],['Lightning',[7,8,11,12,39,40]],['Fish',[9,10,35,37]],
  ['Knight',[13,14,15,16]],['H shape',[21]],['Pi',[22]],['Headlights',[23]],['Chameleon',[24]],['Bow tie',[25]],
  ['Anti-Sune',[26]],['Sune',[27]],['Corners oriented',[28,57]],['Awkward',[29,30,41,42]],['P shape',[31,32,43,44]],
  ['T shape',[33,45]],['C shape',[34,46]],['W shape',[36,38]],['L shape',[47,48,49,50,53,54]],['Line',[51,52,55,56]]
 ])for(let n of nums)family['O'+n]=label;
 const permGroup=id=>['Ua','Ub','H','Z'].includes(id)?'Edges only':['Aa','Ab','E'].includes(id)?'Corners only':id.startsWith('G')?'G permutations':['Na','Nb','V','Y'].includes(id)?'Diagonal corners':'Adjacent corners';
 const llName=id=>id[0]==='O'?'OLL '+id.slice(1)+' · '+family[id]:id.slice(1)+' permutation';
 function rim(c){
   const a=c.asString();
   return [2,1,5,4].map(i=>a.slice(i*9+6,i*9+9))
 }
 function llCue(c,oll){
   const strips=rim(c),faces=['front','right','back','left'];
   const sides=test=>faces.filter((_,i)=>test(strips[i]));
   if(oll){
     const n=count(c,3),k=count(c,4),pairs=sides(x=>x[0]==='D'&&x[2]==='D');
     const edges=lower.filter(i=>!c.eo[i]),form=n===0?'dot':n===4?'cross':Math.abs(edges[0]-edges[1])===2?'line':'L';
     return 'Look under the cube. The edges form '+(form==='L'?'an ':'a ')+form+' and '+k+' corner'+(k===1?' faces':'s face')+' down. '+(pairs.length?'Look for two yellow corner stickers on the '+pairs.join(' and ')+'.':k===4?'All four corners already face down.':'No side shows two yellow corner stickers.')
   }
   const bars=sides(x=>x[0]===x[1]&&x[1]===x[2]),heads=sides(x=>x[0]===x[2]&&x[1]!==x[0]);
   const joins=sides(x=>x[0]!==x[2]&&(x[0]===x[1]||x[1]===x[2]));
   return (bars.length?'Solid row on the '+bars.join(' and ')+'. ':'No solid side row. ')+(heads.length?'Matching outer stickers on the '+heads.join(', ')+'. ':'No matching outer stickers on a side. ')+(joins.length?'Two together on the '+joins.join(', ')+'.':'Check where the edge colours belong.')
 }
 function llWhy(id){
   if(id[0]==='O')return 'Bring all nine yellow stickers to the bottom in one sequence. The upper two layers return intact. Side colours can still be out of order.';
   const p=id.slice(1);
   return ({Ua:'Cycle three edges. One side row stays solved and every corner returns.',Ub:'Reverse the three-edge cycle. Check the destination of one edge to choose the direction.',H:'Trade both pairs of opposite edges. The corners stay in place at the end.',Z:'Exchange two pairs of neighbouring edges. Check final alignment against the centres.',Aa:'Cycle three corners, using the fourth as your anchor. The edges return.',Ab:'Cycle three corners in the opposite direction to Aa. The edges return.',E:'Exchange two pairs of corners. Track the corners against the edges to see the two swaps.'})[p]||
     (p.startsWith('G')?'A corner cycle and an edge cycle share the last layer. Use the matching corners and the two-sticker block to tell the four G cases apart.':permGroup(p)==='Adjacent corners'?'Match the corner pair on one side first. The adjacent corner exchange also moves edges, keeping yellow oriented.':'These corners need a diagonal exchange. Look for joined side stickers to distinguish the edge pattern.')+' Check the final side alignment.'
 }
 let track,section;
 function group(t,title,desc,quiz=''){
   track=t;section={index:sections.length,t,title,desc,items:[],quiz};sections.push(section)
 }
 function addLesson(id,name,goal,moves,cue,why,opts={}){
   const seq=typeof moves==='string'?split(moves):moves;
   const lesson={id,name,goal,seq,cue,why,track,section:section.index,...opts};
   if(opts.edgeLook)lesson.cue=llCue(initial(lesson),true);
   list.push(lesson);byId[id]=lesson;section.items.push(lesson);
   return lesson
 }
 const sexy="R U R' U'",comm="R' D R U R' D' R U'";
 const midR="D R D' R' D' B' D B",midL="D' L' D L D B D' B'";
 const oll=n=>lastCases['O'+n][0],pll=n=>lastCases['P'+n][0];
 group(0,'Reading the cube','Centres, edges, corners and notation');
 addLesson('centres','Find an edge',0,'F','The white–blue edge is beside the blue centre. Its white sticker is on the side.','Centres define the destination. An edge has two stickers. Match each to its centre by turning the front clockwise.',{piece:'UF'});
 addLesson('turns','Read turns and inverses',6,"R U2 R'","A letter means a clockwise quarter turn as seen from that face. A 2 means half a turn. A prime (′) reverses a turn.",'Open the right side, move the top twice, then reverse the opening. To undo any sequence, reverse both its order and each turn.',{phases:['Open','Half turn','Close']});
 addLesson('slot','Open and close a slot',1,"R' D' R",'Find the white–orange–blue corner below its home. The white sticker faces right.','Turn a side out, slide the corner into its path and close the side. This three-turn pattern restores the white cross.',{piece:'URF',phases:['Open the right slot','Slide the corner','Restore the cross']});
 group(0,'Triggers','Short patterns you can reuse');
 addLesson('sexy','Sexy Move · right trigger',6,sexy,'Watch the top front right slot. One corner sits below it and the white–orange edge is in the middle.','Turn the right and top, then reverse the right and top in the same order. The top shift changes what comes back. Repeating this trigger six times returns the whole cube.',{piece:'URF',phases:['Open the right side','Shift the top','Close the right side','Return the top']});
 addLesson('left','Left trigger',6,"L' U' L U",'Look for a displaced corner on the left. Mirror the right trigger, including the direction of each turn.','Work with the left hand. Move the left and top faces, then undo them in the same order to change a small set of pieces.',{piece:'UFL'});
 addLesson('sledge','Sledgehammer',6,"R' F R F'",'Follow the white–blue edge in the middle. This trigger uses the front and right faces.','Open the right, move the front, close the right and undo the front. The two faces share an edge, so the second turn changes what the first brings back.',{piece:'UF'});
 group(0,'Piece cycles','Setup moves, commutators and parity');
 addLesson('setup','Setup and undo',1,"U R' D R U'",'A white corner belongs at the back right. Bring its slot to the front first.','Move the slot to a familiar position, insert the corner and undo the top setup. That last turn restores the other three slots.',{piece:'UBR',parts:[1,3,1],phases:['Set up the slot','Insert the corner','Undo the setup']});
 addLesson('comm','Corner commutator',6,comm,'Only three corners are out of place. Trace them before making a turn.','Call the three-turn insertion A and the top turn B. Do A, B, inverse A, inverse B. Only one top slot meets the insertion. Three corners cycle and all twelve edges return.',{piece:'URF',parts:[3,1,3,1],phases:['A · Insert','B · Shift the top','Undo A · Extract','Undo B · Restore']});
 addLesson('conj','Conjugate a cycle',6,"F "+comm+" F'",'Three corners need to cycle, but the usual insertion would affect the wrong slots.','A front setup puts the three corners on the commutator’s path. Run the cycle, then undo the setup. This changes where the trick acts.',{piece:'UFL',parts:[1,3,1,3,1,1],phases:['Set up','Insert','Shift','Undo insertion','Undo shift','Undo setup']});
 addLesson('orientation','Orientation vs permutation',4,oll(27),'Yellow forms a cross with one yellow corner facing down. Ignore the side colours for now.','Orientation describes which way a sticker faces. Permutation describes which slot a piece occupies. Twist the yellow corners first, then inspect which pieces still need to move.',{finish:pll('T')});
 addLesson('parity','Why a lone swap is impossible',6,pll('T'),'Two corners and two edges are exchanged. In the preview, select Changed to see all four.','Each quarter turn cycles four edges and four corners, so both permutations always have equal parity. A lone swap, one flipped edge or one twisted corner is impossible on a legal 3×3. The T permutation pairs two swaps.');
 group(1,'White cross','From the daisy to an aligned cross');
 addLesson('daisy','Build a daisy',0,'F R2 B2 L2 F2','Look underneath. Three white petals surround the yellow centre. Find the missing white–blue edge.','Complete the four petals first. Match each side sticker to its centre and lift that petal with a half turn. Here the side colours are already lined up once the daisy forms.',{parts:[1,1,1,1,1],piece:'UF',phases:['Complete the daisy','Lift orange','Lift green','Lift red','Lift blue']});
 addLesson('petals','Align the petals',0,"D' F2 R2 B2 L2",'All four white edges surround yellow, but the side colours miss their centres.','Turn the entire daisy until the four sides match. Lift each edge to white with a half turn. Opposite petals can go up in either order.');
 addLesson('cross','Direct white cross',0,'','Find all four white edges and check each side colour.','Build directly around the white centre. Follow the marked piece, then see where the next one moved.',{seed:'demo'});
 group(1,'White corners','Insert, turn and recover corners');
 for(const [id,title,seq,cue] of [
  ['rightcorner','White facing right',"R' D' R",'White faces right on the bottom front right corner.'],
  ['frontcorner','White facing front',"F D F'",'White faces front. Use the front face to open the same slot.'],
  ['downcorner','White facing down',"R' D' R F D F'",'White faces down. A direct lift would twist the corner. Turn it sideways first.'],
  ['stuck','Trapped corner',"R' D R F D F'",'The corner is home but twisted. Take it out before trying to put it back.']
 ])addLesson(id,title,1,seq,cue,stages[1].strategy,{piece:'URF',classic:true});
 group(1,'Middle layer','Choose a side or free a trapped edge');
 addLesson('edgeR','Insert beside orange',2,midR,'The green–orange edge sits under green. Its other colour belongs on the right side.',stages[2].strategy,{classic:true});
 addLesson('edgeL','Insert beside red',2,midL,'The green–red edge sits under green. Mirror the insertion towards red.',stages[2].strategy,{classic:true});
 addLesson('flipped','Flipped middle edge',2,"D F D' F' D' R' D R D' F D F' D' R' D' R",'The blue–orange edge sits between its centres, but its stickers are reversed.','Insert a spare bottom edge into that slot to dislodge the flipped edge. Line it up with its centre and insert from the correct side.',{classic:true,finish:'D'});
 group(1,'Yellow cross','Recognise a dot, an L or a line');
 for(let [n,title] of [[2,'Dot'],[44,'L shape'],[45,'Line']])addLesson('yellow'+n,title,3,oll(n),llCue(cfop.init(oll(n)),true),stages[3].strategy,{classic:true});
 group(1,'Yellow face','Twist the remaining yellow corners');
 for(let n of [27,26,21])addLesson('fish'+n,n===21?'No yellow corners':family['O'+n],4,oll(n),llCue(cfop.init(oll(n)),true),stages[4].strategy,{classic:true});
 group(1,'Place the corners','Read the side colours and match corners');
 for(let [p,title] of [['T','Adjacent corners'],['Y','Diagonal corners']])addLesson('corners'+p,title,5,pll(p),p==='T'?'Find the matching pair of corner stickers on one side.':'No side has two matching corners. Expect more than one exchange.',stages[5].strategy,{classic:true,finish:pll('Ub')});
 group(1,'Cycle the edges','Finish while keeping the corners aligned');
 for(let p of ['Ua','Ub','H'])addLesson('cycle'+p,p==='H'?'No fixed edge':p+' · three-edge cycle',6,pll(p),llCue(cfop.init(pll(p)),false),stages[6].strategy,{classic:true});

 group(2,'Cross planning','Inspect all four edges before turning');
 addLesson('plan2','Plan two placements',0,"F R2",'Find both unsolved white edges now. Decide where each will go before turning.','The two moves use different sides. Predict both white stickers and check their side colours. Try again without looking at the coach.');
 addLesson('plan4','Plan the whole cross',0,'','Inspect the side stickers of every white edge. Plan a route, then execute from memory.','The coach finds a shortest cross in face turns. Try Challenge, then compare the length of your route in the review.',{seed:'demo'});
 const pairSamples=cfop.catalogue();
 function pairAdvice(c,i,seq){
   const corner=tutor.find('c',i),edge=tutor.find('e',8+i);
   const dest=tutor.place(new Cube(),edge),at=tutor.place(c,corner),other=tutor.place(c,edge);
   const facing=NAMES[tutor.pose(c,corner)[0]],isOut=at.includes('bottom')&&other.includes('bottom');
   return {
     cue:'The corner is at '+at+' with white facing '+facing+'. The '+edge.name+' edge is at '+other+', '+COLORS[edge.colors[0]]+' facing '+NAMES[tutor.pose(c,edge)[0]]+'.',
     why:seq.length<=4?'Open the '+dest+' slot. Slide the corner and edge into the returning face’s path, then close the slot to insert both.':(!isOut?'Use the open slot to free the trapped piece. ':facing==='bottom'?'Tilt the corner so white faces sideways. ':'Hide the corner while you move the edge into its path. ')+
      'Match both side colours, then close the '+dest+' slot around the pair.'
   }
 }
 function pairLesson(id,name,idx,more={}){
   const {seq,c,blocks}=pairSamples[idx-1],{cue,why}=pairAdvice(c,0,seq);
   addLesson(id,name,2,seq,cue,why,{pair:0,parts:blocks.map(b=>b.length),finish:oll(26),path:'two',...more})
 }
 group(2,'Intuitive F2L','Solve the corner and edge together');
 for(let [idx,name] of [[1,'Insert a matched pair'],[2,'Join on the way in'],[12,'White facing down'],[16,'Hide and pair'],[21,'Separate a bad pair'],[14,'Corner already placed'],[7,'Free a trapped edge'],[41,'Both pieces in the slot']])pairLesson('pair'+idx,name,idx);
 group(2,'Two-look OLL','First the edges, then the corners','orient');
 for(let n of [2,44,45,27,26,21,22,23,24,25]){
   let isEdge=n===2||n>27;
   addLesson('twoO'+n,(isEdge?'Edges · ':'Corners · ')+family['O'+n],isEdge?3:4,oll(n),llCue(cfop.init(oll(n)),true),isEdge?'Use the edge pattern to make a yellow cross. Leave the corners for the second look.':'Read the four corner stickers around the cross. Orient them as a group and keep all four edges yellow down.',{path:'two',finish:isEdge?oll(27):pll('T'),case:'O'+n,edgeLook:isEdge})
 }
 group(2,'Two-look PLL','First the corners, then the edges','perm');
 for(let p of ['T','Y','Ua','Ub','H','Z']){
   const pair=p==='T'||p==='Y';
   addLesson('twoP'+p,pair?(p==='T'?'Adjacent':'Diagonal')+' corner swap':p+' · edge cycle'+('HZ'.includes(p)?'s':''),pair?5:6,pll(p),pair?(p==='T'?'Two matching corner stickers share one side.':'No side has matching corners. Use the diagonal case.'):llCue(cfop.init(pll(p)),false),pair?'Restore the corners first. Edges may move along with them. Read the remaining edges only after lining up the corners.':llWhy('P'+p),{path:'two',finish:pair?pll('Ua'):'',case:'P'+p})
 }
 group(2,'Complete solves','Practise the transitions');
 addLesson('solve2','Two-look solve',6,'','Plan white, then solve each corner with its edge. Read yellow in two stages.','First orient edges and corners separately. Then place corners before cycling the remaining edges. Use the mode selector to adjust help.',{seed:'random',path:'two'});
 group(3,'Full CFOP','Cross, F2L, one-look OLL and PLL');
 addLesson('solve','Full CFOP solve',6,'','Inspect the white cross. Plan the first pair as you finish it.','After four pairs, recognise one orientation case, then one permutation case. Final bottom alignment counts as a turn.',{seed:'random',path:'full'});
 group(3,'F2L cases','All 41 corner and edge patterns');
 for(let [i,{c,seq}] of pairSamples.entries()){
   const a=c.cp.indexOf(0),b=c.ep.indexOf(8);
   const type=a===0&&b===8?'Both in slot':a===0?'Corner in slot':b===8?'Edge in slot':seq.length===3?'Direct insert':c.co[a]===0?'White down':'White sideways';
   pairLesson('F'+(i+1),type+' · '+(i+1),i+1,{path:'full',family:type})
 }
 for(const [kind,title,desc,quiz] of [['O','OLL cases','All 57 yellow sticker patterns','orient'],['P','PLL cases','All 21 last-layer permutations','perm']]){
   group(3,title,desc,quiz);
   for(let [id,[alg,alt]] of Object.entries(lastCases)){
     if(id[0]!==kind)continue;
     const o=kind==='O',c=cfop.init(alg);
     // Some asymmetric patterns have no distinct mirrored or inverse route.
     // Offer the edge-then-corner solution for comparison in these cases.
     let second=alt;
     if(!second&&o){
       const first=cfop.step(c,'two').seq,b=c.clone().move(first.join(' '));
       if(stageOf(b)===4)second=first.concat(cfop.step(b,'two').seq).join(' ')
     }
     addLesson(id,llName(id),o?4:6,alg,llCue(c,o),llWhy(id),{case:id,alt:second,splitLook:!alt&&!!second,finish:o?pll('T'):'',path:'full',family:o?family[id]:permGroup(id.slice(1))})
   }
 }
 group(3,'Speed practice','Finger tricks, lookahead and efficiency');
 addLesson('flick','Index finger flicks',6,sexy+' '+sexy,'Hold the cube lightly with thumbs at the front. Keep white on top.','Use a right index flick from the back for U and a left index flick for U′. Turn R with the wrist. Do two triggers slowly without changing grip. Follow on your real cube.',{parts:[4,4],phases:['Right trigger','Repeat without a regrip']});
 addLesson('double','Double flick',6,"R U2 R' U R U2 R'",'Look for both U2 turns. Position your right fingers behind the top layer.','Try the index finger then the middle finger for each U2. Keep the other hand steady. Focus on a smooth transition to the following right turn.');
 addLesson('look','Look ahead one pair',2,"R' D R L D' L'",'Find the white–orange–blue corner, then locate the white–blue–red corner before touching the first pair.','Use slow continuous turns. While inserting the first pair, follow the second corner and predict where its edge will finish. Try again in Challenge without markers.',{path:'full',parts:[3,3],phases:['Insert and look ahead','Finish the second pair'],pairs:[0,1]});
 addLesson('efficiency','Reduce turn count',0,'','Plan the cross before starting. Treat each quarter turn or half turn as one move.','Try to avoid repeated turns of a single face or detours back to the same position. Review your route against the shortest cross.',{seed:'random',path:'full'});
 function initial(l){
   if(l.seed==='demo')return new Cube().move(demo);
   if(l.seed==='random'){
     let c;do{c=new Cube().move(scramble().join(' '))}while(stageOf(c)!==0);return c
   }
   const c=new Cube();if(l.finish)c.move(Cube.inverse(l.finish));
   return c.move(reverseSeq(l.seq).join(' '))
 }
 return {tracks,list,byId,sections,initial,pairAdvice,llName,llCue,llWhy,rim}
})();
