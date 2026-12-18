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
    old_tw=radar.get("TW",{})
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
    try:
        if radar.get("TW"):
            radar["TW"]=dict(radar["TW"])
            update_taiwan_periods(radar["TW"],old_tw,fetch)
    except Exception as exc:
        print("TW radar periods unavailable",type(exc).__name__)
    return radar

TWSE = "https://www.twse.com.tw/rwd/zh/"

def taiwan_periods(history, sessions, latest):
    """Require every official session and every sector sample in the selected period."""
    days=sorted({d for d in sessions if d<=latest})
    flows={}
    if days[-1:]!=[latest]:
        return flows
    for n in (1,5,10):
        dates=days[-n:]
        if len(dates)!=n or any(not history.get(d) for d in dates):continue
        series=[history[d] for d in dates]
        common=set.intersection(*(set(s) for s in series))
        values={name:sum(s[name] for s in series) for name in sorted(common)}
        if values:
            flows[str(n)]=flow("三大法人淨買賣估算：逐日淨股數 × 當日成交均價（上市股票）",dates[0],dates[-1],values)
    return flows

def official_tw_sessions(data):
    if data.get("stat")!="OK":return []
    out=[]
    for row in data.get("data",[]):
        m=re.fullmatch(r"\s*(\d{3,4})/(\d{1,2})/(\d{1,2})\s*",row[0])
        if not m:continue
        y,mth,d=map(int,m.groups())
        try:out.append(dt.date(y+1911 if y<1911 else y,mth,d).isoformat())
        except ValueError:continue
    return out

def update_taiwan_periods(tw,before,fetch):
    if not tw or not tw.get("date"):return
    prior=before if isinstance(before,dict) else {}
    latest=tw["date"]
    samples={**TW_FLOW_SEED,**prior.get("flow_sessions",{}),**tw.get("flow_sessions",{})}
    daily=tw.get("flows",{}).get("1",{})
    if daily.get("start")==daily.get("end")==latest:
        samples[latest]={o["name"]:o["value"] for o in daily.get("rows",[])}
    sessions=set(TW_FLOW_SEED)|set(prior.get("official_sessions",[]))|set(tw.get("official_sessions",[]))
    if latest not in sessions:
        date=dt.date.fromisoformat(latest)
        months=[date]
        if not sessions or date.day<=18:months.append(date.replace(day=1)-dt.timedelta(days=1))
        raw=retrieve({d.isoformat():TWSE+"afterTrading/FMTQIK?response=json&date="+d.strftime("%Y%m%d") for d in months},fetch)
        for payload in raw.values():
            try:sessions.update(official_tw_sessions(json.loads(payload)))
            except (TypeError,ValueError):pass
    # Repopulate a missed market snapshot without spamming a backlog: at most two
    # recent official trading dates per refresh.
    daylist=sorted(d for d in sessions if d<=latest)[-16:]
    holes=[d for d in daylist[-10:] if not samples.get(d)][-2:]
    if holes:
        urls={"companies":MAP}
        for h in holes:
            c=h.replace("-","")
            urls[h+"mi"]=TWSE+f"afterTrading/MI_INDEX?date={c}&response=json&type=ALLBUT0999"
            urls[h+"net"]=TWSE+f"fund/T86?date={c}&selectType=ALLBUT0999&response=json"
        raw=retrieve(urls,fetch)
        for d in holes:
            try:
                x=taiwan(json.loads(raw[d+"mi"]),json.loads(raw[d+"net"]),json.loads(raw["companies"]),d)
                rows=x.get("flows",{}).get("1",{}).get("rows",[])
                if rows:samples[d]={o["name"]:o["value"] for o in rows}
            except (TypeError,ValueError,KeyError,StopIteration):continue
    periods=taiwan_periods(samples,daylist,latest)
    if daily.get("start")==daily.get("end")==latest:periods["1"]=daily
    tw["flows"]=periods
    tw["flow_sessions"]={d:samples[d] for d in daylist if samples.get(d)}
    tw["official_sessions"]=daylist

