importScripts('vision.js','ar-perception.js','ar-vision.js');
const stream=new ARSight.Stream();
onmessage=({data:{pixels,width,stamp,captured,hint}})=>{
 try{
   const out=stream.detect(pixels,width,stamp,captured,hint);
   const transfer=[out.palette.votes.buffer];
   if(out.dark)transfer.push(out.dark.buffer);
   postMessage({out,stamp},transfer)
 }catch{postMessage({error:true})}
};
