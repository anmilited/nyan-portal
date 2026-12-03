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

export function makePuzzleSync({game,anchor,slots,onChange=()=>{},canApply=()=>true,storage=localStorage,load=()=>import('https://anmilited.github.io/nyan-portal/cloud-save-sdk.js')}){
 if(new URLSearchParams(location.search).get('cloud-sync-preview')!=='1')return null;
 let uid=null;const profiles={},states={};const root=document.createElement('div');root.style.cssText='display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;padding:8px 0';
 const status=document.createElement('span');status.setAttribute('role','status');
 function btn(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b}
 const refresh=btn('同期する',()=>{if(canApply())sync(true)});
 const migrate=btn('旧データを引き継ぐ',()=>{if(canApply()&&uid&&confirm('この端末の旧データが現在のID本人のものだと確認しましたか？ 空のクラウド枠だけに取り込みます。旧データは残します。'))for(const p of Object.values(profiles))void p.sync({force:true,importLegacy:true})});
 const remote=btn('競合：クラウドを採用',()=>{if(canApply()&&confirm('競合した端末データをこの端末に退避し、クラウド側を採用しますか？'))for(const [slot,p] of Object.entries(profiles))if(states[slot]==='conflict')void p.sync({force:true,acceptRemote:true})});
 const exportLocal=btn('端末データを書き出す',()=>{if(!uid)return;const data=Object.fromEntries(Object.entries(profiles).map(([k,p])=>[k,p.get(uid)]));const blob=new Blob([JSON.stringify({version:1,game,slots:data},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=game+'-cloud-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
 root.append(status,refresh,migrate,remote,exportLocal);anchor.after(root);
 function label(){const v=Object.values(states);status.textContent=!uid?'クラウド同期：ゲスト':v.includes('conflict')?'クラウド同期：競合あり・端末データ保持中':v.some(x=>['offline','unavailable','local_error','auth_changed'].includes(x))?'クラウド同期：未接続・端末保存':v.some(x=>['pending','deferred','changed_retry','local'].includes(x))?'クラウド同期：確認・送信待ち':'クラウド同期：確認済み';refresh.hidden=migrate.hidden=exportLocal.hidden=!uid;remote.hidden=!uid||!v.includes('conflict')}
 for(const [slot,opt] of Object.entries(slots))profiles[slot]=createProfileSlot({game,slot,storage,load,...opt,onState:s=>{if(s.uid!==uid)return;states[slot]=s.status;label();if(canApply())onChange(slot,s.value,s.status)}});
 function bind(next){next=next||null;if(next===uid)return;uid=next;for(const p of Object.values(profiles))p.bind(uid);label();if(uid)sync()}
 function sync(force=false){if(!uid)return;for(const p of Object.values(profiles))void p.sync({force})}
 function set(slot,owner,value,{critical=value===null}={}){if(!owner)return false;try{const p=profiles[slot],saved=p.set(owner,value);if(saved&&critical&&uid===owner){void (async()=>{await p.sync({force:true,critical:true});if(uid===owner&&p.isDirty(owner))await p.sync({force:true,critical:true})})()}return saved}catch{status.textContent='クラウド同期：端末保存に失敗';return false}}
 label();return {bind,sync,set,get:(slot,owner=uid)=>profiles[slot].get(owner),syncSlot:(slot,critical=false)=>profiles[slot].sync({force:true,critical}),confirmed:(slot,owner=uid)=>owner===uid&&!profiles[slot].isDirty(owner)&&['synced','unchanged'].includes(states[slot]),ready:slot=>['synced','unchanged','pending','deferred'].includes(states[slot]),get uid(){return uid}};
}
