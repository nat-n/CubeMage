// Exercise the published worker event protocol with the real search
// and no browser storage. The long build is covered in solver.cjs.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const Cube=require('../dist/vendor/cube.js'),solver=require('../dist/solver.js');
const sent=[],self={postMessage:m=>sent.push(m)};
const context={Cube,CubeMageSolver:solver,self,importScripts(){},performance};
vm.runInNewContext(fs.readFileSync('dist/solver-worker.js','utf8'),context);
async function check(){
  for(const [id,alg] of ["R'",'F2 L U2',"R2 B L U' R D2 B2 D R' L F2 U2"].entries()){
    const c=new Cube().move(alg);
    await self.onmessage({data:{id,state:c.asString()}});
    const result=sent.pop();
    assert.equal(result.id,id);assert.equal(result.kind,'optimal');
    assert.equal(result.seq.length,alg.split(' ').length);
    assert(solver.verify(c,result.seq));assert.equal(sent.length,0)
  }
  const cube=new Cube().move("U2 R F' L2 D B2 U' R2 D' F2 U' B L2 F");
  // An early Quick solve goes straight from the shared tables to the
  // fast solver. Neither proof search nor the large table is needed.
  const optimal=solver.optimal,originalBuild=solver.build;
  solver.optimal=solver.build=()=>{throw Error('Unexpected optimal search')};
  try{
    await self.onmessage({data:{id:9,prepare:true}});
    assert.equal(sent.pop().kind,'ready');
    await self.onmessage({data:{id:9,state:cube.asString(),quick:true}});
    const quick=sent.pop();
    assert.equal(quick.kind,'fast');assert.equal(quick.id,9);
    assert(solver.verify(cube,quick.seq));assert.equal(sent.length,0)
  }finally{solver.optimal=optimal;solver.build=originalBuild}
  // Interrupt the large-table build after the first offered candidate.
  const build=solver.build;
  solver.build=()=>{throw Error('No memory for proof')};
  try{await self.onmessage({data:{id:4,state:cube.asString()}})}
  finally{solver.build=build}
  assert.equal(sent.pop().kind,'failure');
  assert(sent.length>0);
  for(const msg of sent){
    assert.equal(msg.id,4);assert.equal(msg.kind,'candidate');assert(solver.verify(cube,msg.seq))
  }
  console.log('Worker protocol, short proofs and fallback during failed table setup passed')
}
check().catch(err=>{console.error(err);process.exitCode=1})
