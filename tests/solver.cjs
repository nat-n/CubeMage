const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const S=require('../dist/solver.js'),Cube=require('../dist/vendor/cube.js');
const moves=[...'URFDLB'].flatMap(f=>[f,f+"'",f+'2']);
const key=c=>c.asString();
const tracked=new Map([[key(new Cube()),0]]);
let layer=[new Cube()];
const samples=[];
for(let d=1;d<=4;d++){
  const next=[];
  for(const c of layer)for(const m of moves){
    const y=c.clone().move(m),s=key(y);
    if(tracked.has(s))continue;
    tracked.set(s,d);
    if(d<4)next.push(y);
    if(d<=2||tracked.size%181===0)samples.push(y)
  }
  layer=next
}
assert.equal(tracked.size,46741);
S.init();
for(const c of samples){
  const opt=S.optimal(c,{light:true,maxDepth:4});
  assert(S.verify(c,opt));assert.equal(opt.length,tracked.get(key(c)))
}
assert.deepEqual(S.optimal(new Cube()),[]);
assert.throws(()=>S.optimal(new Cube().move('F'),{candidate:['F'],light:true}));
assert.equal(S.optimal(new Cube().move('F R U'),{light:true,maxDepth:2}),null);
for(const alg of ["F2 B2","L'","U2 D' F B2","R2 F2 D2 L2","D L2 B2 R D2 F L2","R U R' U R U2 R'"]){
  const c=new Cube().move(alg),opt=S.optimal(c,{light:true,maxDepth:9});
  assert(S.verify(c,opt));
  for(const map of S.axes){
    const rotated=S.rotate(c,map);
    const r=S.optimal(rotated,{light:true,maxDepth:9});
    assert.equal(r.length,opt.length);assert(S.verify(rotated,r));
    assert(c.clone().multiply(S.inverse(c)).isSolved())
  }
  const fast=S.fast(c);assert(S.verify(c,fast));assert(fast.length>=opt.length)
}
console.log('Exact route lengths checked against independent BFS on',samples.length,'positions through depth 4');
// Build the same database used in the browser, including cache integrity.
const bytes=S.build();
const digest=crypto.createHash('sha256').update(bytes).digest('hex');
assert(fs.readFileSync('dist/solver-worker.js','utf8').includes(digest));
assert.throws(()=>S.attach(new Uint8Array(2)));
S.attach(bytes);
for(const c of samples){
  const opt=S.optimal(c,{maxDepth:4});
  assert(S.verify(c,opt));assert.equal(opt.length,tracked.get(key(c)))
}
let seed=9321;
const rand=()=>((seed=Math.imul(48271,seed)>>>0)%18);
for(let i=0;i<120;i++){
  const x=new Cube().move(Array.from({length:25},()=>moves[rand()]).join(' '));
  for(const map of S.axes){
    const c=S.rotate(x,map),p=S.coord(c),d=S.strong(...p);
    assert(S.lower(...p)<=d);
    let min=d;
    for(const m of moves){
      const dst=S.coord(c.clone().move(m)),q=S.strong(...dst);
      assert.equal(S.strong(...dst,d),q);
      assert(Math.abs(q-d)<=1);min=Math.min(min,q)
    }
    assert.equal(min,Math.max(0,d-1))
  }
  if(i%20===0)assert(S.verify(x,S.fast(x)))
}
for(const alg of ["R2 B L U' R D2 B2 D R' L F2 U2","U2 R F' L2 D B2 U' R2 D' F2 U' B L2 F"]){
  const c=new Cube().move(alg);
  const seq=S.optimal(c);
  assert(S.verify(c,seq));assert.equal(seq.length,alg.split(' ').length);
  assert.deepEqual(S.optimal(c,{candidate:seq}),seq)
}
console.log('Large table integrity, rotations, bounds, two-phase output and optimal proofs passed');
