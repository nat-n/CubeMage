global.Cube=require('../dist/vendor/cube.js')
const {plan,legal,stageOf,scramble,count,reverseSeq}=require('../dist/coach.js')
const assert=require('node:assert/strict');
let max=0,avg=0;
console.time('500 solves');
for(let i=0;i<500;i++){
 const c=Cube.random();let n=0,k=0;
 assert.equal(legal(c.asString()),'');
 while(stageOf(c)!==-1){
   const hint=plan(c);assert.ok(hint.seq.length);
   c.move(hint.seq.join(' '));n+=hint.seq.length;
   if(++k>50)throw Error('Too long')
 }
 assert.ok(c.isSolved());max=Math.max(n,max);avg+=n;
}
console.timeEnd('500 solves');console.log('Moves, mean / max',avg/500,max);
let f=new Cube(); f.eo[0]=1;assert.ok(legal(f.asString()));f.eo[0]=0;f.co[0]=1;assert.ok(legal(f.asString()));f.co[0]=0;[f.ep[0],f.ep[1]]=[1,0];assert.ok(legal(f.asString()));
