// Bulk migration v1: exact existing game wire payloads, no gameplay or ranking writes.
const LIVE_GLYPHS=["■","▲","●","★","▼"];
const liveInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const configNorm=v=>({n:[5,10,15].includes(v?.n)?v.n:10,level:liveInt(v?.level,1,10)?v.level:1,auto:v?.auto!==false});
function clues(arr){let out=[],v=0;for(let x of arr){if(x===1)v++;else if(v){out.push(v);v=0}}if(v)out.push(v);return out.length?out:[0]}
function clueSet(a,n){return [Array.from({length:n},(_,i)=>clues(a.slice(i*n,(i+1)*n))),Array.from({length:n},(_,i)=>clues(Array.from({length:n},(_,j)=>a[j*n+i])))]}
function colorClueSet(a,n){return [Array.from({length:n},(_,i)=>colorClues(a.slice(i*n,(i+1)*n))),Array.from({length:n},(_,i)=>colorClues(Array.from({length:n},(_,j)=>a[j*n+i])))]}
function demonProjection(v,t,S){return !v?0:t===1?Math.floor((v-1)/S)+1:t===2?(v-1)%S+1:v;}
function demonClueSet(a,n,types,S){return [0,1].map(d=>Array.from({length:n},(_,i)=>colorClues(Array.from({length:n},(_,j)=>demonProjection(a[d?j*n+i:i*n+j],types[d][i],S)))));}
function puzzleKey(p){return (p.demon?'demon:':p.palette?'color:':'')+p.n+':'+p.a.join(p.demon?',':'')+(p.palette?':'+p.palette.join(','):'');}
function colorClues(arr){
 const out=[];let prev=0,len=0;
 for(const v of arr){const c=v>0?v:0;if(c===prev){if(c)len++;continue;}if(prev)out.push([len,prev]);prev=c;len=c?1:0;}
 if(prev)out.push([len,prev]);return out;
}

function crossArtNorm(p){
 const hex=c=>typeof c==='string'&&/^#[0-9a-fA-F]{6}$/.test(c);
 if(!p||![5,10,15,20,25,30,35,40].includes(p.n)||!Array.isArray(p.a)||p.a.length!==p.n*p.n||typeof p.name!=='string'||p.name.length>200||typeof p.category!=='string'||p.category.length>200||!hex(p.color))throw Error('INVALID_PUZZLE');
 const palette=p.palette;if(palette!==undefined&&(!Array.isArray(palette)||palette.length<1||palette.length>15||!palette.every(hex)))throw Error('INVALID_PALETTE');
 if(p.demon&&(!palette||!Array.isArray(p.glyphs)||p.glyphs.length<1||p.glyphs.length>5||!p.glyphs.every(g=>LIVE_GLYPHS.includes(g))||p.colors!==palette.length||p.shapes!==p.glyphs.length))throw Error('INVALID_DEMON');
 const max=p.demon?p.colors*p.shapes:palette?.length??1;if(!p.a.every(v=>liveInt(v,0,max)))throw Error('INVALID_ANSWER');
 return {n:p.n,a:p.a,name:p.name,category:p.category,color:p.color,...(palette?{palette}:{}),...(p.demon?{demon:true,shapes:p.shapes,colors:p.colors,glyphs:p.glyphs}:{})};
}
function crossRecordsNorm(v){
 if(v==null)return {collection:[],bests:{}};
 if(!Array.isArray(v.collection)||!v.bests||typeof v.bests!=='object'||Array.isArray(v.bests))throw Error('INVALID_RECORDS');
 const collection=v.collection.map(p=>{const a=crossArtNorm(p);return {...a,key:puzzleKey(a)}});
 const bests=Object.fromEntries(Object.entries(v.bests).filter(([k,x])=>/^(?:(?:demon|color|endless):)?[0-9]+:[0-9]+$/.test(k)&&liveInt(x,0,Number.MAX_SAFE_INTEGER)));
 return {collection:[...new Map(collection.map(p=>[p.key,p])).values()],bests};
}
function mergeCross(a,b){const c=new Map(b.collection.map(x=>[x.key,x]));for(const p of a.collection)c.set(p.key,p);const bests={...b.bests};for(const [k,v] of Object.entries(a.bests))bests[k]=Math.min(bests[k]??v,v);return {collection:[...c.values()],bests}}
function crossRunNorm(v,slot){
 if(v===null)return null;
 const p=crossArtNorm(v?.p),max=p.demon?p.colors*p.shapes:p.palette?.length??1;
 if((slot==='demon')!==!!v.demonMode||(slot==='color')!==!!v.colorMode||!!v.demonMode!==!!p.demon||!!v.colorMode!==!!p.palette&&!p.demon&&slot!=='demon'||!Array.isArray(v.marks)||v.marks.length!==p.n*p.n||!v.marks.every(x=>liveInt(x,-1,max))||!liveInt(v.level,1,Number.MAX_SAFE_INTEGER)||!liveInt(v.round,1,Number.MAX_SAFE_INTEGER)||!liveInt(v.elapsed,0,Number.MAX_SAFE_INTEGER)||!liveInt(v.hints,0,Number.MAX_SAFE_INTEGER)||!Array.isArray(v.exclude)||v.exclude.length>100||!v.exclude.every(x=>typeof x==='string'&&x.length<=8000))throw Error('INVALID_RUN');
 const types=v.p.types;if(p.demon&&(!Array.isArray(types)||types.length!==2||!types.every(row=>Array.isArray(row)&&row.length===p.n&&row.every(x=>liveInt(x,0,2)))))throw Error('INVALID_CLUE_TYPE');
 const clues=p.demon?demonClueSet(p.a,p.n,types,p.shapes):p.palette?colorClueSet(p.a,p.n):clueSet(p.a,p.n);
 const identity=v.portal;const portal=identity&&typeof identity.playerUid==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(identity.resultId)?{playerUid:identity.playerUid,resultId:identity.resultId,invalidated:!!identity.invalidated}:null;
 return {p:{...p,clues,...(p.demon?{types,masked:liveInt(v.p.masked,0,80)?v.p.masked:0}:{}),rating:{passes:liveInt(v.p.rating?.passes,0,10000)?v.p.rating.passes:0},seed:liveInt(v.p.seed,0,4294967295)?v.p.seed:0},level:v.level,round:v.round,elapsed:v.elapsed,hints:v.hints,marks:v.marks,exclude:v.exclude,auto:!!v.auto,endless:!!v.endless,base:[5,10,15].includes(v.base)?v.base:15,colorMode:!!v.colorMode,demonMode:!!v.demonMode,portal};
}

