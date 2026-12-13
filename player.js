import {firebaseConfig} from './portal-config.js';
import {getPortalSession} from './portal-sdk.js';
const $=id=>document.getElementById(id);
const show=(id,on)=>{$(id).hidden=!on;};
const message=(id,text)=>{$(id).textContent=text;};
const playerEmail=id=>'p'+id+'@players.nyan-portal.invalid';
// 身内用の簡易ログイン。ニックネーム完全一致でIDを照会できるため、本人確認ではない。
const playerPassword=id=>'NyanPortal!'+id;
const idFromUser=u=>/^p([0-9]{4})@players\.nyan-portal\.invalid$/.exec(u?.email||'')?.[1];
const randomId=()=>String(crypto.getRandomValues(new Uint16Array(1))[0]%10000).padStart(4,'0');
let auth,adminAuth,db,adminDb,api,busy=false,adminRows=[],lastAttempt=0,adminBusy=false;
const errText=e=>({
 'auth/invalid-credential':'IDまたはログイン情報を確認してね。',
 'auth/user-not-found':'そのIDは見つかりませんでした。',
 'auth/wrong-password':'ログイン情報が違います。',
 'auth/too-many-requests':'入力回数が多すぎます。時間をおいて試してください。',
 'auth/network-request-failed':'通信できません。接続を確認してください。',
 'auth/operation-not-allowed':'Firebaseの認証設定がまだ有効になっていません。',
 'auth/invalid-api-key':'Firebaseの設定を確認してください。',
 'auth/unauthorized-domain':'Firebaseの許可ドメインを確認してください。',
 'PERMISSION_DENIED':'データへのアクセスが許可されていません。管理者に連絡してください。',
 'permission-denied':'データへのアクセスが許可されていません。管理者に連絡してください。'
}[e?.code]||'処理できませんでした。通信や設定を確認して、もう一度試してください。');
function setBusy(on){busy=on;for(const id of ['np-register','np-recover','np-rename','np-logout','np-lookup','np-lookup-name'])$(id).disabled=on;}
function validName(v){return v.trim().length>0&&v.trim().length<=20;}
async function refreshPlayer(){
 const user=auth.currentUser,id=idFromUser(user);
 if(id){$('np-lookup-result').textContent='';$('np-lookup-name').value='';$('np-id-lookup').open=false;}
 show('np-guest',!id);show('np-profile',false);show('np-incomplete',false);
 if(!id){message('np-header','ゲスト');window.dispatchEvent(new Event('nyan-profile-changed'));return;}
 const snap=await api.get(api.ref(db,'players/'+user.uid));
 if(!snap.exists()){show('np-incomplete',true);message('np-header','登録途中');message('np-pending-id',id);window.dispatchEvent(new Event('nyan-profile-changed'));return;}
 const p=snap.val();message('np-nickname',typeof p.nickname==='string'&&p.nickname.trim()?p.nickname:'名前を確認できません');message('np-id',p.id);message('np-header',typeof p.nickname==='string'&&p.nickname.trim()?p.nickname+' さん':'名前を確認できません');$('np-newname').value=typeof p.nickname==='string'?p.nickname:'';show('np-profile',true);window.dispatchEvent(new Event('nyan-profile-changed'));
}
async function finishProfile(nick){
 const u=auth.currentUser,id=idFromUser(u);if(!id)throw Error('No player session');
 const r=api.ref(db,'players/'+u.uid);const old=await api.get(r);
 if(old.exists())await api.update(r,{nickname:nick});else await api.set(r,{id,nickname:nick,createdAt:api.serverTimestamp()});
 await refreshPlayer();
}
async function playerAction(fn){if(busy||!auth)return;setBusy(true);message('np-status','処理中…');try{await fn();message('np-status','');}catch(e){console.warn('Portal player action',e.code||e.message);try{await refreshPlayer();}catch{}message('np-status',errText(e));}finally{setBusy(false);}}
function throttle(){const now=Date.now();if(now-lastAttempt<2500){message('np-status','少し間隔をあけて試してください。');return false;}lastAttempt=now;return true;}
$('np-register-form').addEventListener('submit',e=>{e.preventDefault();const nick=$('np-name').value.trim();if(!validName(nick)||!throttle())return;playerAction(async()=>{if(idFromUser(auth.currentUser)){await refreshPlayer();return;}for(let i=0;i<8;i++){const id=randomId();try{await api.createUserWithEmailAndPassword(auth,playerEmail(id),playerPassword(id));await finishProfile(nick);return;}catch(e){if(e.code!=='auth/email-already-in-use')throw e;}}throw Error('No available ID');});});
$('np-recover-form').addEventListener('submit',e=>{e.preventDefault();const id=$('np-code').value.trim();if(!/^\d{4}$/.test(id)||!throttle())return;playerAction(async()=>{await api.signInWithEmailAndPassword(auth,playerEmail(id),playerPassword(id));await refreshPlayer();});});
async function lookupPlayerId(api,db,nick){
 const snap=await api.get(api.query(api.ref(db,'players'),api.orderByChild('nickname'),api.equalTo(nick),api.limitToFirst(2)));
 const rows=Object.values(snap.val()||{});
 if(rows.length===0)return {status:'missing'};
 if(rows.length!==1)return {status:'duplicate'};
 const p=rows[0];
 if(p?.nickname!==nick||typeof p.id!=='string'||!/^\d{4}$/.test(p.id))return {status:'invalid'};
 return {status:'found',id:p.id};
}
$('np-lookup-name').addEventListener('input',()=>{$('np-lookup-result').textContent='';});
$('np-lookup-form').addEventListener('submit',e=>{
 e.preventDefault();if(busy||!auth||idFromUser(auth.currentUser))return;
 const nick=$('np-lookup-name').value.trim();message('np-lookup-result','');if(!validName(nick)||!throttle())return;
 playerAction(async()=>{
  const result=await lookupPlayerId(api,db,nick);
  if(idFromUser(auth.currentUser)||$('np-lookup-name').value.trim()!==nick)return;
  if(result.status==='found'){$('np-code').value=result.id;message('np-lookup-result','あなたのID：'+result.id+'（引き継ぎ欄に入力しました。「引き継ぐ」を押してね。）');}
  else message('np-lookup-result',result.status==='missing'?'その名前のプレイヤーは見つかりません。登録した名前を確認してね。':result.status==='duplicate'?'同じ名前のプレイヤーが複数います。ギルマスに確認してね。':'IDを確認できません。ギルマスに連絡してね。');
 });
});
$('np-pending-form').addEventListener('submit',e=>{e.preventDefault();const nick=$('np-pending-name').value.trim();if(validName(nick))playerAction(()=>finishProfile(nick));});
$('np-rename-form').addEventListener('submit',e=>{e.preventDefault();const nick=$('np-newname').value.trim();if(validName(nick))playerAction(()=>finishProfile(nick));});
$('np-logout').addEventListener('click',()=>{if(confirm('ログアウトします。4桁IDを控えましたか？'))playerAction(async()=>{await api.signOut(auth);await refreshPlayer();});});
$('np-pending-logout').addEventListener('click',()=>playerAction(async()=>{await api.signOut(auth);await refreshPlayer();}));
async function copyId(id){try{await navigator.clipboard.writeText(id);message('np-status','IDをコピーしました。');}catch{message('np-status','ID：'+id+' を控えてください。');}}
$('np-copy').addEventListener('click',()=>copyId($('np-id').textContent));
function adminRender(){const q=$('np-search').value.trim().toLowerCase();const list=$('np-player-list');list.replaceChildren();for(const p of adminRows.filter(x=>x.id.includes(q)||x.nickname.toLowerCase().includes(q))){const row=document.createElement('div');row.className='np-row';const name=document.createElement('strong');name.textContent=p.nickname;const id=document.createElement('code');id.textContent=p.id;const b=document.createElement('button');b.type='button';b.textContent='コピー';b.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(p.id);message('np-admin-status','IDをコピーしました。');}catch{message('np-admin-status','ID：'+p.id);}});row.append(name,id,b);list.append(row);}if(!list.children.length)list.textContent='該当するプレイヤーはいません。';message('np-total',adminRows.length+' 人登録');}
async function adminRefresh(){show('np-admin-list',false);show('np-admin-login',true);adminRows=[];$('np-player-list').replaceChildren();const u=adminAuth.currentUser;if(!u)return;const role=await api.get(api.ref(adminDb,'admins/'+u.uid));if(role.val()!==true){await api.signOut(adminAuth);throw Object.assign(Error('Not an admin'),{code:'permission-denied'});}
 const snap=await api.get(api.ref(adminDb,'players'));adminRows=Object.values(snap.val()||{}).filter(p=>typeof p?.id==='string'&&typeof p?.nickname==='string').sort((a,b)=>a.nickname.localeCompare(b.nickname,'ja'));show('np-admin-login',false);show('np-admin-list',true);adminRender();}
