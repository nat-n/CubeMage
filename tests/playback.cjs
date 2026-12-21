const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const scripts=[...fs.readFileSync('dist/index.html','utf8').matchAll(/script src="([^"]+)"/g)].map(x=>x[1]).slice(1);
const source=scripts.map(x=>fs.readFileSync('dist/'+x,'utf8')).join('\n');
const elements={},raf=new Map(),timers=new Map();
let id=0;
const document={
  querySelector:s=>elements[s]??={classList:{contains:()=>false},dataset:{},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},addEventListener(){},close(){},showModal(){}},
  querySelectorAll:()=>[],addEventListener(){},body:{classList:{contains:()=>false}}
};
const context={
  Cube:require('../dist/vendor/cube.js'),assert,document,window:{addEventListener(){},scrollTo(){}},console,structuredClone,
  performance:{now:()=>0},matchMedia:()=>({matches:false}),setInterval(){},
  requestAnimationFrame:f=>{raf.set(++id,f);return id},cancelAnimationFrame:i=>raf.delete(i),
  setTimeout:(f,ms)=>{timers.set(++id,{f,ms});return id},clearTimeout:i=>timers.delete(i),
  raf,timers
};
async function test(){
  const waits=[],turns=[],looks=[];
  delay=async ms=>waits.push(Math.round(ms*prefs.speed));
  view={frame:home(),draw(){},resize(){},target:CubeView.prototype.target,
    async turn(m,ms){turns.push([m,Math.round(ms*prefs.speed)]);this.hint=null},
    async look(f,ms){looks.push([this.hint,Math.round(ms*prefs.speed)]);this.frame=f}
  };
  prefs.mode='demo';
  for(const rate of [1,3]){
    start(new Cube().move(demo),'Starter',0,false);
    settings();
    assert.match($('#modal-body').innerHTML,/data-act="speed:3"/);
    action('speed:'+rate);closeDialog();assert.equal(prefs.speed,rate);
    const first=hint.seq[0];
    view.frame=view.target(FACES[(FACES.indexOf(first[0])+3)%6]);
    await autopilot();
    assert(goalMet&&turns.length>1);
    assert.deepEqual(looks[0],[first,225]);
    for(const [m,d] of turns)assert.equal(d,m[1]==='2'?454:360);
    assert.deepEqual(waits,Array.from({length:2*turns.length-1},(_,i)=>i%2?260:280));
    waits.length=looks.length=turns.length=0;
  }
  start(new Cube().move(demo),'Starter',0,false);
  await move(hint.seq[0],'coach');
  assert.deepEqual(waits,[320]);
  assert.equal(turns[0][1],turns[0][0][1]==='2'?611:470);

  const randomScramble=scramble;
  function paint(time){
    assert.equal(raf.size,1);
    const [[key,cb]]=raf;raf.delete(key);cb(time)
  }
  prefs.speed=.5;
  for(const halfOnly of [false,true]){
    const moves=randomScramble().map(m=>halfOnly?m[0]+'2':m);
    assert.equal(moves.length,24);
    scramble=()=>moves;
    const before=active,history=archive.length,expected=cube.clone();
    const angle=view.frame=view.target('B');
    action('scramble');action('scramble');action('undo');
    assert(busy&&!ticking&&!view.hint);
    let time=0;
    for(const m of moves){
      const ms=m[1]==='2'?95:75;
      paint(time+ms/2);
      assert.equal(view.frame,angle);
      assert.equal(view.spin.colors,expected.asString());
      assert.equal(view.spin.m,m);
      assert.equal(view.spin.a,turnAngle(m)/2);
      assert.equal(active,before);
      expected.move(m);time+=ms
    }
    assert(time<=2280);paint(time);
    assert.equal(raf.size,0);assert(!busy&&!view.spin);
    assert.equal(view.frame,angle);
    assert.equal(archive.length,history+1);
    assert.equal(archive[0].index,before.index);
    assert.equal(cube.asString(),expected.asString());
    assert.equal(active.initial,cube.asString());
    assert.equal(active.timerState,'ready');assert.equal(active.ms,0);
    assert.equal(active.index,0);assert.equal(active.steps.length,0);
  }
  // A late paint skips frames, never moves. Hiding and reduced motion also finish exactly once.
  for(const method of ['late','timeout','hide','reduced']){
    const expected=cube.clone().move(scramble().join(' '));
    if(method==='reduced')matchMedia=()=>({matches:true});
    action('scramble');
    if(method==='late')paint(2900);
    if(method==='timeout'){
      const deadline=[...timers.values()].find(t=>t.ms===2280);
      assert(deadline);deadline.f()
    }
    if(method==='hide')hideStudio();
    assert.equal(cube.asString(),expected.asString());assert.equal(raf.size,0);
    assert(!busy&&!view.spin&&!finishScramble)
  }
  // No frame delivered during a whole 3× turn. A late callback must not repaint it.
  const samples=[];
  const turning=CubeView.prototype.animate.call({draw(){}},p=>samples.push(p),120);
  const [late]=raf.values();
  const deadline=[...timers.values()].find(t=>t.ms===120);
  deadline.f();await turning;late(150);
  assert.deepEqual(samples,[1]);assert.equal(raf.size,0);
  console.log('Auto cadence, 3×, manual timing, scramble frames, deadline and interruptions passed')
}
vm.runInNewContext(source.slice(0,source.indexOf("const saved=readLocal('current'"))+'\n('+test.toString()+')()',context).catch(e=>{console.error(e);process.exitCode=1})
