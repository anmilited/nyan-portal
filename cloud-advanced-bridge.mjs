// Local export only. Never upload backup contents or scan unrelated browser storage.
export function buildMigrationBackup({game,uid,storage,legacyKeys,scopedKeys,now=()=>new Date().toISOString()}){
 if(!uid||!['jara','pazu','cross','hunt','cube','dungeon'].includes(game))throw Error('BACKUP_OWNER_REQUIRED');
 const collect=keys=>Object.fromEntries([...new Set(keys)].map(k=>{if(typeof k!=='string'||!k)throw Error('INVALID_BACKUP_KEY');return [k,storage.getItem(k)]}).filter(([,v])=>v!==null));
 return {format:'nyan-cloud-migration-backup',version:1,game,uid,createdAt:now(),legacy:collect(legacyKeys),scoped:collect(scopedKeys)};
}
export function downloadMigrationBackup(input){
 const backup=buildMigrationBackup(input),blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=input.game+'-migration-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

 // Restore is deliberately local-only and non-destructive. Never replace another record.
export function restoreMigrationBackup({backup,game,uid,storage,legacyKeys,scopedKeys}){
 if(!backup||backup.format!=='nyan-cloud-migration-backup'||backup.version!==1||backup.game!==game||backup.uid!==uid||!uid)throw Error('BACKUP_OWNER_OR_FORMAT');
 const entries=[];
 for(const [name,keys] of [['legacy',legacyKeys],['scoped',scopedKeys]]){
  const group=backup[name];if(!group||typeof group!=='object'||Array.isArray(group))throw Error('BACKUP_FORMAT');
  for(const [k,v] of Object.entries(group)){
   if(!keys.includes(k)||typeof v!=='string'||v.length>12000000)throw Error('BACKUP_KEY_OR_LIMIT');
   const old=storage.getItem(k);if(old!==null&&old!==v)throw Error('BACKUP_DESTINATION_OCCUPIED');
   if(old===null)entries.push([k,v]);
  }
 }
 const written=[];try{for(const [k,v] of entries){storage.setItem(k,v);written.push(k)}}catch(e){for(const k of written.reverse())storage.removeItem(k);throw e}
 return written.length;
}
export function chooseMigrationBackup(input){
 const f=document.createElement('input');f.type='file';f.accept='application/json,.json';
 f.onchange=async()=>{try{const file=f.files?.[0];if(!file)return;if(file.size>48000000)throw Error('BACKUP_FILE_LIMIT');
 const backup=JSON.parse(await file.text());const portal=await import('https://anmilited.github.io/nyan-portal/portal-sdk.js');const player=await portal.getPortalPlayer();if(player?.uid!==input.uid)throw Error('BACKUP_OWNER_CHANGED');if(!confirm('同じ共通IDのバックアップを空いている端末保存領域に復元します。既存の記録は上書きしません。続けますか？'))return;
 const count=restoreMigrationBackup({...input,backup});alert(count+'件の端末データを復元しました。次回起動時にクラウドとの整合を確認します。');location.reload();
 }catch(e){alert('復元を停止しました。既存データは上書きしていません。 '+e.message)}};f.click();
}

// Local envelope compression only; the Firebase wire format stays unchanged.
const PACK_PREFIX='~NYAN-LZ1~', ESC='\uffff', MAX_ENVELOPE=12000000;
function checksum(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,'0')}
export function packLocalEnvelope(value){
 const raw=JSON.stringify(value);if(raw.length<32768)return raw;
 if(raw.length>MAX_ENVELOPE)throw Error('LOCAL_ENVELOPE_LIMIT');
 const dict=new Map(),out=[];let i=0;
 while(i<raw.length){
  const k=raw.slice(i,i+3),p=dict.get(k);dict.set(k,i);
  let len=0,off=p===undefined?0:i-p;
  if(k.length===3&&off>0&&off<=65535){const max=Math.min(65535,raw.length-i);while(len<max&&raw.charCodeAt(i+len)===raw.charCodeAt(i+len-off))len++}
  if(len>=5){out.push(ESC,String.fromCharCode(off),String.fromCharCode(len));i+=len}
  else{const ch=raw[i++];out.push(ch===ESC?ESC+'\0':ch)}
 }
 const body=out.join(''),packed=PACK_PREFIX+raw.length+':'+checksum(raw)+':'+body;
 return packed.length<raw.length*.9?packed:raw;
}
export function unpackLocalEnvelope(s){
 if(typeof s!=='string')throw Error('LOCAL_ENVELOPE_FORMAT');
 if(!s.startsWith(PACK_PREFIX))return JSON.parse(s);
 const head=/^~NYAN-LZ1~([0-9]{1,8}):([0-9a-f]{8}):/.exec(s);
 if(!head)throw Error('LOCAL_ENVELOPE_HEADER');
 const limit=Number(head[1]);if(limit>MAX_ENVELOPE)throw Error('LOCAL_ENVELOPE_LIMIT');
 let out='',i=head[0].length;
 while(i<s.length){
  const c=s[i++];if(c!==ESC){out+=c}
  else{
   if(i>=s.length)throw Error('LOCAL_ENVELOPE_TRUNCATED');
   const off=s.charCodeAt(i++);if(!off)out+=ESC;
   else{if(i>=s.length||off>out.length)throw Error('LOCAL_ENVELOPE_REFERENCE');const len=s.charCodeAt(i++);if(len<5||out.length+len>limit)throw Error('LOCAL_ENVELOPE_REFERENCE');const tail=out.slice(-off);out+=tail.repeat(Math.ceil(len/off)).slice(0,len)}
  }
  if(out.length>limit)throw Error('LOCAL_ENVELOPE_LIMIT');
 }
 if(out.length!==limit||checksum(out)!==head[2])throw Error('LOCAL_ENVELOPE_CHECKSUM');
 return JSON.parse(out);
}