async function adminAction(fn){if(!adminAuth||adminBusy)return;adminBusy=true;for(const id of ['np-admin-submit','np-admin-refresh','np-admin-logout'])$(id).disabled=true;message('np-admin-status','処理中…');try{await fn();message('np-admin-status','');}catch(e){show('np-admin-list',false);show('np-admin-login',true);adminRows=[];$('np-player-list').replaceChildren();message('np-admin-status',errText(e));}finally{adminBusy=false;for(const id of ['np-admin-submit','np-admin-refresh','np-admin-logout'])$(id).disabled=false;}}
$('np-admin-form').addEventListener('submit',e=>{e.preventDefault();adminAction(async()=>{await api.signInWithEmailAndPassword(adminAuth,$('np-admin-email').value.trim(),$('np-admin-password').value);$('np-admin-password').value='';await adminRefresh();});});
$('np-admin-logout').addEventListener('click',()=>adminAction(async()=>{await api.signOut(adminAuth);await adminRefresh();}));
$('np-admin-refresh').addEventListener('click',()=>adminAction(adminRefresh));
$('np-search').addEventListener('input',adminRender);
async function init(){
 if(!firebaseConfig?.apiKey||!firebaseConfig?.databaseURL||!firebaseConfig?.projectId){message('np-status','プレイヤー登録は準備中です。ゲームは今まで通り遊べます。');return;}
 try{const base='https://www.gstatic.com/firebasejs/12.11.0/';const [a,b,c]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-database.js')]);api={...b,...c};const session=await getPortalSession();auth=session.auth;db=session.db;const m=a.initializeApp(firebaseConfig,'nyan-portal-admin');adminAuth=b.initializeAuth(m,{persistence:[b.browserSessionPersistence,b.inMemoryPersistence]});adminDb=c.getDatabase(m);
 await Promise.all([auth.authStateReady(),adminAuth.authStateReady()]);show('np-ready',true);show('np-admin',true);message('np-status','');await refreshPlayer();try{await adminRefresh();}catch(e){message('np-admin-status',errText(e));}
 }catch(e){console.warn('Portal init',e.code||e.message);message('np-status',errText(e));}}
init();
