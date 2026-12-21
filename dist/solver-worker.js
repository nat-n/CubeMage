// This worker owns all search memory. Terminating it cancels even a
// deep synchronous search. No images or cube positions go to a server.
importScripts('vendor/cube.js','solver.js');
const solver=CubeMageSolver;
const digest='54a834ff416a5384d8178e738d03308ad5a15b42fc3c3e13f6f61b446c3864d5';
let loaded=false;
async function cache(bytes){
  if(typeof indexedDB==='undefined')return;
  // Reuse the 35 MB table on existing installs instead of duplicating it.
  let name='cubemage-search';
  try{
    const dbs=await indexedDB.databases();
    if(!dbs.some(db=>db.name===name)&&dbs.some(db=>db.name==='turnwise-search'))name='turnwise-search'
  }catch{}
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1);
    req.onerror=req.onblocked=()=>reject(Error('Storage unavailable'));
    req.onupgradeneeded=()=>req.result.createObjectStore('tables');
    req.onsuccess=()=>resolve(req.result)
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('tables',bytes?'readwrite':'readonly'),s=tx.objectStore('tables');
      const r=bytes?s.put(bytes,'phase1'):s.get('phase1');
      tx.oncomplete=()=>resolve(r.result);
      tx.onabort=tx.onerror=()=>reject(Error('Table cache unavailable'))
    })
  }finally{db.close()}
}
async function valid(data){
  if(!(data instanceof Uint8Array)||data.length!==35227103)return false;
  const hash=await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')===digest
}
async function prepare(send){
  if(loaded)return;
  try{
    const bytes=await cache();
    if(await valid(bytes)){solver.attach(bytes);loaded=true;return}
  }catch{}
  const bytes=solver.build(layer=>send({kind:'setup',layer}));
  if(typeof crypto!=='undefined'&&crypto.subtle&&!await valid(bytes))throw Error('Table verification failed');
  loaded=true;
  try{await cache(bytes)}catch{}
}
self.onmessage=async({data:{id,state,prepare:initialize,quick:fastOnly}})=>{
  const send=msg=>self.postMessage({id,...msg});
  try{
    if(initialize){
      solver.init();
      return send({kind:'ready'})
    }
    const c=Cube.fromString(state);
    if(c.asString()!==state)throw Error('Invalid cube');
    if(fastOnly){
      const seq=solver.fast(c,{goal:20,budget:1400000});
      if(!solver.verify(c,seq))throw Error('Route verification failed');
      return send({kind:'fast',seq})
    }
    const done=seq=>{
      if(!solver.verify(c,seq)||seq.length>20)throw Error('Route verification failed');
      send({kind:'optimal',seq})
    };
    let best=null;
    function offer(seq){
      if(seq&&(!best||seq.length<best.length)&&solver.verify(c,seq)){
        best=seq;send({kind:'candidate',seq})
      }
    }
    // Short cases need only the small pairwise tables.
    const quick=solver.optimal(c,{light:!loaded,maxDepth:12});
    if(quick)return done(quick);
    // Offer a playable route before building or opening the large
    // table. Once available it also sharpens the two-phase search.
    if(!loaded){
      solver.fast(c,{progress:offer});
      // All routes through 12 turns were just ruled out.
      if(best?.length===13)return done(best);
      await prepare(send)
    }
    if(!best||best.length>19)solver.fast(c,{progress:offer});
    const progress=(depth,nodes)=>send({kind:'depth',depth,nodes});
    const optimal=solver.optimal(c,{candidate:best,progress});
    done(optimal)
  }catch{send({kind:'failure'})}
};
