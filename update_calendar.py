import datetime as d,json,pathlib
from zoneinfo import ZoneInfo
import exchange_calendars as xc
p=pathlib.Path(__file__).with_name('market-calendar.js')
y=d.datetime.now(d.timezone.utc).year
start=d.date(y-1,1,1); end=d.date(y+1,12,31)
result={}
for kind,name,zone in [('tw','XTAI','Asia/Taipei'),('us','XNYS','America/New_York')]:
 c=xc.get_calendar(name,start=str(start-d.timedelta(days=10)),end=str(end+d.timedelta(days=10))); rows={}
 for i in range((end-start).days+1):
  day=str(start+d.timedelta(days=i)); close=c.session_close(day).tz_convert(zone) if c.is_session(day) else None
  rows[day]=close.hour*60+close.minute if close is not None else None
 result[kind]=rows
p.write_text('window.MONO_CALENDAR='+json.dumps(result,separators=(',',':'))+';\n',encoding='utf8')
