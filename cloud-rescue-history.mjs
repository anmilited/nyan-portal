// Confirmed cloud generations, local only. No restore or upload in Phase 2.
import {CLOUD_SLOTS} from './cloud-save-core.mjs';
export const HISTORY_LIMIT=3;
export const HISTORY_VERSION=1;
const MINUTE=60000;
const bytes=s=>{let n=0;for(const c of s){const x=c.codePointAt(0);n+=x<128?1:x<2048?2:x<65536?3:4}return n};
const checksum=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,'0')};
function cap(game,slot){if(!Object.hasOwn(CLOUD_SLOTS,game)||!Object.hasOwn(CLOUD_SLOTS[game],slot))throw Error('HISTORY_SCOPE');return CLOUD_SLOTS[game][slot]}
export function historyKey(uid,game,slot){cap(game,slot);if(typeof uid!=='string'||!uid)throw Error('HISTORY_OWNER');return JSON.stringify([uid,game,slot])+':history:v1'}
export function historyErrorKey(uid,game,slot){return 'nyan-cloud-history-error-v1:'+historyKey(uid,game,slot)}
function shape(r,limit){return !!r&&Number.isSafeInteger(r.revision)&&r.revision>0&&r.schemaVersion===1&&typeof r.operationId==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(r.operationId)&&['active','tombstone'].includes(r.status)&&typeof r.payload==='string'&&r.payload.length>0&&r.payload.length<=Math.min(limit,r.status==='tombstone'?4096:limit)}
function make(r,limit,at){if(!shape(r,limit))throw Error('HISTORY_RECORD');const n=bytes(r.payload);if(n>Math.min(limit,r.status==='tombstone'?4096:limit))throw Error('HISTORY_LIMIT');JSON.parse(r.payload);return {revision:r.revision,operationId:r.operationId,schemaVersion:1,status:r.status,payload:r.payload,bytes:n,checksum:checksum(r.payload),capturedAt:at}}
function validateHistory(old,limit){
 if(old==null)return [];
 if(old.version!==1||!Array.isArray(old.entries)||old.entries.length>HISTORY_LIMIT)throw Error('HISTORY_CORRUPT');
 let prev=Infinity;for(const e of old.entries){if(!shape(e,limit)||e.revision>=prev||!Number.isSafeInteger(e.capturedAt)||e.capturedAt<0||!Number.isSafeInteger(e.bytes)||e.bytes<=0||e.bytes>Math.min(limit,e.status==='tombstone'?4096:limit)||!(/^[0-9a-f]{8}$/).test(e.checksum))throw Error('HISTORY_CORRUPT');prev=e.revision}
 return old.entries;
}
export function mergeHistory(old,{game,slot,records,at}){
 const limit=cap(game,slot),entries=validateHistory(old,limit);
 if(!Number.isSafeInteger(at)||at<0||!Array.isArray(records)||records.length>2)throw Error('HISTORY_INPUT');
 let all=entries.slice(),changed=false;
 for(const r of records){if(r==null)continue;if(!shape(r,limit))throw Error('HISTORY_RECORD');
  const prior=all.find(e=>e.revision===r.revision);
  if(prior){if(prior.operationId!==r.operationId||prior.status!==r.status||prior.payload!==r.payload||prior.checksum!==checksum(prior.payload))throw Error('HISTORY_REVISION_CONFLICT');continue}
  all.push(make(r,limit,at));changed=true;
 }
 if(!changed)return old??{version:1,entries:[]};
 all.sort((a,b)=>b.revision-a.revision);
 // Three rolling generations: newest, recent older 10-minute checkpoint, older hourly checkpoint.
 // Fill unused positions with newest remaining versions; no timers or extra cloud reads.
 const kept=all.length?[all[0]]:[];
 const newest=all[0];if(newest){const ten=all.find(e=>Math.floor(e.capturedAt/(10*MINUTE))<Math.floor(newest.capturedAt/(10*MINUTE)));if(ten)kept.push(ten);
 const hour=all.find(e=>!kept.includes(e)&&Math.floor(e.capturedAt/(60*MINUTE))<Math.floor(newest.capturedAt/(60*MINUTE)));if(hour)kept.push(hour);
 for(const e of all){if(kept.length>=HISTORY_LIMIT)break;if(!kept.includes(e))kept.push(e)}}
 return {version:1,entries:kept.sort((a,b)=>b.revision-a.revision)};
}
export function listHistory(old,game,slot){
 const entries=validateHistory(old,cap(game,slot));
 return entries.map(e=>({revision:e.revision,status:e.status,capturedAt:e.capturedAt,bytes:e.bytes}));
}
export function exportHistory(old,{uid,game,slot}){
 historyKey(uid,game,slot);const entries=validateHistory(old,cap(game,slot));
 for(const e of entries){if(bytes(e.payload)!==e.bytes||checksum(e.payload)!==e.checksum)throw Error('HISTORY_CHECKSUM');JSON.parse(e.payload)}
 return {format:'nyan-cloud-generations-v1',version:1,uid,game,slot,entries};
}
