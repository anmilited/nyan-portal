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
