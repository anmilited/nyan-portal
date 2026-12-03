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
