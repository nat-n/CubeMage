// The site generator and the lesson browser use the same public paths.
// Keep these independent of the order of lessons in a track.
const routes=(()=>{
 const slug=s=>s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const tracks=course.tracks.map(([name])=>'learn/'+slug(name)+'/');
 const sections=course.sections.map(s=>['F2L','OLL','PLL'].includes(s.title.split(' ')[0])&&s.title.endsWith(' cases')
   ?'algorithms/'+slug(s.title.split(' ')[0])+'/':'learn/'+slug(s.title)+'/');
 function path(l){
   const base=sections[l.section];
   if(/^O\d+$/.test(l.id))return base+l.id.slice(1)+'-'+slug(l.family)+'/';
   if(/^P[A-Za-z]+$/.test(l.id))return base+slug(l.id.slice(1))+'-perm/';
   if(/^F\d+$/.test(l.id))return base+l.id.slice(1)+'-'+slug(l.family)+'/';
   return base+slug(l.name)+'/'
 }
 const pages=new Map([['lessons','learn/'],['algorithms','algorithms/'],['solver','solver/']]);
 tracks.forEach((s,i)=>pages.set('track:'+i,s));
 sections.forEach((s,i)=>pages.set('section:'+i,s));
 for(const l of course.list)pages.set('lesson:'+l.id,path(l));
 const url=act=>pages.get(act.replace(/^backlist:/,'section:'));
 const name=l=>/^F\d+$/.test(l.id)?'F2L '+l.id.slice(1)+' · '+l.family:l.name;
 return {pages,url,tracks,sections,path,name}
})();
