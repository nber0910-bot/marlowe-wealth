"""Public end-of-day market radar; no holdings or account data."""
import csv
import datetime as dt
import io
import json
import math
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo

TW = {"01":"水泥","02":"食品","03":"塑膠","04":"紡織纖維","05":"電機機械","06":"電器電纜","08":"玻璃陶瓷","09":"造紙","10":"鋼鐵","11":"橡膠","12":"汽車","14":"建材營造","15":"航運","16":"觀光餐旅","17":"金融保險","18":"貿易百貨","20":"其他","21":"化學","22":"生技醫療","23":"油電燃氣","24":"半導體","25":"電腦及週邊設備","26":"光電","27":"通信網路","28":"電子零組件","29":"電子通路","30":"資訊服務","31":"其他電子","35":"綠能環保","36":"數位雲端","37":"運動休閒","38":"居家生活"}
US = {"xlb":"原物料","xlc":"通訊服務","xle":"能源","xlf":"金融","xli":"工業","xlk":"科技","xlp":"必需消費","xlre":"不動產","xlu":"公用事業","xlv":"醫療保健","xly":"非必需消費"}
SSGA = "https://www.ssga.com/library-content/products/fund-data/etfs/us/navhist-us-en-{}.xlsx"
VIX = "https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv"
MAP = "https://openapi.twse.com.tw/v1/opendata/t187ap03_L"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

def pull(url):
    req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0"})
    with urllib.request.urlopen(req,timeout=8) as f:
        raw=f.read(5_000_001)
    if len(raw)>5_000_000: raise ValueError("Unexpected source size")
    return raw

def retrieve(urls, fetch):
    def one(item):
        k,u=item
        try: return k,fetch(u)
        except Exception as e:
            print("Radar source unavailable", k, type(e).__name__)
            return k,b""
    with ThreadPoolExecutor(max_workers=6) as pool:
        return dict(pool.map(one, urls.items()))

def num(a):
    try:
        v=float(str(a).strip().replace(",",""))
        return v if math.isfinite(v) else None
    except (TypeError,ValueError): return None

def table(d, matcher): return next(t for t in d["tables"] if matcher(t.get("title","")))
def flow(label,start,end,values):
    return {"label":label,"start":start,"end":end,"rows":[{"name":k,"value":round(v,2)} for k,v in values.items()]}

def taiwan(mi, net, companies, day):
    compact=day.replace("-","")
    if mi.get("stat")!="OK" or mi.get("date")!=compact: raise ValueError("TWSE date not verified")
    d=table(mi,lambda t:"價格指數(臺灣證券交易所)" in t)
    pct=d["fields"].index("漲跌百分比(%)")
    idx=next(r for r in d["data"] if r[0]=="發行量加權股價指數")
    if num(idx[1]) is None or num(idx[pct]) is None: raise ValueError("TAIEX unavailable")
    out={"date":day,"index":{"value":num(idx[1]),"change":num(idx[pct]),"date":day},
         "sectors":[{"name":r[0][:-3],"change":num(r[pct])} for r in d["data"] if r[0].endswith("類指數") and num(r[pct]) is not None],
         "source":"來源：臺灣證券交易所盤後行情、三大法人買賣超與上市公司產業分類。不含上櫃市場。"}
    try:
        breadth=table(mi,lambda t:"漲跌證券數合計" in t)
        col=breadth["fields"].index("股票")
        out["breadth"]={k:int(re.match(r"[\d,]+",next(r[col] for r in breadth["data"] if r[0].startswith(n))).group().replace(",","")) for k,n in (("up","上漲"),("down","下跌"))}
    except (StopIteration,KeyError,ValueError,AttributeError): pass
    if net.get("stat")!="OK" or net.get("date")!=compact: return out
    stock=table(mi,lambda t:"每日收盤行情" in t)
    vols=stock["fields"].index("成交股數")
    vals=stock["fields"].index("成交金額")
    matches={}
    for r in stock["data"]:
        volume, value=num(r[vols]),num(r[vals])
        if volume and value and volume>0 and value>0: matches[r[0].strip()]=value/volume
    code={c["公司代號"].strip():c["產業別"] for c in companies}
    trade=net["fields"].index("三大法人買賣超股數")
    sums=defaultdict(float)
    count=0
    for r in net["data"]:
        sym=r[0].strip()
        sector=TW.get(code.get(sym)); average=matches.get(sym); shares=num(r[trade])
        if sector and average and shares is not None:
            sums[sector]+=average*shares;count+=1
    if sums:
        out["flows"]={"1":flow(f"三大法人淨買賣估算：淨股數 × 當日成交均價（涵蓋 {count} 檔上市股票）",day,day,sums)}
    return out

