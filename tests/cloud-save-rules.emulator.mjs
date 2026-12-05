// Run ONLY against a local demo emulator; never against production.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {ref,get,set,update,remove,query,orderByChild,equalTo,limitToFirst,startAt,endAt} from 'firebase/database';
const projectId='demo-nyan-cloud-sync';
const rules=readFileSync(new URL('../database.rules.json',import.meta.url),'utf8');
const env=await initializeTestEnvironment({projectId,database:{host:'127.0.0.1',port:9000,rules}});
const email=id=>'p'+id+'@players.nyan-portal.invalid';
const db=(uid,id)=>env.authenticatedContext(uid,{email:email(id)}).database();
const path='cloudSaves/v1/uid-a/jara/settings';
const record=(revision=1,op='test-op-001',status='active',payload='{"muted":true}')=>{
 const meta={revision,operationId:op,schemaVersion:1,status};return {meta,body:{...meta,payload}};
};
let checks=0;const yes=async(p,label)=>{await assertSucceeds(p);console.log('PASS',label);checks++},no=async(p,label)=>{await assertFails(p);console.log('PASS',label);checks++};
try{
 await env.clearDatabase();
 await env.withSecurityRulesDisabled(async ctx=>{const d=ctx.database();await set(ref(d,'players/uid-a'),{id:'1234',nickname:'A',createdAt:Date.now()});await set(ref(d,'players/uid-b'),{id:'5678',nickname:'B',createdAt:Date.now()})});
 const a=db('uid-a','1234'),b=db('uid-b','5678'),wrong=db('uid-a','5678'),unregistered=db('uid-c','1111'),guest=env.unauthenticatedContext().database();
 const lookup=(d,n)=>query(ref(d,'players'),orderByChild('nickname'),equalTo(n),limitToFirst(2));
 const found=await assertSucceeds(get(lookup(guest,'A')));assert.equal(found.val()['uid-a'].id,'1234');assert.equal(Object.keys(found.val()).length,1);checks++;
 const absent=await assertSucceeds(get(lookup(guest,'missing')));assert.equal(absent.exists(),false);checks++;
 await no(get(ref(guest,'players')),'guest full player list denied');
 await no(get(ref(a,'players')),'player full list denied');
 await no(get(ref(guest,'players/uid-a')),'direct guest profile denied');
 await no(get(query(ref(guest,'players'),orderByChild('nickname'),limitToFirst(2))),'unbounded name query denied');
 await no(get(query(ref(guest,'players'),orderByChild('nickname'),startAt('A'),endAt('Z'),limitToFirst(2))),'range query denied');
 await no(get(query(ref(guest,'players'),orderByChild('nickname'),equalTo('A'))),'no limit denied');
 await no(get(query(ref(guest,'players'),orderByChild('id'),equalTo('1234'),limitToFirst(2))),'ID query denied');
 await no(set(ref(guest,'players/uid-a/nickname'),'changed'),'guest profile write denied');
 await yes(get(ref(a,'players/uid-a')),'owner profile read');
 await env.withSecurityRulesDisabled(async ctx=>{await set(ref(ctx.database(),'players/uid-d'),{id:'0007',nickname:'A',createdAt:Date.now()});await set(ref(ctx.database(),'admins/admin'),true)});
 const dup=await assertSucceeds(get(lookup(guest,'A')));assert.equal(Object.keys(dup.val()).length,2);assert.equal(dup.val()['uid-d'].id,'0007');checks++;
 await yes(get(ref(env.authenticatedContext('admin').database(),'players')),'admin list preserved');
 await yes(set(ref(a,path),record()),'owner initial revision');
 await yes(get(ref(a,path+'/meta')),'owner metadata');
 await yes(get(ref(a,path+'/body')),'owner body');
 await no(get(ref(a,path)),'no broad slot read');
 await no(get(ref(a,'cloudSaves/v1/uid-a')),'no broad player read');
 await no(get(ref(b,path+'/body')),'other UID denied');
 await no(set(ref(b,path),record(2,'test-op-002')),'other UID cannot write');
 await no(get(ref(wrong,path+'/body')),'wrong email claim');
 await no(get(ref(guest,path+'/meta')),'guest denied');
 await no(set(ref(unregistered,'cloudSaves/v1/uid-c/jara/settings'),record()),'unregistered owner denied');
 await no(set(ref(a,path),record(1,'test-op-002')),'stale revision denied');
 await no(set(ref(a,path),record(3,'test-op-003')),'revision skip denied');
 await no(update(ref(a,path+'/meta'),{revision:2,operationId:'test-op-002'}),'partial revision update denied');
 await no(set(ref(a,path),{...record(2,'test-op-002'),unknown:true}),'unknown field denied');
 await no(set(ref(a,'cloudSaves/v1/uid-a/rhythm/settings'),record()),'excluded game denied');
 await no(set(ref(a,'cloudSaves/v1/uid-a/jara/unknown'),record()),'unknown slot denied');
 await no(set(ref(a,path),record(2,'test-op-002','active',JSON.stringify('x'.repeat(16385)))),'size limit');
 await no(set(ref(a,path),record(2,'test-op-002','tombstone',JSON.stringify('x'.repeat(4097)))),'tombstone size limit');
 await no(remove(ref(a,path)),'delete denied');
 await yes(set(ref(a,path),record(2,'test-op-002','tombstone','null')),'terminal revision allowed');
 const final=await get(ref(a,path+'/meta'));assert.equal(final.val().status,'tombstone');checks++;
 // Hunt demon ranking: the existing event ownership, immutability and integer rules must still apply.
 const rank=(metric,id='test-rank-001',uid='uid-a')=>ref(a,'rankingEvents/hunt/'+metric+'/'+uid+'/'+id);
 const score=(value,nickname='A')=>({value,nickname,at:Date.now()});
 for(const [metric,min,max] of [['demon_score',1000,6400],['demon_time',1,86400],['demon_moves',90,225],['demon_clears',1,1]]){
  await yes(set(rank(metric),score(min)),metric+' min');
  await yes(set(rank(metric,'test-rank-002'),score(max)),metric+' max');
  await no(set(rank(metric,'test-rank-003'),score(min-1)),metric+' below min');
  await no(set(rank(metric,'test-rank-004'),score(max+1)),metric+' above max');
  await no(set(rank(metric),score(max)),metric+' overwrite denied');
 }
 await no(set(rank('demon_score','test-rank-005'),score(1000.5)),'fraction denied');
 await no(set(rank('demon_score','test-rank-006','uid-b'),score(1000)),'other owner denied');
 await no(set(rank('demon_score','test-rank-007'),score(1000,'B')),'wrong nickname denied');
 await no(set(rank('demon_unknown'),score(1)),'unknown metric denied');
 await yes(set(rank('clears'),score(1)),'normal clears preserved');
 await yes(set(rank('town_moves'),score(225)),'normal moves preserved');
 console.log('PASS total',checks);
}finally{await env.cleanup()}
