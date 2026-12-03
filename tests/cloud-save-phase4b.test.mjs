import test from 'node:test';
import assert from 'node:assert/strict';
import {packLocalEnvelope,unpackLocalEnvelope} from '../cloud-advanced-bridge.mjs';
import {restoreMigrationBackup,buildMigrationBackup} from '../cloud-migration-backup.mjs';
import {createCloudSaveCore,CLOUD_SLOTS} from '../cloud-save-core.mjs';
import {createProfileSlot} from '../cloud-profile-bridge.mjs';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
test('lossless local envelope compression with Unicode and corruption protection',()=>{
 const data={data:{a:'猫😀\uffff'.repeat(20000)},dirty:true},raw=JSON.stringify(data),packed=packLocalEnvelope(data);
 assert.ok(packed.length<raw.length);assert.deepEqual(unpackLocalEnvelope(packed),data);
 assert.throws(()=>unpackLocalEnvelope(packed.slice(0,-1)));
 assert.deepEqual(unpackLocalEnvelope(JSON.stringify({small:1})),{small:1});
});
test('same-UID raw backup restore is non-overwriting and idempotent',()=>{
 const original=memory();original.setItem('old','raw data');original.setItem('secret','not exported');
 const backup=buildMigrationBackup({game:'cube',uid:'u',storage:original,legacyKeys:['old'],scopedKeys:[]});
 assert.equal(backup.legacy.old,'raw data');assert.equal(backup.legacy.secret,undefined);
 const storage=memory(),args={backup,game:'cube',uid:'u',storage,legacyKeys:['old'],scopedKeys:[]};
 assert.equal(restoreMigrationBackup(args),1);assert.equal(restoreMigrationBackup(args),0);
 assert.throws(()=>restoreMigrationBackup({...args,uid:'other'}),/BACKUP_OWNER_OR_FORMAT/);
 assert.throws(()=>restoreMigrationBackup({...args,backup:{...backup,legacy:{old:'different'}}}),/BACKUP_DESTINATION_OCCUPIED/);
 assert.throws(()=>restoreMigrationBackup({...args,backup:{...backup,legacy:{secret:'x'}}}),/BACKUP_KEY_OR_LIMIT/);
});
test('backup quota failure rolls back only newly restored keys',()=>{
 const storage=memory(),put=storage.setItem;storage.setItem=(k,v)=>{if(k==='b')throw Error('QuotaExceeded');put(k,v)};
 put('keep','original');
 assert.throws(()=>restoreMigrationBackup({backup:{format:'nyan-cloud-migration-backup',version:1,game:'cube',uid:'u',legacy:{a:'1',b:'2'},scoped:{}},game:'cube',uid:'u',storage,legacyKeys:['a','b'],scopedKeys:[]}),/QuotaExceeded/);
 assert.equal(storage.getItem('a'),null);assert.equal(storage.getItem('keep'),'original');
});
test('terminal waits for associated result confirmation',async()=>{
 const remote=new Map(),j=new Map(),history=[];let seq=0,allowed=false;
 const client=createCloudSaveCore({uid:'u',game:'hunt',slots:CLOUD_SLOTS.hunt,journal:{get:async k=>structuredClone(j.get(k)),put:async(k,v)=>j.set(k,structuredClone(v))},
 transport:{meta:async s=>{const v=remote.get(s);if(!v)return null;const {payload,...m}=v;return m},body:async s=>structuredClone(remote.get(s)),write:async(s,v)=>{remote.set(s,structuredClone(v));history.push(v.status)}},lock:async(k,fn)=>fn(),assertOwner:()=>{},uuid:()=>`test-op-${++seq}`,clock:()=>100000});
 const p=createProfileSlot({game:'hunt',slot:'run',storage:memory(),load:async()=>({openCloudSave:async()=>({...client,uid:'u',close(){}})}),normalize:v=>v,defaults:()=>null,legacy:()=>null,beforeStage:async({value})=>value!==null||allowed,uuid:()=>`local-${++seq}`,clock:()=>100000});
 try{p.bind('u');await p.sync({force:true});p.set('u',{run:1});await p.sync({force:true,critical:true});p.set('u',null);await p.sync({force:true,critical:true});assert.deepEqual(history,['active']);assert.equal(p.isDirty('u'),true);allowed=true;await p.sync({force:true,critical:true});assert.deepEqual(history,['active','tombstone']);assert.equal(p.isDirty('u'),false)}finally{p.bind(null)}
});
