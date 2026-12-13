import {firebaseConfig} from './portal-config.js';
import {catalog} from './ranking-catalog.js';
let promise,sessionSnapshot;
export function getPortalSession(){
 if(!promise)promise=(async()=>{
  const base='https://www.gstatic.com/firebasejs/12.11.0/';
  const [a,b,c]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);
  const name='nyan-portal-player';
  const existing=a.getApps().find(x=>x.name===name);
  const app=existing||a.initializeApp(firebaseConfig,name);
  const auth=existing?b.getAuth(app):b.initializeAuth(app,{persistence:[b.indexedDBLocalPersistence,b.browserLocalPersistence,b.inMemoryPersistence]});
  const db=c.getDatabase(app);await auth.authStateReady();
  return sessionSnapshot={auth,db,api:{...b,...c},firebaseConfig};
 })().catch(e=>{promise=undefined;throw e;});
 return promise;
}
export async function getPortalPlayer(){
 const {auth,db,api}=await getPortalSession();
 const user=auth.currentUser;
 if(!/^p[0-9]{4}@players\.nyan-portal\.invalid$/.test(user?.email||''))return null;
 const snap=await api.get(api.ref(db,'players/'+user.uid));
 if(!snap.exists()||auth.currentUser?.uid!==user.uid)return null;
 return {uid:user.uid,nickname:snap.val().nickname};
}
// Synchronous final-write check after asynchronous generation/validation.
export function assertPortalOwner(uid){
 if(!sessionSnapshot||(sessionSnapshot.auth.currentUser?.uid??null)!==uid)throw Error('AUTH_CHANGED');
}
export function newResultId(){return crypto.randomUUID();}
export async function submitResult({game,metric,value,resultId,playerUid}){
 const m=Object.hasOwn(catalog,game)?catalog[game].metrics:null;
 const spec=m&&Object.hasOwn(m,metric)?m[metric]:null;
 if(!spec||!Number.isSafeInteger(value)||value<(spec.min??(spec.type==='sum'?1:0))||value>spec.max||(spec.ranges&&!spec.ranges.some(([lo,hi])=>value>=lo&&value<=hi)))throw new Error('INVALID_METRIC_OR_VALUE');
 if(typeof resultId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(resultId))throw new Error('INVALID_RESULT_ID');
 const {auth,db,api}=await getPortalSession();
 const p=await getPortalPlayer();
 if(!p||p.uid!==playerUid||auth.currentUser?.uid!==p.uid)return {status:'guest_or_changed'};
 const r=api.ref(db,'rankingEvents/'+game+'/'+metric+'/'+p.uid+'/'+resultId);
 const old=await api.get(r);
 if(old.exists()){if(old.val().value!==value)throw new Error('RESULT_ID_CONFLICT');return {status:'duplicate'};}
 try{await api.set(r,{value,nickname:p.nickname,at:api.serverTimestamp()});return {status:'saved'};}
 catch(e){const again=await api.get(r).catch(()=>null);if(again?.exists()&&again.val().value===value)return {status:'duplicate'};throw e;}
}
