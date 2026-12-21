const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const demo=fs.readFileSync('dist/app.js','utf8').match(/const demo=.*|const drills=.*/g).join('\n');
const verify=()=>{
 const samples={};
 const s0=new Cube().move(drills[0]),h0=plan(s0),d=tutor.make(s0,h0);
 assert.equal(d.groups[0].p.colors,'UR');assert.equal(d.groups[1].p.colors,'UL');
 for(let [id,s] of drills.entries()){
   const state=new Cube().move(s),p=plan(state),l=tutor.make(state,p);
   console.log(id,l.name,l.seq.join(' '),'·',l.why);
   if(id===5){assert.equal(l.changedPieces.length,4);assert.equal(l.returned.length,12)}
   if(id===6)assert.equal(l.changedPieces.length,3);
 }
 for(let z=0;z<225;z++){
   const c=Cube.random();let limit=24;
   while(!c.isSolved()){
     assert.ok(limit--);
     const h=plan(c),s=h.stage,l=tutor.make(c,h);
     samples[s]=(samples[s]||0)+1;
     assert.equal(l.first.asString(),c.asString());
     assert.ok(l.changedPieces.length>0);
     assert.ok(l.groups[0].start===0&&l.groups.at(-1).end===l.n);
     if(s===1||s===2){
       assert.ok(h.subject!=null);
       assert.ok(tutor.atHome(l.last,l.subject));
       for(let i of sets[s])if(matches(c,types[s],i))assert.ok(matches(l.last,types[s],i))
     }
     if(s===6)assert.equal(l.changedPieces.length,3);
     if(s===5&&h.seq.length>1)assert.equal(tutor.roster.filter(p=>tutor.changed(l.states[l.n-14],l.last,p)).length,4);
     for(let i=0;i<l.n;i++){
       const g=tutor.focus(l,i),p=g.p;
       assert.ok(!/undefined|NaN/.test(tutor.describe(l,i)+l.why+l.name));
       const actual=tutor.location(c,p);
       const cubie=cubies.find(it=>it.p.every((v,j)=>v===actual[j]));
       const str=c.asString();
       for(let j=0;j<p.colors.length;j++){
         const facing=tutor.pose(c,p)[j],tile=cubie.faces.find(x=>x.f===facing);
         assert.equal(str[tile.i],p.colors[j])
       }
       if(i===Math.floor(l.n/2)){
         let mid=tutor.make(c,{...h,pos:i});
         assert.equal(mid.first.asString(),l.first.asString());
         assert.equal(mid.last.asString(),l.last.asString())
       }
       c.move(h.seq[i]);
     }
     assert.equal(c.asString(),l.last.asString())
   }
 }
 console.log('All teaching checks passed',samples)
}
vm.runInNewContext(['coach','view','teaching'].map(f=>fs.readFileSync('dist/'+f+'.js','utf8')).join('\n')+'\n'+demo+'\n('+verify.toString()+')()',{Cube:require('../dist/vendor/cube.js'),assert,console})
