// Both camera entry points use the same device and preview settings.
// Mirroring is presentation only. The detector always sees native video.
const CameraInput=(()=>{
 const computer=()=>!window.navigator?.userAgentData?.mobile&&
   !/Android|iPhone|iPad|iPod/i.test(window.navigator?.userAgent||'')&&!(window.navigator?.maxTouchPoints>1&&/Mac/.test(window.navigator?.platform));
 const desktop=()=>window.innerWidth>=761&&computer();
 const settings=track=>track?.getSettings?.()||{};
 // Keep hints local to this capture or device. An ideal constraint
 // can be ignored, so the actual camera always gets the first say.
 const requested=new WeakMap(),listed=new Map();
 function labelFacing(name=''){
   if(/rear|back|environment|world|outward|arrière|trasera|rück/i.test(name))return 'environment';
   if(/front|facetime|user.facing|selfie|integrated|built.in|avant|frontal/i.test(name))return 'user';
 }
 function deviceId(track){
   const id=settings(track).deviceId;
   return id&&id!=='default'?id:prefs.cameraId
 }
 function facing(track){
   const {facingMode}=settings(track);
   if(facingMode==='user'||facingMode==='environment')return facingMode;
   return labelFacing(track?.label)||listed.get(deviceId(track))||
     (computer()?'user':requested.get(track)||prefs.lens||'environment')
 }
 const key=track=>deviceId(track)||facing(track);
 const mirrored=track=>prefs.mirror?.[key(track)]??(facing(track)==='user');
 async function acquire(width,height,preferred){
   const video={width:{ideal:width},height:{ideal:height}};
   const open=opts=>navigator.mediaDevices.getUserMedia({audio:false,video:{...video,...opts}});
   if(prefs.cameraId){
     try{return await open({deviceId:{exact:prefs.cameraId}})}
     catch(error){
       if(!['OverconstrainedError','NotFoundError'].includes(error.name))throw error;
       delete prefs.cameraId;storeLocal('prefs',prefs)
     }
   }
   const ideal=preferred||prefs.lens||'environment';
   const media=await open({facingMode:{ideal}});
   for(const track of media.getVideoTracks())requested.set(track,ideal);
   return media
 }
 // Some browsers expose only an anonymous default until access is granted.
 // Re-enumerate after opening, and only offer actual selectable devices.
 async function choices(host,track,change){
   if(!host||!navigator.mediaDevices?.enumerateDevices)return;
   let entries;
   try{entries=await navigator.mediaDevices.enumerateDevices()}catch{return}
   if(!host.isConnected)return;
   const inputs=new Map();
   for(const d of entries)if(d.kind==='videoinput'&&d.deviceId&&d.deviceId!=='default')inputs.set(d.deviceId,d);
   // Some tracks omit the name shown in the camera selector.
   for(const [id,d] of inputs)listed.set(id,labelFacing(d.label));
   host.replaceChildren();host.hidden=inputs.size<2;
   if(host.hidden)return;
   const select=document.createElement('select');
   select.setAttribute('aria-label','Choose camera');
   const selected=deviceId(track);
   if(!track&&!inputs.has(selected)){
     const option=document.createElement('option');
     option.textContent='Automatic camera';option.value='';select.append(option)
   }
   for(const [id,d] of inputs){
     const option=document.createElement('option');
     option.textContent=d.label||'Camera '+(select.length+1);
     option.value=id;option.selected=id===selected||!selected&&track?.label===d.label;
     select.append(option)
   }
   select.onchange=()=>{
     metrics.send('Camera Selected');
     prefs.cameraId=select.value;storeLocal('prefs',prefs);change?.()
   };
   host.innerHTML=icon('Camera');
   host.append(select)
 }
 function controls(root,track,change){
   const host=root.querySelector?.('.camera-controls');
   if(!host)return;
   host.hidden=!track;
   root.classList.toggle('mirrored',!!track&&mirrored(track));
   if(!track){host.replaceChildren();return}
   host.innerHTML='<label hidden class="camera-pick" title="Choose camera"></label><button type="button" class="mirror-toggle">'+icon('FlipHorizontal2')+'<span>Mirror</span></button>';
   const btn=host.querySelector('button');
   const apply=()=>{
     const value=mirrored(track);
     root.classList.toggle('mirrored',value);
     btn.setAttribute('aria-label','Mirror preview');
     btn.setAttribute('aria-pressed',String(value));
     btn.title=value?'Turn off mirrored preview':'Mirror preview'
   };
   btn.onclick=()=>{
     prefs.mirror={...prefs.mirror,[key(track)]:!mirrored(track)};
     metrics.send('Mirror Changed',{value:mirrored(track)?'On':'Off'});
     storeLocal('prefs',prefs);apply()
   };
   apply();
   choices(host.querySelector('label'),track,change)
 }
 return {desktop,deviceId,facing,mirrored,acquire,choices,controls}
})();
