// Controller for the Solve mode. Route changes always refer to a full
// centre-frame state. The search runs independently of camera tracking.
const solving=()=>prefs.mode==='solve';
const awaitingSolve=()=>hint?.solver==='pending';
const blankRoute=c=>({solver:'pending',custom:true,stage:stageOf(c),seq:[],pos:0});
const moveCount=n=>n+(n===1?' move':' moves');
const solutionSearch=(()=>{
  let worker=null,job=null,serial=0;
  // A suffix of a shortest solution must itself be shortest. Remember
  // these states across mode changes without keeping old workers alive.
  const proven=new Map();
  function remember(c,seq){
    const pos=c.clone();
    for(let i=0;i<seq.length;i++){
      proven.set(pos.asString(),seq.slice(i));
      if(proven.size>192)proven.delete(proven.keys().next().value);
      pos.move(seq[i])
    }
  }
  const isCurrent=j=>j===job&&solving()&&awaitingSolve()&&j.session===active&&
    j.state===cube.asString()&&!document.hidden;
  function stop(){
    worker?.terminate();worker=null;job=null
  }
  function verified(seq){
    return Array.isArray(seq)&&seq.length>0&&seq.every(m=>/^[URFDLB](2|')?$/.test(m))&&
      cube.clone().move(seq.join(' ')).isSolved()
  }
  function ready(j,route){
    metrics.send('Solution Ready',{route,wait:metrics.timing(Date.now()-j.started)},active)
  }
  function install(j,seq,optimal){
    if(!isCurrent(j)||!verified(seq)||optimal&&seq.length>20)return false;
    ready(j,optimal?'Optimal':'Quick');
    if(optimal)remember(cube,seq);
    else stop();
    job=null;
    hint={...blankRoute(cube),solver:optimal?'optimal':'fast',seq};
    const latest=active.steps[active.index-1];
    if(latest?.after?.solver==='pending')latest.after=hint;
    view.hint=null;resume();render();save();
    return true
  }
  function fail(j){
    if(!isCurrent(j)||j.stopped||j.failed)return;
    worker?.terminate();worker=null;
    j.failed=true;
    metrics.send('Solve Failed',{},active);
    render()
  }
  function listen(j,data){
    if(data.id!==j.id||!isCurrent(j)||j.failed||j.stopped)return;
    if(data.kind==='ready'){
      // Decide after the shared tables are built. An early tap doesn't
      // have to throw away the worker and repeat its initialization.
      worker.postMessage({id:j.id,state:j.state,quick:j.quick});
      return
    }
    if(data.kind==='optimal'||data.kind==='fast'){
      if(!install(j,data.seq,data.kind==='optimal'))fail(j);
      return
    }
    if(data.kind==='failure')return fail(j);
    if(data.kind==='candidate'){
      if(!verified(data.seq)||j.candidate&&data.seq.length>=j.candidate.length)return;
      j.candidate=data.seq;
      // A tap can also land after setup while the first route is
      // being computed. Use it as soon as it has passed verification.
      if(j.quick)return install(j,j.candidate,false)
    }
    if(data.kind==='setup')j.layer=data.layer;
    if(data.kind==='depth'){j.depth=data.depth;j.nodes=data.nodes}
    // Keep focus and the tap target stable as search counts change.
    for(const [id,text] of [['#solve-status',message()],['#solve-count',count()],['#solve-best',best()]]){
      const el=$(id);
      if(el&&el.textContent!==text)el.textContent=text
    }
  }
  function message(){
    if(!job)return 'Preparing search…';
    if(job.failed)return 'Search interrupted';
    if(job.stopped)return 'Search stopped';
    if(job.quick)return 'Finding a route…';
    if(job.depth)return 'Checking '+moveCount(job.depth);
    if(job.layer)return 'Building tables';
    return job.candidate?'Checking route…':'Finding a route…'
  }
  function count(){
    if(!job||job.stopped||job.failed)return '';
    if(job.quick)return 'Fast search';
    if(job.depth){
      const n=job.nodes||0;
      return (n>=1e6?(n/1e6).toFixed(1)+'M':n>=10000?Math.floor(n/1000)+'k':n.toLocaleString())+' positions'
    }
    return job.layer?'Step '+job.layer+' of 12':'Optimal search'
  }
  function best(){
    if(job?.candidate)return 'Best so far · '+moveCount(job.candidate.length);
    if(job?.failed||job?.stopped)return 'No route yet';
    return 'Quick solve may take extra moves.'
  }
  function request(quick=false){
    if(!solving()){if(worker||job)stop();return}
    if(!awaitingSolve()||cube.isSolved()||document.hidden||ar?.engine.stage==='scan'){
      if(job)stop();
      return
    }
    if(job&&isCurrent(job))return;
    if(job)stop();
    const j=job={id:++serial,session:active,state:cube.asString(),quick,started:Date.now()};
    metrics.send('Solve Started',{},active);
    // The fixed starter was exhausted through depth 17 offline. Store
    // its verified optimum by position, never by session title.
    if(j.state==='UUBLUBFUUFDDRRDDULUFLFFUBRFDDLBDLRRUBDRFLLFLRLBRFBRBBD'&&new Cube().move(demo).asString()===j.state){
      remember(cube,reverseSeq(split(demo)))
    }
    if(proven.has(j.state)){
      hint={...blankRoute(cube),solver:'optimal',seq:proven.get(j.state)};
      ready(j,'Cached optimal');
      job=null;resume();return
    }
    try{
      worker??=new Worker('solver-worker.js');
      worker.onmessage=e=>listen(j,e.data);
      worker.onerror=worker.onmessageerror=()=>fail(j);
      worker.postMessage(quick?{id:j.id,state:j.state,quick:true}:{id:j.id,prepare:true})
    }catch{
      worker?.terminate();worker=null;j.failed=true;
      metrics.send('Solve Failed',{},active)
    }
  }
  function action(key){
    if(!job||!isCurrent(job))return;
    if(key==='fast'){
      if(!job.quick||job.failed||job.stopped)metrics.send('Quick Solve',{route:job.candidate?'Existing':'Search',wait:metrics.timing(Date.now()-job.started)});
      if(job.candidate)return install(job,job.candidate,false);
      if(job.stopped||job.failed){stop();request(true)}
      else if(job.quick)return;
      else job.quick=true
    }
    if(key==='stop'){
      metrics.send('Solve Stopped',{wait:metrics.timing(Date.now()-job.started)});
      worker?.terminate();worker=null;job.stopped=true;job.id=++serial
    }
    if(key==='retry'){metrics.send('Solve Retried');stop()}
    render()
  }
  function panel(){
    const paused=job?.failed||job?.stopped;
    const fast=button(icon('FastForward')+'Quick solve','solve:fast','primary solve-fast',
      'aria-describedby="solve-best" '+(job?.quick&&!paused?'disabled':''));
    return '<div class="solve-search"><div class="solve-progress">'+
      (paused?'':'<span class="solving-ring" aria-hidden="true"></span>')+
      '<div><strong id="solve-status" role="status">'+message()+'</strong>'+
      '<span id="solve-count">'+count()+'</span></div></div>'+fast+
      '<div class="solve-summary"><span id="solve-best">'+best()+'</span>'+
      button(paused?'Retry':'Stop',paused?'solve:retry':'solve:stop','text-btn')+'</div></div>'
  }
  return {request,stop,action,panel}
})();

function solvePlan(c){
  if(solving()&&!c.isSolved())return blankRoute(c);
  // A lesson script is relative to its starting position. Returning
  // from Solve mid-route requires a plan for the current stickers.
  const lesson=active.initial===c.asString()?selectedLesson():null;
  return trainingPlan(c,currentMethod(),goal,lesson,active.alternative)
}
function syncRoute(){
  const solved=cube.isSolved();
  if((!solved&&!!hint.solver!==solving())||(solving()&&goalMet!==solved)){
    hint=solvePlan(cube);goalMet=met();view.hint=null
  }
  solutionSearch.request()
}
function solveHeading(solved){
  const n=hint.seq.length-hint.pos;
  const title=solved?'Cube solved':awaitingSolve()?'Whole cube':hint.solver==='optimal'?'Optimal solution':'Quick solution';
  const detail=solved?'All six faces match':awaitingSolve()?'Fewest face turns':moveCount(n)+' left';
  return button(faceIcon(6)+'<span><strong>'+title+'</strong><small>'+detail+'</small></span>'+icon('ChevronDown'),'solve-info','goal-btn','aria-label="About Solve mode"')
}
function solveInfo(){
  modal('Solve mode','<div class="help"><h3>Optimal solution</h3><p>Find the fewest face turns for the entire cube. A 180° turn counts once. Rotating the whole cube to find a face costs no moves.</p>'+
    '<h3>Quick solve</h3><p>Use the shortest verified route found so far. If none is ready, the fast solver finds one. It may take more than 20 moves.</p>'+
    '<p>Search runs on this device. The first long search builds reusable tables. Turning a different face starts a new search from that position.</p></div>'+
    (hint.solver==='fast'?button('Find shortest route','solve:restart','primary full'):button('Got it','close','primary full')),'solve-info')
}
function solutionHTML(){
  if(awaitingSolve())return solutionSearch.panel();
  const {seq,pos,halfAt}=hint,m=seq[pos];
  const count=seq.length-(halfAt!=null?1:0),step=(halfAt??pos)+1;
  return '<div class="line next-head"><strong>Next move</strong><span class="caption">Step '+step+' of '+count+'</span></div>'+
    '<div class="seq">'+seq.map((x,i)=>token(x,i,pos)).join('')+'</div>'+
    '<div class="explain" aria-live="polite">'+icon(m.endsWith("'")?'RotateCcw':'RotateCw')+'<span>'+turnText(m)+'</span></div>'+
    '<div class="buttons">'+(ar?button(icon('CirclePlay')+'Preview turn','arpreview','primary'):
    button(icon('Play',true)+'Play move','step','primary',auto?'disabled':'')+
    button(auto?icon('Pause',true)+'Pause':icon('FastForward')+'Auto','auto','neutral'))+
    button(icon('ScanLine')+(ar?'Full route':'Preview'),'explore','neutral solve-preview','aria-label="Preview full solution"')+'</div>'
}
