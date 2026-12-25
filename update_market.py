"""MARLOWE WEALTH - Market Data Updater.

ETFs and US stocks: Yahoo Finance delayed daily close.
Funds: verified published NAV. BTC/ETH: BitoPro TWD ticker snapshots.
Keep previously verified quotes when a source is unavailable.
This script updates market.json only, never holdings or transactions.
"""

import datetime
from zoneinfo import ZoneInfo
import json
import math
import pathlib
import re
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).parent
OUT = ROOT / "market.json"
UTC = datetime.timezone.utc

try:
    old = json.loads(OUT.read_text(encoding="utf-8"))
except Exception:
    old = {}

prices = old.get("prices", {})
if not isinstance(prices, dict):
    prices = {}
fx = old.get("fx")
HEADERS = {"User-Agent": "Mozilla/5.0", "Accept": "text/html,application/json"}
errors = {}
successful = []


def utc_now():
    return datetime.datetime.now(UTC)


def iso_utc(value):
    return value.isoformat(timespec="seconds")


def download(url):
    req = urllib.request.Request(url, headers=HEADERS)
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=10) as response:
                return response.read()
        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            last = exc
            if attempt < 2:
                time.sleep(1 + attempt)
    raise last


def chart(symbol):
    url = (
        "https://query1.finance.yahoo.com/v8/finance/chart/"
        + urllib.parse.quote(symbol, safe="")
        + "?range=10d&interval=1d"
    )
    data = json.loads(download(url))
    result = data["chart"]["result"][0]
    timestamps = result["timestamp"]
    closes = result["indicators"]["quote"][0]["close"]
    timezone_name = result.get("meta", {}).get("exchangeTimezoneName", "UTC")
    try:
        from zoneinfo import ZoneInfo
        zone = ZoneInfo(timezone_name)
    except Exception:
        zone = UTC
    valid = [
        (timestamp, close)
        for timestamp, close in zip(timestamps, closes)
        if isinstance(close, (int, float)) and math.isfinite(close) and close > 0
    ]
    if not valid:
        raise ValueError("No valid closing price")
    timestamp, value = valid[-1]
    retrieved = utc_now()
    closes = regular_session_closes(valid, zone, result.get("meta", {}), retrieved)
    return {
        "value": round(float(value), 6),
        "date": datetime.datetime.fromtimestamp(timestamp, zone).date().isoformat(),
        "source": "Yahoo Finance daily bar (latest, may be intraday)",
        "session_closes": closes,
    }


def regular_session_closes(bars, zone, meta, retrieved):
    """Only expose completed exchange-local daily bars to the calendar."""
    local_day = retrieved.astimezone(zone).date()
    regular = meta.get("currentTradingPeriod", {}).get("regular", {})
    end = regular.get("end")
    end_dt = (datetime.datetime.fromtimestamp(end, datetime.timezone.utc)
              if isinstance(end, (int, float)) and 0 < end < 4102444800 else None)
    # Publication cushion avoids taking the unsettled last bar at the closing tick.
    closed_today = bool(end_dt and end_dt.astimezone(zone).date() == local_day
                        and retrieved >= end_dt + datetime.timedelta(minutes=20))
    if str(zone) not in {"America/New_York", "Asia/Taipei"}:
        return []
    result = {}
    for ts, close in bars:
        day = datetime.datetime.fromtimestamp(ts, zone).date()
        if day < local_day or (day == local_day and closed_today):
            result[day.isoformat()] = {"date":day.isoformat(),"value":round(float(close),6),
                                       "source":"Yahoo Finance completed daily bar"}
    return [result[d] for d in sorted(result)[-8:]]


