import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalog} from '../ranking-catalog.js';
import {CLOUD_SLOTS} from '../cloud-save-core.mjs';
import {describeSlot,keysFor,validMeta} from '../cloud-rescue-core.mjs';
import {packLocalEnvelope} from '../cloud-advanced-bridge.mjs';
const meta=(revision=1,operationId='private-op-123')=>({revision,operationId,schemaVersion:1,status:'active'});
const base={...meta(),payload:'{"secret":"NEVER_SHARE"}'};
const next={...meta(2,'private-op-456'),payload:'{"secret":"NEVER_SHARE"}'};
const token=JSON.stringify([1,base.operationId,null]);
const raw=JSON.stringify({value:{secret:'NEVER_SHARE'},dirty:false,token,stamp:'private-stamp'});
const journal={loaded:true,base,pending:null,lastAttempt:1700000000000};
const d=(overrides={})=>describeSlot({game:'pazu',slot:'run',raw,journal,...overrides});
test('ranking catalog and rule match four new metrics; other 51 preserved',()=>{
 const rules=JSON.parse(readFileSync(new URL('../database.rules.json',import.meta.url),'utf8')).rules.rankingEvents.$game.$metric.$uid.$event['.validate'];
 assert.equal(Object.values(catalog).reduce((n,g)=>n+Object.keys(g.metrics).length,0),55);
 assert.equal(Object.keys(catalog.hunt.metrics).length,17);
 for(const [m,type,lo,hi] of [['demon_score','max',1000,6400],['demon_time','min',1,86400],['demon_moves','min',90,225],['demon_clears','sum',1,1]]){
  assert.deepEqual([catalog.hunt.metrics[m].type,catalog.hunt.metrics[m].min,catalog.hunt.metrics[m].max,catalog.hunt.metrics[m].group],[type,lo,hi,'魔王モード']);
  assert.ok(rules.includes("($game === 'hunt' && $metric === '"+m+"' && newData.child('value').val() >= "+lo+" && newData.child('value').val() <= "+hi+")"));
 }
});
test('only 29 current-UID allowlisted keys',()=>{assert.equal(Object.values(CLOUD_SLOTS).reduce((n,s)=>n+Object.keys(s).length,0),29);assert.equal(keysFor('private-uid','pazu','run').storage,'nyan-cloud-profile-v1:pazu:run:private-uid');assert.equal(keysFor('private-uid','cube','maou').storage,'nyan-advanced-v1:cube:private-uid:maou');assert.throws(()=>keysFor('private-uid','rhythm','run'));assert.throws(()=>keysFor('private-uid','cube','unknown'))});
test('metadata match is not inferred without remote read',()=>{assert.equal(d().status,'not_checked');assert.equal(d({remote:meta()}).status,'metadata_match');assert.equal(d({remote:meta(2,'private-op-789')}).status,'revision_difference')});
test('pending, conflict and lost acknowledgement are distinct',()=>{const j={...journal,pending:next};const r=JSON.stringify({value:{},dirty:true,token,stamp:'secret'});assert.equal(d({raw:r,journal:j,remote:meta()}).status,'pending');assert.equal(d({raw:r,journal:j,remote:meta(2,'private-op-789')}).status,'possible_conflict');assert.equal(d({raw:r,journal:j,remote:meta(2,'private-op-456')}).status,'ack_pending')});
test('invalid/missing/unavailable local and remote are not healthy',()=>{assert.equal(d({raw:'bad'}).status,'inspect_local');assert.equal(d({journalError:true}).status,'inspect_local');assert.equal(d({remoteError:'arbitrary SECRET error'}).remoteState,'CLOUD_READ_ERROR');assert.equal(d({remote:{revision:9}}).status,'remote_error');assert.equal(d({raw:null,journal:null,remote:meta()}).status,'remote_only');assert.equal(d({raw:null,journal:null,remote:null}).status,'empty');assert.equal(d({raw:null,journal:null}).status,'not_checked');assert.equal(validMeta(undefined),false)});
test('compressed advanced envelope and report redaction',()=>{const r=packLocalEnvelope({data:{secret:'NEVER_SHARE'.repeat(5000)},dirty:false,token});const result=describeSlot({game:'cube',slot:'maou',raw:r,journal,remote:meta()});assert.equal(result.status,'metadata_match');assert.ok(result.localBytes>0);const s=JSON.stringify(result);for(const secret of ['NEVER_SHARE','private-op','private-stamp','payload','operationId','token','private-uid'])assert.ok(!s.includes(secret));assert.equal(result.lastAttempt,'2023-11-14T22:13:20.000Z')});
