// Run ONLY against a local demo emulator; never against production.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {ref,get,set,update,remove} from 'firebase/database';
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
 console.log('PASS total',checks);
}finally{await env.cleanup()}