def update_price(asset_id, item):
    if not isinstance(item, dict):
        return False
    value = item.get("value")
    date = item.get("date", "")
    if not isinstance(value, (int, float)) or not math.isfinite(value) or value <= 0:
        return False
    try:
        parsed = datetime.date.fromisoformat(date)
        if parsed > utc_now().date():
            return False
    except (ValueError, TypeError):
        return False
    previous = prices.get(asset_id, {})
    if not isinstance(previous, dict):
        previous = {}
    if asset_id in ("FUBON_SP500", "FUBON_NASDAQ100") and isinstance(item.get("nav_history"), list):
        expected = item.get("source")
        if expected != ("富邦投信官方基金淨值 · "+("106A" if asset_id == "FUBON_SP500" else "107A")):
            return False
        history = {r["date"]: r for r in previous.get("nav_history", []) if r.get("source") == expected}
        history.update({r["date"]: r for r in item["nav_history"] if r.get("source") == expected})
        item = {**item, "nav_history": [history[d] for d in sorted(history)[-90:]]}
    if date >= previous.get("date", ""):
        prices[asset_id] = item
        return True
    return False


# Taiwan ETFs, US ETF, and US individual stock.
# The ID "NVDA" must match the holding ID used by app.js.
MARKET_SECURITIES = [
    ("009816", "009816.TW"),
    ("2891", "2891.TW"), ("2412", "2412.TW"),
    ("SCHD", "SCHD"), ("USMV", "USMV"), ("CRON", "CRON"),
    ("00646", "00646.TW"),
    ("00713", "00713.TW"),
    ("VOO", "VOO"),
    ("NVDA", "NVDA"),
    ("KO", "KO"),
    ("SGOV", "SGOV"),
    ("PAAA", "PAAA"),
    ("SPHY", "SPHY"),
    ("IAUM", "IAUM"),
    ("VRIG", "VRIG"),
    ("FLRN", "FLRN"),
    ("SPSB", "SPSB"),
    ("GLDM", "GLDM"),
    ("IGLD", "IGLD"),
    ("O", "O"),
    ("9917", "9917.TW"),
    ("QQQM", "QQQM"),
    ("TSLA", "TSLA"),
    ("AAPL", "AAPL"),
    ("TSM", "TSM"), ("BRK.B", "BRK-B"), ("ANT", "ANT"),
    ("DIS", "DIS"),
    ("COKE", "COKE"),
    ("MCD", "MCD"), ("NKE", "NKE"), ("LOGI", "LOGI"), ("2330", "2330.TW"),
]

extended_prices = {}
market_calendar = {k: dict(old.get("market_calendar", {}).get(k, {})) for k in ("tw", "us")}
try:
    import exchange_calendars as xc
    from zoneinfo import ZoneInfo
    for kind, name, zone in [("tw", "XTAI", "Asia/Taipei"), ("us", "XNYS", "America/New_York")]:
        cal = xc.get_calendar(name)
        today = utc_now().astimezone(ZoneInfo(zone)).date()
        for offset in range(-2, 8):
            day = (today + datetime.timedelta(days=offset)).isoformat()
            if cal.is_session(day):
                end = cal.session_close(day).tz_convert(zone)
                market_calendar[kind][day] = end.hour*60+end.minute
            else:
                market_calendar[kind][day] = None
except Exception as exc:
    print("Calendar unavailable", exc)

def extended_chart(symbol):
    from zoneinfo import ZoneInfo
    url = "https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(symbol, safe="") + "?range=1d&interval=5m&includePrePost=true"
    r = json.loads(download(url))["chart"]["result"][0]
    valid = [(t,v) for t,v in zip(r["timestamp"],r["indicators"]["quote"][0]["close"]) if isinstance(v,(int,float)) and math.isfinite(v) and v>0]
    t,v = valid[-1]
    stamp = datetime.datetime.fromtimestamp(t, UTC)
    if not 0 <= (utc_now()-stamp).total_seconds() < 7200:
        raise ValueError("Stale intraday quote")
    local = stamp.astimezone(ZoneInfo("America/New_York"))
    return {"value":round(v,6),"date":local.date().isoformat(),"retrieved_at":iso_utc(stamp),"source":"Yahoo Finance 5m delayed intraday (extended where available)"}

for asset_id, symbol in MARKET_SECURITIES:
    try:
        item = chart(symbol)
        update_price(asset_id, item)
        successful.append(asset_id)
        print("SECURITY", asset_id, item)
    except Exception as exc:
        errors[asset_id] = str(exc)
        print("SECURITY unavailable", asset_id, exc)
    if not symbol.endswith(".TW"):
        try:
            extended_prices[asset_id] = extended_chart(symbol)
        except Exception as exc:
            print("Intraday unavailable", asset_id, exc)
    time.sleep(1)


