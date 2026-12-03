import {getPortalSession,getPortalPlayer} from './portal-sdk.js';
import {openCloudSave} from './cloud-save-sdk.js';
import {scanLegacy,GAME_NAMES} from './cloud-bulk-legacy.mjs';
import {migrateAll} from './cloud-bulk-core.mjs';
import {unpackLocalEnvelope} from './cloud-advanced-bridge.mjs';
export function mountBulkMigration(root){
 const mk=(tag,text,parent=root)=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e};
 mk('h2','全ゲーム一括データ引き継ぎ');
 mk('p','今まで遊んでいた端末・ブラウザで、ゲームを終了してから実行してください。元のセーブは削除しません。既存クラウド保存も上書きしません。');
 const status=mk('p','共通IDを確認中…');status.setAttribute('role','status');
 const list=mk('ul','');list.style.cssText='padding-left:22px;line-height:1.8';
 const run=mk('button','全ゲームを一括引き継ぎ');run.type='button';run.disabled=true;
 const backup=mk('button','移行前バックアップ');backup.type='button';backup.disabled=true;backup.style.marginLeft='8px';
 const explain=mk('p','同期完了の表示を確認してから、別端末で同じIDを使って遊んでください。');explain.style.fontSize='13px';
 let player=null,rows=[],running=false,epoch=0;
 const names=Object.fromEntries(Object.keys(GAME_NAMES).map(g=>[g,mk('li',GAME_NAMES[g]+'：確認中',list)]));
 const labels={imported:'移行完了',already:'移行済み',kept:'クラウド保持',blocked:'要確認'};
 function scan(){rows=scanLegacy(localStorage,player.uid);for(const [g,e] of Object.entries(names)){const r=rows.filter(x=>x.game===g);e.textContent=GAME_NAMES[g]+'：'+(r.length?r.length+'件検出'+(r.some(x=>x.error)?'（要確認あり）':''):'旧データなし')}}
 async function refresh(){if(running)return;const id=++epoch;run.disabled=backup.disabled=true;
  try{const p=await getPortalPlayer();if(id!==epoch)return;player=p;if(!p){status.textContent='ポータルで既存の4桁IDにログインしてください。';for(const [g,e] of Object.entries(names))e.textContent=GAME_NAMES[g]+'：ログイン待ち';return}scan();status.textContent=p.nickname+' さんの端末を確認しました。';run.disabled=backup.disabled=!rows.length;if(!rows.length)status.textContent='このブラウザに引き継ぐ旧データはありません。すでにクラウドへ保存したデータは同じIDで利用できます。';
  }catch(e){status.textContent='保存データを確認できません。ブラウザや通信を確認してください。'}
 }
 backup.onclick=()=>{if(!player||running)return;try{const current=scanLegacy(localStorage,player.uid),legacy=Object.assign({},...current.map(r=>r.raw)),scoped=Object.fromEntries(current.map(r=>[r.scoped,localStorage.getItem(r.scoped)]).filter(([,v])=>v!==null)),b=new Blob([JSON.stringify({format:'nyan-bulk-migration-backup',version:1,uid:player.uid,legacy,scoped},null,2)],{type:'application/json'}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download='nyan-all-games-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{status.textContent='バックアップの書き出しに失敗しました。'}};
 run.onclick=async()=>{if(running||!player)return;const uid=player.uid;
  if(!confirm(player.nickname+' さんの旧データを一括移行します。現在の端末の保存が本人のもので、他のゲームタブを閉じていることを確認してください。クラウドの既存データは上書きしません。'))return;
  running=true;run.disabled=backup.disabled=true;
  const leave=e=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',leave);
  try{
   const {auth}=await getPortalSession();const user=auth.currentUser;
   const assertOwner=()=>{if(!user||auth.currentUser!==user||user.uid!==uid)throw Error('OWNER_CHANGED')};
   assertOwner();if(!navigator.locks?.request)throw Error('LOCK_UNAVAILABLE');
   await navigator.locks.request('nyan-bulk-migration:'+uid,{ifAvailable:true},async lock=>{
    if(!lock)throw Error('MIGRATION_BUSY');
    const snapshot=scanLegacy(localStorage,uid),result=[];
    status.textContent='クラウド移行中。この画面を閉じないでください。';
    await migrateAll({uid,rows:snapshot,storage:localStorage,openClient:openCloudSave,assertOwner,unpack:unpackLocalEnvelope,onRow:r=>{
     result.push(r);const rs=result.filter(x=>x.game===r.game),total=snapshot.filter(x=>x.game===r.game).length;
     const counts=Object.entries(labels).map(([k,v])=>{const n=rs.filter(x=>x.status===k).length;return n?v+' '+n+'件':''}).filter(Boolean);
     names[r.game].textContent=GAME_NAMES[r.game]+'：'+rs.length+'/'+total+'件 '+counts.join(' / ');
     if(rs.some(x=>x.status==='blocked')){names[r.game].textContent+='（'+rs.filter(x=>x.status==='blocked').map(x=>x.slot+': '+x.reason).join(', ')+'）'}
    }});
    assertOwner();const blocked=result.filter(r=>r.status==='blocked').length,kept=result.filter(r=>r.status==='kept').length,imported=result.filter(r=>r.status==='imported').length;
    status.textContent=blocked||kept?'移行完了 '+imported+'件・クラウド保持 '+kept+'件・要確認 '+blocked+'件。既存データは保持しています。要確認の作品は個別同期画面で確認してください。':'一括引き継ぎ完了！ 新規移行 '+imported+'件。旧データは端末に残っています。';
    if(!blocked&&!kept)localStorage.setItem('nyan-bulk-migration-v1:'+uid,JSON.stringify({at:Date.now(),count:result.length}));
   });
  }catch(e){status.textContent='移行を停止しました。元データは保持しています。 '+e.message}
  finally{running=false;window.removeEventListener('beforeunload',leave);run.disabled=backup.disabled=false}
 };
 window.addEventListener('nyan-profile-changed',()=>void refresh());void refresh();
}
