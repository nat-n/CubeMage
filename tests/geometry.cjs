const vm=require('node:vm'), fs=require('node:fs');
const assert=require('node:assert/strict'), Cube=require('../dist/vendor/cube.js');
const ctx={assert, Cube,console};
vm.runInNewContext(['coach','view'].map(f=>fs.readFileSync('dist/'+f+'.js','utf8')).join('\n')+`
const all=cubies.flatMap(({p,faces})=>faces.map(({f,i})=>({p,n:normal[f],i})));
assert.equal(new Set(all.map(x=>x.i)).size,54);
for(let m of algorithms[0].flat()){
 const axis=normal[m[0]],angle=m.endsWith("'")?Math.PI/2:m.endsWith('2')?-Math.PI:-Math.PI/2;
 const c=Cube.random(),orig=c.asString(),dest=c.move(m).asString();
 for(let {p,n,i} of all){
   if(dot(axis,p)===1){p=rot(p,axis,angle);n=rot(n,axis,angle)}
   const d=all.find(it=>dot(it.n,n)>.999&&Math.hypot(...add(p,opp(it.p)))<.001);
   assert.equal(dest[d.i],orig[i]);
 }
}
for(let letter of 'MES')for(let suffix of ["","'","2"]){
 const m=letter+suffix,c=Cube.random(),b=c.clone().move(m);
 b.move(b.upright());
 const after=c.clone().move(inCentreFrame(m));
 assert.equal(after.asString(),b.asString());
 assert.equal(after.move(inCentreFrame(inverse(m))).asString(),c.asString())
}
for(const f of FACES)for(const t of [right[f],up[f]])for(let sign of [-1,1]){
 const p=normal[f],v=Object.create(CubeView.prototype);
 const g=v.gesture={x:0,y:0,h:{p,f},id:7,mode:''};
 v.frame=v.target(f);v.w=390;v.h=330;v.scale=50;v.draw=()=>{};
 const origin=mul(p,1.5),delta=add(v.project(add(origin,mul(t,sign))),opp(v.project(origin)));
 v.local=()=>delta;v.drag({pointerId:7});
 assert.equal(g.mode,'turn');assert(Object.hasOwn(sliceTurns,g.f));
 const dir=dot(cross(normal[g.f],p),mul(t,sign));
 assert.equal(Math.sign(g.angle),dir)
}
console.log('All 9 slice transforms and 24 middle swipes passed');
console.log('All 18 projected turns agree with the solver on every sticker');
`,ctx);