# Major market indices for the top ticker. Stored separately from owned holdings.
# A failed lookup retains the last verified value, and never invents a quote.
indices = old.get("indices", {})
if not isinstance(indices, dict):
    indices = {}
INDEX_SYMBOLS = [
    ("TWII", "^TWII"),
    ("SP500", "^GSPC"),
    ("NASDAQ", "^IXIC"),
    ("SOX", "^SOX"),
    ("DJI", "^DJI"),
]
for index_id, symbol in INDEX_SYMBOLS:
    try:
        item = chart(symbol)
        # Daily close from Yahoo, plus previous completed candle for day-on-day change.
        url = ("https://query1.finance.yahoo.com/v8/finance/chart/"
               + urllib.parse.quote(symbol, safe="") + "?range=10d&interval=1d")
        result = json.loads(download(url))["chart"]["result"][0]
        closes = [float(x) for x in result["indicators"]["quote"][0]["close"]
                  if isinstance(x, (int, float)) and math.isfinite(x) and x > 0]
        if len(closes) >= 2:
            item["change_pct"] = round((closes[-1] / closes[-2] - 1) * 100, 4)
        previous = indices.get(index_id, {})
        if not isinstance(previous, dict) or item["date"] >= previous.get("date", ""):
            indices[index_id] = item
        print("INDEX", index_id, item)
    except Exception as exc:
        print("INDEX unavailable", index_id, exc)
    time.sleep(1)

# USD/TWD
try:
    item = chart("TWD=X")
    if item["date"] >= (fx or {}).get("date", ""):
        fx = item
    print("USD/TWD", item)
except Exception as exc:
    print("FX unavailable", exc)


# USD crypto quotes: independent exchange spot endpoints with Yahoo daily-close fallback.
# The app's existing crypto assets are TWD-denominated. Convert the verified USD
# quote to TWD before publishing, retaining the original USD price for audit.
def usd_crypto_quote(asset_id):
    symbol = {'BTC':'BTC-USD','ETH':'ETH-USD'}[asset_id]
    pair = {'BTC':'BTC-USD','ETH':'ETH-USD'}[asset_id]
    failures = []
    endpoints = [
        ('Coinbase Exchange USD spot', 'https://api.exchange.coinbase.com/products/'+pair+'/ticker'),
        ('Coinbase USD spot', 'https://api.coinbase.com/v2/prices/'+pair+'/spot'),
    ]
    for label,url in endpoints:
        try:
            now=utc_now()
            raw=json.loads(download(url))
            if 'Coinbase Exchange' in label:
                usd=float(raw['price'])
                timestamp=raw.get('time') or iso_utc(now)
            else:
                usd=float(raw['data']['amount'])
                if raw['data'].get('currency')!='USD' or raw['data'].get('base')!=asset_id:
                    raise ValueError('Currency or base mismatch')
                timestamp=iso_utc(now)
            if not math.isfinite(usd) or usd<=0:raise ValueError('Invalid USD spot price')
            return usd,label,timestamp
        except Exception as exc:failures.append(label+': '+str(exc))
    try:
        daily=chart(symbol)
        return daily['value'],'Yahoo Finance '+symbol+' daily close (delayed)',daily['date']+'T23:59:00+00:00'
    except Exception as exc:
        failures.append('Yahoo: '+str(exc))
    raise ValueError('; '.join(failures))

