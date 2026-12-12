"""Build public market dates without any portfolio data. Times with a known
timezone are stored in UTC; the app renders Taiwan time."""
import datetime as dt
from zoneinfo import ZoneInfo
import re
ET=ZoneInfo('America/New_York')
TW=ZoneInfo('Asia/Taipei')
FED='https://www.federalreserve.gov/newsevents/2026-December.htm'
FOMC='https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm'
CBC='https://www.cbc.gov.tw/tw/cp-357-189514-82841-1.html'
BLS='https://www.bls.gov/schedule/2026/12_sched_list.htm'
MOPS='https://mops.twse.com.tw/mops/web/index'
MACRO={'Consumer Price Index':'美國 CPI 消費者物價指數','Producer Price Index':'美國 PPI 生產者物價指數','Employment Situation':'美國非農就業報告','Employment Cost Index':'美國就業成本指數','Job Openings and Labor Turnover Survey':'美國 JOLTS 職缺報告'}

def exact(title,kind,when,source,url,symbol=None):
 return dict(title=title,kind=kind,starts_at=when.astimezone(dt.timezone.utc).isoformat(),taipei_date=when.astimezone(TW).date().isoformat(),source=source,url=url,symbol=symbol)
def day(title,kind,date,source,url,symbol=None,end=None,note='時間待定'):
 return dict(title=title,kind=kind,taipei_date=date,source=source,url=url,symbol=symbol,end_date=end,note=note)
def build_events(bls,meetings,prior,now):
 bykey={}
 def add(r):
  if not isinstance(r,dict) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',str(r.get('taipei_date'))):return
  d=dt.date.fromisoformat(r.get('end_date') or r['taipei_date']);current=now.astimezone(TW).date()
  if current<=d<=current+dt.timedelta(days=62):bykey[(r['title'],r['taipei_date'],r.get('symbol'))]=r
 if not bls or b'BEGIN:VEVENT' not in bls:
  for r in prior:
   if r.get('source')=='美國勞工統計局':add(r)
 else:
  txt=re.sub(r'\r?\n[ \t]','',bls.decode('utf-8-sig'))
  for block in txt.split('BEGIN:VEVENT')[1:]:
   m=re.search(r'^DTSTART;TZID=(?:US-Eastern|America/New_York):(\d{8}T\d{6})\r?$',block,re.M)
   title=re.search(r'^SUMMARY:([^\r\n]+)',block,re.M)
   if not m or not title or title[1] not in MACRO:continue
   w=dt.datetime.strptime(m[1],'%Y%m%dT%H%M%S').replace(tzinfo=ET)
   url=f'https://www.bls.gov/schedule/{w.year}/{w.month:02d}_sched_list.htm'
   add(exact(MACRO[title[1]],'經濟數據',w,'美國勞工統計局',url))
 for r in prior:
  if r.get('source')=='公開資訊觀測站':add(r)
 for r in meetings:
  # Use an explicit event-date label, never the MOPS announcement date.
  head=r.get('主旨 ',r.get('主旨',''))
  if not re.search(r'(?:法人說明會|財務報告)',head) or re.search(r'取消|改期|補充|更正|業已|通過|已召開',head):continue
  detail=r.get('說明','')
  m=re.search(r'(?:召開法人說明會之日期|法人說明會日期|董事會召開日期|召開董事會日期)\s*[:：]\s*(\d{3,4})[/-](\d{1,2})[/-](\d{1,2})',detail)
  if not m:continue
  try:
   y,mo,d=map(int,m.groups());dd=dt.date(y+1911 if y<1911 else y,mo,d)
  except ValueError:continue
  clock=re.search(r'(?:召開法人說明會之時間|法人說明會時間|董事會召開時間)\s*[:：]\s*(\d{1,2}):(\d{2})',detail)
  h=r.get('公司名稱','公司')+('法說會' if '法人說明會' in head else '財報董事會（非財報發布時間）')
  typ='會議' if '法人說明會' in head else '財報'; sym=r.get('公司代號')
  if not sym:continue
  if clock and 0<=int(clock[1])<=23 and 0<=int(clock[2])<=59 and not re.search(r'海外|當地時間|local time',detail,re.I):
   add(exact(h,typ,dt.datetime.combine(dd,dt.time(int(clock[1]),int(clock[2])),TW),'公開資訊觀測站',MOPS,sym))
  else:add(day(h,typ,dd.isoformat(),'公開資訊觀測站',MOPS,sym,note='臺灣時間待確認'))
 # Verified dated source entries. Do not infer undeclared release times.
 add(day('台灣央行理監事聯席會議','利率／會議','2026-12-17','中央銀行',CBC))
 add(exact('美國聯準會 Bowman：貨幣政策與金融監理','演講',dt.datetime(2026,12,16,9,tzinfo=ET),'美國聯準會',FED))
 add(exact('美國聯準會公布 FOMC 會議紀要','會議紀要',dt.datetime(2026,12,30,14,tzinfo=ET),'美國聯準會',FED))
 add(day('美國聯準會 FOMC 利率決議','利率／會議','2027-01-27','美國聯準會',FOMC,end='2027-01-28',note='暫定；台灣時間待確認'))
 return sorted(bykey.values(),key=lambda r:(r['taipei_date'],r.get('starts_at','9999'),r['title']))[:400]