const stageList=[{"id":"park","n":5},{"id":"cave","n":8},{"id":"forest","n":10},{"id":"town","n":15},{"id":"demon","n":15}];
const parkDefs=[
 {id:'gold',condition:'5,000点以上で捕獲',name:'公園の支配者',color:'#e8b749',rank:'金',test:(d,r)=>r.score>=5000},
 {id:'silver',condition:'3,000〜4,999点で捕獲',name:'草むらの名探偵',color:'#a9b9c8',rank:'銀',test:(d,r)=>r.score>=3000&&r.score<5000},
 {id:'bronze',condition:'2,999点以下で捕獲',name:'公園の常連さん',color:'#c38a61',rank:'銅',test:(d,r)=>r.score<3000},
 {id:'complete',condition:'金・銀・銅の肉球をすべて獲得',name:'ひだまり公園の絶対君主',color:'#b693cf',test:d=>['gold','silver','bronze'].every(k=>d.medals.includes(k))},
 {id:'regular',condition:'ひだまり公園で累計50回捕獲',name:'公園の不審者',color:'#9abfa0',test:d=>d.clears>=50},
 {id:'resident',condition:'ひだまり公園で累計100回捕獲',name:'公園に住み着きし者',color:'#c6a0d6',test:d=>d.clears>=100},
 {id:'last',condition:'25マス目で捕獲',name:'にゃんこに遊ばれし者',color:'#df9db4',test:(d,r)=>r.steps===25},
 {id:'perfect',condition:'ミスなしで累計10回捕獲',name:'肉球の申し子',color:'#83b8cc',test:d=>d.perfect>=10},
 {id:'speed',condition:'15秒以内に捕獲',name:'猫より素早い何か',color:'#e9ae77',test:(d,r)=>r.seconds<=15}
];
const demonDefs=[
{id:'gold',name:'神に選ばれし猫狩り',rank:'金',color:'#e8b749',condition:'5,000点以上で討伐',test:(d,r)=>r.win&&r.score>=5000},
{id:'silver',name:'魔王討伐者',rank:'銀',color:'#a9b9c8',condition:'3,000〜4,999点で討伐',test:(d,r)=>r.win&&r.score>=3000&&r.score<5000},
{id:'bronze',name:'魔界の生還者',rank:'銅',color:'#c38a61',condition:'2,999点以下で討伐',test:(d,r)=>r.win&&r.score<3000},
{id:'complete',name:'肉球の破壊神',color:'#b693cf',condition:'魔王の金・銀・銅をすべて獲得',test:d=>['gold','silver','bronze'].every(k=>d.medals.includes(k))},
{id:'boom10',name:'魔界の爆発芸人',color:'#db8c9c',condition:'爆弾で累計10回ゲームオーバー',test:d=>d.failures>=10},
{id:'boom50',name:'不屈の肉球',color:'#b78bd4',condition:'爆弾で累計50回ゲームオーバー',test:d=>d.failures>=50},
{id:'attempt100',name:'魔界の住人',color:'#8e9bd3',condition:'魔王モードで100回挑戦を完了（討伐または爆発）',test:d=>d.clears+d.failures>=100},
{id:'perfect',name:'魔王より悪魔',color:'#c65b78',condition:'ノーミスで魔王を討伐',test:(d,r)=>r.win&&r.misses===0},
{id:'last',name:'魔界の最終決戦',color:'#a4a0d3',condition:'225マス目で魔王を討伐',test:(d,r)=>r.win&&r.steps===225},
{id:'speed',name:'閃光の魔王狩り',color:'#dba66e',condition:'135秒以内に魔王を討伐',test:(d,r)=>r.win&&r.seconds<=135},
{id:'boomLate',name:'最後の最後で大爆発',color:'#d27b90',condition:'200マス以上確定してから爆発',test:(d,r)=>!r.win&&r.steps>=200},
{id:'clear10',name:'魔界の絶対君主',color:'#a275bf',condition:'魔王を累計10回討伐',test:d=>d.clears>=10}
];
const stageDefs=st=>st.id==='demon'?demonDefs:parkDefs;
const blankData=()=>({medals:[],clears:0,best:0,minMoves:null,minTime:null,perfect:0,failures:0,title:''});
const uint=(n,max=1000000000)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
function huntBase(v){
 const out={};
 for(const st of stageList){
  const x=v?.[st.id]??blankData(),ids=stageDefs(st).map(m=>m.id),medals=ids.filter(id=>Array.isArray(x.medals)&&x.medals.includes(id));
  out[st.id]={medals,clears:uint(x.clears)?x.clears:0,best:uint(x.best,6400)?x.best:0,minMoves:uint(x.minMoves,st.n*st.n)&&x.minMoves>0?x.minMoves:null,minTime:uint(x.minTime)&&x.minTime>0?x.minTime:null,perfect:uint(x.perfect)?x.perfect:0,failures:uint(x.failures)?x.failures:0,title:medals.includes(x.title)?x.title:''};
 }
 return out;
}
function huntRecordsNorm(v){
 const base=huntBase(v?.ledger?.base??v),events={};
 for(const [id,e] of Object.entries(v?.ledger?.events??{}).sort(([a],[b])=>a.localeCompare(b))){
  const st=stageList.find(x=>x.id===e?.stage);
  if(!/^[A-Za-z0-9_-]{8,100}$/.test(id)||!st||typeof e.win!=='boolean'||!uint(e.score,6400)||!uint(e.steps,st.n*st.n)||!uint(e.seconds)||!uint(e.misses))throw Error('INVALID_HUNT_EVENT');
  events[id]={stage:st.id,win:e.win,score:e.score,steps:e.steps,seconds:e.seconds,misses:e.misses};
 }
 const out=huntBase(base);
 for(const e of Object.values(events)){
  const st=stageList.find(x=>x.id===e.stage),d=out[e.stage];
  if(e.win){d.clears++;d.best=Math.max(d.best,e.score);d.minMoves=Math.min(d.minMoves??Infinity,e.steps);d.minTime=Math.min(d.minTime??Infinity,e.seconds);if(!e.misses)d.perfect++}else d.failures++;
  for(const m of stageDefs(st))if(!d.medals.includes(m.id)&&m.test(d,e))d.medals.push(m.id);
 }
 for(const st of stageList){const d=out[st.id];d.medals=stageDefs(st).map(m=>m.id).filter(id=>d.medals.includes(id));const title=v?.[st.id]?.title??base[st.id].title;d.title=d.medals.includes(title)?title:''}
 return {...out,ledger:{base,events}};
}
function mergeHuntRecords(a,b){
 a=huntRecordsNorm(a);b=huntRecordsNorm(b);
 const strip=x=>Object.fromEntries(stageList.map(st=>[st.id,{...x[st.id],title:''}]));
 if(JSON.stringify(strip(a.ledger.base))!==JSON.stringify(strip(b.ledger.base)))throw Error('LEGACY_BASE_CONFLICT');
 const events={...b.ledger.events};for(const [id,e] of Object.entries(a.ledger.events)){if(events[id]&&JSON.stringify(events[id])!==JSON.stringify(e))throw Error('RESULT_CONFLICT');events[id]=e}
 return huntRecordsNorm({...a,ledger:{base:a.ledger.base,events}});
}

