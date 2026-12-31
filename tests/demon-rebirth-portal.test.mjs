import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('const games = ['));
assert.ok(script,'actual portal catalog script present');
const CUBE='https://anmilited.github.io/nyan-cube/';
const GALAXY=CUBE+'galaxy/';
const REBIRTH=CUBE+'demon-rebirth/';
const normalUrls={
 jara:'https://anmilited.github.io/ann-donjara/',pazu:'https://anmilited.github.io/nyanpazu/',
 cross:'https://anmilited.github.io/nyancross/',hunt:'https://anmilited.github.io/nyan-hunt/',
 cube:CUBE,dungeon:'https://anmilited.github.io/nyan-dungeon/',play:'https://anmilited.github.io/nyan-play/'
};

class Elem{
  constructor(tag,cls=''){this.tagName=tag;this.className=cls;this.children=[];this.dataset={};this.attributes={};this.textContent='';this.hidden=false;this.open=false;this.style={setProperty(){}};this.listeners={};this.scrolls=[];this.classList={toggle(){}};}
  append(...kids){this.children.push(...kids);}
  replaceChildren(...kids){this.children=kids;}
  setAttribute(k,v){this.attributes[k]=v;}
  addEventListener(k,v){this.listeners[k]=v;}
  scrollIntoView(o){this.scrolls.push(o);}
  closest(s){return s==='a[data-game-id][data-normal-url]'&&this.tagName==='a'&&this.dataset.gameId&&this.dataset.normalUrl?this:null;}
}
const flatten=e=>[e,...e.children.flatMap(flatten)];
function setup(){
  const ids=Object.fromEntries(['games','count','empty','np-ready','np-guest','np-profile','np-title','bulk-migration-settings','bulk-migration','bulk-migration-notice'].map(k=>[k,new Elem('div')]));
  const filters=['all','solo','multi'].map(f=>{const e=new Elem('button');e.dataset.filter=f;return e;});
  const listeners={};
  const document={
    createElement:t=>new Elem(t),createElementNS:(_n,t)=>new Elem(t),
    querySelector:s=>ids[s.slice(1)],getElementById:id=>ids[id],
    querySelectorAll:s=>s==='.filter'?filters:s==='a[data-game-id][data-normal-url]'?flatten(ids.games).filter(e=>e.closest(s)):[],
    addEventListener:(n,v)=>{listeners[n]=v;}
  };
  const win={nyanBulkGate:undefined,addEventListener:(n,v)=>{listeners[n]=v;}};
  ids['np-ready'].hidden=true;ids['np-guest'].hidden=true;ids['np-profile'].hidden=true;
  const {context}=runInNewContext(script+'\n;({context:{games,render,cloudGameUrl,card,refreshGameLinks}});',{document,window:win,URL});
  return {ids,filters,listeners,win,context};
}
const anchors=s=>flatten(s.ids.games).filter(e=>e.tagName==='a');
const mainMap=s=>Object.fromEntries(anchors(s).filter(e=>e.dataset.gameId).map(e=>[e.dataset.gameId,e.href]));
const extras=s=>anchors(s).filter(e=>!e.dataset.gameId);
const configure=(s,kind,gate)=>{s.ids['np-ready'].hidden=kind==='loading';s.ids['np-guest'].hidden=kind!=='guest';s.ids['np-profile'].hidden=kind!=='profile';s.win.nyanBulkGate=gate;s.context.refreshGameLinks();};
function checkExtras(s){
 const x=extras(s);assert.equal(x.length,2);
 assert.equal(x[0].href,GALAXY);assert.equal(x[1].href,REBIRTH);
 assert.match(x[1].textContent,/魔王再誕であそぶ/);assert.match(x[1].attributes['aria-label'],/魔王再誕/);
 assert.ok(!x[1].dataset.gameId&&!x[1].dataset.normalUrl);
 assert.equal(new URL(x[1].href).search,'');
 const notes=flatten(s.ids.games).filter(e=>e.tagName==='p');
 assert.ok(notes.some(e=>e.className==='rebirth-save-note'&&/別保存/.test(e.textContent)&&/自動移行されません/.test(e.textContent)));
}