# Public verified seed: TWSE market sessions and aggregates from MI_INDEX × T86.
TW_FLOW_SEED = {'2026-12-07': {'半導體': -9561514937.5, '電子零組件': 2910073863.85, '通信網路': 3064823221.4, '金融保險': -1258192716.17, '光電': 1688798193.98, '航運': -109419572.38, '電腦及週邊設備': 4249387681.51, '油電燃氣': 193197953.53, '食品': 98726655.9, '電子通路': 222197560.05, '化學': 31424420.36, '其他': -382960457.12, '塑膠': -1654306616.29, '鋼鐵': 49120185.98, '建材營造': 148353710.37, '橡膠': -19115131.29, '電機機械': 204492799.09, '其他電子': -455882548.07, '資訊服務': -384511907.4, '貿易百貨': 30538273.86, '汽車': -30175505.99, '綠能環保': -26730259.69, '運動休閒': -2369069.23, '生技醫療': -454157199.88, '紡織纖維': -42957293.34, '數位雲端': -424570637.66, '玻璃陶瓷': -1172453676.86, '觀光餐旅': 22517220.16, '電器電纜': -134496395.85, '居家生活': 25933918.17, '水泥': -43621846.32, '造紙': -27310120.94}, '2026-12-08': {'光電': 876699180.08, '通信網路': 1855515477.51, '金融保險': 170344705.47, '半導體': -24956658488.82, '電腦及週邊設備': 1935722932.87, '其他電子': 1193049435.25, '其他': 168255744.94, '鋼鐵': 56659297.72, '航運': -506052833.57, '食品': 262063308.18, '塑膠': -666341471.0, '汽車': 305957742.27, '電器電纜': 64708390.78, '電機機械': 161510472.76, '建材營造': 340050383.89, '電子通路': 58620546.86, '紡織纖維': 684321329.04, '化學': 137496756.49, '橡膠': 37715932.29, '資訊服務': 156880441.82, '電子零組件': -5711565839.63, '生技醫療': 1155970608.75, '運動休閒': 37344529.04, '居家生活': 61790232.49, '綠能環保': 19944713.16, '造紙': 4678246.49, '油電燃氣': 25475243.44, '貿易百貨': 18802919.93, '玻璃陶瓷': -722316850.99, '水泥': -87921268.39, '數位雲端': 45498159.96, '觀光餐旅': 11015087.36}, '2026-12-09': {'塑膠': 968225163.26, '鋼鐵': -51879301.85, '金融保險': -767625762.0, '通信網路': -102902647.04, '電子零組件': -2957338917.55, '運動休閒': 99759623.05, '食品': 25001851.6, '其他電子': -580684775.19, '航運': -215065305.28, '其他': 76792660.0, '電腦及週邊設備': -2024452009.39, '建材營造': 225647866.6, '光電': -1093143291.51, '電機機械': -87981697.77, '半導體': -19453786535.3, '汽車': -85136854.77, '資訊服務': -441038335.09, '生技醫療': -517218392.86, '化學': -87674201.15, '橡膠': -25541366.65, '居家生活': 8932748.09, '電器電纜': -81207048.45, '貿易百貨': 4348917.79, '綠能環保': -34963623.04, '紡織纖維': -399756572.91, '造紙': -10405894.39, '水泥': -140590259.32, '電子通路': -269559235.81, '玻璃陶瓷': -522310856.52, '觀光餐旅': -2704071.54, '數位雲端': -208911493.3, '油電燃氣': -230622986.91}, '2026-12-10': {'航運': 28297182.15, '光電': 48907004.16, '半導體': -3479478967.78, '玻璃陶瓷': 712908195.32, '金融保險': -24810205.25, '鋼鐵': 139199865.58, '電腦及週邊設備': -735358329.85, '紡織纖維': 162993692.89, '通信網路': 852611743.26, '電子零組件': -2920586413.08, '運動休閒': 153341334.42, '電子通路': 371729955.25, '食品': 339992987.64, '其他': 216802006.48, '油電燃氣': 192650501.9, '水泥': 51934830.17, '建材營造': 445401852.83, '其他電子': -1061192572.59, '電機機械': 304731768.1, '化學': 170702556.15, '塑膠': -732292746.01, '生技醫療': 1687784825.91, '資訊服務': 307217561.81, '綠能環保': 64288429.74, '橡膠': 27678490.29, '貿易百貨': 167821828.58, '汽車': 251572054.39, '電器電纜': 22095221.95, '造紙': -15940597.03, '觀光餐旅': 21695911.78, '數位雲端': -46495640.98, '居家生活': -23078269.8}, '2026-12-11': {'電子零組件': -6401339087.17, '半導體': -27156026121.11, '航運': -622788724.64, '金融保險': -1980420075.94, '其他': -160566491.38, '食品': 251787309.88, '其他電子': -1573489041.29, '電腦及週邊設備': 1169731720.89, '通信網路': 184028175.78, '橡膠': -30802915.42, '建材營造': 56329219.69, '綠能環保': -22088638.45, '油電燃氣': -398324132.83, '電子通路': -238466216.2, '資訊服務': -27446265.62, '生技醫療': -10957547.01, '數位雲端': 138090731.4, '鋼鐵': -149516556.54, '紡織纖維': -307700073.33, '光電': -1691927850.81, '汽車': 117137563.85, '居家生活': 3596256.01, '電器電纜': -296596322.21, '貿易百貨': -99227482.67, '運動休閒': -119338799.4, '電機機械': -1187151950.54, '塑膠': -4203152623.19, '觀光餐旅': -38358718.01, '化學': -314709752.93, '水泥': -414856007.47, '玻璃陶瓷': -261082870.73, '造紙': -39051829.9}, '2026-12-14': {'航運': 105301613.6, '半導體': 14337244280.04, '光電': 1620050384.66, '其他電子': 2928564934.63, '電腦及週邊設備': 3275163935.17, '金融保險': -412851608.11, '電子零組件': 6492280019.1, '油電燃氣': 262646185.19, '水泥': 44115008.33, '通信網路': 2163386859.07, '橡膠': 61515515.51, '建材營造': 82082400.5, '其他': 189557768.35, '運動休閒': 52562148.16, '資訊服務': 62964209.55, '化學': 4144637.82, '汽車': 120813260.09, '塑膠': -1588688795.14, '電機機械': 612480910.43, '食品': 38010441.31, '紡織纖維': -17101763.68, '電子通路': -83266407.14, '貿易百貨': 25938690.75, '鋼鐵': -186085192.3, '數位雲端': -183955233.89, '生技醫療': -554183432.98, '造紙': -6916973.24, '綠能環保': 23198824.5, '電器電纜': -81432914.83, '居家生活': -46994303.13, '觀光餐旅': -15061818.72, '玻璃陶瓷': -1430579613.52}, '2026-12-15': {'通信網路': 1799271561.93, '金融保險': -977217749.08, '半導體': -16328422442.56, '塑膠': 478586435.2, '光電': 818013959.63, '電子零組件': 2573654564.0, '資訊服務': -237749098.17, '電腦及週邊設備': 251444608.11, '建材營造': 73659092.27, '化學': 99725535.04, '其他電子': 824391394.31, '航運': -1276777172.6, '電機機械': -73666491.03, '其他': 49226347.14, '食品': 56473270.31, '汽車': -89833782.83, '電子通路': -72611415.87, '數位雲端': 127561234.55, '造紙': -7738988.69, '油電燃氣': -80135213.29, '生技醫療': 353979568.28, '鋼鐵': -224898756.75, '橡膠': -46748763.06, '貿易百貨': -11464935.39, '運動休閒': -137184567.05, '綠能環保': 34728880.53, '電器電纜': -121643417.93, '居家生活': -69130224.4, '紡織纖維': -190351941.93, '觀光餐旅': -31279440.29, '玻璃陶瓷': -1078066873.42, '水泥': -148950841.66}, '2026-12-16': {'光電': 1730362697.3, '半導體': 7912218364.69, '金融保險': 596946380.89, '玻璃陶瓷': 397806127.0, '其他電子': 2484605216.24, '電腦及週邊設備': 4254939772.48, '航運': -899243924.52, '生技醫療': 674504865.65, '通信網路': 1436007753.14, '電子零組件': -644316304.86, '綠能環保': 115782139.54, '建材營造': 210065908.28, '電機機械': -54817780.33, '電子通路': 254442831.93, '化學': 199519475.43, '資訊服務': 190805241.27, '食品': 32329418.12, '紡織纖維': 260401988.0, '油電燃氣': -77053180.07, '塑膠': -63697047.22, '汽車': 154110418.94, '其他': -507192753.14, '水泥': -130003526.9, '鋼鐵': -45650734.88, '造紙': -12837741.88, '運動休閒': -123557141.85, '電器電纜': -4082728.77, '數位雲端': -56225526.36, '橡膠': -5880498.18, '居家生活': 4775270.77, '觀光餐旅': -45133234.21, '貿易百貨': -157651076.74}, '2026-12-17': {'半導體': 9819710189.72, '航運': 1574282610.5, '鋼鐵': 323250416.34, '其他電子': 907279273.96, '金融保險': -2588400796.73, '電腦及週邊設備': 1885367900.53, '通信網路': 2710268881.59, '油電燃氣': 310068396.1, '生技醫療': 1467827086.0, '光電': -395894941.25, '電機機械': 1046564967.92, '建材營造': 155088312.34, '電子通路': 228028359.26, '綠能環保': 45503130.04, '紡織纖維': 274581065.94, '電器電纜': 37765304.39, '運動休閒': 109471296.92, '塑膠': -195555502.11, '其他': 15792344.83, '電子零組件': -6368225218.47, '化學': 36617173.62, '汽車': 222090548.86, '資訊服務': 134149283.01, '數位雲端': 389499734.46, '食品': -255414557.37, '玻璃陶瓷': -131019777.86, '居家生活': 3051289.11, '貿易百貨': -262095191.71, '觀光餐旅': -21272310.51, '造紙': -25652604.86, '橡膠': -70148946.96, '水泥': -256966553.19}, '2026-12-18': {'其他電子': 5587974929.13, '通信網路': 6387173194.97, '鋼鐵': 203600312.68, '電腦及週邊設備': 6883361317.23, '金融保險': -4183097737.01, '水泥': 196957450.32, '電子通路': 1188985353.9, '紡織纖維': 328957697.41, '半導體': 11319482373.49, '生技醫療': 400476328.5, '光電': -1818469154.45, '塑膠': -2643501324.24, '電機機械': 1307869508.64, '航運': 339711183.31, '建材營造': -195420743.71, '資訊服務': 370935293.18, '其他': 288070052.61, '油電燃氣': 117167975.45, '電子零組件': -2434331601.36, '數位雲端': 66826352.42, '化學': 56403907.71, '食品': 89140743.17, '運動休閒': 189895094.74, '貿易百貨': -64006306.6, '汽車': 59067221.64, '電器電纜': -13476037.17, '綠能環保': -88322097.01, '造紙': -9963685.75, '玻璃陶瓷': -1406822323.01, '居家生活': 21923630.64, '橡膠': -31775752.13, '觀光餐旅': 9912365.23}}
