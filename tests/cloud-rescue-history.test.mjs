import test from 'node:test';
import assert from 'node:assert/strict';
import {CLOUD_SLOTS,createCloudSaveCore} from '../cloud-save-core.mjs';
import {mergeHistory,listHistory,exportHistory,historyKey,HISTORY_LIMIT} from '../cloud-rescue-history.mjs';
const r=(revision,status='active',payload=JSON.stringify({step:revision}))=>({revision,operationId:'test-op-'+revision,schemaVersion:1,status,payload});
const add=(old,records,at=100000)=>mergeHistory(old,{game:'cube',slot:'maou',records,at});
test('bounded history keeps recent time bands and deduplicates acknowledged revisions',()=>{
 let history=null;
 for(let i=1;i<=125;i++)history=add(history,[r(i)],i*30000);
 assert.equal(history.entries.length,HISTORY_LIMIT);
 assert.equal(history.entries[0].revision,125);
 assert.ok(history.entries.some(x=>x.capturedAt<3600000));
 assert.ok(history.entries.some(x=>x.capturedAt<120*30000));
 assert.equal(add(history,[r(125)],4000000),history);
 assert.throws(()=>add(history,[r(125,'active','{"bad":true}')]),/HISTORY_REVISION_CONFLICT/);
});
test('validations, terminal records, owner scope, export integrity and summary privacy',()=>{
 const history=add(null,[r(1),r(2,'tombstone','null')]);
 assert.equal(history.entries[0].status,'tombstone');
 const summary=listHistory(history,'cube','maou');assert.equal(summary.length,2);assert.ok(!JSON.stringify(summary).includes('payload'));assert.ok(!JSON.stringify(summary).includes('operationId'));
 assert.equal(exportHistory(history,{uid:'uid-a',game:'cube',slot:'maou'}).entries[1].payload,'{"step":1}');
 assert.notEqual(historyKey('uid-a','cube','maou'),historyKey('uid-b','cube','maou'));
 assert.throws(()=>historyKey('uid-a','rhythm','run'));assert.throws(()=>historyKey('uid-a','cube','unknown'));
 assert.throws(()=>add(history,[r(3,'active','not json')]));
 assert.throws(()=>add(history,[r(3,'tombstone',JSON.stringify('x'.repeat(4097)))]));
 assert.throws(()=>mergeHistory(null,{game:'jara',slot:'settings',records:[r(1,'active',JSON.stringify('猫'.repeat(6000)))],at:10}),/HISTORY_LIMIT/);
 const broken=structuredClone(history);broken.entries[0].payload='true';assert.throws(()=>exportHistory(broken,{uid:'uid-a',game:'cube',slot:'maou'}),/HISTORY_CHECKSUM/);
 assert.throws(()=>add({version:99,entries:[]},[r(1)]),/HISTORY_CORRUPT/);
});
function fixture(){
 const journal=new Map(),remote=new Map(),hist=new Map();let op=0,now=100000,mode='',writes=0,reads=0,fail=false,owner=true;
 const device=()=>createCloudSaveCore({uid:'uid-a',game:'cross',slots:CLOUD_SLOTS.cross,journal:{get:async k=>structuredClone(journal.get(k)),put:async(k,v)=>journal.set(k,structuredClone(v))},transport:{meta:async s=>{if(mode==='offline')throw Error('offline');const v=remote.get(s);if(!v)return null;const {payload,...meta}=v;return meta},body:async s=>{reads++;return structuredClone(remote.get(s))},write:async(s,v)=>{writes++;if(mode==='before')throw Error('before');remote.set(s,structuredClone(v));if(mode==='after')throw Error('after')}},lock:async(k,f)=>f(),assertOwner:()=>{if(!owner)throw Error('AUTH_CHANGED')},uuid:()=>`test-op-${++op}`,clock:()=>now,onConfirmed:async(slot,records,at)=>{if(fail)throw Error('quota');const k=historyKey('uid-a','cross',slot);hist.set(k,mergeHistory(hist.get(k),{game:'cross',slot,records,at}))}});
 return {device,hist,remote,mode:x=>mode=x,fail:x=>fail=x,advance:()=>now+=600000,get writes(){return writes},get reads(){return reads},logout:()=>owner=false};
}
test('confirmed saves only, lost ack, no extra transport requests and failed history cannot block sync',async()=>{
 const f=fixture(),a=f.device(),key=historyKey('uid-a','cross','normal');let x=await a.hydrate('normal');assert.equal(f.hist.has(key),false);
 x=await a.stage('normal',{expectedToken:x.token,payload:'{"step":1}'});assert.equal(f.hist.has(key),false);
 x=await a.flush('normal',{critical:true});assert.equal(x.status,'synced');assert.equal(f.hist.get(key).entries.length,1);
 const nr=f.reads,nw=f.writes;await a.hydrate('normal');assert.equal(f.reads,nr);assert.equal(f.writes,nw);assert.equal(f.hist.get(key).entries.length,1);
 x=await a.stage('normal',{expectedToken:x.token,payload:'{"step":2}'});f.mode('before');x=await a.flush('normal',{critical:true});assert.equal(x.status,'pending');assert.equal(f.hist.get(key).entries.length,1);
 f.mode('after');f.advance();x=await a.flush('normal',{critical:true});assert.equal(x.status,'synced');assert.equal(f.hist.get(key).entries[0].revision,2);
 f.mode('');f.fail(true);x=await a.stage('normal',{expectedToken:x.token,payload:'null',status:'tombstone'});x=await a.flush('normal',{critical:true});assert.equal(x.status,'synced');assert.equal(x.record.status,'tombstone');assert.equal(f.hist.get(key).entries[0].revision,2);
 f.fail(false);x=await a.hydrate('normal');assert.equal(x.status,'synced');assert.equal(f.hist.get(key).entries[0].status,'tombstone');assert.equal(f.hist.get(key).entries.length,3);
 f.logout();await assert.rejects(async()=>a.hydrate('normal'),/AUTH_CHANGED/);
});
test('remote adoption captures old and new confirmed base but not pending conflict',async()=>{
 const f=fixture(),a=f.device(),key=historyKey('uid-a','cross','normal');let x=await a.hydrate('normal');
 x=await a.stage('normal',{expectedToken:x.token,payload:'{"step":1}'});x=await a.flush('normal',{critical:true});
 x=await a.stage('normal',{expectedToken:x.token,payload:'{"UNCONFIRMED":true}'});
 f.remote.set('normal',{...r(2,'active','{"remote":true}'),operationId:'remote-op-2'});
 x=await a.hydrate('normal');assert.equal(x.status,'conflict');
 x=await a.acceptRemote('normal',x.token);assert.equal(x.status,'synced');
 const h=f.hist.get(key);assert.equal(h.entries.length,2);assert.equal(h.entries[0].payload,'{"remote":true}');assert.ok(!JSON.stringify(h).includes('UNCONFIRMED'));
});
