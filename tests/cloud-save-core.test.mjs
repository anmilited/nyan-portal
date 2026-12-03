import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CLOUD_SLOTS,createCloudSaveCore} from '../cloud-save-core.mjs';

function fixture(){
 const remote=new Map();let op=0,now=100000,reads=0,writes=0,mode='',owner=true;
 const device=()=>{
  const local=new Map();
  return createCloudSaveCore({uid:'uid-a',game:'cross',slots:CLOUD_SLOTS.cross,
   journal:{get:async k=>structuredClone(local.get(k)),put:async(k,v)=>local.set(k,structuredClone(v))},
   transport:{
    meta:async s=>{if(mode==='offline')throw Error('offline');const v=remote.get(s);if(!v)return null;const {payload,...m}=v;return m},
    body:async s=>{reads++;return structuredClone(remote.get(s))},
    write:async(s,v)=>{writes++;if(v.revision!==(remote.get(s)?.revision??0)+1)throw Error('CAS');if(mode==='before')throw Error('before');remote.set(s,structuredClone(v));if(mode==='after')throw Error('after')}
   },lock:async(k,fn)=>fn(),assertOwner:()=>{if(!owner)throw Error('AUTH_CHANGED')},uuid:()=>`test-op-${++op}`,clock:()=>now});
 };
 return {device,remote,get reads(){return reads},get writes(){return writes},mode:m=>mode=m,advance:ms=>now+=ms,logout:()=>owner=false};
}
test('local journal, device handoff, conflict and explicit remote choice',async()=>{
 const f=fixture(),a=f.device(),b=f.device();let x=await a.hydrate('normal'),y=await b.hydrate('normal');
 assert.equal(x.status,'synced');assert.equal(x.record,null);
 x=await a.stage('normal',{expectedToken:x.token,payload:'{"step":1}'});assert.equal(f.writes,0);
 x=await a.flush('normal');assert.equal(x.revision,1);
 y=await b.stage('normal',{expectedToken:y.token,payload:'{"step":2}'});y=await b.flush('normal',{critical:true});
 assert.equal(y.status,'conflict');assert.equal(f.writes,1);
 y=await b.acceptRemote('normal',y.token);assert.equal(y.record.payload,'{"step":1}');
 const n=f.reads;await b.hydrate('normal');assert.equal(f.reads,n);
});
test('lost ack, tombstone and stale resurrection refusal',async()=>{
 const f=fixture(),a=f.device(),b=f.device();let x=await a.hydrate('normal'),y=await b.hydrate('normal');
 x=await a.stage('normal',{expectedToken:x.token,payload:'{"dead":true}',status:'tombstone'});
 f.mode('after');x=await a.flush('normal',{critical:true});assert.equal(x.status,'synced');assert.equal(x.revision,1);
 y=await b.stage('normal',{expectedToken:y.token,payload:'{}'});y=await b.flush('normal',{critical:true});assert.equal(y.status,'conflict');assert.equal(f.remote.get('normal').status,'tombstone');
});
test('offline, dedupe, throttle, failed write and stale tokens',async()=>{
 const f=fixture(),a=f.device();let x=await a.hydrate('normal');
 x=await a.stage('normal',{expectedToken:x.token,payload:'{}'});x=await a.flush('normal');
 assert.equal((await a.stage('normal',{expectedToken:x.token,payload:'{}'})).status,'unchanged');
 x=await a.stage('normal',{expectedToken:x.token,payload:'{"next":1}'});
 assert.equal((await a.flush('normal')).status,'deferred');
 f.advance(30000);f.mode('before');assert.equal((await a.flush('normal')).status,'pending');
 f.mode('offline');assert.equal((await a.hydrate('normal')).status,'offline');
 f.mode('');await assert.rejects(a.stage('normal',{expectedToken:'bad',payload:'{}'}),/LOCAL_STALE/);
 await assert.rejects(a.stage('normal',{expectedToken:x.token,payload:'x'}),/INVALID_JSON/);
 await assert.rejects(a.stage('settings',{expectedToken:x.token,payload:JSON.stringify('猫'.repeat(6000))}),/PAYLOAD_LIMIT/);
 f.logout();await assert.rejects(async()=>a.hydrate('normal'),/AUTH_CHANGED/);
});
test('rules and SDK enumerate identical slots; no parent read grant',()=>{
 const rules=JSON.parse(readFileSync(new URL('../database.rules.json',import.meta.url),'utf8')).rules;
 const games=rules.cloudSaves.v1.$uid;
 assert.deepEqual(Object.keys(games).sort(),Object.keys(CLOUD_SLOTS).sort());
 assert.equal(rules.cloudSaves['.read'],undefined);
 assert.equal(games['.read'],undefined);
 for(const [g,slots] of Object.entries(CLOUD_SLOTS)){
  assert.deepEqual(Object.keys(games[g]).sort(),Object.keys(slots).sort());
  for(const slot of Object.keys(slots)){
   const r=games[g][slot];assert.equal(r['.read'],undefined);assert.match(r['.write'],/auth.uid === \$uid/);
   assert.match(r['.write'],/revision.*\+ 1/);assert.equal(r.$other['.validate'],false);
   assert.ok(r.meta['.read']&&r.body['.read']);
  }
 }
});
