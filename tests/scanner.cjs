// Synthetic input test. Run with @napi-rs/canvas installed.
const {createCanvas}=require('@napi-rs/canvas');
const vm=require('node:vm'),fs=require('node:fs');
const ctx={assert:require('node:assert/strict'),Cube:require('../dist/vendor/cube.js'),document:{createElement:()=>createCanvas(450,450)},createCanvas,console};
vm.runInNewContext(['coach','vision','scan'].map(f=>fs.readFileSync('dist/'+f+'.js','utf8')).join('\n')+`
const sample={R:[234,114,29],L:[209,43,50],B:[29,162,104],U:[228,224,218],D:[236,214,50],F:[32,95,201]};
for(let trial=0;trial<12;trial++){
 let wanted=Cube.random().asString(),raw={};
 for(let f of order){
    const input=createCanvas(720,960),p=input.getContext('2d');input.videoWidth=input.width;input.videoHeight=input.height;
    p.fillStyle='#181821';p.fillRect(0,0,720,960);
    let k=.68+((trial+FACES.indexOf(f))%5)*.07;
    for(let j=0;j<9;j++){
      const rgb=sample[wanted[FACES.indexOf(f)*9+j]];
      p.fillStyle='rgb('+rgb.map((x,i)=>Math.round(x*k+(trial+i*j)%7)).join(',')+')';
      p.fillRect(65+(j%3)*201.6,185+Math.floor(j/3)*201.6,185,185);
      p.fillStyle='#ffffffe0';p.fillRect(150+(j%3)*201.6,235+Math.floor(j/3)*201.6,7,55)
    }
    raw[f]=readFrame(input);
 }
 const state=[...FACES].map(f=>raw[f].map(c=>guess(c,raw)).join('')).join('');
 assert.equal(wanted,state);assert.equal(legal(state),'');
}
console.log('12 synthetic cubes recovered from 72 simulated frames');
`,ctx)
