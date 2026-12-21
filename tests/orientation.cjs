const assert=require('node:assert/strict');
const {createCanvas}=require('@napi-rs/canvas');
const G=require('../dist/ar-geometry.js'),R=require('../dist/inference.js');
const Render=require('../dist/ar-render.js');

// Roll blue away to reveal green via each of its four neighbours.
// Build the camera basis independently of the face detector. Keep
// the same blue frame through the hand-off to the next centre.
function orbit(i,angle,roll=0){
  const [x,y]=G.sides[i],c=Math.cos(angle),s=Math.sin(angle);
  const a=Math.cos(roll),b=Math.sin(roll);
  const B=[[1+x*x*(c-1),x*y*(c-1),-x*s],[x*y*(c-1),1+y*y*(c-1),-y*s],
    [x*s,y*s,c]].map(([u,v,w])=>[a*u-b*v,b*u+a*v,w]);
  const model={B,c:[0,0,13],f:492,o:192};
  function pose(f,panel){
    const t=G.matrix(model,panel),shape=G.outline(t);
    const d={f,n:9,quality:Array(9).fill(1),radius:Math.sqrt(Math.abs(G.area(t)))};
    return {t,shape,d,opacity:1,k:0,panel}
  }
  const f=R.around.F[i],join=R.around[f].indexOf('F');
  const side=pose(f,G.adjacent[i][join]);
  return {model,front:pose('F',G.front),side,dir:[a*x-b*y,b*x+a*y]}
}
const canvas=createCanvas(768,768),ctx=canvas.getContext('2d');
ctx.setTransform(2,0,0,2,0,0);
for(let i=0;i<4;i++)for(const roll of [0,.61,Math.PI,4.49]){
  let last=null;
  const phases=[];
  for(let degrees=0;degrees<=180;degrees+=2){
    const {front,side,dir,model}=orbit(i,degrees*Math.PI/180,roll);
    const poses=[];
    if(degrees<74)poses.push(front);
    // A second centre blinks in and out while blue still faces us.
    if(degrees>16&&degrees<164&&(degrees>42||degrees%4))poses.push(side);
    if(degrees>=112)poses.push({d:{f:'B'}});
    if(degrees%6)poses.reverse();
    const cue=Render.rotation(poses,'B',model,last);
    const phase=cue?.kind||'visible';
    if(phases.at(-1)!==phase)phases.push(phase);
    if(degrees>=112){assert.equal(cue,null);continue}
    if(degrees<42)assert.equal(cue.kind,'back');
    if(degrees>56)assert.equal(cue.kind,'edge');
    if(cue.kind==='edge'){
      assert.equal(cue.face,side.d.f);
      const [p,q]=cue.ends;
      const delta=p.map((v,j)=>(v+q[j])/2-192);
      // The marked edge is on the incoming side, never on the
      // retreating side, even as the camera rolls in the user's hand.
      assert(delta[0]*dir[0]+delta[1]*dir[1]>0)
    }
    if(degrees===0||degrees===90){
      const tr=ctx.getTransform();
      Render.draw(ctx,{poses:[],fresh:true,opacity:1},2,null,'B',null,
        {...cue,name:'Green',color:'#08c78c'});
      assert.equal(ctx.getTransform().a,tr.a)
    }
    last=cue
  }
  assert.deepEqual(phases,['back','edge','visible'])
}
// The midpoint must not toggle modes when the projected area jitters.
for(const kind of ['back','edge']){
  const first=orbit(1,kind==='back' ? .4 : 1.1);
  let last=Render.rotation([first.front,first.side],'B',first.model);
  assert.equal(last.kind,kind);
  for(const degree of [43,47,44,45,46,43]){
    const {side,front,model}=orbit(1,degree*Math.PI/180);
    last=Render.rotation([front,side],'B',model,last);
    assert.equal(last.kind,kind)
  }
}
{
  const {side,front,model}=orbit(1,1.12);
  assert.equal(Render.rotation([front,{...side,k:1}],'B',model),null);
  assert.equal(Render.rotation([side],'B',null),null);
  for(const flag of ['inferredCentre','partial','propagated']){
    assert.equal(Render.rotation([{...side,d:{...side.d,[flag]:true}}],'B',model),null)
  }
  const prior=Render.rotation([side],'B',model);
  const partial={...side,loss:0,d:{...side.d,partial:true,n:7,known:7,rms:.10,boundary:.84}};
  assert.equal(Render.rotation([partial],'B',model),null);
  assert.deepEqual(Render.rotation([partial],'B',model,prior),prior);
  assert.equal(Render.rotation([{...partial,loss:.7}],'B',model,prior),null);
  assert.equal(Render.rotation([partial],'U',model,prior),null);
  const {side:exposed,model:m}=orbit(1,2.45);
  assert.equal(Render.rotation([exposed],'B',m),null)
}
console.log('Whole-cube flips, intermittent faces, grid conflicts and destination labels passed');
