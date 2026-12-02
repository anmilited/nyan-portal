import {catalog} from './ranking-catalog.js';
import {getPortalSession,getPortalPlayer} from './portal-sdk.js';
import {aggregateRows} from './ranking-aggregate.js';
const $=id=>document.getElementById(id),game=$('nr-game'),metric=$('nr-metric'),period=$('nr-period'),body=$('nr-body'),status=$('nr-status');
let unsub,seq=0,currentData=null,ownUid=null,canRead=false,refreshTimer;
function options(el,entries){el.replaceChildren(...entries.map(([v,t])=>new Option(t,v)));}
options(game,Object.entries(catalog).map(([k,v])=>[k,v.title]));game.value='pazu';
function setMetrics(){
 const entries=Object.entries(catalog[game.value].metrics);
 if(!entries.some(([,v])=>v.group)){options(metric,entries.map(([k,v])=>[k,v.label]));return;}
 const groups=new Map();
 for(const [k,v] of entries){
  const group=v.group||'その他';
  if(!groups.has(group)){const el=document.createElement('optgroup');el.label=group;groups.set(group,el);}
  groups.get(group).append(new Option(v.label,k));
 }
 metric.replaceChildren(...groups.values());
 metric.selectedIndex=0;
}
setMetrics();
function formatValue(spec,value){
 if(spec.format==='dungeon-reach'){
  const labels=['びぎにゃー','ふつう','むずかしい','魔王'];
  return labels[Math.floor(value/100)-1]+' B'+(value%100)+'F';
 }
 return spec.unit==='Lv.'?'Lv.'+value:value.toLocaleString('ja-JP')+' '+spec.unit;
}
function render(){
 body.replaceChildren();if(!canRead||currentData===null)return;
 const spec=catalog[game.value].metrics[metric.value];
 const rows=aggregateRows(currentData,spec,period.value);
 status.textContent=rows.length?rows.length+' 人の記録':'まだ記録がありません。ゲーム連携後に表示されます。';
 for(const p of rows){const tr=document.createElement('tr');if(p.uid===ownUid)tr.className='nr-own';for(const t of [String(p.rank),p.nickname+(p.uid===ownUid?'（あなた）':''),formatValue(spec,p.value)]){const td=document.createElement('td');td.textContent=t;tr.append(td);}body.append(tr);}
}
async function load(){
 const run=++seq;unsub?.();unsub=null;currentData=null;body.replaceChildren();
 status.textContent='確認中…';
 try{const p=await getPortalPlayer();if(run!==seq)return;ownUid=p?.uid||null;canRead=!!p;if(!p){status.textContent='ランキングを見るにはプレイヤー登録・引き継ぎをしてね。';return;}
 const {db,api}=await getPortalSession();if(run!==seq)return;
 unsub=api.onValue(api.ref(db,'rankingEvents/'+game.value+'/'+metric.value),s=>{if(run!==seq)return;currentData=s.val()||{};render();},()=>{if(run!==seq)return;currentData=null;body.replaceChildren();status.textContent='ランキングは準備中です。';});
 }catch(e){if(run===seq)status.textContent='ランキングに接続できません。';}
}
game.addEventListener('change',()=>{setMetrics();load();});metric.addEventListener('change',load);period.addEventListener('change',render);
$('nr-refresh').addEventListener('click',load);
window.addEventListener('nyan-profile-changed',load);
getPortalSession().then(({auth,api})=>{api.onAuthStateChanged(auth,load);}).catch(()=>{status.textContent='ランキングに接続できません。';});
refreshTimer=setInterval(()=>{if(!document.hidden)render();},60000);