// Phase 3c: one native storage envelope per slot, fixed UID, no realtime listener.
// The native save API remains synchronous; network I/O never blocks a game action.
export function createAdvancedStore({game,uid,client,slots,storage,localOnly=[],clock=Date.now,uuid=()=>crypto.randomUUID(),onStatus=()=>{},timerSet=setTimeout,timerClear=clearTimeout}){
 const names=Object.keys(slots), keys=new Map();for(const slot of names)for(const k of slots[slot].keys){if(keys.has(k))throw Error('DUPLICATE_KEY');keys.set(k,slot)}
 const prefix='nyan-advanced-v1:'+game+':'+uid+':',cache=new Map(),timers=new Map(),tasks=new Map(),states=new Map();
 const encode=(slot,data)=>slots[slot].encode?slots[slot].encode(data):JSON.stringify(data);
 const decode=(slot,payload)=>slots[slot].decode?slots[slot].decode(payload):JSON.parse(payload);
 const validate=(slot,data)=>{if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!slots[slot].keys.includes(k)||typeof data[k]!=='string'))throw Error('INVALID_SLOT_DATA');slots[slot].validate(data,uid);return data};
 const blank=()=>({data:{},dirty:false,token:null,stamp:null});
 const read=slot=>{if(cache.has(slot))return cache.get(slot);const raw=storage.getItem(prefix+slot);const v=raw===null?blank():unpackLocalEnvelope(raw);validate(slot,v.data);if(typeof v.dirty!=='boolean')throw Error('INVALID_LOCAL_ENVELOPE');cache.set(slot,v);return v};
 const put=(slot,v)=>{storage.setItem(prefix+slot,packLocalEnvelope(v));cache.set(slot,v)};
 const mark=(slot,status)=>{states.set(slot,status);onStatus({slot,status,states:Object.fromEntries(states)})};
 const statusOf=(slot,data)=>slots[slot].terminal?.(data)?'tombstone':'active';
 function schedule(slot){if(timers.has(slot))return;timers.set(slot,timerSet(()=>{timers.delete(slot);void flush(slot)},31000))}
 function edit(k,value){const slot=keys.get(k);if(!slot){const target=localOnly.includes(k)?prefix+'local:'+k:k;if(value===null)storage.removeItem(target);else storage.setItem(target,value);return}const old=read(slot);if((old.data[k]??null)===value)return;const data={...old.data};if(value===null)delete data[k];else data[k]=String(value);validate(slot,data);const stamp=uuid(),barriers=[...(old.barriers??[])];if(statusOf(slot,data)==='tombstone'){if(barriers.length>=32)throw Error('TERMINAL_QUEUE_LIMIT');barriers.push({data,stamp});}put(slot,{...old,data,dirty:true,stamp,barriers});if(states.get(slot)==='conflict')return;mark(slot,'pending');if(statusOf(slot,data)==='tombstone'||slots[slot].critical?.(data,k)){void flush(slot,true)}else schedule(slot)}
 function advance(old,s){if(old===s.token)return true;try{const [rev,base,pending]=JSON.parse(old);const [rr,rb]=JSON.parse(s.token);return !!pending&&!s.pending&&rr===rev+1&&rb===pending}catch{return false}}
 async function hydrate(slot,{importLegacy=false,acceptRemote=false}={}){
  if(acceptRemote&&states.get(slot)!=='conflict')return true;
  let local=read(slot),s=await client.hydrate(slot);
  if(['offline','unavailable','changed_retry'].includes(s.status)){mark(slot,s.status);return false}
  if(acceptRemote){if(local.dirty)storage.setItem(prefix+'archive:'+slot+':'+uuid(),packLocalEnvelope(local));s=await client.acceptRemote(slot,s.token);if(s.status!=='synced'){mark(slot,s.status);return false}}
  else if(s.status==='conflict'&&(!slots[slot].merge||!local.dirty)){mark(slot,'conflict');return false}
  if(!acceptRemote&&local.dirty&&slots[slot].merge&&(s.status==='conflict'||local.token!==s.token&&!advance(local.token,s)&&s.record)){
   try{
    if(s.status==='conflict'){s=await client.acceptRemote(slot,s.token);if(s.status!=='synced'||!s.record){mark(slot,'conflict');return false}}
    const data=validate(slot,slots[slot].merge(local.data,validate(slot,decode(slot,s.record.payload))));
    local={...local,data,token:s.token,stamp:uuid(),dirty:true};put(slot,local);mark(slot,'pending');return true;
   }catch(e){mark(slot,'conflict');return false}
  }
  if(!acceptRemote&&local.dirty){
   if(local.token!==s.token&&!advance(local.token,s)&&!(local.token===null&&!s.record&&!s.revision)){mark(slot,'conflict');return false}
   put(slot,{...local,token:s.token});mark(slot,'pending');return true;
  }
  let data=s.record?validate(slot,decode(slot,s.record.payload)):{};
  let dirty=!!s.pending;
  if(importLegacy&&!s.record&&!local.dirty&&Object.keys(local.data).length===0){if(slot==='adventure'&&localOnly.some(k=>storage.getItem(k)!==null))throw Error('LEGACY_SAVE_FAULT');const legacy={};for(const k of slots[slot].keys){const v=storage.getItem(k);if(v!==null)legacy[k]=v}if(Object.keys(legacy).length){data=validate(slot,legacy);dirty=true}}
  put(slot,{data,dirty,token:s.token,stamp:uuid()});mark(slot,dirty?'pending':'synced');return true;
 }
 async function flush(slot,critical=false){
  if(tasks.has(slot)){await tasks.get(slot);if(critical&&read(slot).dirty&&states.get(slot)==='pending'&&!tasks.has(slot))schedule(slot);return}
  const job=(async()=>{try{
   let local=read(slot);if(!local.dirty)return;
   if(states.get(slot)==='conflict')return;
   if(local.token===null){mark(slot,'unavailable');return}
   const barrier=local.barriers?.[0],target=barrier?.data??local.data,before=barrier?.stamp??local.stamp;
   let s;try{s=await client.stage(slot,{expectedToken:local.token,payload:encode(slot,target),status:statusOf(slot,target)})}catch(e){
    if(e.message!=='TERMINAL_PENDING')throw e;
    s=await client.flush(slot,{critical:true});const latest=read(slot);put(slot,{...latest,token:s.token});
    mark(slot,s.status);if(['synced','unchanged'].includes(s.status))schedule(slot);return;
   }
   let latest=read(slot);put(slot,{...latest,token:s.token});
   s=await client.flush(slot,{critical:critical||!!barrier});latest=read(slot);
   const confirmed=['synced','unchanged'].includes(s.status);
   const remaining=confirmed&&barrier? (latest.barriers??[]).filter(x=>x.stamp!==barrier.stamp):latest.barriers??[];
   const dirty=!confirmed||latest.stamp!==before||remaining.length>0;
   put(slot,{...latest,token:s.token,dirty,barriers:remaining});
   mark(slot,confirmed&&dirty?'pending':s.status);
   if(s.status==='deferred'||confirmed&&dirty)schedule(slot);
  }catch(e){mark(slot,e.message==='LOCAL_STALE'?'conflict':'local_error')}})();
  tasks.set(slot,job);try{await job}finally{if(tasks.get(slot)===job)tasks.delete(slot)}
 }
 async function prepare(options={}){let ok=true;for(let i=0;i<names.length;i+=3){await Promise.all(names.slice(i,i+3).map(async slot=>{try{if(!await hydrate(slot,options))ok=false}catch{mark(slot,'local_error');ok=false}}))}if(ok)for(const slot of names)if(read(slot).dirty)schedule(slot);return ok}
 return {uid,getItem:k=>keys.has(k)?read(keys.get(k)).data[k]??null:storage.getItem(localOnly.includes(k)?prefix+'local:'+k:k),setItem:(k,v)=>edit(k,String(v)),removeItem:k=>edit(k,null),prepare,flushAll:async(critical=false)=>{for(const slot of names)await flush(slot,critical);return Object.fromEntries(states)},isConfirmed:slot=>!read(slot).dirty&&['synced','unchanged'].includes(states.get(slot)),exportData:()=>Object.fromEntries(names.map(slot=>[slot,read(slot).data])),get states(){return Object.fromEntries(states)}};
}
export async function openAdvancedPreview({game,slots,anchor,localOnly=[],legacyAllowed=true}){
 if(new URLSearchParams(location.search).get('cloud-sync-preview')!=='1')return null;
 const root=document.createElement('div');root.style.cssText='display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;padding:6px';anchor.after(root);
 const status=document.createElement('span');status.setAttribute('role','status');root.append(status);status.textContent='クラウド同期：認証・保存確認中';
 let client;try{const sdk=await import('https://anmilited.github.io/nyan-portal/cloud-save-sdk.js');client=await sdk.openCloudSave({game})}catch{status.textContent='クラウド基盤未公開または接続できません。通常版の保存は変更していません。';throw Error('CLOUD_NOT_READY')}
 if(!client){status.textContent='クラウド同期には既存の共通IDが必要です。';throw Error('共通IDでログインしてください。')}
 let release;const lock=await new Promise((resolve,reject)=>navigator.locks.request('nyan-advanced-preview:'+game+':'+client.uid,{ifAvailable:true},async l=>{if(!l){resolve(false);return}resolve(true);await new Promise(r=>release=r)}).catch(reject));
 if(!lock){client.close();throw Error('同じIDで別タブが起動しています。')}
 const store=createAdvancedStore({game,uid:client.uid,client,slots,localOnly,storage:localStorage,onStatus:({states})=>{const v=Object.values(states);status.textContent=v.includes('conflict')?'クラウド同期：競合・端末データ保持中':v.some(x=>['offline','unavailable','local_error'].includes(x))?'クラウド同期：未確認・端末保存':v.some(x=>['pending','deferred','changed_retry'].includes(x))?'クラウド同期：送信待ち':'クラウド同期：確認済み'}});
 const btn=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;root.append(b);return b};
 let prepared=false;
 btn('移行前バックアップ',()=>downloadMigrationBackup({game,uid:client.uid,storage:localStorage,legacyKeys:[...Object.values(slots).flatMap(s=>s.keys),...localOnly],scopedKeys:[...Object.keys(slots).map(slot=>'nyan-advanced-v1:'+game+':'+client.uid+':'+slot),...localOnly.map(k=>'nyan-advanced-v1:'+game+':'+client.uid+':local:'+k)]}));
 btn('バックアップ復元',()=>chooseMigrationBackup({game,uid:client.uid,storage:localStorage,legacyKeys:[...Object.values(slots).flatMap(s=>s.keys),...localOnly],scopedKeys:[...Object.keys(slots).map(slot=>'nyan-advanced-v1:'+game+':'+client.uid+':'+slot),...localOnly.map(k=>'nyan-advanced-v1:'+game+':'+client.uid+':local:'+k)]}));
 btn('端末データを書き出す',()=>{const b=new Blob([JSON.stringify({game,version:1,slots:store.exportData()})],{type:'application/json'}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=game+'-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)});
 const sync=btn('今すぐ保存',()=>{if(prepared)void store.flushAll(true)});sync.disabled=true;
 let ok=false;
 try{const migrationKey='nyan-advanced-v1:'+game+':'+client.uid+':migration-confirmed';const shouldAsk=legacyAllowed&&!localStorage.getItem(migrationKey)&&Object.values(slots).some(s=>s.keys.some(k=>localStorage.getItem(k)!==null));const importLegacy=shouldAsk&&confirm('この端末の旧データが現在のID本人のものなら、空のクラウド保存枠に取り込みます。元データは残します。引き継ぎますか？');ok=await store.prepare({importLegacy});if(ok&&shouldAsk)localStorage.setItem(migrationKey,importLegacy?'import-staged':'skipped')}catch{}
 if(!ok){
  status.textContent='クラウド保存を確認できません。容量不足・競合・通信状態を確認してください。旧データは残しています。';
  btn('再確認',()=>location.reload());btn('競合を退避してクラウド採用',async()=>{if(confirm('端末の競合データを退避してクラウドを採用しますか？')){if(await store.prepare({acceptRemote:true}))location.reload()}});
  // Keep this gate and recovery controls alive; never launch on unresolved data.
  await new Promise(()=>{});
 }
 prepared=true;sync.disabled=false;
 window.addEventListener('online',()=>void store.flushAll());
 window.addEventListener('pagehide',()=>{void store.flushAll(true);release?.()});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 return store;
}
