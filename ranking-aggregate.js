export function periodStart(period,now=Date.now()){
 if(period==='all')return 0;
 const jst=9*3600000,d=new Date(now+jst);
 d.setUTCHours(0,0,0,0);
 if(period==='month')d.setUTCDate(1);
 else if(period==='week')d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
 else throw new Error('INVALID_PERIOD');
 return d.getTime()-jst;
}
export function aggregateRows(raw,spec,period='all',now=Date.now()){
 const start=periodStart(period,now),rows=[];
 for(const [uid,events] of Object.entries(raw||{})){
  let value=null,nickname='',latest=-1;
  for(const e of Object.values(events||{})){
   if(!e||!Number.isSafeInteger(e.value)||!Number.isFinite(e.at)||typeof e.nickname!=='string')continue;
   if(e.at>latest){latest=e.at;nickname=e.nickname;}
   if(e.at<start||e.at>now+60000)continue;
   if(e.value<(spec.min??(spec.type==='sum'?1:0))||e.value>spec.max||(spec.ranges&&!spec.ranges.some(([lo,hi])=>e.value>=lo&&e.value<=hi)))continue;
   value=value===null?e.value:spec.type==='sum'?value+e.value:spec.type==='min'?Math.min(value,e.value):Math.max(value,e.value);
  }
  if(value!==null)rows.push({uid,nickname,value});
 }
 rows.sort((a,b)=>(spec.type==='min'?a.value-b.value:b.value-a.value)||a.nickname.localeCompare(b.nickname,'ja')||a.uid.localeCompare(b.uid));
 return rows.map((r,i)=>({...r,rank:i&&r.value===rows[i-1].value?null:i+1})).map((r,i,a)=>{if(r.rank===null){let j=i-1;while(a[j].rank===null)j--;r.rank=a[j].rank;}return r;});
}
