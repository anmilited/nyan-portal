// No save writes, no hydration, no background polling. Metadata only on explicit request.
import {getPortalSession,getPortalPlayer} from './portal-sdk.js';
import {CLOUD_SLOTS} from './cloud-save-core.mjs';
import {keysFor,describeSlot,validMeta} from './cloud-rescue-core.mjs';
import {historyKey,historyErrorKey,listHistory,exportHistory} from './cloud-rescue-history.mjs';
const $=id=>document.getElementById(id);
const names={jara:'にゃんじゃら！',pazu:'にゃんぱず！',cross:'にゃんクロス',hunt:'にゃんハント！',cube:'にゃんキューブ！',dungeon:'にゃんジョン！！'};
const labels={inspect_local:'端末状態要確認',remote_error:'通信・権限要確認',pending:'未確定保存あり',possible_conflict:'競合の可能性',ack_pending:'送信済み候補・確定待ち',not_checked:'クラウド未照会',empty:'保存なし',remote_only:'クラウドのみ確認',metadata_match:'メタ情報一致',revision_difference:'リビジョン差異',local_only:'端末のみ確認'};
let report=[],owner=null,busy=false,historySummary=new Map();
function openReadJournal(){return new Promise((resolve,reject)=>{
 if(!globalThis.indexedDB){reject(Error('JOURNAL_UNAVAILABLE'));return}
 let done=false,created=false;const req=indexedDB.open('nyan-cloud-save-v1');
 const finish=(err,db)=>{if(done){db?.close();return}done=true;clearTimeout(timer);err?reject(err):resolve(db)};
 const timer=setTimeout(()=>finish(Error('JOURNAL_TIMEOUT')),5000);
 req.onupgradeneeded=()=>{created=true;req.transaction.abort()};
 req.onerror=()=>created?finish(null,null):finish(Error('JOURNAL_UNAVAILABLE'));
 req.onblocked=()=>finish(Error('JOURNAL_BLOCKED'));
 req.onsuccess=()=>finish(null,req.result);
})}
function readJournal(db,key){if(!db)return Promise.resolve(null);return new Promise((resolve,reject)=>{try{const tx=db.transaction('journal','readonly'),req=tx.objectStore('journal').get(key);tx.oncomplete=()=>resolve(req.result??null);tx.onerror=tx.onabort=()=>reject(Error('JOURNAL_READ_ERROR'))}catch(e){reject(e)}})}
async function readMeta(session,user,uid,game,slot){
 const assertOwner=()=>{if(session.auth.currentUser!==user||user.uid!==uid)throw Error('AUTH_CHANGED')};
 assertOwner();const token=await user.getIdToken();assertOwner();
 const base=new URL(session.firebaseConfig.databaseURL);if(base.protocol!=='https:')throw Error('CLOUD_READ_ERROR');
 const url=new URL(base.origin+'/'+['cloudSaves','v1',uid,game,slot,'meta'].map(encodeURIComponent).join('/')+'.json');url.searchParams.set('auth',token);
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),10000);
 try{const r=await fetch(url,{method:'GET',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal});assertOwner();if(!r.ok)throw Error('CLOUD_HTTP_'+r.status);const meta=await r.json();assertOwner();if(!validMeta(meta))throw Error('INVALID_REMOTE_META');return meta}catch(e){assertOwner();throw Error(/^(CLOUD_HTTP_\d{3}|INVALID_REMOTE_META)$/.test(e.message)?e.message:'CLOUD_NETWORK')}finally{clearTimeout(timer)}
}
function clear(){report=[];owner=null;historySummary.clear();$('rows').replaceChildren();$('report').value='';$('copy').disabled=true;showHistory()}
function showHistory(){
 const selected=$('slot').value,info=historySummary.get(selected);$('history-rows').replaceChildren();$('history-export').disabled=busy||!owner||!info?.entries.length;
 $('history-status').textContent=!info?'端末の保存状態を確認すると履歴を表示できます。':info.state==='error'?'バックアップの確認・保存に問題があります。現在のセーブは変更しません。':info.entries.length?info.entries.length+'世代の確認済みクラウド保存を保持中':'履歴はまだありません。次回の正常同期から記録します。';
 for(const e of info?.entries??[]){const tr=document.createElement('tr');for(const value of [e.revision,e.status==='tombstone'?'終了・破棄記録':'進行・記録',new Date(e.capturedAt).toLocaleString('ja-JP'),(e.bytes/1024).toFixed(1)+' KiB']){const td=document.createElement('td');td.textContent=String(value);tr.append(td)}$('history-rows').append(tr)}
}
function render(rows){$('rows').replaceChildren();for(const r of rows){const tr=document.createElement('tr');for(const v of [names[r.game]+' / '+r.slot,labels[r.status]||r.status,r.localBytes===null?'—':Math.round(r.localBytes/1024)+' KiB',r.baseRevision??'—',r.pendingRevision??'—',r.remoteRevision??'—',r.remoteState,r.lastAttempt??'—',r.backupState==='error'?'要確認':r.backupCount+'世代']){const td=document.createElement('td');td.textContent=String(v);tr.append(td)}$('rows').append(tr)}
 showHistory();$('report').value=JSON.stringify({format:'nyan-cloud-rescue-diagnostic-v1',capturedAt:new Date().toISOString(),scope:'metadata and envelope structure only; no save contents, account identifiers or tokens',slots:rows},null,2);$('copy').disabled=false;
}
async function scan(remoteCheck=false){if(busy)return;busy=true;clear();$('local').disabled=$('cloud').disabled=true;$('status').textContent='診断中…';let db=null,dbError=false;try{
 const session=await getPortalSession(),user=session.auth.currentUser,p=await getPortalPlayer();if(!p||!user||p.uid!==user.uid||session.auth.currentUser!==user)throw Error('AUTH_REQUIRED');
 owner=user;try{db=await openReadJournal()}catch{dbError=true}
 const [selectedGame,selectedSlot]=$('slot').value.split('/');let rows=[];
 for(const [game,slots] of Object.entries(CLOUD_SLOTS)){for(const slot of Object.keys(slots)){
 if(session.auth.currentUser!==user)throw Error('AUTH_CHANGED');
 const keys=keysFor(p.uid,game,slot);let raw=null,journal=null,localError=false,journalError=dbError,remote,remoteError=null;
 try{raw=localStorage.getItem(keys.storage)}catch{localError=true}
 try{journal=await readJournal(db,keys.journal)}catch{journalError=true}
 if(remoteCheck&&game===selectedGame&&slot===selectedSlot){try{remote=await readMeta(session,user,p.uid,game,slot)}catch(e){remoteError=e.message}
 // Re-read local state after the network response; this is a diagnostic snapshot, not a lock.
 try{raw=localStorage.getItem(keys.storage)}catch{localError=true}try{journal=await readJournal(db,keys.journal)}catch{journalError=true}}
 let entries=[],backupState='ok';
 try{if(dbError)throw Error('JOURNAL_UNAVAILABLE');entries=listHistory(await readJournal(db,historyKey(p.uid,game,slot)),game,slot);if(localStorage.getItem(historyErrorKey(p.uid,game,slot))!==null)backupState='error'}catch{backupState='error'}
 historySummary.set(game+'/'+slot,{entries,state:backupState});
 rows.push({...describeSlot({game,slot,raw,journal,remote,localError,journalError,remoteError}),backupCount:entries.length,backupState});
 }}
 if(session.auth.currentUser!==user||owner!==user)throw Error('AUTH_CHANGED');report=rows;render(rows);$('status').textContent=remoteCheck?'選択スロットのメタ照会完了（保存本体は未取得）':'端末診断完了（クラウド未照会）';
 }catch(e){clear();$('status').textContent=e.message==='AUTH_REQUIRED'?'共通IDでログインしてから診断してください。':'診断を中止しました。アカウントや接続を確認してください。'}finally{db?.close();busy=false;$('local').disabled=$('cloud').disabled=false;showHistory()}}
