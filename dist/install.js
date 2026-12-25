// Installation stays in Settings. No prompt appears during a solve.
const CubeMageInstall=(()=>{
 const agent=window.navigator||{};
 const apple=/iPad|iPhone|iPod/.test(agent.userAgent)||agent.platform==='MacIntel'&&agent.maxTouchPoints>1;
 const android=/Android/.test(agent.userAgent);
 const mode=window.matchMedia?.('(display-mode: standalone)');
 const installed=()=>added||mode?.matches||agent.standalone===true;
 let prompt=null,added=false,status='Preparing offline access…';
 function row(){
   const ready=installed();
   const body='<img src="icons/apple-touch-icon.png" alt="" width="40" height="40">'+
     '<span>'+(ready?'CubeMage installed':'Install CubeMage')+'<small id="offline-status" role="status">'+status+'</small></span>';
   return ready?'<div class="setting install-entry">'+body+'</div>':
     button(body+icon('ChevronRight'),'install','setting install-entry','aria-label="Install CubeMage"')
 }
 function refresh(){
   const node=document.querySelector('#install-row');
   if(node)node.innerHTML=row()
 }
 function update(message){
   status=message;
   const label=document.querySelector('#offline-status');
   if(label)label.textContent=status
 }
 window.addEventListener('beforeinstallprompt',e=>{
   e.preventDefault();prompt=e
 });
 window.addEventListener('appinstalled',()=>{
   added=true;prompt=null;refresh()
 });
 mode?.addEventListener?.('change',refresh);
 function instructions(){
   const steps=apple?[
     'Open CubeMage in <b>Safari</b>.',
     'Tap <b>Share</b>, then <b>Add to Home Screen</b>. If Share is hidden, open the page menu in the address bar.',
     'Turn on <b>Open as Web App</b> if shown, then tap <b>Add</b>.'
   ]:android?[
     'Open CubeMage in <b>Chrome</b>.',
     'Tap the <b>⋮</b> menu. Choose <b>Install app</b>, <b>Install and create shortcut</b> or <b>Add to Home screen</b>.',
     'Confirm <b>Install</b> or <b>Add</b>.'
   ]:[
     'Open CubeMage in a browser that supports installing web apps.',
     'In Chrome or Edge, look for the install icon in the address bar or the browser menu. In Safari on Mac, choose <b>File</b>, then <b>Add to Dock</b>.'
   ];
   modal('Install CubeMage','<div class="help install-guide"><ol>'+steps.map(s=>'<li>'+s+'</li>').join('')+'</ol>'+
     '<p>Open the installed app once while online. Check Settings for <b>Ready offline</b> before disconnecting.</p>'+
     '<p id="install-link" role="status"></p></div><div class="dialogfoot">'+
     button(icon('Copy')+'Copy link','copy-link','neutral')+button('Done','settings')+'</div>','install')
 }
 async function open(){
   if(installed())return;
   if(!prompt)return instructions();
   const event=prompt;prompt=null;
   try{
     await event.prompt();
     const answer=await event.userChoice;
     if(answer?.outcome==='accepted'){added=true;refresh()}
   }catch{instructions()}
 }
 async function copy(){
   const url=new URL('./',document.baseURI||location.href).href;
   const node=document.querySelector('#install-link');
   if(!node)return;
   try{await agent.clipboard.writeText(url);node.textContent='Link copied'}
   catch{node.textContent=url}
 }
 // Confirm the worker actually cached the app before promising offline use.
 const unavailable='Online access only';
 async function check(){
   const sw=agent.serviceWorker;
   if(!sw||!window.isSecureContext)return update(unavailable);
   try{
     const root=new URL('./',document.baseURI||location.href);
     const registration=await sw.register(new URL('sw.js',root).href,{scope:root.href,updateViaCache:'none'});
     const active=registration.active||(await sw.ready).active;
     const channel=new MessageChannel();
     const complete=await new Promise(resolve=>{
       channel.port1.onmessage=({data})=>resolve(data?.complete);
       active.postMessage('offline-status',[channel.port2])
     });
     channel.port1.close();
     update(complete?'Ready offline':unavailable)
   }catch{update(unavailable)}
 }
 window.addEventListener('load',()=>{
   const timer=setTimeout(()=>update(unavailable),20000);
   check().finally(()=>clearTimeout(timer))
 },{once:true});
 return {row,open,copy}
})();
