import {getPortalSession,getPortalPlayer} from './portal-sdk.js';
import {openCloudSave} from './cloud-save-sdk.js';
import {scanLegacy,GAME_NAMES} from './cloud-bulk-legacy.mjs';
import {migrateAll} from './cloud-bulk-core.mjs';
import {unpackLocalEnvelope} from './cloud-advanced-bridge.mjs';
import {assessLegacy,recordReceipt} from './cloud-bulk-receipts.mjs';
const urls={jara:'ann-donjara',pazu:'nyanpazu',cross:'nyancross',hunt:'nyan-hunt',cube:'nyan-cube',dungeon:'nyan-dungeon'};
export function mountBulkMigration(root){
 const mk=(tag,text,parent=root)=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e};
 mk('h2','全ゲーム一括データ引き継ぎ');
 mk('p','今まで遊んでいた端末・ブラウザで、ゲームを終了してから実行してください。元のセーブは削除しません。既存クラウド保存も上書きしません。');
 const status=mk('p','共通IDを確認中…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const list=mk('ul','');list.style.cssText='padding-left:22px;line-height:1.8';
 const run=mk('button','全ゲームを一括引き継ぎ');run.type='button';run.disabled=true;
 const backup=mk('button','移行前バックアップ');backup.type='button';backup.disabled=true;backup.style.marginLeft='8px';
 const retry=mk('button','保存状況を再確認');retry.type='button';retry.style.marginLeft='8px';
 const explain=mk('p','引き継ぎは専用サイトかポータルのどちらか一方でOKです。同期完了後は同じ4桁IDで遊べます。');explain.style.fontSize='13px';
 let player=null,rows=[],pending=[],complete=[],running=false,epoch=0,refreshAgain=false;
 const names=Object.fromEntries(Object.keys(GAME_NAMES).map(g=>[g,mk('li',GAME_NAMES[g]+'：確認中',list)]));
 const publish=(phase,blocked=[])=>{const detail={phase,uid:player?.uid??null,blocked:[...new Set(blocked)]};window.nyanBulkGate=detail;window.dispatchEvent(new CustomEvent('nyan-bulk-gate',{detail}))};
 const labels={imported:'移行完了',already:'移行済み',kept:'クラウド保持',blocked:'要確認'};
 function markAdvancedComplete(uid){for(const game of ['cube','dungeon'])if(complete.some(r=>r.game===game)&&!pending.some(r=>r.game===game))localStorage.setItem('nyan-advanced-v1:'+game+':'+uid+':migration-confirmed','bulk-confirmed')}
 function showRows(){for(const [g,e] of Object.entries(names)){const p=pending.filter(x=>x.game===g),c=complete.filter(x=>x.game===g);e.textContent=GAME_NAMES[g]+'：'+(p.length?p.length+'件 引き継ぎ・確認が必要'+(c.length?' / '+c.length+'件 完了':''):c.length?c.length+'件 引き継ぎ済み':'旧データなし')}}
 async function scan(uid){const all=scanLegacy(localStorage,uid),a=await assessLegacy({storage:localStorage,uid,rows:all});return {rows:all,...a}}
 async function refresh(){
  if(running){refreshAgain=true;return}const id=++epoch;run.disabled=backup.disabled=true;retry.disabled=true;publish('checking');
  try{
   const p=await getPortalPlayer();if(id!==epoch)return;player=p;
   if(!p){rows=pending=complete=[];status.textContent='ポータルで既存の4桁IDにログインしてください。';for(const [g,e] of Object.entries(names))e.textContent=GAME_NAMES[g]+'：ログイン待ち';publish('guest');return}
   const a=await scan(p.uid);if(id!==epoch)return;({rows,pending,complete}=a);markAdvancedComplete(p.uid);showRows();
   status.textContent=pending.length?'この端末に引き継ぎ可能なプレイデータがあります！ ゲームを始める前に引き継いでください。':complete.length?'この端末の旧データは引き継ぎ済みです。いつもどおり遊べます！':'このブラウザに引き継ぐ旧データはありません。同じIDのクラウドデータは各ゲームで自動読み込みされます。';
   run.disabled=!pending.length;backup.disabled=!rows.length;publish('ready',pending.map(r=>r.game));
  }catch(e){if(id!==epoch)return;status.textContent='保存データを確認できません。再確認してください。';publish('error')}
  finally{if(id===epoch)retry.disabled=false}
 }
 retry.onclick=()=>void refresh();
 backup.onclick=()=>{if(!player||running)return;try{const current=scanLegacy(localStorage,player.uid),legacy=Object.assign({},...current.map(r=>r.raw)),scoped=Object.fromEntries(current.map(r=>[r.scoped,localStorage.getItem(r.scoped)]).filter(([,v])=>v!==null)),b=new Blob([JSON.stringify({format:'nyan-bulk-migration-backup',version:1,uid:player.uid,legacy,scoped},null,2)],{type:'application/json'}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download='nyan-all-games-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{status.textContent='バックアップの書き出しに失敗しました。'}};
 run.onclick=async()=>{
  if(running||!player||!pending.length)return;const uid=player.uid;
  if(!confirm((typeof player.nickname==='string'&&player.nickname.trim()?player.nickname:'名前を確認できません')+' さんの旧データを一括移行します。現在の端末の保存が本人のもので、他のゲームタブを閉じていることを確認してください。クラウドの既存データは上書きしません。'))return;
  running=true;run.disabled=backup.disabled=retry.disabled=true;publish('migrating');
  const leave=e=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',leave);
  let message='',results=[];
  try{
   const {auth}=await getPortalSession(),user=auth.currentUser;
   const assertOwner=()=>{if(!user||auth.currentUser!==user||user.uid!==uid)throw Error('OWNER_CHANGED')};
   assertOwner();if(!navigator.locks?.request)throw Error('LOCK_UNAVAILABLE');
   await navigator.locks.request('nyan-bulk-migration:'+uid,{ifAvailable:true},async lock=>{
    if(!lock)throw Error('MIGRATION_BUSY');
    const a=await scan(uid),snapshot=a.pending;assertOwner();
    status.textContent='クラウド移行中。この画面を閉じないでください。';
    await migrateAll({uid,rows:snapshot,storage:localStorage,openClient:openCloudSave,assertOwner,unpack:unpackLocalEnvelope,onRow:r=>{
     results.push(r);const rs=results.filter(x=>x.game===r.game),total=snapshot.filter(x=>x.game===r.game).length;
     const counts=Object.entries(labels).map(([k,v])=>{const n=rs.filter(x=>x.status===k).length;return n?v+' '+n+'件':''}).filter(Boolean);
     names[r.game].textContent=GAME_NAMES[r.game]+'：'+rs.length+'/'+total+'件 '+counts.join(' / ');
    }});
    assertOwner();
    const differs=results.filter(r=>r.status==='kept');
    let accept=false;
    if(differs.length)accept=confirm('次の作品には端末の旧データと異なるクラウド保存がすでにあります：\n'+[...new Set(differs.map(r=>GAME_NAMES[r.game]))].join('、')+'\nクラウド側を採用して、旧データは端末に残したまま引き継ぎ済みとして扱いますか？ キャンセルすると該当作品は保留されます。');
    for(const r of results){assertOwner();if(r.status==='kept'&&!accept)continue;if(['imported','already','kept'].includes(r.status)){const row=snapshot.find(x=>x.game===r.game&&x.slot===r.slot);await recordReceipt({storage:localStorage,uid,row,status:r.status})}}
    const done=await scan(uid);assertOwner();({rows,pending,complete}=done);markAdvancedComplete(uid);showRows();
    for(const [g,e] of Object.entries(names)){
     const issues=results.filter(r=>r.game===g&&(r.status==='blocked'||r.status==='kept'&&!accept));
     if(!issues.length)continue;
     e.append(document.createTextNode('（'+issues.map(x=>x.slot+': '+x.reason).join(', ')+'） '));
     const link=mk('a','個別に確認',e);link.href=g==='cube'?'https://anmilited.github.io/nyan-cube/maou-recovery.html':'https://anmilited.github.io/'+urls[g]+'/?cloud-sync-preview=1';link.target='_blank';link.rel='noopener';
     link.addEventListener('click',ev=>{if(!confirm('この作品の個別同期画面を開きます。新しいプレイを始める前に同期状態と旧データを確認してください。'))ev.preventDefault()});
    }
    message=pending.length?'一部の引き継ぎが保留です。要確認の作品だけ個別確認してください。元のデータは保持しています。':'一括引き継ぎ完了！ もう一方のサイトで操作する必要はありません。';
   });
  }catch(e){message='移行を停止しました。元データは保持しています。 '+e.message;publish('error')}
  finally{
   running=false;window.removeEventListener('beforeunload',leave);retry.disabled=false;
   if(refreshAgain){refreshAgain=false;await refresh()}else if(window.nyanBulkGate?.phase!=='error'){publish('ready',pending.map(r=>r.game));run.disabled=!pending.length;backup.disabled=!rows.length}
   if(message)status.textContent=message;
  }
 };
 window.addEventListener('nyan-profile-changed',()=>void refresh());
 window.addEventListener('storage',e=>{if(e.key===null||e.key?.startsWith('nyan-bulk-receipts-v1:')||e.key&&/^(donjara-muted$|nyanpazu-muted$|nyanpazu-v1-best-|nyancross-(config|book|bests|save|color-save|demon-save)$|nyan-hunt-v02:|nyan-cube-v01-|nyan-dungeon-(adventure-v1|adventure-fault-v1|progress-v1|audio-v1|bob)$)/.test(e.key))void refresh()});
 window.addEventListener('pageshow',e=>{if(e.persisted)void refresh()});
 window.addEventListener('focus',()=>{if(!running)void refresh()});
 void refresh();
}
