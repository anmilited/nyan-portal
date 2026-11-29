import {getPortalSession,getPortalPlayer} from './portal-sdk.js';
import {LIVE_GAMES,listLive,countViewers,watchUrl} from './spectate-sdk.js';
const box=document.getElementById('nl-list'),status=document.getElementById('nl-status'),filter=document.getElementById('nl-filter');
for(const [id,g] of Object.entries(LIVE_GAMES))filter.add(new Option(g.title,id));
let raw={},counts=new Map(),watches=new Map(),off=null,gen=0,ready=false,now=()=>Date.now(),clockOff=null;
function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function render(){
 if(!ready)return;
 const rows=listLive(raw,now()).filter(v=>filter.value==='all'||v.game===filter.value);
 box.replaceChildren();status.textContent=rows.length?rows.length+' 件のライブ':'現在観戦できるゲームはありません。';
 for(const v of rows){const k=v.owner+'/'+v.session,card=element('article','nl-card'),line=element('div','nl-head'),info=element('div','nl-info'),link=element('a','nl-watch','観戦する ›');
 line.append(element('strong','',LIVE_GAMES[v.game].title),element('span','nl-live','● LIVE'));
 info.append(element('strong','',v.nickname+' さん'),element('span','',v.mode+(v.detail?' ・ '+v.detail:'')));
 link.href=watchUrl(v.game,v.owner,v.session);
 const viewers=element('span','nl-count',counts.has(k)?countViewers(counts.get(k),now(),v.owner)+' 人観戦中':'観戦者を確認中…');
 card.append(line,info,viewers,link);box.append(card);}
}
function clear(){off?.();off=null;clockOff?.();clockOff=null;for(const u of watches.values())u();watches.clear();counts.clear();raw={};ready=false;box.replaceChildren();}
function sync(db,api){
 const keys=new Set(listLive(raw,now()).map(v=>v.owner+'/'+v.session));
 for(const [k,u] of watches)if(!keys.has(k)){u();watches.delete(k);counts.delete(k);}
 for(const k of keys)if(!watches.has(k)){const stop=api.onValue(api.ref(db,'liveViewers/'+k),s=>{counts.set(k,s.val()||{});render();},()=>{counts.delete(k);render();});watches.set(k,stop);}
}
let session=null;
async function load(){const n=++gen;clear();status.textContent='観戦広場を確認中…';
 try{const p=await getPortalPlayer();if(n!==gen)return;if(!p){status.textContent='観戦するにはプレイヤー登録・引き継ぎをしてね。';return;}
 const s=await getPortalSession();if(n!==gen)return;session=s;let offset=0;now=()=>Date.now()+offset;
 clockOff=s.api.onValue(s.api.ref(s.db,'.info/serverTimeOffset'),x=>{offset=Number(x.val())||0;});
 off=s.api.onValue(s.api.ref(s.db,'liveSessions'),x=>{if(n!==gen)return;raw=x.val()||{};ready=true;sync(s.db,s.api);render();},()=>{if(n!==gen)return;clear();status.textContent='観戦広場は準備中です。';});
 }catch{if(n===gen)status.textContent='観戦広場に接続できません。';}}
filter.addEventListener('change',render);document.getElementById('nl-refresh').addEventListener('click',load);
window.addEventListener('nyan-profile-changed',load);
getPortalSession().then(({auth,api})=>api.onAuthStateChanged(auth,load)).catch(()=>{status.textContent='観戦広場に接続できません。';});
setInterval(()=>{if(ready&&session){sync(session.db,session.api);render();}},15000);
