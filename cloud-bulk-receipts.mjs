// Per-device receipts bind an accepted legacy snapshot to a specific portal UID and slot.
// Hashes are small; the full original saves stay in localStorage.
const key=uid=>'nyan-bulk-receipts-v1:'+uid;
export async function snapshotHash(row,digest=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))){
 const input=JSON.stringify([row.game,row.slot,Object.entries(row.raw).sort(([a],[b])=>a.localeCompare(b))]);
 return Array.from(await digest(new TextEncoder().encode(input)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function readReceipts(storage,uid){
 try{const x=JSON.parse(storage.getItem(key(uid))??'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{}}catch{return {}}
}
export async function assessLegacy({storage,uid,rows,digest}){
 const receipts=readReceipts(storage,uid),pending=[],complete=[];
 for(const row of rows){
  const hash=await snapshotHash(row,digest),id=row.game+'/'+row.slot,r=receipts[id];
  if(!row.error&&r?.hash===hash&&['imported','already','kept'].includes(r.status))complete.push({...row,hash});
  else pending.push({...row,hash});
 }
 return {pending,complete};
}
export async function recordReceipt({storage,uid,row,status,digest}){
 if(!uid||row.error||!['imported','already','kept'].includes(status))return false;
 const hash=await snapshotHash(row,digest);
 // Do not certify a legacy snapshot changed by a different open tab during migration.
 if(Object.entries(row.raw).some(([k,v])=>storage.getItem(k)!==v))return false;
 const receipts=readReceipts(storage,uid);receipts[row.game+'/'+row.slot]={hash,status,at:Date.now()};
 storage.setItem(key(uid),JSON.stringify(receipts));return true;
}