for asset_id in ('BTC','ETH'):
    try:
        usd,source,quote_time=usd_crypto_quote(asset_id)
        rate=float(fx['value']) if isinstance(fx,dict) else 0
        if not math.isfinite(rate) or rate<=0:raise ValueError('USD/TWD unavailable')
        now=utc_now()
        quote_dt=datetime.datetime.fromisoformat(quote_time.replace('Z','+00:00'))
        if quote_dt.tzinfo is None:quote_dt=quote_dt.replace(tzinfo=UTC)
        if quote_dt>now+datetime.timedelta(minutes=5):raise ValueError('Future crypto timestamp')
        if now-quote_dt>datetime.timedelta(days=4):raise ValueError('Crypto USD quote is too old')
        fxdate=datetime.date.fromisoformat(fx['date'])
        if now.date()-fxdate>datetime.timedelta(days=5):raise ValueError('USD/TWD FX quote is too old')
        item={'value':round(usd*rate,6),'date':quote_dt.date().isoformat(),
              'source':source+' · USD/TWD converted',
              'retrieved_at':iso_utc(now),'quote_time':quote_dt.isoformat(),
              'quote_type':'usd_spot_converted' if 'spot' in source.lower() else 'usd_daily_close_converted',
              'currency':'TWD','pair':asset_id.lower()+'_twd',
              'usd_price':usd,'usd_twd':rate,'fx_date':fx['date'],'usd_source':source}
        previous=prices.get(asset_id,{})
        if not isinstance(previous,dict) or item['retrieved_at']>=previous.get('retrieved_at',''):
            prices[asset_id]=item
            successful.append(asset_id)
            print('CRYPTO UPDATED',asset_id,item)
    except Exception as exc:
        errors[asset_id]=str(exc)
        print('CRYPTO unavailable, previous retained:',asset_id,exc)

# Confirmed NEXT BANK fund share classes
FUNDS = {
    "FUBON_SP500": {"code": "AFB0018", "name": "富邦標普500指數基金-A不配息(台幣)"},
    "FUBON_NASDAQ100": {"code": "AFB0022", "name": "富邦NASDAQ-100指數基金-A不配息(台幣)"},
    "YUANTA_NEW": {"code": "AYT0008", "name": "元大新主流基金A不配息(台幣)"},
    "YUANTA_DIV": {"code": "AYT0029", "name": "元大台灣高股息優質龍頭基金A不配息"},
}
# Exact A-class TWD fund IDs verified against Fubon Asset Management.
# The source is the fund manager's dated NAV table, not a similar share class.
FUBON_OFFICIAL = {
    'FUBON_SP500':('106A','富邦標普500指數基金-A類型（新臺幣）'),
    'FUBON_NASDAQ100':('107A','富邦NASDAQ-100指數基金-A類型（新臺幣）'),
}
NAV_PAGES = [
    'https://tbbfws.moneydj.com/W4/ww/ww01.djhtm?a=BFZFPA&aspid=ESUN',
    'https://fundv3new.moneydj.com/W2/ww/ww01.djhtm?a=BFZFPA&aspid=',
    'https://fundv3new.moneydj.com/W2/ww/ww01.djhtm?a=BFZYTA&aspid=',
]


def normalize(value):
    return re.sub(r"[\s\-－–—（）()]", "", value).upper()


def parse_nav_date(value):
    match = re.search(r"(20\d{2})[/-](\d{1,2})[/-](\d{1,2})", value)
    if not match:
        return None
    try:
        return datetime.date(int(match.group(1)), int(match.group(2)), int(match.group(3))).isoformat()
    except ValueError:
        return None


def parse_official_fubon_nav(raw, asset_id, today):
    # Verify the selected fund identity, not a similar fund in the menu.
    import html
    code, exact_name = FUBON_OFFICIAL[asset_id]
    text = raw.decode('utf-8') if isinstance(raw, bytes) else raw
    name = re.search(r'var\s+fundName\s*=\s*["\']([^"\']+)["\']', text)
    if not name or normalize(html.unescape(name.group(1))) != normalize(exact_name):
        raise ValueError('Official selected fund/share class mismatch: '+asset_id)
    # The actual NAV history is a grid of adjacent date/value <p> cells.
    # Never parse the NAV composition popup or unrelated date/number fragments.
    rows = {}
    for d, v in re.findall(r'<p>\s*(20\d{2}/\d{1,2}/\d{1,2})\s*</p>\s*<p>\s*(\d{1,3}\.\d{1,6})\s*</p>', text):
        date = parse_nav_date(d)
        value = float(v)
        if not date or date > today or not math.isfinite(value) or value <= 0:
            continue
        if date in rows and rows[date] != value:
            raise ValueError('Conflicting same-day official NAV')
        rows[date] = value
    if not rows:
        raise ValueError('No verifiable dated NAV grid on official page')
    source = '富邦投信官方基金淨值 · '+code
    url = 'https://www.fubon.com/asset-management/fund/info/value?Fd='+code
    history = [{'date':d,'value':rows[d],'source':source,'source_url':url} for d in sorted(rows)]
    return {**history[-1], 'nav_history':history}