test('actual catalog: seven unchanged game IDs/normal URLs, mode ordering and new standalone launch',()=>{
 const s=setup();const list=Array.from(s.context.games,g=>[g.id,g.number,g.url]);
 assert.equal(list.length,7);
 assert.deepEqual(list,Object.keys(normalUrls).map((k,i)=>[k,i+1,normalUrls[k]]));
 assert.equal(s.ids.count.textContent,'7 タイトル');
 const c=s.context.games.find(g=>g.id==='cube');
 assert.equal(c.galaxyUrl,GALAXY);assert.equal(c.rebirthUrl,REBIRTH);assert.ok(c.tags.includes('魔王モード'));
 checkExtras(s);
});

test('guest, auth loading, ready profile, migration pending and blocked profiles preserve normal gates; standalone launch is unaffected',()=>{
 const s=setup();
 configure(s,'guest',{phase:'guest',blocked:[]});
 assert.deepEqual(mainMap(s),normalUrls);checkExtras(s);
 configure(s,'loading',undefined);
 assert.deepEqual(mainMap(s),Object.fromEntries(Object.keys(normalUrls).map(k=>[k,k==='play'?normalUrls[k]:'#np-title'])));checkExtras(s);
 configure(s,'profile',{phase:'ready',blocked:[]});
 assert.deepEqual(mainMap(s),Object.fromEntries(Object.keys(normalUrls).map(k=>[k,k==='play'?normalUrls[k]:normalUrls[k]+'?cloud-sync-preview=1'])));checkExtras(s);
 configure(s,'profile',{phase:'ready',blocked:['cube','jara']});
 assert.deepEqual(mainMap(s),Object.fromEntries(Object.keys(normalUrls).map(k=>[k,['cube','jara'].includes(k)?'#np-title':k==='play'?normalUrls[k]:normalUrls[k]+'?cloud-sync-preview=1'])));checkExtras(s);
 assert.match(anchors(s).find(a=>a.dataset.gameId==='cube').textContent,/先にデータを引き継ぐ/);
 configure(s,'profile',{phase:'migrating',blocked:[]});
 assert.deepEqual(mainMap(s),Object.fromEntries(Object.keys(normalUrls).map(k=>[k,k==='play'?normalUrls[k]:'#np-title'])));checkExtras(s);
 configure(s,'profile',{phase:'error',blocked:[]});checkExtras(s);
});

test('click gate stays on base Cube and does not intercept or rewrite standalone links',()=>{
 const s=setup();configure(s,'profile',{phase:'ready',blocked:['cube']});
 const cube=anchors(s).find(a=>a.dataset.gameId==='cube');
 let prevented=0;
 s.listeners.click({target:cube,preventDefault(){prevented++;}});
 assert.equal(prevented,1);assert.equal(cube.href,'#np-title');assert.equal(s.ids['bulk-migration-settings'].open,true);
 for(const a of extras(s))s.listeners.click({target:a,preventDefault(){prevented++;}});
 assert.equal(prevented,1);checkExtras(s);
 configure(s,'profile',{phase:'ready',blocked:[]});
 s.listeners.click({target:cube,preventDefault(){prevented++;}});
 assert.equal(cube.href,CUBE+'?cloud-sync-preview=1');assert.equal(prevented,1);
});

test('filter controls and accessible no-script fallback preserve the same launch taxonomy',()=>{
 const s=setup();configure(s,'guest',{phase:'guest',blocked:[]});
 for(const f of s.filters){f.listeners.click();if(f.dataset.filter==='solo') {
   assert.equal(s.ids.count.textContent,'6 タイトル');checkExtras(s);
 }else if(f.dataset.filter==='multi') {
   assert.equal(s.ids.count.textContent,'2 タイトル');assert.deepEqual(Object.keys(mainMap(s)).sort(),['jara','pazu']);assert.equal(extras(s).length,0);
 }else {assert.equal(s.ids.count.textContent,'7 タイトル');checkExtras(s);}}
 const ns=html.match(/<noscript>([\s\S]*?)<\/noscript>/)[1];
 const hrefs=[...ns.matchAll(/href="([^"]+)"/g)].map(x=>x[1]).sort();
 assert.deepEqual(hrefs,[...Object.values(normalUrls),GALAXY,REBIRTH].sort());
 assert.ok(!ns.includes('cloud-sync-preview')&&!ns.includes('vercel.app'));
});