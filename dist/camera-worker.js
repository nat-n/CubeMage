importScripts('vision.js');
onmessage=({data:{pixels,width}})=>{
 try{postMessage({faces:CubeSight.detect(pixels,width)})}
 catch{postMessage({error:true})}
};