def fetch_official_fubon_nav(asset_id):
    code, _ = FUBON_OFFICIAL[asset_id]
    url = 'https://www.fubon.com/asset-management/fund/info/value?Fd='+code
    return parse_official_fubon_nav(download(url+'&_='+str(int(utc_now().timestamp()))),
                                    asset_id, utc_now().astimezone(ZoneInfo('Asia/Taipei')).date().isoformat())


def fetch_official_yuanta_nav(asset_id):
    from build_fund_history import SOURCES, source_rows
    url, kind, exact_name = SOURCES[asset_id]
    if kind != 'yuanta':
        raise ValueError('Unexpected NAV source')
    today = utc_now().astimezone(ZoneInfo('Asia/Taipei')).date()
    observations = {}
    for raw_date, raw_nav in source_rows(download(url).decode('utf-8'), kind, exact_name):
        try:
            date = datetime.date.fromisoformat(raw_date)
            value = float(raw_nav)
        except (TypeError, ValueError):
            continue
        if date > today or not math.isfinite(value) or value <= 0:
            continue
        if date in observations and observations[date] != value:
            raise ValueError('Conflicting same-class NAVs for one date')
        observations[date] = value
    if not observations:
        raise ValueError('No dated NAV for the exact TWD share class')
    date = max(observations)
    if (today-date).days > 7:
        raise ValueError('Official NAV source is stale')
    return {'value':observations[date], 'date':date.isoformat(),
            'source':'元大投信官方基金淨值 · '+exact_name, 'source_url':url}


def fetch_fund_navs():
    from bs4 import BeautifulSoup
    found={}
    # Fund manager first; no cross-share-class or cross-currency substitution.
    for asset_id in FUBON_OFFICIAL:
        try:
            found[asset_id]=fetch_official_fubon_nav(asset_id)
            print('OFFICIAL FUBON NAV',asset_id,found[asset_id])
        except Exception as exc:print('OFFICIAL FUBON NAV unavailable',asset_id,exc)
    for asset_id in ('YUANTA_NEW', 'YUANTA_DIV'):
        try:
            found[asset_id]=fetch_official_yuanta_nav(asset_id)
            print('OFFICIAL YUANTA NAV',asset_id,found[asset_id])
        except Exception as exc:print('OFFICIAL YUANTA NAV unavailable',asset_id,exc)
    for url in NAV_PAGES:
        try:
            soup=BeautifulSoup(download(url),'html.parser')
            for row in soup.select('tr'):
                cells=[cell.get_text(' ',strip=True) for cell in row.find_all(['td','th'],recursive=False)]
                if len(cells)<3:continue
                for asset_id,fund in FUNDS.items():
                    if asset_id in FUBON_OFFICIAL: continue  # retain verified exact-class NAV on official-source failure
                    if asset_id in ('YUANTA_NEW', 'YUANTA_DIV') and asset_id in found and 'source_url' in found[asset_id]:
                        continue
                    target=normalize(fund['name'])
                    if len([cell for cell in cells if normalize(cell).startswith(target)])!=1:continue
                    for i,cell in enumerate(cells):
                        date=parse_nav_date(cell)
                        if not date:continue
                        for value_cell in cells[i+1:]:
                            cleaned=value_cell.replace(',','').strip()
                            if re.fullmatch(r'\d+(?:\.\d+)?',cleaned):
                                value=float(cleaned)
                                if value>0 and date<=utc_now().date().isoformat():
                                    item={'value':value,'date':date,'source':'MoneyDJ published fund NAV'}
                                    previous=found.get(asset_id)
                                    if previous is None or item['date']>previous['date']:
                                        found[asset_id]=item
                                break
                        break
            print('NAV page checked:',url)
        except Exception as exc:print('NAV source unavailable:',url,exc)
    return found

