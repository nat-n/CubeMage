// Run from the repository root. --starter repeats a minutes-long exact
// proof. The default jobs do not depend on saved routes or user data.
const S=require('../dist/solver.js'),Cube=require('../dist/vendor/cube.js');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const now=()=>performance.now();
function time(label,fn){
  const before=now(),out=fn();
  console.log(label,(now()-before).toFixed(1),'ms');
  return out
}
const original=Math.random;
let seed=0xfafbf1;
Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const sample=Array.from({length:80},()=>Cube.random());
Math.random=original;
function fast(label){
  const hist={},times=[],first=[];
  for(const c of sample){
    let t=now(),offered;
    const seq=S.fast(c,{progress:()=>{offered??=now()-t}});
    first.push(offered);
    times.push(now()-t);
    hist[seq.length]=(hist[seq.length]||0)+1;
    assert(S.verify(c,seq))
  }
  const quantile=(ms,p)=>ms.sort((a,b)=>a-b)[Math.ceil(ms.length*p)-1].toFixed(1);
  console.log(label,hist,'first p50',quantile(first,.5),'final p50',quantile(times,.5),'p95',quantile(times,.95),'ms')
}
time('Small tables',S.init);
fast('Fast, small tables');
const data=time('Large table build',S.build);
console.log('Cached bytes',data.length);
const digest=createHash('sha256').update(data).digest('hex');
assert(require('node:fs').readFileSync('dist/solver-worker.js','utf8').includes(digest));
fast('Fast, all tables');
const cases=[
  "R U R' U'",
  "F R2 U B' L D2 R' U2",
  "R2 B L U' R D2 B2 D R' L F2 U2",
  "U2 R F' L2 D B2 U' R2 D' F2 U' B L2 F",
  "B R2 U2 D F' L U' B R2 F2 L B D' R' U2",
  "R B2 L F U2 D' F2 R2 U L B' D L U' R F"
];
if(process.argv.includes('--starter'))cases.push("B' D2 L' F2 R2 F' R F U F' L2 U' L2 B L2 D' L U'");
for(const alg of cases){
  const cube=new Cube().move(alg);
  const t=now(),candidate=S.fast(cube),b=now();
  // The built-in scramble has an 18-move inverse. Prove that upper
  // bound offline. All other searches get only the two-phase result.
  const starter=alg===cases[6];
  const seq=S.optimal(cube,{candidate:starter?Cube.inverse(alg).split(' '):candidate});
  const end=now();
  assert(S.verify(cube,seq));assert(S.verify(cube,candidate));
  assert.equal(seq.length,alg.split(' ').length);
  console.log(alg,'fast',candidate.length,(b-t).toFixed(2),'ms, optimal',seq.length,(end-b).toFixed(2),'ms')
}
