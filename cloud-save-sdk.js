// Browser adapter. No realtime save listeners; REST requests require current portal auth.
import {getPortalSession,getPortalPlayer} from './portal-sdk.js';
import {CLOUD_SLOTS,createCloudSaveCore} from './cloud-save-core.mjs';
function openJournal(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('nyan-cloud-save-v1',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('journal');
  req.onerror=()=>reject(Error('JOURNAL_UNAVAILABLE'));
  req.onblocked=()=>reject(Error('JOURNAL_BLOCKED'));
  req.onsuccess=()=>{
   const db=req.result;db.onversionchange=()=>db.close();
   const run=(mode,key,value)=>new Promise((res,rej)=>{
    let tx;try{tx=db.transaction('journal',mode)}catch{rej(Error('JOURNAL_UNAVAILABLE'));return}
    const store=tx.objectStore('journal'),r=mode==='readonly'?store.get(key):store.put(value,key);
    tx.oncomplete=()=>res(r.result);tx.onabort=tx.onerror=()=>rej(Error('JOURNAL_WRITE_FAILED'));
   });
   resolve({get:k=>run('readonly',k),put:(k,v)=>run('readwrite',k,v),close:()=>db.close()});
  };
 });
}
export async function openCloudSave({game}){
 if(!Object.hasOwn(CLOUD_SLOTS,game))throw Error('INVALID_GAME');
 if(!navigator.locks?.request||!globalThis.indexedDB||!crypto.randomUUID)throw Error('CLOUD_UNSUPPORTED');
 const {auth,api,firebaseConfig}=await getPortalSession();
 const player=await getPortalPlayer();
 if(!player||auth.currentUser?.uid!==player.uid)return null;
 const user=auth.currentUser,uid=player.uid,base=new URL(firebaseConfig.databaseURL);
 if(base.protocol!=='https:')throw Error('INVALID_DATABASE_URL');
 const journal=await openJournal();let closed=false,unsubscribe=()=>{};
 const controllers=new Set();
 const stop=()=>{closed=true;for(const c of controllers)c.abort();unsubscribe();journal.close()};
 const assertOwner=()=>{if(closed||auth.currentUser!==user||auth.currentUser?.uid!==uid)throw Error('AUTH_CHANGED')};
 unsubscribe=api.onAuthStateChanged(auth,u=>{if(u!==user||u?.uid!==uid)stop()});
 try{assertOwner()}catch(e){stop();throw e}
 async function request(slot,part,method='GET',body){
  assertOwner();
  const token=await user.getIdToken();assertOwner();
  const path=['cloudSaves','v1',uid,game,slot,...(part?[part]:[])].map(encodeURIComponent).join('/');
  const url=new URL(base.origin+'/'+path+'.json');
  url.searchParams.set('auth',token);
  if(method==='PUT')url.searchParams.set('print','silent');
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);controllers.add(c);
  try{
   const response=await fetch(url,{method,body:body===undefined?undefined:JSON.stringify(body),headers:body===undefined?undefined:{'Content-Type':'application/json'},cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',signal:c.signal});
   assertOwner();if(!response.ok)throw Error('CLOUD_HTTP_'+response.status);
   if(method==='PUT')return;
   const value=await response.json();assertOwner();return value;
  }catch(e){assertOwner();throw Error(/^CLOUD_HTTP_/.test(e.message)?e.message:'CLOUD_NETWORK')}
  finally{clearTimeout(timer);controllers.delete(c)}
 }
 const transport={
  meta:slot=>request(slot,'meta'),
  body:slot=>request(slot,'body'),
  write:(slot,record)=>{const {payload,...meta}=record;return request(slot,null,'PUT',{meta,body:{...meta,payload}})}
 };
 const core=createCloudSaveCore({uid,game,slots:CLOUD_SLOTS[game],journal,transport,lock:(key,fn)=>navigator.locks.request('nyan-cloud-save-v1:'+key,fn),assertOwner,uuid:()=>crypto.randomUUID()});
 return Object.freeze({...core,uid,game,close:stop});
}
