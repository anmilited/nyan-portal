// Browser adapter. No realtime save listeners; REST requests require current portal auth.
import {getPortalSession,getPortalPlayer} from './portal-sdk.js';
import {CLOUD_SLOTS,createCloudSaveCore} from './cloud-save-core.mjs';
import {historyKey,historyErrorKey,mergeHistory} from './cloud-rescue-history.mjs';
// Local diagnostic counters only. Not a Firebase bill or a global quota monitor.
const usageMonth=()=>new Date().toISOString().slice(0,7);
const usageKey=(uid,game)=>'nyan-cloud-usage-v1:'+uid+':'+game;
const blankUsage=()=>({month:usageMonth(),metaReads:0,bodyReads:0,writes:0,requestBytes:0,responseBytes:0,errors:0});
const bytes=s=>new TextEncoder().encode(s).length;
function recordUsage(uid,game,kind,requestBytes,responseBytes,ok){
 try{const key=usageKey(uid,game),old=JSON.parse(localStorage.getItem(key)||'null'),v=old?.month===usageMonth()?old:blankUsage();
 v[kind]++;v.requestBytes+=requestBytes;v.responseBytes+=responseBytes;if(!ok)v.errors++;localStorage.setItem(key,JSON.stringify(v))}catch{}
}
export async function getLocalCloudUsage(){
 const player=await getPortalPlayer();if(!player)return null;
 const games={};for(const game of Object.keys(CLOUD_SLOTS)){let v;try{v=JSON.parse(localStorage.getItem(usageKey(player.uid,game))||'null')}catch{}games[game]=v?.month===usageMonth()?v:blankUsage()}
 return {month:usageMonth(),games,scope:'current browser only; JSON payload bytes; excludes other features, transport overhead and Firebase billing'};
}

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
   const compareAndSwap=(key,expected,value,guard)=>new Promise((res,rej)=>{
    let tx;try{guard();tx=db.transaction('journal','readwrite');const store=tx.objectStore('journal'),request=store.get(key);
     request.onsuccess=()=>{try{guard();if(JSON.stringify(request.result??null)!==JSON.stringify(expected??null))throw Object.assign(Error('JOURNAL_STALE'),{safety:true});store.put(value,key)}catch(e){tx.abort();rej(e)}};
     tx.oncomplete=()=>res(true);tx.onabort=tx.onerror=()=>rej(Error('JOURNAL_WRITE_FAILED'));
    }catch(e){rej(e)}
   });
   resolve({get:k=>run('readonly',k),put:(k,v)=>run('readwrite',k,v),compareAndSwap,close:()=>db.close()});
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
 async function request(slot,part,method='GET',body,guard=()=>{}){
  const assertCurrent=()=>{try{assertOwner();const r=guard();if(r===false||r&&typeof r.then==='function')throw Error('GUARD_REJECTED')}catch(e){if(e&&typeof e==='object')e.safety=true;throw e}};
  assertCurrent();
  const token=await user.getIdToken();assertCurrent();
  const path=['cloudSaves','v1',uid,game,slot,...(part?[part]:[])].map(encodeURIComponent).join('/');
  const url=new URL(base.origin+'/'+path+'.json');
  url.searchParams.set('auth',token);
  if(method==='PUT')url.searchParams.set('print','silent');
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000);controllers.add(c);
  const wire=body===undefined?undefined:JSON.stringify(body);let received=0,ok=false;
  try{
   const response=await fetch(url,{method,body:wire,headers:body===undefined?undefined:{'Content-Type':'application/json'},cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',signal:c.signal});
   assertCurrent();if(!response.ok)throw Error('CLOUD_HTTP_'+response.status);
   if(method==='PUT'){ok=true;return}
   const raw=await response.text();received=bytes(raw);const value=JSON.parse(raw);assertCurrent();ok=true;return value;
  }catch(e){if(e.safety)throw e;assertCurrent();throw Error(/^CLOUD_HTTP_/.test(e.message)?e.message:'CLOUD_NETWORK')}
  finally{clearTimeout(timer);controllers.delete(c);recordUsage(uid,game,method==='PUT'?'writes':part==='meta'?'metaReads':'bodyReads',wire===undefined?0:bytes(wire),received,ok)}
 }
 const transport={
  meta:(slot,context={})=>request(slot,'meta','GET',undefined,context.guard),
  body:(slot,context={})=>request(slot,'body','GET',undefined,context.guard),
  write:(slot,record,context={})=>{const {payload,...meta}=record;return request(slot,null,'PUT',{meta,body:{...meta,payload}},context.guard)}
 };
 async function onConfirmed(slot,records,at,{guard=()=>{}}={}){
  const key=historyKey(uid,game,slot),errorKey=historyErrorKey(uid,game,slot);
  try{assertOwner();guard();const old=await journal.get(key);assertOwner();guard();const next=mergeHistory(old,{game,slot,records,at});if(next!==old){guard();await journal.put(key,next);assertOwner();guard()}
   try{if(localStorage.getItem(errorKey)!==null)localStorage.removeItem(errorKey)}catch{}
  }catch(e){if(e.safety)throw e;if(!closed&&auth.currentUser===user){try{localStorage.setItem(errorKey,'HISTORY_WRITE_FAILED')}catch{}}}
 }
 const core=createCloudSaveCore({uid,game,slots:CLOUD_SLOTS[game],journal,transport,lock:(key,fn)=>{let active=false;const request=navigator.locks.request('nyan-cloud-save-v1:'+key,async lock=>{active=!!lock;try{return await fn(()=>{if(!active)throw Object.assign(Error('LOCK_LOST'),{safety:true})})}finally{active=false}});return request.catch(e=>{active=false;throw e})},assertOwner,uuid:()=>crypto.randomUUID(),onConfirmed});
 return Object.freeze({...core,uid,game,assertOwner,close:stop});
}