def nav_rows(raw, symbol, until):
    if not raw: return {}
    res={}
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        strings=["".join(t.text or "" for t in si.iter(NS+"t")) for si in ET.fromstring(z.read("xl/sharedStrings.xml"))]
        with z.open("xl/worksheets/sheet1.xml") as sheet:
            verified=False
            for _,r in ET.iterparse(sheet,events=("end",)):
                if r.tag!=NS+"row": continue
                cells={}
                for cell in r.findall(NS+"c"):
                    pos=cell.attrib.get("r","")
                    v=cell.findtext(NS+"v",default="")
                    if cell.attrib.get("t")=="s": v=strings[int(v)]
                    cells[re.sub(r"\d","",pos)]=v
                if cells.get("A")=="Ticker Symbol:": verified=(cells.get("B","").strip().lower()==symbol)
                if cells.get("A")=="Date" and (cells.get("B")!="NAV" or cells.get("C")!="Shares Outstanding"): return {}
                matched=re.fullmatch(r"(\d\d)-([A-Z][a-z]{2})-(\d{4})",cells.get("A",""))
                if verified and matched:
                    dd,month,yyyy=matched.groups()
                    mm="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split().index(month)+1
                    day=dt.date(int(yyyy),mm,int(dd)).isoformat()
                    nav,shares=num(cells.get("B")),num(cells.get("C"))
                    if day<=until and nav and shares and nav>0 and shares>0: res[day]=(nav,shares)
                    if len(res)>=15: break
                r.clear()
    return res

def fund_step(prior,current):
    pnav,ps=prior;nav,shares=current
    # Omit unverified structural changes such as splits rather than calling them flows.
    if not (.8<=shares/ps<=1.25 and .8<=nav/pnav<=1.25): return None
    return (shares-ps)*nav

