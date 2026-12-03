import test from 'node:test';
import assert from 'node:assert/strict';
import {scanLegacy} from '../cloud-bulk-legacy.mjs';
import {migrateAll} from '../cloud-bulk-core.mjs';
const uid='uid-a';
const memory=o=>{const m=new Map(Object.entries(o));return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
const fixture=()=>memory({'donjara-muted':'1','nyanpazu-v1-best-endless':'5000','nyancross-config':'{"n":10,"level":1,"auto":true}','nyan-hunt-v02:uid-a':'{"clears":3,"medals":["gold"],"best":5100}','nyan-hunt-v02:uid-b':'{"clears":100}','nyan-cube-v01-unlocked':'3','nyan-dungeon-audio-v1':'{"bgm":35,"se":55,"bgmMute":false,"seMute":false,"mute":false}','nyan-cube-debug-maou-v01':'secret'});
test('six legacy formats and ownership allowlist',()=>{
 const rows=scanLegacy(fixture(),uid);assert.equal(rows.length,6);assert.equal(new Set(rows.map(x=>x.game)).size,6);assert.ok(rows.every(x=>!x.error));
 assert.ok(!JSON.stringify(rows).includes('uid-b'));assert.ok(!JSON.stringify(rows).includes('secret'));
 assert.equal(JSON.parse(rows.find(r=>r.game==='hunt').payload).park.clears,3);assert.equal(JSON.parse(rows.find(r=>r.game==='cube').payload)['nyan-cube-v01-unlocked'],'3');assert.equal(JSON.parse(rows.find(r=>r.game==='pazu').payload).endless,5000);
});
test('bulk migration imports only empty slots, repeat safe, protects existing data',async()=>{
 const storage=fixture(),rows=scanLegacy(storage,uid),db=new Map();let writes=0;
 const openClient=async({game})=>({uid,hydrate:async slot=>{const r=db.get(game+slot);return {status:'synced',record:r??null,revision:r?1:0,token:'t',pending:false}},stage:async(slot,v)=>{db.set(game+slot,{payload:v.payload,status:v.status});return {status:'pending'}},flush:async()=>{writes++;return {status:'synced'}},close(){}});
 const run=()=>migrateAll({uid,rows,storage,openClient});let r=await run();assert.ok(r.every(x=>x.status==='imported'));assert.equal(writes,6);r=await run();assert.ok(r.every(x=>x.status==='already'));assert.equal(writes,6);
 db.set('pazurecords',{payload:'{"endless":9999,"timed":0}',status:'active'});r=await run();assert.equal(r.find(x=>x.game==='pazu').status,'kept');
 storage.setItem(rows[0].scoped,'{"dirty":true}');r=await run();assert.equal(r[0].reason,'BETA_PENDING');
 storage.setItem('nyancross-config','{"n":15}');r=await run();assert.equal(r.find(x=>x.game==='cross').reason,'LOCAL_CHANGED');assert.equal(writes,6);assert.equal(storage.getItem('nyanpazu-v1-best-endless'),'5000');
});
