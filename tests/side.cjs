// A front-facing twist with only part of its neighbour in view. No
// second grid, coaching target, or pre-recorded readings are supplied.
const assert=require('node:assert/strict');
const {camera,surface}=require('./pose.cjs'),{s0}=require('./ar.cjs');
const Cube=require('../dist/vendor/cube.js'),A=require('../dist/ar-track.js');
const G=require('../dist/ar-geometry.js'),R=require('../dist/inference.js');
const {Track}=require('../dist/ar-scene.js');
const {Stream}=require('../dist/ar-vision.js');
const {draw}=require('./pose.cjs');
const tiles=(s,f)=>s.slice(9*R.faces.indexOf(f),9*(R.faces.indexOf(f)+1));
const after=m=>Cube.fromString(s0).move(m).asString();
const edge=[0,3,6],body=[...edge,4,2,5,8];
function experiment(turn,patches,roll=0,wrongCenter=false,shown=null){
  const project=camera(.68,.21,roll),state=after(turn);
  const scene=new Track(384),session=new A.Session(),log=[];
  session.sync(s0,0,true);
  session.shown=shown;
  function read(s,t,ids){
    const d=surface('F',project),r=surface('R',project);
    d.colors=tiles(s,'F');
    const fragments=ids.map(i=>[...r.hits[i],r.radius*.8,9+i,
      wrongCenter&&i===4?'D':tiles(s,'R')[i]]);
    const data={width:384,faces:[d],motion:.04,fragments};
    const {result}=scene.process(data,session,t);
    if(result.move)log.push([t,result.move])
  }
  read(s0,0,[]);read(s0,100,[]);
  for(let t=200;t<=900;t+=50)read(state,t,typeof patches==='function'?patches(t):patches);
  return {log,state:session.lock.state}
}
for(const move of ['F',"F'",'F2']){
  for(const angle of [-.84,0,.73]){
    const r=experiment(move,body,angle);
    assert.deepEqual(r.log.map(p=>p[1]),[move]);
    assert.equal(r.state,after(move));
    assert(r.log[0][0]>=275&&r.log[0][0]<=400);
    for(const missing of [[],edge,[...edge,4],t=>t===250?body:edge]){
      // Seeing only the moving rim also fits a regrip. Seeing just
      // the middle row as well still allows a middle-slice turn.
      assert.deepEqual(experiment(move,missing,angle),{log:[],state:s0})
    }
    assert.deepEqual(experiment(move,body,angle,true),{log:[],state:s0})
    const adjacent=[0,6,4];
    const assisted=experiment(move,adjacent,angle,false,move);
    assert.deepEqual(assisted.log.map(a=>a[1]),[move]);
    assert.equal(assisted.state,after(move));
    assert(assisted.log[0][0]-200>=155);
    for(const args of [[edge,false,move],[adjacent,true,move],[adjacent,false,'U'],
      [adjacent,false,move==='F'?"F'":'F'],[t=>t===250?adjacent:edge,false,move]]){
      assert.deepEqual(experiment(move,args[0],angle,args[1],args[2]),{log:[],state:s0})
    }
  }
}
// A single blink must not erase two independent observations.
assert.deepEqual(experiment('F',t=>t===250?[]:body).log,[[300,'F']]);
// Keep only near-row centroids. The other patches are visible in the
// image but have not survived the component detector.
{
  const scene=new Track(384),session=new A.Session(),stream=new Stream();
  session.sync(s0,0,true);
  const project=camera(.69,.22),s=after("F'");
  const pixels=draw(project,false,s).getContext('2d').getImageData(0,0,384,384).data;
  const log=[];
  for(let t=0;t<=400;t+=50){
    const packet=stream.detect(pixels,384);
    const d=surface('F',project),r=surface('R',project);
    d.colors=tiles(s,'F');
    packet.faces=[d];packet.alternates=[];
    packet.fragments=edge.map(i=>[...r.hits[i],r.radius*.8,9+i,tiles(s,'R')[i]]);
    const {result}=scene.process(packet,session,t);
    if(result.move)log.push(result.move)
  }
  assert.deepEqual(log,["F'"])
}
// Re-indexing the grid must leave the projected arrow still. Compare
// the actual polyline coordinates rather than a particular pixel colour.
const Render=require('../dist/ar-render.js');
function arc(k){
  const lines=[];
  const ctx={save(){},restore(){},getTransform(){return {a:1}},stroke(){},
    beginPath(){lines.push([])},moveTo(x,y){lines.at(-1).push([x,y])},
    lineTo(x,y){lines.at(-1).push([x,y])}};
  const d={radius:40},m={o:192,f:500,c:[0,0,13],B:G.axes([.8,.2,-.3],[-.2,.9,.1])};
  const t=G.matrix(m,G.adjacent[1][k]);
  Render.draw(ctx,{fresh:true,opacity:0,poses:[{d,t,opacity:1}]},1,null,'F',
    new Map([[d,{marks:[],turn:'F'}]]));
  return lines[0]
}
const base=arc(0);
assert.equal(base.length,37);
for(let k=1;k<4;k++)for(const [j,p] of arc(k).entries())
  assert(Math.hypot(p[0]-base[j][0],p[1]-base[j][1])<1e-6);
console.log('Partial sides, regrips, missing centres, interrupted observations and arrow orientation passed');
// The highlighted edge is the edge adjoining the requested centre,
// independent of how the camera detection indexed the 3 by 3 grid.
const directions=[[0,-1],[1,0],[0,1],[-1,0]];
for(const f of R.faces)for(let k=0;k<4;k++){
  const d={f,n:9,quality:Array(9).fill(1),radius:40};
  const angle=k*Math.PI/2,x=Math.cos(angle),y=Math.sin(angle);
  const model={o:192,f:460,c:[0,0,13],B:G.axes([x,y,0],[-y,x,0])};
  const t=G.matrix(model,G.front),shape=G.outline(t);
  const pose={d,k,t,shape,panel:G.front,opacity:1};
  for(const [j,target] of [...R.around[f]].entries()){
    const cue=Render.rotation([pose],target,model);
    assert.equal(cue.kind,'edge');
    const [a,b]=cue.ends;
    for(let i=0;i<2;i++)assert(Math.abs((a[i]+b[i])/2-192-60*directions[j][i])<1e-6);
    assert.equal(Render.rotation([{...pose,k:null}],target,model),null);
    assert.equal(Render.rotation([{...pose,d:{...d,inferredCentre:true}}],target,model),null);
    assert.equal(Render.rotation([pose,{d:{f:target}}],target,model),null)
  }
  const opposite=R.faces[(R.faces.indexOf(f)+3)%6];
  assert.equal(Render.rotation([{...pose,k:null}],opposite,model).kind,'back');
  assert.equal(Render.rotation([pose],f,model),null)
}
console.log('Whole-cube rotation cues passed across all 24 grid orientations');
