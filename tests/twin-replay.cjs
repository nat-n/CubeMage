// Exercise the developer tool with a local synthetic camera and reference.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {camera,draw}=require('./pose.cjs'),Cube=require('../dist/vendor/cube');
const {createCanvas,Path2D}=require('@napi-rs/canvas');
const root=path.join(__dirname,'../tools');
const html=fs.readFileSync(path.join(root,'twin-replay.html'),'utf8');
const scripts=[...html.matchAll(/script src="([^"]+)"/g)].map(m=>m[1]);
const el=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{}]));
const scramble="R U F' D2 L R U' B F R D'";
const state=new Cube().move(scramble).asString();
const input=el.input=draw(camera(.68,.45,.12),false,state);
Object.assign(input,{videoWidth:384,videoHeight:384,readyState:4,duration:.4});
let clock=0;
Object.defineProperty(input,'currentTime',{get:()=>clock,set:t=>{clock=t;queueMicrotask(()=>input.onseeked())}});
for(const id of ['pixels','sensor','twin'])el[id]=createCanvas(500,500);
for(const [id,value] of Object.entries({initial:scramble,pitch:24,yaw:0,side:'Opposite',crop:'Square',rate:10,delay:40}))el[id].value=value;
Object.assign(el.ref,{duration:1,readyState:4});
const context=vm.createContext({Cube,Path2D,performance,console,setTimeout,clearTimeout,document:{getElementById:id=>el[id]}});
for(const file of scripts.slice(1))vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context,{filename:file});
async function advance(id){
 el[id].onclick();await new Promise(resolve=>setImmediate(resolve));
 assert(!el.message.textContent,el.message.textContent)
}
(async()=>{
 for(let i=0;i<4;i++)await advance('next');
 assert.match(el.diagnostics.textContent,/verified/);
 assert(el.diagnostics.textContent.includes(state));
 assert.equal(el.progress.value,3);
 assert.notDeepEqual(el.sensor.toBuffer('image/png'),el.twin.toBuffer('image/png'));
 el.pitch.value=0;el.side.value='Same';el.side.oninput();
 assert.deepEqual(el.sensor.toBuffer('image/png'),el.twin.toBuffer('image/png'));
 await advance('prev');assert.equal(el.progress.value,2);assert(Math.abs(el.ref.currentTime-.24)<1e-6);
 await advance('next');assert.equal(el.progress.value,3);
 el.initial.value='bad input';el.reset.onclick();assert.match(el.message.textContent,/Check the initial/);
 el.initial.value='';el.reset.onclick();await advance('next');
 assert.match(el.diagnostics.textContent,/Scanning/);
 console.log('Replay controls, reconstruction, stepping, reference sync, input checks and scan passed')
})().catch(err=>{console.error(err);process.exitCode=1});
