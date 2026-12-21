const add=(a,b)=>a.map((x,i)=>x+b[i]), mul=(a,k)=>a.map(x=>x*k), dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d];
const unit=a=>mul(a,1/Math.hypot(...a));
const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],opp=a=>mul(a,-1),normal={M:opp(X),E:opp(Y),S:Z,F:Z,B:opp(Z),R:X,L:opp(X),U:Y,D:opp(Y)};
const right={F:X,R:opp(Z),B:opp(X),L:Z,U:X,D:X}, up={F:Y,R:Y,B:Y,L:Y,U:opp(Z),D:Z};
function rot(v,axis,t){
  let c=Math.cos(t),s=Math.sin(t);
  return add(add(mul(v,c),mul(cross(axis,v),s)),mul(axis,dot(axis,v)*(1-c)));
}
function frame(eye){
  let z=unit(eye),x=unit(cross(Y,z));
  return [x,cross(z,x),z]
}
const home=()=>frame([.64,.65,.91]);
const tf=(v,mat)=>mat.map(r=>dot(r,v));
function hull(pts){
  pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let h=[];
  for(let dir of [1,-1]){
    const lo=h.length;
    for(let p of dir===1?pts:pts.reverse()){
      while(h.length>lo+1){
        const a=h[h.length-2],b=h[h.length-1];
        if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break;
        h.pop()
      }
      h.push(p)
    }
    h.pop()
  }
  return h;
}
const cubies=[];
for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
  let p=[x,y,z],faces=[];
  for(let f of FACES)if(dot(p,normal[f])===1)faces.push({f,i:9*FACES.indexOf(f)+4+dot(p,right[f])-3*dot(p,up[f])});
  cubies.push({p,faces})
}
const outlines={};
function tileShape(size,r){
  const key=size+'-'+r;
  if(outlines[key])return outlines[key];
  let points=[];
  for(let k=0;k<4;k++){
    let x=(k===0||k===3?1:-1)*(size-r),y=(k<2?1:-1)*(size-r);
    for(let i=0;i<=6;i++){
      const a=Math.PI/2*(k+i/6);
      points.push([x+Math.cos(a)*r,y+Math.sin(a)*r])
    }
  }
  return outlines[key]=points
}
function paint(hex,s,b=0){
  const v=parseInt(hex.slice(1),16);
  return 'rgb('+[16,8,0].map(n=>Math.round(((v>>n)&255)*s+b)).join(',')+')'
}
function poly(points){
  const p=new Path2D();for(let [x,y] of points)p.lineTo(x,y);p.closePath();return p
}
function inside(x,y,pts){
  let yes=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const a=pts[i],b=pts[j];
    if((a[1]>y)!=(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes
  }return yes
}
const mix=(a,b,k)=>a.map((v,i)=>v*(1-k)+b[i]*k);
const ease=t=>t<.5?4*t**3:1-(-2*t+2)**3/2;
const turnAngle=m=>m[1]==='2'?-Math.PI:m[1]==="'"?Math.PI/2:-Math.PI/2;
// Paint at the browser's frame rate, but don't make playback wait for a
// late frame after the allotted time. The caller can also finish early.
function playTimeline(ms,paint,complete){
  const start=performance.now();
  let raf,finished=false;
  function finish(){
    if(finished)return;
    finished=true;
    cancelAnimationFrame(raf);clearTimeout(deadline);
    complete()
  }
  function tick(now){
    if(finished)return;
    const elapsed=Math.max(0,now-start);
    if(elapsed>=ms)return finish();
    paint(elapsed);
    raf=requestAnimationFrame(tick)
  }
  const deadline=setTimeout(finish,ms);
  raf=requestAnimationFrame(tick);
  return finish
}
class CubeView{
  constructor(el,read,opts,passive=false){
    this.el=el;this.ctx=el.getContext('2d');this.read=read;this.opts=opts;this.frame=home();
    this.passive=passive;
    if(passive)return;
    new ResizeObserver(()=>this.resize()).observe(el);
    this.resize();
    el.addEventListener('pointerdown',e=>this.down(e));
    el.addEventListener('pointermove',e=>this.drag(e));
    for(let type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,e=>this.end(e));
    el.addEventListener('contextmenu',e=>e.preventDefault());
  }
  resize(){
    let {clientWidth:w,clientHeight:h}=this.el;
    if(!w||!h)return;
    const d=Math.min(3,Math.max(1.6,devicePixelRatio));
    this.el.width=w*d;this.el.height=h*d;this.ctx.setTransform(d,0,0,d,0,0);
    this.w=w;this.h=h;this.scale=Math.min(w/5.7,h/5.20,document.body.classList.contains('focus')?175:112);
    this.draw()
  }
  xy([x,y,z]){
    const k=this.scale*16/(16-z);
    return [this.w/2+x*k,(this.centerY??this.h*.486)-y*k]
  }
  project(p){return this.xy(tf(p,this.frame))}
  draw(){
    if(!this.w)return;
    let C=this.ctx,s=this.scale;
    C.clearRect(0,0,this.w,this.h);this.hit=[];
    if(!this.passive){
      const shadow=document.getElementById('shadow');
      shadow.style.width=s*4.45+'px';shadow.style.height=s*.61+'px';shadow.style.top=(this.h*.486+s*2.19)+'px'
    }
    let colors=this.spin?.colors??this.read(),axis=this.spin&&normal[this.spin.m[0]];
    const slice=axis&&sliceTurns[this.spin.m[0]];
    const groups=cubies.map(item=>{
      let moving=axis&&dot(item.p,axis)===(slice?0:1);
      let mat=moving?this.frame.map(row=>rot(row,axis,-this.spin.a)):this.frame;
      let p=tf(item.p,mat);
      return {...item,mat,center:p,depth:p[2],moving}
    });
    groups.sort((a,b)=>slice&&dot(a.p,axis)!==dot(b.p,axis)?
      dot(add(a.p,opp(b.p)),axis)*Math.sign(dot(axis,this.frame[2])):axis&&a.moving!==b.moving?(a.moving?1:-1)*Math.sign(dot(axis,this.frame[2])-0.5/16):a.depth-b.depth);
    C.lineJoin='round';C.lineCap='round';
    for(let {mat,center,p,faces} of groups){
      const pts=[];
      for(let a of [-.425,.425])for(let b of [-.425,.425])for(let c of [-.425,.425])pts.push(this.xy(add(center,tf([a,b,c],mat))));
      const [cx,cy]=this.xy(center),sc=s*16/(16-center[2]);
      const body=poly(hull(pts)),g=C.createLinearGradient(cx-.4*sc,cy-.64*sc,cx+.15*sc,cy+.57*sc);
      g.addColorStop(0,'#454857');g.addColorStop(.18,'#292c37');g.addColorStop(.63,'#171920');g.addColorStop(1,'#0e1018');
      C.strokeStyle='#10121a';C.lineWidth=sc*.184;C.stroke(body);
      C.fillStyle=C.strokeStyle=g;C.lineWidth=sc*.163;C.stroke(body);C.fill(body);
      for(let {f,i} of faces){
        const n=tf(normal[f],mat),r=tf(right[f],mat),u=tf(up[f],mat);
        if(n[2]*16-dot(n,center)<.49)continue;
        const side=(a,b,h=.503)=>this.xy([0,1,2].map(j=>center[j]+n[j]*h+r[j]*a+u[j]*b));
        const outline=(a,b,h)=>poly(tileShape(a,b).map(([x,y])=>side(x,y,h)));
        const mark=this.marks,key=mark?poseKey(p):null;
        const watched=mark&&(key===mark.piece||key===mark.partner),goal=!this.spin&&mark?.goals.get(key)?.[f];
        let hex=PAL[colors[i]];
        if(mark?.changed&&!watched&&!mark.changed.has(key))hex=i%9===4?'#dadbe6':'#c9ccda';
        let br=.935+.078*n[1]-.055*n[0]+.02*center[1];
        let spec=Math.max(0,n[1]*.8-n[0]*.34+n[2]*.49);
        let grad=(d=1)=>C.createLinearGradient(cx-sc*.16,cy-d*sc*.52,cx+.12*sc,cy+d*sc*.54);
        const base=outline(.464,.099,.486);
        C.fillStyle='#10121a';C.lineWidth=sc*.025;C.strokeStyle=C.fillStyle;C.stroke(base);C.fill(base);
        const rim=grad();rim.addColorStop(0,paint(hex,br*.94,35));rim.addColorStop(.44,paint(hex,br*.88));rim.addColorStop(1,paint(hex,br*.68));
        C.fillStyle=rim;C.fill(outline(.453,.105,.496));
        const shine=grad();shine.addColorStop(0,paint(hex,br*.91,26+12*spec));shine.addColorStop(.18,paint(hex,br,5+7*spec));shine.addColorStop(.86,paint(hex,br*.986,1));shine.addColorStop(1,paint(hex,br*.93,2));
        C.fillStyle=shine;C.fill(outline(.437,.093,.509));
        const lip=grad();lip.addColorStop(0,'#ffffffac');lip.addColorStop(.38,'#ffffff40');lip.addColorStop(.65,'#ffffff05');lip.addColorStop(1,'#ffffff2a');
        C.strokeStyle=lip;C.lineWidth=.011*sc;C.stroke(outline(.432,.094,.51));
        if(watched||goal)cubeMark(C,side,sc,watched&&colors[i],goal);
        if(i%9===4&&this.opts().letters){
          const o=side(0,0),a=side(.5,0),b=side(0,-.5);
          C.save();C.transform(2*(a[0]-o[0]),2*(a[1]-o[1]),2*(b[0]-o[0]),2*(b[1]-o[1]),...o);
          C.fillStyle=mark?.changed||'UD'.includes(colors[i])?'#141624aa':'#ffffffef';C.textAlign='center';C.textBaseline='middle';C.scale(.01,.01);C.font='800 33px Manrope, sans-serif';C.fillText(f,0,1);C.restore();
        }
        this.hit.push({f,p,quad:[side(-.5,-.5),side(.5,-.5),side(.5,.5),side(-.5,.5)]});
      }
    }
    const m=this.hint;
    if(m&&!this.spin&&dot(normal[m[0]],this.frame[2])>.2)this.guide(m);
  }
  guide(m){
    const C=this.ctx,f=m[0],n=normal[f],s=this.scale,dir=m[1]==="'"?1:-1;
    const point=t=>this.project(add(mul(n,1.56),add(mul(right[f],Math.cos(t)*1.035),mul(up[f],Math.sin(t)*1.035))));
    const end=dir>0?Math.PI*.75:-.8;
    let pts=range(0,49).map(i=>point(end-dir*(1-i/48)*(m[1]==='2'?Math.PI:2.20)));
    let a=pts[48],b=pts[46],theta=Math.atan2(a[1]-b[1],a[0]-b[0]);
    C.save();C.shadowColor='#17112f66';C.shadowBlur=4;
    for(let k of [0,1]){
      C.strokeStyle=k?'#6439eb':'white';C.lineWidth=s*(k?.067:.128);
      C.beginPath();pts.forEach(p=>C.lineTo(...p));C.stroke();
      C.beginPath();
      for(let off of [-.78,.78]){
        C.moveTo(...a);C.lineTo(a[0]-Math.cos(theta+off)*s*.24,a[1]-Math.sin(theta+off)*s*.24)
      }
      C.stroke()
    }
    C.restore()
  }
  async animate(fn,ms){
    if(!ms){fn(1);this.draw();return}
    return new Promise(done=>playTimeline(ms,
      t=>{fn(ease(t/ms));this.draw()},
      ()=>{fn(1);this.draw();done()}
    ))
  }
  async turn(m,ms,start=0,cancel=false){
    this.hint=null;
    const end=cancel?0:turnAngle(m);
    await this.animate(k=>{this.spin={m,a:start+(end-start)*k}},ms);
    this.spin=null;
    if(!cancel&&sliceTurns[m[0]])this.frame=this.frame.map(row=>rot(row,normal[m[0]],-end))
  }
  async look(target,ms=360){
    let from=this.frame;
    let trace=from.reduce((sum,x,i)=>sum+dot(x,target[i]),0);
    let angle=Math.acos(Math.min(1,Math.max(-1,(trace-1)/2)));
    if(angle<.001){this.frame=target;this.draw();return}
    let axis=from.reduce((v,x,i)=>add(v,cross(x,target[i])),[0,0,0]);
    if(Math.hypot(...axis)<.00001)axis=from.map((x,i)=>add(x,target[i])).sort((a,b)=>dot(b,b)-dot(a,a))[0];
    axis=unit(axis);
    await this.animate(k=>{this.frame=k===1?target:from.map(x=>rot(x,axis,angle*k))},ms)
  }
  target(f){
    const eye=add(mul(normal[f],1.0),add(mul(right[f],.48),mul(up[f],.52)));
    return frame(eye);
  }
  local(e){const b=this.el.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]}
  hitTest(x,y){return this.hit.slice().reverse().find(it=>inside(x,y,it.quad))}
  down(e){
    if(this.gesture||!this.opts().ready())return;
    const [x,y]=this.local(e);
    let h=this.hitTest(x,y);
    this.hint=null;this.draw();this.el.setPointerCapture(e.pointerId);
    this.gesture={x,y,id:e.pointerId,h,frame:this.frame,mode:(this.opts().inspect||!h||e.button!==0||e.shiftKey)?'orbit':''};
    this.el.classList.add('grabbing')
  }
  drag(e){
    let g=this.gesture;
    if(!g||g.id!==e.pointerId)return;
    const [x,y]=this.local(e),dx=x-g.x,dy=y-g.y;
    if(!g.moved&&Math.hypot(dx,dy)<6)return;
    g.moved=true;
    if(!g.mode){
      const {f,p}=g.h,choices=[right[f],up[f]].map(t=>{
        let a=this.project(add(p,mul(normal[f],.5))),b=this.project(add(add(p,mul(normal[f],.5)),t));
        let vec=unit(add(b,opp(a))),axis=cross(normal[f],t);
        return {axis,vec,layer:dot(axis,p),score:Math.abs(dot([dx,dy],vec))}
      }).sort((a,b)=>b.score-a.score);
      const {axis,layer,vec}=choices[0];
      g.mode='turn';
      g.f=layer?[...FACES].find(f=>dot(normal[f],axis)===layer):
        Object.keys(sliceTurns).find(f=>Math.abs(dot(normal[f],axis))===1);
      g.vec=mul(vec,dot(normal[g.f],axis));
    }
    if(g.mode==='orbit'){
      const axis=unit([dy,dx,0]),t=Math.hypot(dx,dy)/(this.scale*1.84);
      this.frame=[X,Y,Z].map(v=>rot(v,axis,-t).reduce((a,q,i)=>add(a,mul(g.frame[i],q)),[0,0,0]))
    }else{
      g.angle=Math.min(Math.PI/2,Math.max(-Math.PI/2,dot(g.vec,[dx,dy])/(this.scale*1.35)));
      this.spin={m:g.f,a:g.angle}
    }
    this.draw()
  }
  end(e){
    const g=this.gesture;if(!g||g.id!==e.pointerId)return;
    this.gesture=null;this.el.classList.remove('grabbing');
    if(g.mode==='turn'){
      this.opts().move(g.f+(g.angle>0?"'":""),g.angle,e.type!=='pointerup'||Math.abs(g.angle)<.25)
    }else if(g.moved){this.opts().orbited()}else if(e.type==='pointerup')this.opts().select(g.h?.f||null,g.h?.p);
    this.draw()
  }
}
