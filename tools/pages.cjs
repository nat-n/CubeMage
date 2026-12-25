// Generate standalone, crawlable entries from the same course and cube model
// used in the app. No framework, external requests or secondary content store.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../dist');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const origin='https://cubemage.natn.io/';
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const link=(url,label)=>'<a href="'+escape(url)+'">'+escape(label)+'</a>';
const pretty=s=>s.replaceAll("'","′");
function model(){
 const demo=read('app.js').match(/^const demo=.*$/m)[0];
 const scripts=['coach','view','teaching','cases','cfop','curriculum','routes','learn'];
 const source=demo+'\n'+scripts.map(f=>read(f+'.js')).join('\n');
 return vm.runInNewContext(source+'\n;({course,routes,pattern,pairMap,starter:new Cube().move(demo),PAL})',
   {Cube:require('../dist/vendor/cube.js'),readLocal:(_,v)=>v})
}
function build(){
 const {course,routes,pattern,pairMap,starter,PAL}=model();
 const shell=read('index.html');
 const urls=[''];
 const directory=(url,title,desc)=>({url,title,desc});
 const home=directory('learn/','Learn to solve a 3×3 Rubik’s Cube','Start with notation and the white cross, or practise F2L, OLL and PLL with interactive 3D lessons.');
 const algorithms=directory('algorithms/','Rubik’s Cube algorithms','Browse all 41 F2L pairs, 57 OLL cases and 21 PLL permutations. Recognise each pattern and practise its turns.');
 const tracks=course.tracks.map(([name,desc],i)=>directory(routes.tracks[i],name+' cube lessons',desc));
 const sections=course.sections.map(s=>directory(routes.sections[s.index],s.title,s.desc));
 const algorithmSections=sections.filter(s=>s.url.startsWith('algorithms/'));
 const solver=directory('solver/','3×3 Rubik’s Cube solver','Scan your cube with the camera or enter its colours. Follow a verified solution in 3D or with live arrows on your physical cube.');
 const lesson=l=>directory(routes.path(l),routes.name(l),l.cue);
 const listing=items=>'<ul>'+items.map(x=>'<li>'+link(x.url,x.title)+'<p>'+escape(x.desc)+'</p></li>').join('')+'</ul>';
 const trail=items=>'<div class="page-trail">'+items.map(x=>link(x.url,x===home?'Lessons':x===algorithms?'Algorithms':x.title)).join('<span>/</span>')+'</div>';
 function page(act,item,parents,body,diagram='',title=item.title){
   const url=routes.url(act);
   if(url!==item.url||urls.includes(url)||!/^([a-z0-9-]+\/)+$/.test(url))throw Error('Invalid path '+url);
   urls.push(url);
   const canonical=origin+url,base='../'.repeat(url.split('/').length-1);
   const crumbs=[directory('','CubeMage'),...parents,item].map((p,i)=>({
     '@type':'ListItem',position:i+1,name:p.title,item:origin+p.url
   }));
   const schema=JSON.stringify({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:crumbs}).replaceAll('<','\\u003c');
   const description=escape(item.desc);
   const fullTitle=escape(title+' · CubeMage');
   let html=shell.replace('<base href="./">','<base href="'+base+'">')
     .replace(/<title>.*?<\/title>/,'<title>'+fullTitle+'</title>')
     .replace(/(<meta (?:name|property)="(?:twitter:|og:)?description" content=")[^"]*/g,'$1'+description)
     .replace(/(<meta (?:name|property)="(?:twitter:|og:)title" content=")[^"]*/g,'$1'+fullTitle)
     .replace(/(<link rel="canonical" href="|<meta property="og:url" content=")[^"]*/g,'$1'+canonical)
     .replace('</head>','<script type="application/ld+json">'+schema+'</script></head>')
     .replace('<body>','<body data-entry="'+act+'" class="'+(diagram?'reading':'directory')+'">')
     .replace(/<h1>Coach.*?<\/h1>/,'<h2>Coach</h2>');
   if(act!=='solver')html=html.replace('class="current" href="./"','href="./"').replace('<a href="learn/" data-act="lessons"','<a class="current" href="learn/" data-act="lessons"');
   if(diagram){
     html=html.replace('<!-- trail -->',trail(parents))
      .replace('<!-- diagram -->',diagram)
      .replace('<!-- overview -->','<article id="overview" class="sheet">'+body+'</article>')
   }else{
     html=html.replace('<!-- directory -->','<section id="directory" class="sheet">'+trail(parents)+
        '<h1>'+escape(item.title)+'</h1><p>'+escape(item.desc)+'</p>'+body+'</section>')
   }
   const folder=path.join(root,url);
   fs.mkdirSync(folder,{recursive:true});
   const file=path.join(folder,'index.html');
   if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==html)fs.writeFileSync(file,html);
 }
 // Render the visible three faces before JavaScript is available. The same
 // sticker order is used by CubeView, with D visible for the last layer.
 function diagram(l){
   const c=l&&!l.seed?course.initial(l):starter;
   const lower=l?.goal>=3||['daisy','petals'].includes(l?.id),stickers=c.asString();
   function face(index,matrix){
     let tiles='<rect width="99" height="99" rx="4" fill="#171c30"/>';
     for(let i=0;i<9;i++)tiles+='<rect x="'+(2+i%3*33)+'" y="'+(2+Math.floor(i/3)*33)+'" width="29" height="29" rx="3" fill="'+PAL[stickers[index*9+i]]+'"/>';
     return '<g transform="matrix('+matrix+')">'+tiles+'</g>'
   }
   return '<svg class="initial-cube" role="img" aria-label="'+escape((l?routes.name(l):'Solver')+' starting cube')+'" viewBox="-4 -4 206 206">'+
     face(2,'1 .44 0 1 0 44')+face(1,'1 -.44 0 1 99 88')+
     (lower?face(3,'1 .44 1 -.44 0 143'):face(0,'1 .44 -1 .44 99 0'))+'</svg>'
 }
 const heading=(label,title,art='')=>'<div class="entry-head">'+art+'<div><span class="entry-type">'+escape(label)+'</span><h1>'+escape(title)+'</h1></div><button class="icon" data-act="share-page" aria-label="Copy page link" title="Copy page link"><i data-i="Copy"></i></button></div>';
 const actions=(a,b)=>'<div class="entry-actions"><button class="primary" data-act="'+a[0]+'"><i data-i="'+a[1]+'"></i>'+a[2]+'</button><button class="neutral" data-act="'+b[0]+'"><i data-i="'+b[1]+'"></i>'+b[2]+'</button></div>';
 page('lessons',home,[],listing([...tracks,algorithms,solver]));
 page('algorithms',algorithms,[home],listing(algorithmSections));
 for(let [i,t] of tracks.entries())page('track:'+i,t,[home],listing(course.sections.filter(s=>s.t===i).map(s=>sections[s.index])));
 for(const s of course.sections){
   const section=sections[s.index];
   page('section:'+s.index,section,[section.url.startsWith('algorithms/')?algorithms:tracks[s.t]],
     listing(s.items.map(lesson)), '',section.title+' · '+section.desc);
 }
 page('solver',solver,[home],heading('Solve','3×3 cube solver')+'<p>'+escape(solver.desc)+'</p>'+
   actions(['page-scan','ScanLine','Scan cube'],['page-solve','Box','Try example'])+
   '<h2>How to scan</h2><p>Rotate the whole cube until all six faces are read. Keep the layers still. You can also use photos or enter the colours by hand.</p>'+
   '<h2>Follow the solution</h2><p>Play one move at a time, or let the coach demonstrate. Choose Quick solve for the first verified route. The camera and solver run on your device.</p>'+
   '<div class="related">'+link('learn/','Learn to solve it yourself')+'</div>',diagram());
 for(const l of course.list){
   const s=course.sections[l.section],section=sections[l.section],item=lesson(l);
   const title=item.title+(l.case||/^F\d+$/.test(l.id)?' algorithm':'')+' · '+s.title;
   item.desc=item.title+' — '+l.cue;
   const art=l.case?pattern(l):l.pair!=null?pairMap(l):'';
   const moves=l.seq.length?'<div class="formula"><h2>Algorithm</h2><span>'+l.seq.length+' turns</span><p>'+l.seq.map(m=>'<b>'+escape(pretty(m))+'</b>').join(' ')+'</p></div>':'';
   const alternate=l.alt?'<details><summary>'+(l.splitLook?'Two-look alternative':'Alternative algorithm')+'</summary><p>'+escape(pretty(l.alt))+'</p><button class="text-btn" data-act="page-alt">Practise alternative</button></details>':'';
   const neighbours=s.items.filter(p=>p!==l);
   const i=s.items.indexOf(l);
   const related=neighbours.length?[...new Set([s.items[(i+1)%s.items.length],s.items[(i+s.items.length-1)%s.items.length]])].map(lesson):[sections[(l.section+1)%sections.length]];
   const content=heading(course.tracks[l.track][0]+' · '+s.title,item.title,art)+
     '<p>'+escape(l.cue)+'</p>'+moves+
     actions(['page-practise','Box','Practise'],['page-demo','CirclePlay','Demonstrate'])+
     '<h2>How it works</h2><p>'+escape(l.why)+'</p>'+alternate+
     '<details><summary>How to read the turns</summary><p>White is U, blue is F and yellow is D. A letter turns that face clockwise as you look at it. A prime (′) reverses the turn. A 2 means a half turn.</p></details>'+
     '<div class="related"><h2>Related lessons</h2>'+related.map(p=>link(p.url,p.title)).join('')+'</div>';
   page('lesson:'+l.id,item,[section.url.startsWith('algorithms/')?algorithms:home,section],content,diagram(l),title)
 }
 const sitemap='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(u=>'  <url><loc>'+origin+u+'</loc></url>').join('\n')+'\n</urlset>\n';
 fs.writeFileSync(path.join(root,'sitemap.xml'),sitemap);
 fs.writeFileSync(path.join(root,'robots.txt'),'User-agent: *\nAllow: /\nSitemap: '+origin+'sitemap.xml\n');
 return urls
}
if(require.main===module)console.log('Generated',build().length,'public URLs');
module.exports={build,model};
