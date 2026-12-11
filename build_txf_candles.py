"""Only public TAIFEX TX futures; no personal account or positions."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlencode
import calendar,csv,io,json,math,re,time

SITE='https://www.taifex.com.tw/cht/3/futDataDown'
DEST=Path(__file__).with_name('txf-candles.json')
COLUMNS=('open','high','low','close')
def valid_candle(vals):
 return all(math.isfinite(v) and v>0 for v in vals) and vals[2]<=min(vals[0],vals[3])<=max(vals[0],vals[3])<=vals[1]
def parse(content):
 rows={}
 for row in csv.reader(io.StringIO(content.decode('cp950'))):
  if len(row)<18 or row[1].strip()!='TX' or not re.fullmatch(r'\d{6}',contract:=row[2].strip()):continue
  try:
   d=date.fromisoformat(row[0].strip().replace('/','-')).isoformat()
   prices=tuple(float(x.strip().replace(',','')) for x in row[3:7])
   session=row[17].strip()
   if session not in ('一般','盤後') or not valid_candle(prices):continue
   rows.setdefault(d,{}).setdefault(contract,{})[session]=prices
  except (ValueError,IndexError):continue
 result=[]
 for d,sessions in sorted(rows.items()):
  # Earliest monthly contract with a published day close for that trading date.
  months=sorted(k for k,v in sessions.items() if '一般' in v)
  if not months:continue
  month=months[0];q=sessions[month];day=q['一般'];night=q.get('盤後')
  # Use only the day session if TAIFEX has no night session for this date/contract.
  v=(night[0],max(night[1],day[1]),min(night[2],day[2]),day[3]) if night else day
  result.append(dict(date=d,contract=month,**dict(zip(COLUMNS,v))))
 return result
def fetch_month(details):
 year,month,today=details
 start=date(year,month,1)
 end=min(today,date(year,month,calendar.monthrange(year,month)[1]))
 if start>end:return []
 q=urlencode({'down_type':'1','commodity_id':'TX','queryStartDate':start.strftime('%Y/%m/%d'),'queryEndDate':end.strftime('%Y/%m/%d')})
 for retry in range(2):
  try:
   with urlopen(Request(SITE+'?'+q,headers={'User-Agent':'Mozilla/5.0'}),timeout=18) as resp:
    body=resp.read(2*1024*1024)
   out=[r for r in parse(body) if start.isoformat()<=r['date']<=end.isoformat()]
   print(f'{year}-{month:02}',len(out),flush=True)
   return out
  except Exception as e:
   if retry==1:print(f'{year}-{month:02} failed: {e}',flush=True)
   else:time.sleep(1)
 return []
def main():
 today=datetime.now(ZoneInfo('Asia/Taipei')).date()
 prior=json.loads(DEST.read_text()).get('candles',[]) if DEST.exists() else []
 total=today.year*12+today.month-1
 n=15 if not prior else 2
 months=[(*((v//12,v%12+1)),today) for v in range(total-n+1,total+1)]
 with ThreadPoolExecutor(max_workers=4) as pool:new=[j for batch in pool.map(fetch_month,months) for j in batch]
 if not new:raise SystemExit('No verified official candles; existing file unchanged.')
 combined={x['date']:x for x in [*prior,*new]}
 out={'symbol':'WTX&','currency':'TWD','source':'臺灣期貨交易所｜臺股期貨 TX','series_note':'逐交易日取當日近月合約，合併有資料的夜盤與日盤；連續近月未調整換月價差。','incomplete':False,'candles':[combined[d] for d in sorted(combined)[-1300:]]}
 tmp=DEST.with_suffix('.tmp');tmp.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n');tmp.replace(DEST)
 print(len(out['candles']),out['candles'][-1],flush=True)
if __name__=='__main__':main()
