/* Public headline fetch only. No ticker, portfolio or account parameters. */
const livePublicFeeds=Object.freeze([
 ['cna-finance','中央通訊社','https://feeds.feedburner.com/rsscna/finance'],
 ['cna-tech','中央通訊社','https://feeds.feedburner.com/rsscna/technology'],
 ['ltn-finance','自由時報','https://news.ltn.com.tw/rss/business.xml'],
 ['ltn-world','自由時報','https://news.ltn.com.tw/rss/world.xml']
]);
const liveNewsOrigin='https://nber0910-bot.github.io';
const liveFeedHosts=new Set(['www.cna.com.tw','news.ltn.com.tw','ec.ltn.com.tw']);
const liveNewsAge=14*86400000;
const liveXmlDecode=s=>s.trim().replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/,'$1').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(whole,key)=>{
 if(key[0]!=='#')return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[key.toLowerCase()]??whole;
 const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):parseInt(key.slice(1),10);
 return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):whole;
});
const liveXmlField=(chunk,key)=>liveXmlDecode(chunk.match(new RegExp('<'+key+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+key+'>','i'))?.[1]||'');
export function parsePublicMedia(xml,source,now=Date.now()){
 if(!/<rss[\s>]/i.test(xml)||!/<\/rss>/i.test(xml))throw Error('RSS format missing');
 const output=[];
 for(const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  if(output.length>=60)break;
  const p=m[1], title=liveXmlField(p,'title'), href=liveXmlField(p,'feedburner:origLink')||liveXmlField(p,'link');
  const when=Date.parse(liveXmlField(p,'pubDate'));
  if(!title||!/[\u3400-\u9fff]/.test(title)||!Number.isFinite(when)||when>now+300000||now-when>liveNewsAge||/廣告|業配|工商服務|品牌專區|贊助內容/.test(title))continue;
  let u;try{u=new URL(href);}catch{continue;}
  if(u.protocol!=='https:'||u.username||u.password||!liveFeedHosts.has(u.hostname))continue;
  const dateline=source==='中央通訊社'?liveXmlField(p,'description').match(/（中央社[^）]{1,45}）/)?.[0]:undefined;
  output.push({title:title.slice(0,205),url:u.href,date:new Date(when).toISOString(),source,symbols:[],...(dateline?{dateline}:{})});
 }
 return output;
}
async function liveReadFeed(url){
 const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),5500);
 try{
  const r=await fetch(url,{redirect:'manual',signal:stop.signal,headers:{Accept:'application/rss+xml,application/xml,text/xml;q=0.9'}});
  if(!r.ok||!r.body)throw Error('source unavailable');
  const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,txt='';
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;if(size>950000){await reader.cancel();throw Error('RSS too large');}
   txt+=decoder.decode(value,{stream:true});
  }
  return txt+decoder.decode();
 }finally{clearTimeout(timer);}
}
export async function publicLiveNewsRoute(request,ctx){
 const url=new URL(request.url);
 if(request.method!=='GET'||url.pathname!=='/public-news'||url.search||request.headers.get('Origin')!==liveNewsOrigin)return new Response('Forbidden',{status:403});
 const key=new Request(url.origin+'/public-news-cache-v1');let cache;
 const response=(payload,status=200)=>Response.json(payload,{status,headers:{'Access-Control-Allow-Origin':liveNewsOrigin,'Vary':'Origin','Cache-Control':'no-store'}});
 try{cache=caches.default;const c=await cache.match(key);if(c)return response({...await c.json(),cached:true});}catch{}
 const results=await Promise.allSettled(livePublicFeeds.map(async([id,source,url])=>({id,source,items:parsePublicMedia(await liveReadFeed(url),source)})));
 const ok=results.flatMap((r,i)=>r.status==='fulfilled'?[r.value]:[]), unavailable=results.flatMap((r,i)=>r.status==='rejected'?[livePublicFeeds[i][0]]:[]);
 if(!ok.length)return response({schema:'mono-live-news-v1',unavailable,error:'即時來源暫時無法讀取'},503);
 const items=[...new Map(ok.flatMap(x=>x.items).map(a=>[a.url,a])).values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 const data={schema:'mono-live-news-v1',checked_at:new Date().toISOString(),unavailable,items,cached:false};
 if(cache)ctx.waitUntil(cache.put(key,Response.json(data,{headers:{'Cache-Control':'public,max-age=180'}})).catch(()=>{}));
 return response(data);
}
