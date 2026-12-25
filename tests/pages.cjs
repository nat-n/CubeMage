// Produce the static pages alongside the app before Pages uploads dist/.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {build,model}=require('../tools/pages.cjs');
const urls=build(),{course,routes}=model(),origin='https://cubemage.natn.io/';
const read=p=>fs.readFileSync('dist/'+p,'utf8');
const titles=new Set(),descriptions=new Set(),paths=new Map();
assert.equal(urls.length,course.list.length+course.sections.length+course.tracks.length+4);
assert.equal(routes.url('lesson:O27'),'algorithms/oll/27-sune/');
assert.equal(routes.url('lesson:PT'),'algorithms/pll/t-perm/');
assert.equal(routes.url('solver'),'solver/');
assert.deepEqual([...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]),urls.map(p=>origin+p));
assert(read('robots.txt').includes('Sitemap: '+origin+'sitemap.xml'));
for(const path of urls){
 const html=read(path+'index.html');
 const title=html.match(/<title>(.+?)<\/title>/)[1],description=html.match(/name="description" content="([^"]+)"/)[1];
 assert(!titles.has(title)&&!descriptions.has(description),path);
 titles.add(title);descriptions.add(description);
 assert.equal((html.match(/<h1[ >]/g)||[]).length,1,path);
 assert(!/undefined|\[object Object\]/.test(html),path);
 assert(html.includes('rel="canonical" href="'+origin+path+'"'),path);
 assert(html.includes('property="og:url" content="'+origin+path+'"'),path);
 const base=new URL(html.match(/<base href="([^"]+)"/)[1],origin+path);
 assert.equal(base.href,origin,path);
 for(const [,asset] of html.matchAll(/(?:<script src|<link rel="(?:stylesheet|manifest)" href)="([^"]+)"/g)){
   const a=new URL(asset,base);
   if(a.origin===base.origin)assert(fs.existsSync('dist'+a.pathname),asset)
 }
 const links=[...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map(m=>new URL(m[1],base)).filter(u=>u.origin===base.origin).map(u=>u.pathname.slice(1));
 for(const href of links)assert(urls.includes(href),path+' -> '+href);
 paths.set(path,links);
 if(!path)continue;
 const crumb=JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
 assert.equal(crumb.itemListElement.at(-1).item,origin+path);
 const id=html.match(/data-entry="lesson:([^"]+)"/)?.[1];
 if(id){
   const lesson=course.byId[id];
   assert.equal(routes.path(lesson),path);
   for(const token of ['initial-cube','page-practise','page-demo','Related lessons','How it works'])assert(html.includes(token),path);
   if(lesson.seq.length)assert(html.includes('class="formula"'),path)
 }
}
const reachable=new Set(['']);
for(const page of reachable)for(const href of paths.get(page))reachable.add(href);
assert.equal(reachable.size,urls.length,urls.filter(p=>!reachable.has(p)).join(', '));
assert(!require('../tools/pwa.cjs').shell().paths.some(p=>/^(learn|algorithms|solver)\//.test(p)));
console.log('Verified',urls.length,'reachable static pages including',course.list.length,'lessons, deep links, assets, metadata and sitemap');
