// NYAN CLOUD SYNC Phase 2: isolated durable journal / revision CAS core.
export const CLOUD_SLOTS=Object.freeze(Object.fromEntries(Object.entries({"jara":{"settings":16384},"pazu":{"settings":16384,"records":131072,"run":262144},"cross":{"settings":16384,"records":524288,"normal":262144,"color":262144,"demon":262144},"hunt":{"settings":16384,"records":262144,"run":262144},"cube":{"settings":16384,"records":131072,"tutorial":262144,"maou":1048576,"practice-1":262144,"practice-2":262144,"practice-3":262144,"practice-4":262144,"practice-5":262144,"practice-6":262144,"practice-7":262144,"practice-8":262144,"practice-9":262144,"practice-10":262144},"dungeon":{"settings":16384,"records":524288,"adventure":4000000}}).map(([k,v])=>[k,Object.freeze(v)])));
export function createCloudSaveCore({uid,game,slots,journal,transport,lock,assertOwner,uuid,clock=Date.now,onConfirmed=null}){
 const allowed=Object.freeze({...slots});
 const fail=code=>{throw Error(code)};
 const check=slot=>{if(!Object.hasOwn(allowed,slot))fail('INVALID_SLOT');assertOwner()};
 const blank=()=>({loaded:false,base:null,pending:null,lastAttempt:0});
 const key=slot=>JSON.stringify([uid,game,slot]);
 const token=r=>JSON.stringify([r.base?.revision??0,r.base?.operationId??null,r.pending?.operationId??null]);
 const same=(a,b)=>a==null&&b==null||!!a&&!!b&&a.revision===b.revision&&a.operationId===b.operationId&&a.schemaVersion===b.schemaVersion&&a.status===b.status;
 const validMeta=m=>m===null||!!m&&Number.isSafeInteger(m.revision)&&m.revision>0&&m.schemaVersion===1&&typeof m.operationId==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(m.operationId)&&['active','tombstone'].includes(m.status);
 const size=s=>{let n=0;for(const c of s){const x=c.codePointAt(0);n+=x<128?1:x<2048?2:x<65536?3:4}return n};
 const validPayload=(slot,payload,status)=>{if(typeof payload!=='string'||!payload.length||size(payload)>allowed[slot])fail('PAYLOAD_LIMIT');if(!['active','tombstone'].includes(status))fail('INVALID_STATUS');if(status==='tombstone'&&size(payload)>4096)fail('TOMBSTONE_LIMIT');try{JSON.parse(payload)}catch{fail('INVALID_JSON')}};
 const state=(r,status,remote=null)=>({status,token:token(r),record:r.pending??r.base,remote,revision:r.base?.revision??0,pending:!!r.pending});
 const read=async slot=>{const r=await journal.get(key(slot));assertOwner();return r??blank()};
 const save=async(slot,r)=>{assertOwner();await journal.put(key(slot),r);assertOwner()};
 // Best-effort local history is independent of the authoritative journal and transport.
 const remember=async(slot,previous,current)=>{if(onConfirmed&&current){try{await onConfirmed(slot,[previous,current],clock())}catch{}assertOwner()}};
 const exclusive=(slot,fn)=>{check(slot);return lock(key(slot),async()=>{check(slot);return fn()})};
 async function remoteMeta(slot){const m=await transport.meta(slot);assertOwner();if(!validMeta(m))fail('INVALID_REMOTE_META');return m}
 async function refresh(slot,r,m){
  if(r.pending&&same(m,r.pending)){const previous=r.base;r={...r,loaded:true,base:r.pending,pending:null};await save(slot,r);await remember(slot,previous,r.base);return state(r,'synced')}
  if(r.pending)return state(r,same(m,r.base)?'pending':'conflict',m);
  if(r.loaded&&same(m,r.base)){await remember(slot,null,r.base);return state(r,'synced')}
  if(!m&&r.base)return state(r,'conflict',m);
  let body=null;
  if(m){body=await transport.body(slot);assertOwner();if(!same(m,body))return state(r,'changed_retry',m);validPayload(slot,body.payload,body.status)}
  const previous=r.base;r={...r,loaded:true,base:body};await save(slot,r);await remember(slot,previous,r.base);return state(r,'synced');
 }
 return {
  // MCP 1.5: comparison must precede hydrate, which can mutate the journal.
  // A pending payload is never represented as confirmed remote data here.
  inspect:slot=>exclusive(slot,async()=>{const r=await read(slot);let m,body=null;
   try{m=await remoteMeta(slot);if(m){body=await transport.body(slot);assertOwner();if(!same(m,body))return {...state(r,'changed_retry'),record:null,base:r.base,pendingRecord:r.pending};validPayload(slot,body.payload,body.status)}}catch(e){assertOwner();return {...state(r,'unavailable'),record:null,base:r.base,pendingRecord:r.pending}}
   return {...state(r,r.pending?'pending':'checked'),record:body,base:r.base,pendingRecord:r.pending};
  }),
  hydrate:slot=>exclusive(slot,async()=>{const r=await read(slot);let m;try{m=await remoteMeta(slot)}catch(e){assertOwner();return state(r,r.loaded?'offline':'unavailable')}return refresh(slot,r,m)}),
  stage:(slot,{expectedToken,payload,status='active'})=>exclusive(slot,async()=>{validPayload(slot,payload,status);let r=await read(slot);if(!r.loaded)fail('HYDRATE_REQUIRED');if(token(r)!==expectedToken)fail('LOCAL_STALE');const old=r.pending??r.base;if(old?.payload===payload&&old.status===status)return state(r,r.pending?'pending':'unchanged');// Resolve an attempted operation before replacing it; the server may have
  // committed a write whose acknowledgement was lost.
  if(r.pending&&(r.attempted===r.pending.operationId||r.pending.status==='tombstone')){
   const m=await remoteMeta(slot);
   if(same(m,r.pending)){await refresh(slot,r,m);r=await read(slot)}
   else if(!same(m,r.base))fail('LOCAL_STALE');
   else if(r.pending.status==='tombstone')fail('TERMINAL_PENDING');
  }
  const pending={revision:(r.base?.revision??0)+1,schemaVersion:1,operationId:uuid(),status,payload};if(!validMeta(pending))fail('INVALID_OPERATION');const next={...r,pending,attempted:null};await save(slot,next);return state(next,'pending')}),
  flush:(slot,{critical=false}={})=>exclusive(slot,async()=>{let r=await read(slot);if(!r.pending)return state(r,r.loaded?'unchanged':'unavailable');if(!critical&&r.lastAttempt&&clock()-r.lastAttempt<30000)return state(r,'deferred');let m;try{m=await remoteMeta(slot)}catch(e){assertOwner();return state(r,'offline')}if(same(m,r.pending))return refresh(slot,r,m);if(!same(m,r.base))return state(r,'conflict',m);r={...r,lastAttempt:clock(),attempted:r.pending.operationId};await save(slot,r);
   try{await transport.write(slot,r.pending);assertOwner()}catch(e){assertOwner();try{m=await remoteMeta(slot);if(same(m,r.pending))return refresh(slot,r,m);if(!same(m,r.base))return state(r,'conflict',m)}catch{assertOwner()}return state(r,'pending')}
   const next={...r,base:r.pending,pending:null};await save(slot,next);await remember(slot,r.base,next.base);return state(next,'synced');
  }),
  acceptRemote:(slot,expectedToken)=>exclusive(slot,async()=>{const r=await read(slot);if(token(r)!==expectedToken)fail('LOCAL_STALE');const m=await remoteMeta(slot);if(!m&&r.base)fail('REMOTE_MISSING');if(r.pending&&same(m,r.pending))return refresh(slot,r,m);if(r.pending||r.base)await journal.put(key(slot)+':archive:'+uuid(),r);assertOwner();const body=m?await transport.body(slot):null;assertOwner();if(m&&!same(m,body))return state(r,'changed_retry',m);if(body)validPayload(slot,body.payload,body.status);const next={...r,loaded:true,base:body,pending:null};await save(slot,next);await remember(slot,r.base,next.base);return state(next,'synced')})
 }
}
