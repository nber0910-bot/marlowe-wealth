"""Public TWSE ETF distribution notices; never reads account or portfolio data."""
import datetime as dt
import json
import math
import re
from zoneinfo import ZoneInfo

URL = "https://www.twse.com.tw/rwd/zh/ETF/etfDiv?response=json"
SOURCE = "https://www.twse.com.tw/zh/products/securities/etf/products/div.html"
ZONE = ZoneInfo("Asia/Taipei")

def parse_date(value):
    m = re.fullmatch(r"\s*(\d{3,4})年(\d{1,2})月(\d{1,2})日\s*", str(value))
    if not m: return None
    y,mo,d=map(int,m.groups())
    try:return dt.date(y+1911 if y<1911 else y,mo,d)
    except ValueError:return None

def parse_announcements(data, day):
    fields=data.get('fields',[])
    keys=['證券代號','證券簡稱','除息交易日','收益分配發放日']
    cols=[fields.index(k) for k in keys]
    cols.append(next(i for i,f in enumerate(fields) if f.startswith('收益分配金額 (每1受益權益單位)')))
    rows=data.get('data')
    if not isinstance(rows,list) or not rows:raise ValueError('Missing official table')
    out={}
    for row in rows:
        if not isinstance(row,list) or len(row)<=max(cols):continue
        code,name,ex,pay,amount=(row[i] for i in cols)
        if not re.fullmatch(r"00\d{3,4}[A-Z]?",str(code)):continue
        ex,pay=parse_date(ex),parse_date(pay)
        if not ex or not pay or pay<ex or not day-dt.timedelta(days=45)<=pay<=day+dt.timedelta(days=100):continue
        try:amount=float(str(amount).replace(',',''))
        except ValueError:continue
        if not math.isfinite(amount) or amount<=0:continue
        event={"id":f"{code}:{ex.isoformat()}","ticker":code,"name":str(name).strip(),"ex":ex.isoformat(),
               "pay":pay.isoformat(),"per_unit":amount,"currency":"TWD","source":SOURCE}
        last=out.get(event["id"])
        if last and last!=event:raise ValueError('Conflicting same-day ETF notices')
        out[event["id"]]=event
    return sorted(out.values(),key=lambda x:(x["pay"],x["ticker"]))

def weekly_slot(now):
    local=now.astimezone(ZONE)
    day=local.date()-dt.timedelta(days=(local.weekday()-4)%7)
    if local.date()==day and local.hour<20:day-=dt.timedelta(days=7)
    return day.isoformat()

def refresh(current,now,download):
    current=dict(current) if isinstance(current,dict) else {}
    slot=weekly_slot(now)
    if current.get('twse_processed_friday','')>=slot:return current
    new=parse_announcements(json.loads(download(URL)),now.astimezone(ZONE).date())
    return {"events":new,"twse_checked_at":now.isoformat(timespec="seconds"),"twse_processed_friday":slot}
