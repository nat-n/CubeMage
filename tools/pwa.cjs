// Export the existing SVG mark at platform sizes and fingerprint the
// deployable shell. Run after changing any files in dist.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createCanvas,Path2D}=require('@napi-rs/canvas');
const root=path.join(__dirname,'../dist');
const read=name=>fs.readFileSync(path.join(root,name));
function icons(){
 const svg=read('logo.svg').toString();
 fs.mkdirSync(path.join(root,'icons'),{recursive:true});
 for(const [name,size,scale] of [['apple-touch-icon',180,.79],['cubemage-192',192,.84],
   ['cubemage-512',512,.84],['maskable-512',512,.72]]){
   const canvas=createCanvas(size,size),ctx=canvas.getContext('2d');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);
   ctx.translate(size/2,size/2);ctx.scale(size*scale/42,size*scale/42);ctx.translate(-20,-21);
   for(const [,color,d] of svg.matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)){
     ctx.fillStyle=color;ctx.fill(new Path2D(d))
   }
   fs.writeFileSync(path.join(root,'icons',name+'.png'),canvas.toBuffer('image/png'))
 }
}
function shell(){
 const files=fs.readdirSync(root,{recursive:true}).map(s=>s.replaceAll('\\','/')).filter(s=>
    s!=='sw.js'&&!(/^(learn|algorithms|solver)\//.test(s))&&/\.(?:css|js|html|svg|png|webmanifest|woff2)$/.test(s)).sort();
 const hash=crypto.createHash('sha256');
 for(const file of files)hash.update(file).update(read(file));
 const paths=files.map(f=>f==='index.html'?'./':f);
 return {paths,version:hash.digest('hex').slice(0,16)}
}
function content(){
 const {paths,version}=shell();
 return read('sw.js').toString().replace(/\/\* release \*\/[^]*?\/\* end release \*\//,
   '/* release */\nconst VERSION='+JSON.stringify(version)+';\nconst FILES='+JSON.stringify(paths,null,1)+';\n/* end release */')
}
if(require.main===module){
 require('./pages.cjs').build();
 icons();fs.writeFileSync(path.join(root,'sw.js'),content())
}
module.exports={shell,content};
