import {getPortalSession,getPortalPlayer} from './portal-sdk.js';
export const LIVE_GAMES={jara:{title:'にゃんじゃら！',path:'ann-donjara'},pazu:{title:'にゃんぱず！',path:'nyanpazu'},cross:{title:'にゃんクロス',path:'nyancross'},cube:{title:'にゃんキューブ！',path:'nyan-cube'},dungeon:{title:'にゃんジョン！！',path:'nyan-dungeon'}};
export const LIVE_TTL=90000;
export const VIEW_TTL=90000;
const key=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(s);
const validGame=g=>Object.hasOwn(LIVE_GAMES,g);
export function watchUrl(game,owner,session){
 if(!validGame(game)||!key(owner)||!key(session))throw Error('INVALID_LIVE_LINK');
 const u=new URL('/'+LIVE_GAMES[game].path+'/',location.origin);
 u.searchParams.set('watch',session);u.searchParams.set('host',owner);
 return u.href;
}
export function parseWatchLink(url=location.href){
 const p=new URL(url).searchParams,owner=p.get('host'),session=p.get('watch');
 return key(owner)&&key(session)?{owner,session}:null;
}
export function listLive(raw,now=Date.now()){
 const out=[];
 for(const [owner,sessions] of Object.entries(raw||{})){
  if(!key(owner))continue;
  for(const [session,v] of Object.entries(sessions||{})){
   if(key(session)&&v&&validGame(v.game)&&typeof v.nickname==='string'&&typeof v.mode==='string'&&typeof v.detail==='string'&&Number.isFinite(v.updatedAt)&&v.updatedAt>=now-LIVE_TTL&&v.updatedAt<=now+60000)out.push({...v,owner,session});
  }
 }
 return out.sort((a,b)=>b.startedAt-a.startedAt||a.session.localeCompare(b.session));
}
export function countViewers(raw,now=Date.now(),owner=null){
 return Object.entries(raw||{}).filter(([uid,tabs])=>uid!==owner&&Object.values(tabs||{}).some(t=>Number.isFinite(t)&&t>=now-VIEW_TTL&&t<=now+60000)).length;
}
function clean(s,max,required=false){if(typeof s!=='string')throw Error('INVALID_LIVE_TEXT');const v=s.trim().slice(0,max);if(required&&!v)throw Error('INVALID_LIVE_TEXT');return v;}
function snapshot(state){
 const s=JSON.stringify(state);
 if(typeof s!=='string'||s.length>16000||!state||typeof state!=='object'||Array.isArray(state))throw Error('INVALID_LIVE_FRAME');
 return s;
}
const dungeonModes={easy:3,normal:5,hard:10,demon:30};
const dungeonLabels=['びぎにゃー','ふつう','むずかしい','魔王'];
function dungeonSnapshot(f){
 const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b;
 const fail=()=>{throw Error('INVALID_LIVE_FRAME')};
 if(!f||f.version!==1||!Object.hasOwn(dungeonModes,f.mode)||f.total!==dungeonModes[f.mode]||!int(f.level,1,f.total)||!finite(f.hp,0,1e6)||!finite(f.maxHp,1,1e6)||f.hp>f.maxHp)fail();
 const common={version:1,kind:f.kind,mode:f.mode,level:f.level,total:f.total,hp:f.hp,maxHp:f.maxHp};
 if(f.kind==='explore'){
  if(!int(f.width,1,64)||!int(f.height,1,64)||!int(f.x,0,f.width-1)||!int(f.z,0,f.height-1)||!int(f.dir,0,3)||!Array.isArray(f.cells)||f.cells.length>4096||!f.cells.every(c=>Array.isArray(c)&&c.length===2&&int(c[0],0,f.width-1)&&int(c[1],0,f.height-1))||!Array.isArray(f.events)||f.events.length>256||!f.events.every(e=>e&&int(e.x,0,f.width-1)&&int(e.z,0,f.height-1)&&['entry','exit','merchant','opened','chest','gate','hint','trap'].includes(e.kind)))fail();
  if(f.encounter!=null&&(!['slime','bat','golem','mimic'].includes(f.encounter.type)||typeof f.encounter.name!=='string'||f.encounter.name.length>80))fail();
  return snapshot({...common,x:f.x,z:f.z,dir:f.dir,width:f.width,height:f.height,cells:f.cells.map(c=>[c[0],c[1]]),events:f.events.map(e=>({x:e.x,z:e.z,kind:e.kind})),encounter:f.encounter?{type:f.encounter.type,name:f.encounter.name}:null});
 }
 if(f.kind!=='boss'||!['easy','normal','hard','demon','hard_slime','hard_golem','demon_slime','demon_golem','demon_dragon'].includes(f.boss)||!finite(f.bossHP,0,1e6)||!finite(f.maxBoss,1,1e6)||f.bossHP>f.maxBoss||!int(f.bars,1,20)||!['ready','running','paused','item','countdown','intro','won','lost'].includes(f.phase)||!finite(f.time,0,1e9)||!finite(f.combo,0,1e9)||!finite(f.gauge,0,100)||typeof f.berserk!=='boolean'||!Array.isArray(f.notes)||f.notes.length>64||!f.notes.every(n=>n&&['attack','guard','special','heal','item'].includes(n.kind)&&int(n.lane,0,3)&&finite(n.at,0,1e9)&&finite(n.lead,1,10000)))fail();
 const e=f.last;
 if(e!=null&&(!['judgment','enemy','heal','won','lost','berserk'].includes(e.type)||!finite(e.time,0,1e9)||![null,'perfect','good','miss'].includes(e.grade)))fail();
 const last=e?{type:e.type,grade:e.grade,kind:['attack','guard','special','heal','item'].includes(e.kind)?e.kind:null,time:e.time,damage:finite(e.damage,0,1e9)?e.damage:0,healed:finite(e.healed,0,1e9)?e.healed:0}:null;
 return snapshot({...common,boss:f.boss,bossHP:f.bossHP,maxBoss:f.maxBoss,bars:f.bars,phase:f.phase,time:f.time,combo:f.combo,gauge:f.gauge,berserk:f.berserk,notes:f.notes.map(n=>({kind:n.kind,lane:n.lane,at:n.at,lead:n.lead})),last});
}
function publicSnapshot(game,state){
 if(game==='dungeon')return dungeonSnapshot(state);
 if(game!=='cube')return snapshot(state);
 const f=state;
 if(!f||f.version!==1||f.mode!=='maou'||!Number.isInteger(f.floor)||f.floor<1||f.floor>5||!Number.isInteger(f.total)||f.total<1||f.total>8000||!Number.isInteger(f.removed)||f.removed<0||f.removed>f.total||!Number.isFinite(f.seconds)||f.seconds<0||!['playing','failed','clear'].includes(f.status))throw Error('INVALID_LIVE_FRAME');
 return snapshot({version:1,mode:'maou',floor:f.floor,total:f.total,removed:f.removed,seconds:f.seconds,status:f.status});
}
// One publisher per match. Only explicit opt-in; send public render state, never engine state.
export async function startBroadcast({game,mode,detail='',state,playerUid}){
 if(!validGame(game)||(game==='cube'&&mode!=='魔王モード')||(game==='dungeon'&&!dungeonLabels.includes(mode)))throw Error('INVALID_LIVE_GAME');
 const {auth,db,api}=await getPortalSession(),p=await getPortalPlayer();
 if(!p||p.uid!==playerUid)return null;
 const owner=p.uid,session=crypto.randomUUID(),path=owner+'/'+session;
 const meta=api.ref(db,'liveSessions/'+path),frame=api.ref(db,'liveFrames/'+path);
 const connected=api.ref(db,'.info/connected');
 let active=true,ready=false,epoch=0,queue=Promise.resolve(),timer=null,disconnectFns=[],stops=[],lastFrame=0,pending=null;
 let label=clean(detail,100),payload=publicSnapshot(game,state),name=clean(mode,40,true);
 const startedAt=Date.now();
 const same=()=>auth.currentUser?.uid===owner;
 const publish=async()=>{if(!active||!ready||!same())return;await api.set(meta,{game,mode:name,detail:label,nickname:p.nickname,startedAt,updatedAt:api.serverTimestamp()});};
 const send=async()=>{if(!active||!ready||!same())return;await api.set(frame,{payload,updatedAt:api.serverTimestamp()});lastFrame=Date.now();};
 const enqueue=fn=>{queue=queue.catch(()=>{}).then(fn);return queue;};
 const log=e=>console.warn('NYAN live',e?.code||e?.message||e);
 let resolveFirst,rejectFirst,first=true;
 const initial=new Promise((res,rej)=>{resolveFirst=res;rejectFirst=rej;});
 const timeout=setTimeout(()=>{if(first){first=false;rejectFirst(Error('LIVE_CONNECT_TIMEOUT'));}},15000);
 const close=async()=>{if(!active)return;active=false;ready=false;epoch++;clearTimeout(timeout);clearTimeout(pending);clearInterval(timer);for(const stop of stops)stop();if(first){first=false;rejectFirst(Error('LIVE_CLOSED'));}await enqueue(async()=>{if(same()){await Promise.allSettled([api.remove(meta),api.remove(frame)]);await Promise.allSettled(disconnectFns.map(x=>x.cancel()));}});};
 stops.push(api.onValue(connected,s=>{
  const e=++epoch;ready=false;if(!s.val()||!active||!same())return;
  enqueue(async()=>{if(!active||e!==epoch||!same())return;
   const md=api.onDisconnect(meta),fd=api.onDisconnect(frame);await Promise.all([md.remove(),fd.remove()]);disconnectFns=[md,fd];if(!active||e!==epoch||!same())return;
   ready=true;await publish();await send();if(first){first=false;clearTimeout(timeout);resolveFirst();}
  }).catch(err=>{ready=false;if(first){first=false;clearTimeout(timeout);rejectFirst(err);}else log(err);});
 }));
 stops.push(api.onAuthStateChanged(auth,u=>{if(u?.uid!==owner)close().catch(log);}));
 timer=setInterval(()=>enqueue(publish).catch(log),20000);
 try{await initial;}catch(e){close().catch(log);throw e;}
 return {owner,session,url:watchUrl(game,owner,session),
  update(next,detailText){if(!active)return;payload=publicSnapshot(game,next);if(detailText!==undefined)label=clean(detailText,100);if(pending===null)pending=setTimeout(()=>{pending=null;enqueue(send).catch(log);},Math.max(0,1000-(Date.now()-lastFrame)));},
  stop:close};
}
// Registered viewers only. Independent from match participation; presence per tab, counts unique players.
export async function watchBroadcast({game,owner,session,onFrame,onStatus=()=>{}}){
 if(!validGame(game)||!key(owner)||!key(session))throw Error('INVALID_LIVE_LINK');
 const {auth,db,api}=await getPortalSession(),p=await getPortalPlayer();
 if(!p){onStatus('login_required');return null;}
 const path=owner+'/'+session,meta=api.ref(db,'liveSessions/'+path),frame=api.ref(db,'liveFrames/'+path);
 const presence=api.ref(db,'liveViewers/'+path+'/'+p.uid+'/'+crypto.randomUUID());
 let active=true,live=false,connected=false,lastMeta=null,unframe=null,stops=[],disco=null,timer,expiry,chain=Promise.resolve();
 const same=()=>auth.currentUser?.uid===p.uid;
 const status=s=>{if(active)onStatus(s);};
 const queue=fn=>{chain=chain.catch(()=>{}).then(fn);return chain;};
 const drop=()=>queue(async()=>{if(same()){await api.remove(presence).catch(()=>{});await disco?.cancel().catch(()=>{});}});
 const beat=()=>queue(async()=>{if(!active||!live||!connected||!same()||p.uid===owner)return;disco=api.onDisconnect(presence);await disco.remove();if(active&&live&&connected&&same())await api.set(presence,api.serverTimestamp());}).catch(()=>{});
 const close=async()=>{if(!active)return;active=false;clearInterval(timer);clearInterval(expiry);unframe?.();for(const u of stops)u();await drop();};
 function check(){
  const v=lastMeta,now=Date.now();
  const ok=v?.game===game&&Number.isFinite(v.updatedAt)&&now-v.updatedAt<=LIVE_TTL&&v.updatedAt<=now+60000;
  if(!ok){if(live){live=false;unframe?.();unframe=null;drop();}status('ended');return;}
  if(!live){live=true;status('live');unframe=api.onValue(frame,s=>{if(!active||!live)return;const x=s.val();if(!x||typeof x.payload!=='string')return;try{onFrame(JSON.parse(x.payload),x.updatedAt);}catch{status('invalid_frame');}},()=>status('unavailable'));beat();}
 }
 stops.push(api.onValue(meta,s=>{lastMeta=s.val();check();},()=>{lastMeta=null;check();status('unavailable');}));
 stops.push(api.onValue(api.ref(db,'.info/connected'),s=>{connected=!!s.val();if(connected)beat();else status('reconnecting');}));
 stops.push(api.onAuthStateChanged(auth,u=>{if(u?.uid!==p.uid){status('login_required');close();}}));
 timer=setInterval(beat,20000);expiry=setInterval(check,5000);
 return {stop:close};
}
