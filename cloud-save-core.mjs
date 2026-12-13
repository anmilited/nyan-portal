// NYAN CLOUD SYNC Phase 2: isolated durable journal / revision CAS core.
export const CLOUD_SLOTS=Object.freeze(Object.fromEntries(Object.entries({"jara":{"settings":16384},"pazu":{"settings":16384,"records":131072,"run":262144},"cross":{"settings":16384,"records":524288,"normal":262144,"color":262144,"demon":262144},"hunt":{"settings":16384,"records":262144,"run":262144},"cube":{"settings":16384,"records":131072,"tutorial":262144,"maou":1048576,"practice-1":262144,"practice-2":262144,"practice-3":262144,"practice-4":262144,"practice-5":262144,"practice-6":262144,"practice-7":262144,"practice-8":262144,"practice-9":262144,"practice-10":262144},"dungeon":{"settings":16384,"records":524288,"adventure":4000000}}).map(([k,v])=>[k,Object.freeze(v)])));
export function createCloudSaveCore({uid,game,slots,journal,transport,lock,assertOwner,uuid,clock=Date.now,onConfirmed=null}){
 const allowed=Object.freeze({...slots}),origins=new WeakMap();
 const fail=code=>{throw Object.assign(Error(code),{safety:['JOURNAL_STALE','LOCAL_STALE','LOCK_LOST','GUARD_REJECTED','REMOTE_REJECTED'].includes(code)})},blank=()=>({loaded:false,base:null,pending:null,lastAttempt:0});
 const key=slot=>JSON.stringify([uid,game,slot]);
 const token=r=>JSON.stringify([r.base?.revision??0,r.base?.operationId??null,r.pending?.operationId??null]);
 const same=(a,b)=>a==null&&b==null||!!a&&!!b&&a.revision===b.revision&&a.operationId===b.operationId&&a.schemaVersion===b.schemaVersion&&a.status===b.status;
 const equal=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
 const validMeta=m=>m===null||!!m&&Number.isSafeInteger(m.revision)&&m.revision>0&&m.schemaVersion===1&&typeof m.operationId==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(m.operationId)&&['active','tombstone'].includes(m.status);
 const size=s=>{let n=0;for(const c of s){const x=c.codePointAt(0);n+=x<128?1:x<2048?2:x<65536?3:4}return n};
 const validPayload=(slot,payload,status)=>{if(typeof payload!=='string'||!payload.length||size(payload)>allowed[slot])fail('PAYLOAD_LIMIT');if(!['active','tombstone'].includes(status))fail('INVALID_STATUS');if(status==='tombstone'&&size(payload)>4096)fail('TOMBSTONE_LIMIT');try{JSON.parse(payload)}catch{fail('INVALID_JSON')}};
 const state=(r,status,remote=null)=>({status,token:token(r),record:r.pending??r.base,remote,revision:r.base?.revision??0,pending:!!r.pending});
 // The guard remains active inside the native lock and every asynchronous boundary.
 function exclusive(slot,guard,fn,validateRecord=null){if(!Object.hasOwn(allowed,slot))fail('INVALID_SLOT');assertOwner();return lock(key(slot),async assertHeld=>{
  let active=true;const assert=()=>{try{assertOwner();if(!active)fail('LOCK_LOST');assertHeld?.();const result=guard?.();if(result===false||result&&typeof result.then==='function')fail('GUARD_REJECTED')}catch(e){if(e&&typeof e==='object')e.safety=true;throw e}};
  const io={guard:assert};
  const read=async()=>{assert();const original=await journal.get(key(slot));assert();const r=structuredClone(original??blank());origins.set(r,original??null);return r};
  const save=async(before,next)=>{assert();const expected=origins.has(before)?origins.get(before):before;
   if(journal.compareAndSwap){if(!await journal.compareAndSwap(key(slot),expected,next,assert))fail('JOURNAL_STALE')}
   else{const actual=await journal.get(key(slot));assert();if(!equal(actual,expected))fail('JOURNAL_STALE');await journal.put(key(slot),next)}
   assert();const actual=await journal.get(key(slot));assert();if(!equal(actual,next))fail('JOURNAL_STALE');origins.set(next,structuredClone(next));return next;
  };
  const remember=async(previous,current)=>{if(onConfirmed&&current){try{assert();await onConfirmed(slot,structuredClone([previous,current]),clock(),io)}catch(e){if(e.safety)throw e}assert()}};
  const meta=async()=>{assert();const m=await transport.meta(slot,io);assert();if(!validMeta(m))fail('INVALID_REMOTE_META');return m};
  const body=async()=>{assert();const b=await transport.body(slot,io);assert();return b};
  const strict=game==='cube'&&slot==='maou';
  async function checkRecord(record){if(validateRecord){const ok=await validateRecord(record);assert();if(ok!==true)fail('REMOTE_REJECTED')}}
  async function refresh(r,m){
   if(r.pending&&same(m,r.pending)){
    if(strict){const b=await body();if(!same(m,b))return state(r,'changed_retry',m);validPayload(slot,b.payload,b.status);if(b.payload!==r.pending.payload)return state(r,'conflict',m)}
    await checkRecord(r.pending);const next={...r,loaded:true,base:r.pending,pending:null};await save(r,next);await remember(r.base,next.base);return state(next,'synced');
   }
   if(r.pending)return state(r,same(m,r.base)?'pending':'conflict',m);
   if(r.loaded&&same(m,r.base)){await checkRecord(r.base);await remember(null,r.base);return state(r,'synced')}
   if(!m&&r.base)return state(r,'conflict',m);
   let value=null;if(m){value=await body();if(!same(m,value))return state(r,'changed_retry',m);validPayload(slot,value.payload,value.status)}
   await checkRecord(value);const next={...r,loaded:true,base:value};await save(r,next);await remember(r.base,next.base);return state(next,'synced');
  }
  try{assert();return await fn({assert,read,save,remember,meta,body,refresh,checkRecord,io,strict})}finally{active=false}
 })}
 return {
  // v2 is advertised only with an atomic, guarded native journal CAS.
  safetyVersion:typeof journal.compareAndSwap==='function'?2:1,
  inspect:(slot,{guard}={})=>exclusive(slot,guard,async c=>{const r=await c.read();let m,value=null;try{m=await c.meta();if(m){value=await c.body();if(!same(m,value))return {...state(r,'changed_retry'),record:null,base:r.base,pendingRecord:r.pending};validPayload(slot,value.payload,value.status)}}catch(e){if(e.safety)throw e;c.assert();return {...state(r,'unavailable'),record:null,base:r.base,pendingRecord:r.pending}}return {...state(r,r.pending?'pending':'checked'),record:value,base:r.base,pendingRecord:r.pending}}),
  hydrate:(slot,{guard,validateRecord}={})=>exclusive(slot,guard,async c=>{const r=await c.read();let m;try{m=await c.meta()}catch(e){if(e.safety)throw e;c.assert();return state(r,r.loaded?'offline':'unavailable')}return c.refresh(r,m)},validateRecord),
  stage:(slot,{expectedToken,payload,status='active',guard})=>exclusive(slot,guard,async c=>{validPayload(slot,payload,status);let r=await c.read();if(!r.loaded)fail('HYDRATE_REQUIRED');if(token(r)!==expectedToken)fail('LOCAL_STALE');const old=r.pending??r.base;if(old?.payload===payload&&old.status===status)return state(r,r.pending?'pending':'unchanged');
   if(r.pending&&(r.attempted===r.pending.operationId||r.pending.status==='tombstone')){const m=await c.meta();if(same(m,r.pending)){const confirmed=await c.refresh(r,m);if(confirmed.status!=='synced')fail('LOCAL_STALE');r=await c.read()}else if(!same(m,r.base))fail('LOCAL_STALE');else if(r.pending.status==='tombstone')fail('TERMINAL_PENDING')}
   const pending={revision:(r.base?.revision??0)+1,schemaVersion:1,operationId:uuid(),status,payload};if(!validMeta(pending))fail('INVALID_OPERATION');const next={...r,pending,attempted:null};await c.save(r,next);return state(next,'pending');
  }),
  flush:(slot,{critical=false,guard,validateRecord}={})=>exclusive(slot,guard,async c=>{let r=await c.read();if(!r.pending)return state(r,r.loaded?'unchanged':'unavailable');if(!critical&&r.lastAttempt&&clock()-r.lastAttempt<30000)return state(r,'deferred');let m;try{m=await c.meta()}catch(e){if(e.safety)throw e;c.assert();return state(r,'offline')}if(same(m,r.pending))return c.refresh(r,m);if(!same(m,r.base))return state(r,'conflict',m);
   const attempted={...r,lastAttempt:clock(),attempted:r.pending.operationId};await c.save(r,attempted);r=attempted;
   try{c.assert();await transport.write(slot,r.pending,c.io);c.assert()}catch(e){if(e.safety)throw e;c.assert();try{m=await c.meta();if(same(m,r.pending))return c.refresh(r,m);if(!same(m,r.base))return state(r,'conflict',m)}catch(e){if(e.safety)throw e;c.assert()}return state(r,'pending')}
   if(c.strict){try{m=await c.meta();if(!same(m,r.pending))return state(r,same(m,r.base)?'pending':'conflict',m);return c.refresh(r,m)}catch(e){if(e.safety)throw e;c.assert();return state(r,'pending')}}
   const next={...r,base:r.pending,pending:null};await c.save(r,next);await c.remember(r.base,next.base);return state(next,'synced');
  },validateRecord),
  acceptRemote:(slot,expectedToken,{guard,validateRecord}={})=>exclusive(slot,guard,async c=>{const r=await c.read();if(token(r)!==expectedToken)fail('LOCAL_STALE');const m=await c.meta();if(!m&&r.base)fail('REMOTE_MISSING');if(r.pending&&same(m,r.pending))return c.refresh(r,m);
   if(r.pending||r.base){c.assert();const archive=key(slot)+':archive:'+uuid();await journal.put(archive,r);c.assert()}
   const value=m?await c.body():null;if(m&&!same(m,value))return state(r,'changed_retry',m);if(value)validPayload(slot,value.payload,value.status);await c.checkRecord(value);const next={...r,loaded:true,base:value,pending:null};await c.save(r,next);await c.remember(r.base,next.base);return state(next,'synced');
  },validateRecord)
 };
}
