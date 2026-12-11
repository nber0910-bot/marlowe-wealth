"""Read-only public NAV history for the four already configured TWD classes."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from pathlib import Path
import json, math, re
from urllib.request import urlopen, Request
from zoneinfo import ZoneInfo

SOURCES={
 "FUBON_SP500":("https://www.fubon.com/asset-management/fund/info/value?Fd=106A&range=3","fubon","富邦標普500指數基金-A類型（新臺幣）"),
 "FUBON_NASDAQ100":("https://www.fubon.com/asset-management/fund/info/value?Fd=107A&range=3","fubon","富邦NASDAQ-100指數基金-A類型（新臺幣）"),
 "YUANTA_NEW":("https://www.yuantafunds.com/myfund/information/1013","yuanta","元大新主流基金-新台幣A類型"),
 "YUANTA_DIV":("https://www.yuantafunds.com/myfund/information/1202","yuanta","元大台灣高股息優質龍頭基金-新台幣A類型不配息"),
}
def source_rows(html,kind,label):
 if kind=="fubon":
  match=re.search(r"var\s+PNavStr\s*=\s*'([0-9.,]+)'",html)
  if not match: raise ValueError("Fubon NAV series missing")
  parts=match[1].split(",")
  if len(parts)%4: raise ValueError("Invalid Fubon NAV series")
  return [(f"{yy}-{int(mm):02d}-{int(dd):02d}",v) for yy,mm,dd,v in zip(parts[0::4],parts[1::4],parts[2::4],parts[3::4])]
 match=re.search(r'<script[^>]+id="__NUXT_DATA__"[^>]*>([\s\S]*?)</script>',html)
 if not match:raise ValueError("Yuanta NAV series missing")
 graph=json.loads(match[1]);group=next(x for x in graph if isinstance(x,dict) and {'NAV','HISTORY','ADJUST_MSG'}<=x.keys())
 rows=(graph[x] for x in graph[group['NAV']])
 return [(graph[r['NAV_DATE_FORMATED']].replace('/','-'),graph[r['NAV_B']]) for r in rows if graph[r['FUND_SH_NM']]==label]
def read_item(pair):
 key,(url,kind,label)=pair
 try:
  with urlopen(Request(url,headers={"User-Agent":"Mozilla/5.0"}),timeout=18) as src:html=src.read(8*1024*1024).decode('utf-8')
  today=datetime.now(ZoneInfo("Asia/Taipei")).date(); rows={}
  for d,raw in source_rows(html,kind,label):
   dt=date.fromisoformat(d); v=float(raw)
   if dt<=today and math.isfinite(v) and v>0:rows[d]=v
  if len(rows)<61:raise ValueError(f"Only {len(rows)} distinct NAVs")
  if (today-date.fromisoformat(max(rows))).days>7:raise ValueError("Official NAV history is stale")
  result=[{'date':d,'value':rows[d]} for d in sorted(rows)[-90:]]
  print(key,len(rows),result[-1],flush=True)
  return key,{'currency':'TWD','source':url,'class':label,'daily_closes':result}
 except Exception as e:
  print(key,'ERROR',type(e).__name__,str(e),flush=True)
  return key,None
def main():
 with ThreadPoolExecutor(max_workers=4) as pool:new=dict(pool.map(read_item,SOURCES.items()))
 out=Path(__file__).with_name('fund-history.json')
 old=json.loads(out.read_text()).get('funds',{}) if out.exists() else {}
 result={k:new.get(k) or old.get(k) for k in SOURCES if new.get(k) or old.get(k)}
 if not any(new.values()):raise SystemExit('No official source updated; file unchanged.')
 tmp=out.with_suffix('.tmp')
 tmp.write_text(json.dumps({'schema':'mono-public-fund-nav-v1','funds':result},ensure_ascii=False,separators=(',',':'))+'\n')
 tmp.replace(out)
if __name__=='__main__':main()
