const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const build=require('../tools/pwa.cjs');
const read=path=>fs.readFileSync('dist/'+path,'utf8');
const manifest=JSON.parse(read('manifest.webmanifest')),html=read('index.html');
assert.equal(manifest.display,'standalone');
assert.equal(manifest.name,'CubeMage');
assert.equal(manifest.short_name,manifest.name);
// An explicit relative id resolves against the origin. Let start_url
// identify each installation, including the original root install.
assert(!Object.hasOwn(manifest,'id'));
assert.match(html,/<title>CubeMage · Learn to solve a 3×3 Rubik’s Cube<\/title>/);
assert.match(html,/apple-mobile-web-app-title" content="CubeMage"/);
assert.match(html,/class="wordmark">\s*<img [^>]+>CubeMage\s/);
const project=html.match(/<div class="project-links" id="project-links">([\s\S]*?)<\/div>/)[1];
const links=[...project.matchAll(/<a ([^>]+)>/g)].map(match=>match[1]);
assert.deepEqual(links.map(attrs=>attrs.match(/href="([^"]+)"/)[1]),[
  'https://github.com/nat-n/CubeMage','https://www.buymeacoffee.com/natn'
]);
for(const attrs of links){
  assert.match(attrs,/target="_blank"/);
  assert.match(attrs,/rel="noopener noreferrer"/);
  assert.match(attrs,/aria-label="[^"]+"/);
}
assert.ok(manifest.icons.some(i=>i.src==='icons/cubemage-512.png'));
assert.equal(manifest.scope,'./');assert.equal(manifest.start_url,'./');
assert.match(html,/rel="manifest" href="manifest.webmanifest"/);
assert.match(html,/rel="apple-touch-icon".*apple-touch-icon.png/);
// Run the analytics bootstrap without contacting Plausible during tests.
const analytics=html.split('</head>')[0].match(/<script>([^<]*plausible\.init[^<]*)<\/script>/)[1];
for(const hostname of ['cubemage.natn.io','localhost','preview.chatgpt.site']){
  const scripts=[],page={location:{hostname},document:{
    createElement:tag=>({tag}),head:{append:script=>scripts.push(script)}
  }};
  page.window=page;
  vm.runInNewContext(analytics,page);
  if(hostname==='cubemage.natn.io'){
    assert.deepEqual(scripts,[{tag:'script',async:true,src:'https://plausible.io/js/pa-PzuaVDiGRZwab9ieVgkyK.js'}]);
    assert.deepEqual(Object.keys(page.plausible.o),[]);
  }else{
    assert.equal(scripts.length,0);
    assert.equal(page.plausible,undefined);
  }
}
assert.equal(read('sw.js'),build.content(),'Refresh the release with node tools/pwa.cjs');
for(const size of [192,512])assert(manifest.icons.some(i=>i.sizes===size+'x'+size&&i.purpose==='any'));
assert(manifest.icons.some(i=>i.purpose==='maskable'));
for(const icon of [...manifest.icons,{src:'icons/apple-touch-icon.png',sizes:'180x180'}]){
  const file=fs.readFileSync('dist/'+icon.src);
  assert.equal(file.subarray(1,4).toString(),'PNG');
  assert.equal(file.readUInt32BE(16)+'x'+file.readUInt32BE(20),icon.sizes)
}
async function test(base){
const root=new URL(base),{origin,pathname:dir}=root;
const manifestUrl=new URL('manifest.webmanifest',base);
for(const value of [manifest.scope,manifest.start_url])assert.equal(new URL(value,manifestUrl).href,base);
const handlers={},deleted=[],saved=new Map(),old='cubemage-shell:'+dir+':old';
const legacy=['cubemage-shell-old','turnwise-shell-previous'];
let name,online=true,claimed=false;
const cache={
  async addAll(reqs){
    for(const req of reqs){
      const url=new URL(req.url);assert.equal(url.origin,origin);
      assert.equal(req.cache,'reload');
      const path=url.pathname;
      assert(path.startsWith(dir),path);
      saved.set(path,read(path===dir?'index.html':path.slice(dir.length)))
    }
  },
  async keys(){return [...saved.keys()].map(p=>new Request(origin+p))}
};
const caches={
  async open(n){name=n;return cache},
  async match(path,{cacheName}){assert.equal(cacheName,name);if(saved.has(path))return new Response(saved.get(path))},
  async keys(){return [name,old,...legacy,'cubemage-shell:/other/:abc','another-cache']},
  async delete(k){deleted.push(k)}
};
const self={addEventListener:(k,f)=>handlers[k]=f,registration:{scope:base},location:{origin},navigator:{onLine:true},clients:{claim:()=>{claimed=true}}};
const fetch=async()=>{if(!online)throw Error('offline');return new Response('live')};
vm.runInNewContext(read('sw.js'),{self,caches,URL,Request,fetch,setTimeout,clearTimeout});
function emit(k,fields={}){
  let result;
  const capture=p=>{result=p};
  handlers[k]({...fields,waitUntil:capture,respondWith:capture});
  return result
}
const request=(url,options={})=>emit('fetch',{request:{url:new URL(url,root).href,method:'GET',headers:new Headers(),...options}});
async function ready(){
  let result;
  await emit('message',{data:'offline-status',ports:[{postMessage:m=>{result=m.complete}}]});
  return result
}
  await emit('install');await emit('activate');
  assert(claimed);assert(name.startsWith('cubemage-shell:'+dir+':'));
  assert.deepEqual(deleted,dir==='/'?[old,...legacy]:[old]);
  assert(await ready());
  assert.equal(await (await request('app.js')).text(),'live');
  online=false;
  for(const f of ['./','storage.js','logo.svg','solver.js','solver-worker.js','camera-worker.js','ar-worker.js','vendor/cube.js','curriculum.js']){
    assert.equal(await (await request(f)).text(),saved.get(new URL(f,base).pathname))
  }
  assert.equal(await (await request('./?launch=home',{mode:'navigate'})).text(),html);
  self.navigator.onLine=false;
  assert.equal(await (await request('index.html',{mode:'navigate'})).text(),html);
  assert.equal(request('https://other.test/app.js'),undefined);
  assert.equal(request('app.js',{method:'POST'}),undefined);
  assert.equal(request('account'),undefined);
  assert.equal(request('app.js?private'),undefined);
  if(dir!=='/'){
    assert.equal(request('/app.js'),undefined);
    assert.equal(request('/',{mode:'navigate'}),undefined)
  }
  assert.equal(request('app.js',{headers:new Headers({Range:'bytes=1-2'})}),undefined);
  saved.delete(dir+'solver.js');assert.equal(await ready(),false);
  const events={},app={navigator:{userAgent:'iPhone'},addEventListener:(k,f)=>events[k]=f};
  let guide,copied,registered;
  const location=new URL('index.html?test=1#sample',root);
  app.navigator.clipboard={writeText:async value=>{copied=value}};
  app.isSecureContext=true;
  app.navigator.serviceWorker={register:async (url,options)=>{
    registered=[new URL(url,location).href,new URL(options.scope,location).href];
    return {active:{postMessage:()=>{}}}
  }};
  const ui=vm.runInNewContext(read('install.js')+'\nCubeMageInstall',{window:app,location,URL,
    setTimeout(){},clearTimeout(){},MessageChannel:class{port1={set onmessage(fn){fn({data:{complete:true}})},close(){}}},
    document:{querySelector:selector=>selector==='#install-link'?{}:null},modal:(t,body)=>{guide=body},icon:()=>'',button:text=>text});
  events.load();
  assert.deepEqual(registered,[base+'sw.js',base]);
  await ui.copy();assert.equal(copied,base);
  await ui.open();
  assert.match(guide,/CubeMage/);assert.match(guide,/Safari/);assert.match(guide,/Add to Home Screen/);
  let prompted=false;
  events.beforeinstallprompt({preventDefault(){},prompt(){prompted=true},userChoice:Promise.resolve({outcome:'accepted'})});
  assert(!prompted);await ui.open();assert(prompted);assert.match(ui.row(),/CubeMage installed/);
  console.log('Manifest, launcher icons, offline shell, worker loading, install actions and protected cache scope passed at',base)
}
// Upgrade a previously installed copy, including an interrupted migration.
{
  const data=new Map(),localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const {readLocal,storeLocal}=vm.runInNewContext(read('storage.js')+'\n;({readLocal,storeLocal})',{localStorage});
  for(const [key,value] of Object.entries({current:{moves:3},past:[{date:12}],learning:{quizzes:{1:7}},prefs:{mode:'guide'}})){
    const raw=JSON.stringify(value);
    data.set('tw.'+key,raw);
    assert.equal(JSON.stringify(readLocal(key,null)),raw);
    assert.equal(data.get('cubemage.'+key),raw);
    storeLocal(key,false);assert.equal(readLocal(key,true),false);
    assert.equal(data.get('tw.'+key),raw)
  }
  data.set('cubemage.current','{');
  localStorage.setItem=()=>{throw Error('quota')};
  assert.equal(readLocal('current',null).moves,3);
  localStorage.getItem=()=>{throw Error('blocked')};
  assert.equal(readLocal('current',7),7)
}
Promise.all(['https://cubemage.test/','https://example.github.io/CubeMage/'].map(test)).catch(e=>{console.error(e);process.exitCode=1})
