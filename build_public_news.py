"""Shared public sources only. Never opens, reads, or queries any portfolio data."""
import concurrent.futures
import datetime as dt
import email.utils
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urlparse
from zoneinfo import ZoneInfo
import xml.etree.ElementTree as ET

NOW=dt.datetime.now(dt.timezone.utc)
OUT=Path(__file__).with_name('public-news.json')
MOPS='https://mops.twse.com.tw/mops/web/index'
SOURCES={
 'twse':'https://openapi.twse.com.tw/v1/opendata/t187ap04_L',
 'fed':'https://www.federalreserve.gov/feeds/press_monetary.xml',
 'sec':'https://www.sec.gov/news/pressreleases.rss',
 'cftc':'https://www.cftc.gov/RSS/RSSGP/rssgp.xml',
 'filings':'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&count=100&output=atom',
 'tickers':'https://www.sec.gov/files/company_tickers.json',
}
NAMES={'twse':'公開資訊觀測站','fed':'美國聯準會','sec':'美國 SEC 公告','cftc':'美國 CFTC 公告','filings':'美國 SEC｜公司重大事件申報'}
HOSTS={'mops.twse.com.tw','www.federalreserve.gov','www.sec.gov','www.cftc.gov'}

def fetch(pair):
 key,url=pair
 try:
  if len(sys.argv)>1:
   filename={'filings':'atom'}.get(key,key)
   b=(Path(sys.argv[1])/filename).read_bytes()
  else:
   b=subprocess.run(['curl','--fail','--silent','--show-error','--location','--max-redirs','2','--proto','=https','--proto-redir','=https','--retry','1','--max-time','16','--max-filesize','6000000','-A','MONO Wealth public market news feed (nber0910-bot.github.io/marlowe-wealth)',url],check=True,capture_output=True,timeout=40).stdout
  return key,b
 except Exception as exc:
  print(f'{key}: public source unavailable ({type(exc).__name__})',file=sys.stderr)
  return key,None

def iso(date):
 return date.astimezone(dt.timezone.utc).isoformat(timespec='seconds')
def item(k,title,url,date,codes=None,**extra):
 u=urlparse(url)
 if u.scheme!='https' or u.hostname not in HOSTS or u.username or u.password: return None
 if not title or not date or not date.tzinfo or date>NOW+dt.timedelta(minutes=5) or NOW-date>dt.timedelta(days=14):return None
 return {'title':' '.join(title.split())[:205],'url':url,'date':iso(date),'source':NAMES[k],
  'symbols':list(dict.fromkeys(codes or []))[:12],**extra}

def parse(data,k,tickers):
 if k=='twse':
  for r in json.loads(data):
   try:
    d=str(r['發言日期']);t=str(r['發言時間']).strip().zfill(6);code=str(r['公司代號']).strip()
    pd=dt.datetime(int(d[:-4])+1911,int(d[-4:-2]),int(d[-2:]),int(t[:2]),int(t[2:4]),int(t[4:]),tzinfo=ZoneInfo('Asia/Taipei'))
    yield item(k,(r.get('主旨 ') or r.get('主旨') or '').strip(),MOPS,pd,[code],reference=r.get('公司名稱','')+' '+code,detail='mops')
   except (ValueError,TypeError,KeyError):continue
  return
 root=ET.fromstring(data)
 if k=='filings':
  ns={'a':'http://www.w3.org/2005/Atom'}
  for e in root.findall('a:entry',ns):
   try:
    title=e.findtext('a:title','',ns)
    link=e.find('a:link[@rel="alternate"]',ns)
    href=link.get('href','') if link is not None else ''
    m=re.search(r'/Archives/edgar/data/(\d+)/',href)
    if not m:continue
    codes=tickers.get(int(m[1]),[])
    if not codes:continue
    date=dt.datetime.fromisoformat(e.findtext('a:updated','',ns))
    event_items=list(dict.fromkeys(re.findall(r'\bItem (\d\.\d{2})\s*:',e.findtext('a:summary','',ns))))[:15]
    yield item(k,title,href,date,codes,event_items=event_items)
   except (ValueError,TypeError):continue
 else:
  for e in root.findall('./channel/item'):
   try:yield item(k,e.findtext('title',''),e.findtext('link','').strip(),email.utils.parsedate_to_datetime(e.findtext('pubDate','')))
   except (ValueError,TypeError):continue

def main():
 with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
  got=dict(pool.map(fetch,SOURCES.items()))
 status={};new=[]
 tickers={}
 try:
  for r in json.loads(got['tickers']).values():tickers.setdefault(int(r['cik_str']),[]).append(str(r['ticker']))
 except (ValueError,AttributeError,TypeError,KeyError):pass
 for k in NAMES:
  try:
   if not got[k] or (k=='filings' and not tickers):raise ValueError('missing source')
   adds=[x for x in parse(got[k],k,tickers) if x]
   new.extend(adds);status[k]=len(adds)
  except (ValueError,ET.ParseError,TypeError,AttributeError):
   status[k]=None
 if not any(n is not None for n in status.values()):raise SystemExit('No source succeeded; existing file left intact')
 try:old=json.loads(OUT.read_text()).get('items',[])
 except (ValueError,OSError,AttributeError):old=[]
 result={}
 for a in [*new,*old]:
  if (NOW-dt.datetime.fromisoformat(a['date'])).days>=14:continue
  key=(a['source'],a['title'].casefold(),tuple(a['symbols'])) if a.get('detail')=='mops' else (a['url'],)
  if key not in result:result[key]=a
 rows=sorted(result.values(),key=lambda x:x['date'],reverse=True)[:3200]
 payload={'schema':'mono-public-news-v1','updated_at':iso(NOW),'unavailable':[k for k,n in status.items() if n is None],'items':rows}
 tmp=OUT.with_suffix('.tmp');tmp.write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':'))+'\n');tmp.replace(OUT)
 print(f'{len(rows)} public headlines:',status)
if __name__=='__main__':main()
