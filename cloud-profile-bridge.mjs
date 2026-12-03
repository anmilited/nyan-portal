// Small profile-slot adapter for Phase 3a. No background polling, no raw storage scan.
export function createProfileSlot({game,slot,storage,load,normalize,defaults,legacy,merge=null,beforeStage=null,onState=()=>{},clock=Date.now,uuid=()=>crypto.randomUUID()}){
 const prefix=`nyan-cloud-profile-v1:${game}:${slot}:`;
 let uid=null,client=null,busy=null,timer=null,epoch=0,lastCheck=-Infinity;
 const key=u=>prefix+u;
 const read=u=>{if(!u)return null;const raw=storage.getItem(key(u));if(raw===null)return null;const x=JSON.parse(raw);if(!x||x.value===undefined||typeof x.dirty!=='boolean')throw Error('LOCAL_SAVE_CORRUPT');return {...x,value:normalize(x.value)}};
 const write=(u,x)=>storage.setItem(key(u),JSON.stringify(x));
 const notify=(status)=>{let value;try{value=read(uid)?.value??defaults()}catch{status='local_error';value=defaults()}onState({uid,status,value})};
 const valid=()=>uid&&client?.uid===uid;
 const clear=()=>{if(timer!==null)clearTimeout(timer);timer=null};
 function bind(next){if(next===uid)return;epoch++;clear();client?.close();client=null;busy=null;uid=next||null;lastCheck=-Infinity;notify(uid?'local':'guest')}
 function get(owner=uid){try{return read(owner)?.value??defaults()}catch{return defaults()}}
 function set(owner,value){
  if(!owner)return false;
  const old=read(owner),v=normalize(value);
  if(old&&JSON.stringify(old.value)===JSON.stringify(v))return true;
  const stamp=uuid(),barriers=[...(old?.barriers??[])];if(v===null){if(barriers.length>=32)throw Error('TERMINAL_QUEUE_LIMIT');barriers.push({value:null,stamp})}write(owner,{value:v,dirty:true,token:old?.token??null,stamp,barriers});
  if(owner===uid){notify('pending');schedule()}return true;
 }
 function schedule(){if(!uid||timer!==null)return;timer=setTimeout(()=>{timer=null;void sync({force:true})},31000)}
 async function sync({force=false,importLegacy=false,acceptRemote=false,critical=false}={}){
  if(!uid)return;if(busy)return busy;
  if(!force&&clock()-lastCheck<30000)return;
  clear();const u=uid,e=epoch;lastCheck=clock();const current=()=>uid===u&&epoch===e;
  const job=(async()=>{
   try{
    if(!client){const m=await load();const c=await m.openCloudSave({game});if(!current()||!c||c.uid!==u){c?.close();if(current())notify('unavailable');return}client=c}
    if(!valid())return;
    let s=await client.hydrate(slot);if(!current())return;
    if(['offline','unavailable','changed_retry'].includes(s.status)){notify(s.status);return}
    let local=read(u);
    if(s.status==='conflict'&&!acceptRemote){
     if(!merge||!local?.dirty){notify('conflict');return}
     // Monotonic records only: archive stale journal, then merge maxima against fresh cloud.
     const before=local.stamp;const saved=local;
     s=await client.acceptRemote(slot,s.token);if(!current())return;
     if(s.status!=='synced'||!s.record||read(u)?.stamp!==before){notify('conflict');return}
     local={...saved,value:normalize(merge(saved.value,normalize(JSON.parse(s.record.payload)))),token:s.token,stamp:uuid()};write(u,local);
    }
    if(acceptRemote){
     if(local)write(u+':archive:'+uuid(),local);
     s=await client.acceptRemote(slot,s.token);if(!current())return;
     if(s.status!=='synced'){notify(s.status);return}
     const latest=read(u);if(latest?.stamp!==local?.stamp){notify('conflict');return}
     write(u,{value:s.record?normalize(JSON.parse(s.record.payload)):defaults(),dirty:false,token:s.token,stamp:uuid()});notify('synced');return;
    }
    // Do not silently attach unowned legacy data. Explicit import is allowed only for an empty cloud slot.
    if(importLegacy&&!s.record&&!local?.dirty&&(!local||JSON.stringify(local.value)===JSON.stringify(defaults()))){const v=legacy();if(v!==null){write(u,{value:normalize(v),dirty:true,token:s.token,stamp:uuid()});local=read(u)}}
    if(!local?.dirty){
     const value=s.record?normalize(JSON.parse(s.record.payload)):local?.value??defaults();
     write(u,{value,dirty:s.pending,token:s.token,stamp:uuid()});local=read(u);
    }
    if(local.dirty){
     if(local.token!==s.token){
      if(!local.barriers?.length&&s.record&&!s.pending&&JSON.stringify(local.value)===JSON.stringify(normalize(JSON.parse(s.record.payload)))){write(u,{...local,token:s.token,dirty:false});notify('synced');return}
      if(!s.record&&!s.revision){/* first offline edit against empty cloud */}
      else if(merge&&!s.pending){local={...local,value:normalize(merge(local.value,normalize(JSON.parse(s.record.payload)))),token:s.token,stamp:uuid()};write(u,local)}
      else{notify('conflict');return}
     }
     const barrier=local.barriers?.[0],before=barrier?.stamp??local.stamp,value=barrier?null:local.value;
     if(beforeStage&&!await beforeStage({value,owner:u})){if(current())notify('pending');return}if(!current())return;
     try{s=await client.stage(slot,{expectedToken:s.token,payload:JSON.stringify(value),status:value===null?'tombstone':'active'})}catch(e){if(e.message!=='TERMINAL_PENDING')throw e;s=await client.flush(slot,{critical:true});if(!current())return;const latest=read(u);if(latest)write(u,{...latest,token:s.token});notify(s.status);if(['synced','unchanged'].includes(s.status))schedule();return}if(!current())return;
     let latest=read(u);if(latest?.stamp===before)write(u,{...latest,token:s.token});
     s=await client.flush(slot,{critical:critical||!!barrier});if(!current())return;
     latest=read(u);
     const confirmed=['synced','unchanged'].includes(s.status);if(latest){const remaining=confirmed&&barrier?(latest.barriers??[]).filter(x=>x.stamp!==barrier.stamp):latest.barriers??[];const dirty=!confirmed||latest.stamp!==before||remaining.length>0;write(u,{...latest,token:s.token,dirty,barriers:remaining});if(confirmed&&dirty||s.status==='deferred')schedule();if(confirmed&&dirty){notify('pending');return}}
    }
    notify(s.status);
   }catch(e){if(current())notify(e.message==='AUTH_CHANGED'?'auth_changed':['LEGACY_BASE_CONFLICT','RESULT_CONFLICT','LOCAL_STALE'].includes(e.message)?'conflict':'local_error')}
  })();
  busy=job;try{await job}finally{if(busy===job)busy=null}
 }
 return {bind,get,set,sync,isDirty:owner=>{try{return !!read(owner)?.dirty}catch{return false}},get uid(){return uid}};
}
