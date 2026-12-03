// One click, only confirmed legacy slots that are not yet populated in cloud.
// Original localStorage and pending beta data remain untouched.
export async function migrateAll({uid,rows,storage,openClient,assertOwner=()=>{},unpack=JSON.parse,onRow=()=>{}}){
 const out=[];
 const report=(r,status,reason='')=>{const item={game:r.game,slot:r.slot,status,reason};out.push(item);onRow(item)};
 const games=[...new Set(rows.map(r=>r.game))];
 for(const game of games){
  let client=null;const list=rows.filter(r=>r.game===game);
  try{
   await assertOwner();client=await openClient({game});if(client?.uid!==uid)throw Error('OWNER_CHANGED');
   for(const r of list){
    if(r.error){report(r,'blocked',r.error);continue}
    try{
     await assertOwner();
     if(Object.entries(r.raw).some(([k,v])=>storage.getItem(k)!==v)){report(r,'blocked','LOCAL_CHANGED');continue}
     const scoped=storage.getItem(r.scoped);
     if(scoped!==null){const local=unpack(scoped);if(!local||typeof local.dirty!=='boolean')throw Error('LOCAL_SAVE_CORRUPT');if(local.dirty||local.barriers?.length){report(r,'blocked','BETA_PENDING');continue}}
     const s=await client.hydrate(r.slot);
     if(!['synced','pending'].includes(s.status)){report(r,'blocked',s.status);continue}
     if(s.record){
      if(s.record.payload!==r.payload||s.record.status!==r.status){report(r,s.pending?'blocked':'kept',s.pending?'BETA_PENDING':'CLOUD_EXISTS');continue}
      if(!s.pending){report(r,'already');continue}
      // A retry of this exact import may safely finish its already staged payload.
      await assertOwner();const done=await client.flush(r.slot,{critical:true});report(r,done.status==='synced'?'imported':'blocked',done.status);continue;
     }
     // Never use a legacy save to revive a non-empty remote revision.
     if(s.revision!==0||s.pending){report(r,'blocked','CLOUD_REVISION');continue}
     if(storage.getItem(r.scoped)!==scoped||Object.entries(r.raw).some(([k,v])=>storage.getItem(k)!==v)){report(r,'blocked','LOCAL_CHANGED');continue}
     await assertOwner();
     const staged=await client.stage(r.slot,{expectedToken:s.token,payload:r.payload,status:r.status});
     if(staged.status!=='pending'){report(r,'blocked',staged.status);continue}
     const done=await client.flush(r.slot,{critical:true});
     report(r,done.status==='synced'?'imported':'blocked',done.status);
    }catch(e){report(r,'blocked',e.message||'ERROR')}
   }
  }catch(e){for(const r of list)if(!out.some(x=>x.game===r.game&&x.slot===r.slot))report(r,'blocked',e.message||'ERROR')}
  finally{client?.close?.()}
 }
 return out;
}