def america(data,until,indices):
    books={}
    for sym in (*US,"spy"):
        try: books[sym]=nav_rows(data.get(sym,b""),sym,until)
        except Exception as e: print("Unreadable sector NAV",sym,type(e).__name__)
    counts=Counter(day for k,h in books.items() if k in US for day in h)
    if not counts: return None
    day=max(d for d,n in counts.items() if n>=max(2,max(counts.values())-1))
    anchor=max((h for k,h in books.items() if k in US and day in h),key=len)
    dates=sorted(d for d in anchor if d<=day)
    if len(dates)<2:return None
    prev=dates[-2]
    result={"date":day,"sectors":[],"flows":{},"source":"來源：State Street 每日 ETF 淨值與發行股數、Cboe VIX。板塊資金流為代表 ETF 申贖估計，非全市場資金流。"}
    spot={x["date"]:x["value"] for x in indices.get("SP500",{}).get("session_closes",[]) if isinstance(x,dict) and "value" in x}
    if spot.get(prev) and spot.get(day):
        result["index"]={"date":day,"value":spot[day],"change":(spot[day]/spot[prev]-1)*100}
    elif (spy:=books.get("spy",{})).get(prev) and spy.get(day):
        result["index"]={"date":day,"value":spy[day][0],"change":(spy[day][0]/spy[prev][0]-1)*100,"proxy":"SPY"}
    for sym,name in US.items():
        h=books.get(sym,{})
        if day in h and prev in h and fund_step(h[prev],h[day]) is not None:
            result["sectors"].append({"name":name+" · "+sym.upper(),"change":(h[day][0]/h[prev][0]-1)*100})
    for k in (1,5,10):
        if len(dates)<k+1:continue
        span=dates[-(k+1):]
        values={}
        for sym,name in US.items():
            h=books.get(sym,{})
            if any(d not in h for d in span):continue
            moves=[fund_step(h[a],h[b]) for a,b in zip(span,span[1:])]
            if None not in moves:values[name+" · "+sym.upper()]=sum(moves)
        if values:result["flows"][str(k)]=flow("代表 ETF 推估淨申贖：每日發行股數增減 × 當日淨值",span[1],day,values)
    try:
        rows=csv.DictReader(io.StringIO(data.get("vix",b"").decode("utf-8-sig")))
        values={}
        for r in rows:
            mm,dd,yyyy=r["DATE"].split("/")
            date=f"{yyyy}-{int(mm):02}-{int(dd):02}"
            v=num(r["CLOSE"])
            if date<=day and v and v>0:values[date]=v
        if values:
            d=max(values);result["vix"]={"date":d,"value":values[d]}
    except (ValueError,KeyError,UnicodeError):pass
    return result

def refresh(old,indices,now,fetch=pull):
    radar=dict(old) if isinstance(old,dict) else {}
    taipei=now.astimezone(ZoneInfo("Asia/Taipei"))
    day=taipei.date()
    # Before Taiwan's close, request the previous trading weekday; on market holidays retain prior data.
    if taipei.hour<14:day-=dt.timedelta(days=1)
    while day.weekday()>=5:day-=dt.timedelta(days=1)
    iso=day.isoformat(); compact=day.strftime("%Y%m%d")
    base="https://www.twse.com.tw/rwd/zh/"
    urls={}
    if radar.get("TW",{}).get("date","")<iso or not radar.get("TW",{}).get("flows"):
        urls.update(mi=f"{base}afterTrading/MI_INDEX?date={compact}&response=json&type=ALLBUT0999",
                    net=f"{base}fund/T86?date={compact}&selectType=ALLBUT0999&response=json",companies=MAP)
    ny=now.astimezone(ZoneInfo("America/New_York"))
    us_day=ny.date() if ny.hour>=17 else ny.date()-dt.timedelta(days=1)
    while us_day.weekday()>=5:us_day-=dt.timedelta(days=1)
    recent=us_day.isoformat()
    if radar.get("US",{}).get("date","")<recent or not radar.get("US",{}).get("flows"):
        urls.update({k:SSGA.format(k) for k in (*US,"spy")});urls["vix"]=VIX
    data=retrieve(urls,fetch)
    def parse(k,fallback):
        try:return json.loads(data.get(k,b""))
        except (ValueError,UnicodeError):return fallback
    for k,enabled,build in [
      ("TW","mi" in urls,lambda:taiwan(parse("mi",{}),parse("net",{}),parse("companies",[]),iso)),
      ("US","vix" in urls,lambda:america(data,recent,indices))]:
        if not enabled:continue
        try:
            fresh=build();before=radar.get(k,{})
            if fresh and fresh.get("date","")>=before.get("date",""):
                # A partial same-day retry must not drop already verified sections.
                if fresh["date"]==before.get("date"):
                    for field in ("index","breadth","vix","flows","sectors"):
                        if not fresh.get(field) and before.get(field): fresh[field]=before[field]
                fresh["retrieved_at"]=now.isoformat(timespec="seconds")
                radar[k]=fresh
        except Exception as e:
            print("Market radar kept last verified",k,type(e).__name__)
    return radar