// Native validators copied from the current released game versions. No game initialization.
const S=(()=>{const module={exports:{}};'use strict';
(function saveModule(root){
 const KEY='nyan-dungeon-adventure-v1',LOCK='nyan-dungeon-adventure-writer-v1',FAULT='nyan-dungeon-adventure-fault-v1',LIMIT=3500000,MODES={easy:3,normal:5,hard:10,demon:30};
 const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
 const pack=(v)=>JSON.stringify(v,(_,x)=>x instanceof Set?{$set:[...x]}:x instanceof Map?{$map:[...x]}:x);
 const unpack=s=>JSON.parse(s,(k,v)=>v&&typeof v==='object'&&Object.keys(v).length===1&&Array.isArray(v.$set)?new Set(v.$set):v&&typeof v==='object'&&Object.keys(v).length===1&&Array.isArray(v.$map)?new Map(v.$map):v);
 function validate(d){if(!d||d.version!==1||!integer(d.generation,1,Number.MAX_SAFE_INTEGER)||!['active','dead','finished','discarded'].includes(d.status))throw Error('保存形式が不正です');
 if(d.status==='dead'||d.status==='discarded')return d;
 const n=MODES[d.mode],p=d.player,r=d.run,f=d.floors,plan=d.planned;
 if(!n||!integer(d.level,1,n)||!r||typeof r.runId!=='string'||r.difficulty!==d.mode||!integer(r.bossDeaths,0,1e9)||!integer(r.checkpoint,0,n)||!r.bosses||!r.visited||!p||!integer(p.hp,0,1e6)||!p.inventory||!p.equipment||!p.history||!(f instanceof Map)||!(d.floorSeeds instanceof Map)||!(plan?.base instanceof Map)||!(plan.selected instanceof Map)||plan.base.size!==n||d.floorSeeds.size!==n||!f.has(d.level)||!d.roam)throw Error('冒険データが不正です');
 for(const [k,v] of Object.entries(p.inventory))if(!k||!integer(v,1,1e9)||root.NyanItems&&!root.NyanItems.ITEMS[k])throw Error('所持品が不正です');for(const [slot,id] of Object.entries(p.equipment))if(id!==null&&(!p.inventory[id]||root.NyanItems&&root.NyanItems.ITEMS[id]?.type!==slot))throw Error('装備が不正です');if(root.NyanItems&&p.hp>root.NyanItems.stats(p).maxHp)throw Error('HPが不正です');if(!integer(r.seed,0,4294967295)||!integer(d.roam.steps,0,1e9)||!integer(d.roam.safeUntil,-1,1e9))throw Error('生成状態が不正です');
 for(const [k,v] of f){if(!integer(k,1,n)||v.level!==k||!Array.isArray(v.grid)||!v.grid.every(s=>typeof s==='string'&&/^[#.]+$/.test(s))||!(v.found instanceof Set)||!Array.isArray(v.gates)||!Array.isArray(v.hints)||!Array.isArray(v.traps)||!Array.isArray(v.enemies)||!Array.isArray(v.hiddenRooms))throw Error('階層データが不正です');}
 if(!d.state||!integer(d.state.dir,0,3)||!integer(d.state.x,0,100)||!integer(d.state.z,0,100)||f.get(d.level).grid[d.state.z]?.[d.state.x]!=='.')throw Error('位置が不正です');
 if(d.status==='active'&&p.hp===0&&!d.pendingBattle?.fatal&&d.boss?.terminal?.outcome!=='lost')throw Error('未確定の死亡状態');
 if(d.pendingStair&&(!integer(d.pendingStair.n,1,n)||typeof d.pendingStair.fromAbove!=='boolean'))throw Error('階層移動状態が不正です');if(d.boss&&(!integer(d.boss.floor,1,n)||d.boss.floor!==d.level||typeof d.boss.mode!=='string'||!integer(d.boss.seed,0,4294967295)||d.boss.terminal&&!['won','lost'].includes(d.boss.terminal.outcome)))throw Error('戦闘状態が不正です');
 if(d.status==='finished'&&!d.victory)throw Error('勝利記録が不正です');
 return d;}
 function create(storage){let held=false,raw=null,gen=0,release=null;
 function read(){try{const s=storage.getItem(KEY),fault=storage.getItem(FAULT);if(s===null){if(fault)throw Error('前回の保存更新が失敗しました。古い状態への復帰はできません。');return {kind:'empty'};}if(s.length>LIMIT)throw Error('保存容量が不正です');const data=validate(unpack(s));if(fault&&JSON.parse(fault).generation===data.generation)throw Error('前回の保存更新が失敗しました。古い状態への復帰はできません。');return {kind:'ok',data,raw:s};}catch(e){return {kind:'error',error:String(e.message||e)};}}
 async function acquire(locks){if(held)return true;if(!locks?.request)throw Error('このブラウザは冒険の排他保存に対応していません');
 return new Promise((resolve,reject)=>{locks.request(LOCK,{ifAvailable:true},async lock=>{if(!lock){resolve(false);return;}held=true;try{const current=read();raw=storage.getItem(KEY);gen=current.kind==='ok'?current.data.generation:0;if(current.kind==='error'&&raw)try{const n=unpack(raw)?.generation;if(integer(n,1,Number.MAX_SAFE_INTEGER-1))gen=n;}catch{}resolve(true);await new Promise(r=>release=r);}finally{held=false;release=null;}}).catch(reject);});}
 function write(data){if(!held)throw Error('冒険の保存権限がありません');if(storage.getItem(KEY)!==raw)throw Error('別のタブが保存を変更しました');const d={...data,version:1,generation:gen+1};let next;try{validate(d);next=pack(d);if(next.length>LIMIT)throw Error('冒険の保存容量を超えました');storage.setItem(KEY,next);}catch(err){try{storage.setItem(FAULT,JSON.stringify({generation:gen}));}catch{}throw err;}raw=next;gen=d.generation;try{storage.removeItem?.(FAULT);}catch{}return gen;}
 return {read,acquire,write,discard:()=>write({status:'discarded'}),release(){release?.();},get held(){return held;}};}
 const api={KEY,LOCK,FAULT,MODES,pack,unpack,validate,create};if(typeof module!=='undefined'&&module.exports)module.exports=api;else{root.NyanSave=api;try{root.NyanSaveStore=create(root.localStorage);}catch{root.NyanSaveStore=create({getItem(){throw Error('保存領域を利用できません');},setItem(){throw Error('保存領域を利用できません');}});}}
})(typeof globalThis!=='undefined'?globalThis:this);

return module.exports})();
const P=(()=>{const module={exports:{}};'use strict';
(function(root){
 const MODES=['easy','normal','hard','demon'],LABELS=['びぎにゃー','ふつう','むずかしい','魔王'];
 const MEDALS=[
 ['gold','金の肉球','ボス死亡0回で正式クリア'],['silver','銀の肉球','ボス死亡1回以下で正式クリア'],['bronze','銅の肉球','ボス死亡2回以下で正式クリア'],
 ['explorer','探究者','全宝物部屋の封印を解除して正式クリア'],['survivor','不屈の冒険者','ボス勝利時のHPが最大HPの10%以下'],['saver','節約の達人','薬草を含む回復消耗品を使わず正式クリア'],
 ['bare','裸一貫にゃんこ','武器・盾・防具を一度も装備せず正式クリア'],['mimic','宝箱に愛されし者','同一冒険でミミック3体以上に遭遇して正式クリア'],['mapper','迷宮の支配者','全階層の到達可能マスを実際に100%訪問して正式クリア']
 ];
 const KEY='nyan-dungeon-progress-v1',TEST_KEY='nyan-dungeon-progress-test-v1',ids=MEDALS.map(m=>m[0]);
 const fresh=()=>({version:1,modes:Object.fromEntries(MODES.map(k=>[k,{clears:0,medals:[]}])) ,processed:[],title:null});
 const uint=x=>Number.isSafeInteger(x)&&x>=0;
 function normalizeBase(raw){const d=fresh();if(!raw||raw.version!==1||!raw.modes)return d;
  for(let i=0;i<MODES.length;i++){const k=MODES[i],x=raw.modes[k];if(!x||!uint(x.clears)||!x.clears||(i>0&&!d.modes[MODES[i-1]].clears))continue;d.modes[k]={clears:x.clears,medals:ids.filter(id=>Array.isArray(x.medals)&&x.medals.includes(id))};}
  d.processed=Array.isArray(raw.processed)?[...new Set(raw.processed.filter(x=>typeof x==='string'&&x.length<=128))]:[];
  d.title=MODES.every(k=>d.modes[k].medals.length===9)?'にゃんジョンの覇者':null;return d;
 }
 function normalize(raw){
  if(!raw?.ledger)return normalizeBase(raw);
  const base=normalizeBase(raw.ledger.base),d=normalizeBase(base),events={};
  for(const [id,e] of Object.entries(raw.ledger.events??{}).sort(([a],[b])=>a.localeCompare(b))){
   if(!/^[A-Za-z0-9_-]{8,128}$/.test(id)||!MODES.includes(e?.mode)||!Array.isArray(e.medals)||!e.medals.every(x=>ids.includes(x)))throw Error('INVALID_PROGRESS_EVENT');
   if(base.processed.includes(id))throw Error('LEGACY_EVENT_OVERLAP');
   events[id]={mode:e.mode,medals:ids.filter(x=>e.medals.includes(x))};
   const m=d.modes[e.mode];m.clears++;m.medals=ids.filter(x=>m.medals.includes(x)||e.medals.includes(x));d.processed.push(id);
  }
  const next=normalizeBase(d);return {...next,ledger:{base,events}};
 }
 function withLedger(raw){const d=normalize(raw);return d.ledger?d:{...d,ledger:{base:normalizeBase(d),events:{}}}}
 function mergeProgress(a,b){
  a=withLedger(a);b=withLedger(b);
  if(JSON.stringify(a.ledger.base)!==JSON.stringify(b.ledger.base))throw Error('LEGACY_BASE_CONFLICT');
  const events={...b.ledger.events};for(const [id,e] of Object.entries(a.ledger.events)){if(events[id]&&JSON.stringify(events[id])!==JSON.stringify(e))throw Error('RESULT_CONFLICT');events[id]=e}
  return normalize({...a,ledger:{base:a.ledger.base,events}});
 }
 function unlocked(d,mode){const i=MODES.indexOf(mode);return i===0||i>0&&d.modes[MODES[i-1]].clears>0;}
 function store(storage,test=false){const key=test?TEST_KEY:KEY;let data=fresh(),writable=true;try{data=normalize(JSON.parse(storage.getItem(key)));}catch{writable=false;}
  return {test,key,get data(){return data;},get writable(){return writable;},reload(){try{data=normalize(JSON.parse(storage.getItem(key)));writable=true;}catch{writable=false;}return data;},save(next){const candidate=normalize(next);try{storage.setItem(key,JSON.stringify(candidate));data=candidate;writable=true;}catch{writable=false;}return data;}};
 }
 function createRun(seed,mode,id){return {runId:id,difficulty:mode,seed,bossDeaths:0,visited:{},abandoned:false};}
 function visit(run,level,x,z){if(!run.abandoned){const a=run.visited[level]||(run.visited[level]=new Set());a.add(x+','+z);}}
 function snapshot(run,player,floors,totalFloors,maxHp,bossWon=false){let gates=0,opened=0,cells=0,visited=0;
  for(let n=1;n<=totalFloors;n++){const f=floors.get(n);if(!f)continue;gates+=f.gates.length;opened+=f.gates.filter(d=>d.unlocked).length;
   const q=[f.entry],seen=new Set([f.entry.x+','+f.entry.z]);for(let j=0;j<q.length;j++){const p=q[j];for(const [dx,dz] of [[0,-1],[1,0],[0,1],[-1,0]]){const x=p.x+dx,z=p.z+dz,k=x+','+z;if(f.grid[z]?.[x]==='.'&&!seen.has(k)){seen.add(k);q.push({x,z});}}}
   cells+=seen.size;for(const k of run.visited[n]||[])if(seen.has(k))visited++;
  }
  const history=player.history||{};return {runId:run.runId,difficulty:run.difficulty,bossDeaths:run.bossDeaths,bossWon,abandoned:run.abandoned||player.dead,consumables:history.consumables||0,equipped:[...(history.equipped||[])],mimics:[...new Set(history.mimics||[])],unlockedIds:[...(history.unlocked||[])],gates,opened,cells,visited,allFloors:floors.size===totalFloors,hp:player.hp,maxHp};
 }
 function validWin(r){return !!(r&&r.bossWon===true&&!r.abandoned&&uint(r.bossDeaths)&&MODES.includes(r.difficulty)&&Number.isFinite(r.hp)&&Number.isFinite(r.maxHp)&&r.hp>0&&r.hp<=r.maxHp&&r.maxHp>0);}
 function qualify(r){if(!validWin(r))return [];
  return ids.filter(id=>({gold:r.bossDeaths===0,silver:r.bossDeaths<=1,bronze:r.bossDeaths<=2,explorer:r.allFloors&&uint(r.gates)&&r.opened===r.gates,survivor:r.hp*10<=r.maxHp,saver:r.consumables===0,bare:Array.isArray(r.equipped)&&r.equipped.length===0,mimic:Array.isArray(r.mimics)&&new Set(r.mimics).size>=3,mapper:r.allFloors&&r.cells>0&&r.visited===r.cells})[id]);
 }
 // No Phase 3.6 UI invokes this for production. Phase 4 must provide genuine victory.
 function complete(st,r){const earned=qualify(r),d=st.data;if(!validWin(r)||!r.runId||typeof r.runId!=='string'||r.runId.length>128||!unlocked(d,r.difficulty)||d.processed.includes(r.runId))return null;
  const next=JSON.parse(JSON.stringify(d)),m=next.modes[r.difficulty],added=earned.filter(x=>!m.medals.includes(x));m.medals=ids.filter(x=>m.medals.includes(x)||earned.includes(x));m.clears++;next.processed.push(r.runId);
  let candidate=next;
  if(root.NyanCloudStorage&&!st.test||d.ledger){const prior=withLedger(d);candidate=normalize({...prior,ledger:{base:prior.ledger.base,events:{...prior.ledger.events,[r.runId]:{mode:r.difficulty,medals:earned}}}})}
  const saved=st.save(candidate);return {added,mode:r.difficulty,complete:m.medals.length===9,title:saved.title,unlocked:MODES.filter(k=>unlocked(saved,k))};
 }
 const api={MODES,LABELS,MEDALS,KEY,TEST_KEY,fresh,normalize,mergeProgress,withLedger,unlocked,store,createRun,visit,snapshot,qualify,complete};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NyanProgress=api;
})(typeof globalThis!=='undefined'?globalThis:this);

return module.exports})();
// Explicit key allowlist, never upload debug, guest names or ranking queues.
function cubeSlots(prefix){
 const k=s=>prefix+'-'+s, parse=(d,key)=>JSON.parse(d[k(key)]), has=(d,key)=>Object.hasOwn(d,k(key));
 const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
 const result=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(x);
 const seed=x=>typeof x==='string'&&/^[A-Za-z0-9]{4,16}$/.test(x);
 const positions=x=>Array.isArray(x)&&x.length<=5000&&x.every(p=>p===null||Array.isArray(p)&&p.length===3&&p.every(v=>int(v,-100,100)));
 const validateRun=(v,uid,stage,level)=>{
  if(!v||!result(v.resultId)||v.uid!=null&&v.uid!==uid)throw Error('CUBE_OWNER_OR_ID');
  if(stage===6&&v.failed===true){if(!seed(v.seed)||!seed(v.nextSeed)||![1,2].includes(v.generator===undefined?1:v.generator)||![1,2].includes(v.nextGenerator===undefined?1:v.nextGenerator)||(v.generator===2&&v.nextGenerator===undefined))throw Error('CUBE_FAILED_MARKER');return}
  if(!int(v.stage,stage===0?0:stage,stage===0?4:stage)||!positions(v.pos)||!Array.isArray(v.screws)||!int(v.moves,0,Number.MAX_SAFE_INTEGER)||!Number.isFinite(v.ms)||v.ms<0||typeof v.done!=='boolean')throw Error('CUBE_RUN');
  if(stage===5&&(![1,2].includes(v.generator===undefined?1:v.generator)||!seed(v.seed)||v.level!==level||!Array.isArray(v.history)||v.history.length>20))throw Error('CUBE_PRACTICE');
  if(stage===6&&(!seed(v.seed)||![1,2].includes(v.generator===undefined?1:v.generator)||!int(v.floor,0,5)||v.failed!==false))throw Error('CUBE_MAOU');
 };
 const run=(suffix,stage,level)=>({keys:[k(suffix)],validate:(d,u)=>{if(has(d,suffix))validateRun(parse(d,suffix),u,stage,level)},terminal:d=>stage===6&&has(d,suffix)&&parse(d,suffix).failed===true,critical:d=>has(d,suffix)&&parse(d,suffix).done===true});
 return {
  settings:{keys:[k('maou-low'),k('maou-mute')],validate:d=>{for(const v of Object.values(d))if(typeof JSON.parse(v)!=='boolean')throw Error('CUBE_SETTING')}},
  records:{keys:['unlocked','tutorial-clear','maou-unlocked','active'].map(k),validate:d=>{
   if(has(d,'unlocked')&&!int(parse(d,'unlocked'),0,4))throw Error('CUBE_UNLOCK');
   for(const key of ['tutorial-clear','maou-unlocked'])if(has(d,key)&&typeof parse(d,key)!=='boolean')throw Error('CUBE_UNLOCK');
   if(has(d,'active')){const a=parse(d,'active');if(!a||!['tutorial','practice','maou'].includes(a.mode)||a.mode==='practice'&&!int(a.level,1,10))throw Error('CUBE_ACTIVE')}
  },critical:(d,key)=>key!==k('active')},
  tutorial:run('run',0),maou:run('maou',6),...Object.fromEntries(Array.from({length:10},(_,i)=>['practice-'+(i+1),run('practice-'+(i+1),5,i+1)]))
 };
}

// Preserve original Map/Set representation, generations, and validators.
function dungeonSlots(S,P){
 const a=S.KEY,p=P.KEY,audio='nyan-dungeon-audio-v1',bob='nyan-dungeon-bob';
 function adventure(d,uid){if(!Object.hasOwn(d,a))return null;const raw=d[a];if(raw.length>3500000)throw Error('ADVENTURE_LIMIT');const v=S.validate(S.unpack(raw));const owner=v.run?.portalUid??v.portalUid??null;if(owner!==null&&owner!==uid)throw Error('ADVENTURE_OWNER');return v}
 const parse=(d,k)=>Object.hasOwn(d,k)?JSON.parse(d[k]):null;
 return {
  adventure:{keys:[a],validate:adventure,encode:d=>d[a]??'null',decode:s=>s==='null'?{}:{[a]:s},terminal:d=>{const raw=d[a];return !raw||['dead','discarded'].includes(S.unpack(raw).status)},critical:d=>{const raw=d[a];return !!raw&&S.unpack(raw).status==='finished'}},
  records:{keys:[p],validate:d=>{if(!Object.hasOwn(d,p))return;const v=parse(d,p);if(!v||v.version!==1||!v.modes||!Array.isArray(v.processed))throw Error('INVALID_PROGRESS');for(const k of P.MODES){const m=v.modes[k];if(!m||!Number.isSafeInteger(m.clears)||m.clears<0||!Array.isArray(m.medals)||!m.medals.every(x=>P.MEDALS.some(y=>y[0]===x)))throw Error('INVALID_MEDALS')}if(!v.processed.every(x=>typeof x==='string'&&x.length<=128))throw Error('INVALID_RUN_IDS');P.normalize(v);},merge:(a,b)=>({[p]:JSON.stringify(P.mergeProgress(JSON.parse(a[p]??'null'),JSON.parse(b[p]??'null')))}),critical:()=>true},
  settings:{keys:[audio,bob],validate:d=>{if(Object.hasOwn(d,bob)&&!['on','off'].includes(d[bob]))throw Error('INVALID_BOB');if(Object.hasOwn(d,audio)){const v=parse(d,audio);if(!v||typeof v!=='object')throw Error('INVALID_AUDIO');for(const k of ['bgm','se'])if(typeof v[k]!=='number'||!Number.isFinite(v[k])||v[k]<0||v[k]>100)throw Error('INVALID_VOLUME');for(const k of ['bgmMute','seMute','mute'])if(typeof v[k]!=='boolean')throw Error('INVALID_AUDIO')}}}
 };
}


const score=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0||n>1000000000)throw Error('INVALID_SCORE');return n};
const groups={jara:'にゃんじゃら！',pazu:'にゃんぱず！',cross:'にゃんクロス',hunt:'にゃんハント！',cube:'にゃんキューブ！',dungeon:'にゃんジョン！！'};
export const GAME_NAMES=groups;
export function scanLegacy(storage,uid){
 if(!uid)throw Error('OWNER_REQUIRED');
 const rows=[];
 const add=(game,slot,keys,build,{advanced=false}={})=>{
  const raw=Object.fromEntries(keys.map(k=>[k,storage.getItem(k)]).filter(([,v])=>v!==null));
  if(!Object.keys(raw).length)return;
  const scoped=advanced?'nyan-advanced-v1:'+game+':'+uid+':'+slot:'nyan-cloud-profile-v1:'+game+':'+slot+':'+uid;
  try{const result=build(raw);if(result===null)return;rows.push({game,slot,raw,scoped,...result})}catch(e){rows.push({game,slot,raw,scoped,error:e.message})}
 };
 const json=(raw,k,f=null)=>Object.hasOwn(raw,k)?JSON.parse(raw[k]):f;
 const profile=v=>({payload:JSON.stringify(v),status:'active'});
 for(const [game,key] of [['jara','donjara-muted'],['pazu','nyanpazu-muted']])add(game,'settings',[key],r=>{if(!['0','1'].includes(r[key]))throw Error('INVALID_SETTING');return profile({muted:r[key]==='1'})});
 add('pazu','records',['nyanpazu-v1-best-endless','nyanpazu-v1-best-timed'],r=>profile({endless:score(r['nyanpazu-v1-best-endless']??0),timed:score(r['nyanpazu-v1-best-timed']??0)}));
 add('cross','settings',['nyancross-config'],r=>profile(configNorm(json(r,'nyancross-config'))));
 add('cross','records',['nyancross-book','nyancross-bests'],r=>profile(crossRecordsNorm({collection:json(r,'nyancross-book',[]),bests:json(r,'nyancross-bests',{})})));
 for(const [slot,key] of [['normal','nyancross-save'],['color','nyancross-color-save'],['demon','nyancross-demon-save']])add('cross',slot,[key],r=>{const v=json(r,key);if(v===null)return null;if(v.portal?.playerUid&&v.portal.playerUid!==uid)throw Error('OTHER_OWNER');return profile(crossRunNorm(v,slot))});
 const huntKeys=stageList.map(st=>'nyan-hunt-v02:'+uid+(st.id==='park'?'':':'+st.id));
 add('hunt','records',huntKeys,r=>profile(huntRecordsNorm(Object.fromEntries(stageList.map((st,i)=>[st.id,json(r,huntKeys[i],null)])))));
 for(const [game,slots] of [['cube',cubeSlots('nyan-cube-v01')],['dungeon',dungeonSlots(S,P)]]){
  for(const [slot,def] of Object.entries(slots))add(game,slot,def.keys,r=>{
   if(game==='dungeon'&&slot==='adventure'&&storage.getItem(S.FAULT)!==null)throw Error('LEGACY_SAVE_FAULT');
   def.validate(r,uid);
   return {payload:def.encode?def.encode(r):JSON.stringify(r),status:def.terminal?.(r)?'tombstone':'active'};
  },{advanced:true});
 }
 return rows;
}
