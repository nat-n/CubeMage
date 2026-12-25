// Existing installs keep the same origin and manifest ID. Import each
// record independently so a failed write never hides a readable save.
function readLocal(key,fallback){
 for(const prefix of ['cubemage.','tw.']){
   try{
     const raw=localStorage.getItem(prefix+key);
     if(raw==null)continue;
     const value=JSON.parse(raw);
     if(prefix==='tw.')storeLocal(key,value);
     return value??fallback
   }catch{}
 }
 return fallback
}
function storeLocal(key,value){
 if(key==='prefs'&&typeof book!=='undefined'&&book.preview&&book.savedMode)value={...value,mode:book.savedMode};
 try{localStorage.setItem('cubemage.'+key,JSON.stringify(value))}catch{}
}