try:
    fund_prices = fetch_fund_navs()
    for asset_id, fund in FUNDS.items():
        item = fund_prices.get(asset_id)
        if item and update_price(asset_id, item):
            successful.append(asset_id)
            print("FUND UPDATED", asset_id, fund["code"], item)
        else:
            errors[asset_id] = "NAV not verified from available published source"
            print("FUND NOT VERIFIED", asset_id, fund["code"])
except Exception as exc:
    for asset_id in FUNDS: errors[asset_id] = str(exc)
    print("Fund NAV update unavailable:", exc)


# Actual cash distributions from Yahoo events; trailing yield is not SEC yield.
etf_income = dict(old.get("etf_income", {}))
for asset_id, symbol in MARKET_SECURITIES:
    try:
        url = "https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(symbol, safe="") + "?range=1y&interval=1d&events=div"
        result = json.loads(download(url))["chart"]["result"][0]
        events = sorted(result.get("events", {}).get("dividends", {}).values(), key=lambda x: x["date"])
        if events:
            last = events[-1]
            total = sum(float(x["amount"]) for x in events)
            price = prices.get(asset_id, {}).get("value")
            etf_income[asset_id] = {"history": [{"ex_date": datetime.datetime.fromtimestamp(x["date"], UTC).astimezone(ZoneInfo(result.get("meta", {}).get("exchangeTimezoneName", "UTC"))).date().isoformat(), "amount": float(x["amount"])} for x in events],"last_distribution": float(last["amount"]), "date": datetime.datetime.fromtimestamp(last["date"], UTC).date().isoformat(), "trailing_yield_pct": total / price * 100 if price else None, "source": "Yahoo Finance cash distributions; not SEC yield", "retrieved_at": iso_utc(utc_now())}
    except Exception as exc:
        print("ETF distribution unavailable", symbol, exc)

# The supplemental market radar never prevents the regular quote file from being written.
radar = old.get("radar", {})
try:
    from market_radar import refresh as refresh_radar
    radar = refresh_radar(radar, indices, utc_now())
except Exception as exc:
    print("Market radar unavailable", type(exc).__name__)

# Dividend notices share the public quote refresh, but query the official
# source only when a new Friday slot is due (retry after failures).
announcements=old.get("dividend_notices",{})
try:
    from dividend_feed import refresh as refresh_dividends
    announcements=refresh_dividends(announcements,utc_now(),download)
except Exception as exc:
    print("Dividend notices kept last verified",type(exc).__name__)

# Write market.json only. All unknown old keys are retained within prices.
payload = {
    "updated_at": iso_utc(utc_now()),
    "fx": fx,
    "prices": prices,
    "extended_prices": extended_prices,
    "market_calendar": market_calendar,
    "etf_income": etf_income,
    "indices": indices,
    "radar": radar,
    "dividend_notices": announcements,
    "update_status": {
        "successful_ids": sorted(set(successful)),
        "failed_ids": sorted(errors),
        "errors": errors,
        "note": "An updated_at timestamp only confirms the file was refreshed, not every quote."
    },
    "notes": (
        "Taiwan/US securities: Yahoo Finance delayed daily close; "
        "funds: official Fubon NAV or MoneyDJ published NAV; BTC/ETH: USD quotes converted using USD/TWD. "
        "Each quote may have a different timestamp. "
        "Previous verified values are retained when sources are unavailable."
    ),
}
OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

expected_ids = [asset_id for asset_id, _ in MARKET_SECURITIES] + list(FUNDS) + ["BTC", "ETH"]
available_assets = sum(
    1 for asset_id in expected_ids
    if isinstance(prices.get(asset_id), dict)
    and isinstance(prices[asset_id].get("value"), (int, float))
    and math.isfinite(prices[asset_id]["value"])
    and prices[asset_id]["value"] > 0
)
print("Finished. Available asset prices:", available_assets, "/", len(expected_ids))
