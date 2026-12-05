// NYAN CLOUD RESCUE Phase 1: pure read-only, redacted diagnostics.
import {CLOUD_SLOTS} from './cloud-save-core.mjs';
import {unpackLocalEnvelope} from './cloud-advanced-bridge.mjs';
const validOp=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(x);
export const validMeta=m=>m===null||!!m&&Number.isSafeInteger(m.revision)&&m.revision>0&&m.schemaVersion===1&&validOp(m.operationId)&&['active','tombstone'].includes(m.status);
const same=(a,b)=>a===null&&b===null||!!a&&!!b&&a.revision===b.revision&&a.operationId===b.operationId&&a.schemaVersion===b.schemaVersion&&a.status===b.status;
const size=s=>{let n=0;for(const c of s){const x=c.codePointAt(0);n+=x<128?1:x<2048?2:x<65536?3:4}return n};
export function keysFor(uid,game,slot){
 if(typeof uid!=='string'||!uid||!Object.hasOwn(CLOUD_SLOTS,game)||!Object.hasOwn(CLOUD_SLOTS[game],slot))throw Error('INVALID_SCOPE');
 return {storage:game==='cube'||game==='dungeon'?'nyan-advanced-v1:'+game+':'+uid+':'+slot:'nyan-cloud-profile-v1:'+game+':'+slot+':'+uid,journal:JSON.stringify([uid,game,slot])};
}
function tokenValid(t){if(t===null)return true;try{const v=JSON.parse(t);return Array.isArray(v)&&v.length===3&&Number.isSafeInteger(v[0])&&v[0]>=0&&(v[0]===0?v[1]===null:validOp(v[1]))&&(v[2]===null||validOp(v[2]))}catch{return false}}
export function describeSlot({game,slot,raw=null,journal=null,remote=undefined,localError=false,journalError=false,remoteError=null}){
 if(!Object.hasOwn(CLOUD_SLOTS,game)||!Object.hasOwn(CLOUD_SLOTS[game],slot))throw Error('INVALID_SCOPE');
 let envelope=null,localState=localError?'unavailable':raw===null?'absent':'present',journalState=journalError?'unavailable':journal===null?'absent':'present';
 if(raw!==null&&!localError){try{if(typeof raw!=='string'||raw.length>12000000)throw Error();envelope=unpackLocalEnvelope(raw);if(!envelope||typeof envelope.dirty!=='boolean'||!tokenValid(envelope.token)||!Object.hasOwn(envelope,game==='cube'||game==='dungeon'?'data':'value')||envelope.barriers!==undefined&&(!Array.isArray(envelope.barriers)||envelope.barriers.length>32))throw Error()}catch{localState='invalid';envelope=null}}
 if(journal!==null&&!journalError&&(!journal||typeof journal.loaded!=='boolean'||!validMeta(journal.base)||!validMeta(journal.pending)||[journal.base,journal.pending].some(r=>r&&typeof r.payload!=='string'))){journalState='invalid';journal=null}
 if(journalError)journal=null;
 let remoteState=remote===undefined?'not_checked':!validMeta(remote)?'invalid':remote===null?'absent':remote.status;
 if(remoteError)remoteState=['CLOUD_NETWORK','CLOUD_HTTP_401','CLOUD_HTTP_403','CLOUD_HTTP_429','CLOUD_HTTP_503','AUTH_CHANGED','INVALID_REMOTE_META'].includes(remoteError)?remoteError:'CLOUD_READ_ERROR';
 const pending=Boolean(envelope?.dirty||envelope?.barriers?.length||journal?.pending);
 const base=journal?.base??null,staged=journal?.pending??null;
 let status='local_only';
 if(['invalid','unavailable'].includes(localState)||['invalid','unavailable'].includes(journalState))status='inspect_local';
 else if(remoteError||remoteState==='invalid')status='remote_error';
 else if(remote===undefined)status=pending?'pending':'not_checked';
 else if(staged&&same(staged,remote))status='ack_pending';
 else if(pending)status=same(base,remote)?'pending':'possible_conflict';
 else if(!envelope&&!journal)status=remote===null?'empty':'remote_only';
 else if(!journal||!journal.loaded||!envelope)status='inspect_local';
 else if(same(base,remote)){
  const expected=JSON.stringify([base?.revision??0,base?.operationId??null,null]);
  status=envelope.token===expected?'metadata_match':'inspect_local';
 }else status='revision_difference';
 return {game,slot,status,localState,journalState,remoteState,pending,localBytes:typeof raw==='string'?size(raw):null,baseRevision:base?.revision??null,pendingRevision:staged?.revision??null,remoteRevision:remote!==undefined&&validMeta(remote)?remote?.revision??0:null,lastAttempt:typeof journal?.lastAttempt==='number'&&Number.isFinite(journal.lastAttempt)&&journal.lastAttempt>0&&journal.lastAttempt<=8640000000000000?new Date(journal.lastAttempt).toISOString():null};
}