for(const [game,slots] of Object.entries(CLOUD_SLOTS))for(const slot of Object.keys(slots))$('slot').add(new Option(names[game]+' / '+slot,game+'/'+slot));
$('local').onclick=()=>scan(false);$('cloud').onclick=()=>scan(true);$('slot').onchange=showHistory;
$('history-export').onclick=async()=>{
 if(busy||!owner)return;const expected=owner;const [game,slot]=$('slot').value.split('/');
 if(!confirm('選択した保存枠のバックアップ（セーブ本体と内部UIDを含む）を端末に保存します。Discordなどに公開しないでください。復元操作ではありません。'))return;
 busy=true;$('local').disabled=$('cloud').disabled=true;$('history-export').disabled=true;let db=null;
 try{const session=await getPortalSession(),p=await getPortalPlayer();if(owner!==expected||session.auth.currentUser!==expected||p?.uid!==expected.uid)throw Error('AUTH_CHANGED');
 db=await openReadJournal();const history=exportHistory(await readJournal(db,historyKey(p.uid,game,slot)),{uid:p.uid,game,slot});
 if(!history.entries.length)throw Error('HISTORY_EMPTY');if(owner!==expected||session.auth.currentUser!==expected)throw Error('AUTH_CHANGED');
 const blob=new Blob([JSON.stringify(history)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='nyan-'+game+'-'+slot+'-generations.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 $('status').textContent='バックアップの書き出しを開始しました。端末で保存先を確認してください。';
 }catch{$('status').textContent='バックアップを確認・書き出せませんでした。既存セーブは変更していません。'}finally{db?.close();busy=false;$('local').disabled=$('cloud').disabled=false;showHistory()}
};
$('copy').onclick=async()=>{try{const {auth}=await getPortalSession();if(!owner||auth.currentUser!==owner){clear();return}await navigator.clipboard.writeText($('report').value);$('status').textContent='診断レポートをコピーしました。'}catch{$('report').focus();$('report').select();$('status').textContent='レポート欄を選択しました。手動でコピーしてください。'}};
try{const {auth,api}=await getPortalSession();api.onAuthStateChanged(auth,u=>{if(owner&&u!==owner){clear();$('status').textContent='アカウントが変わりました。再診断してください。'}})}catch{}
