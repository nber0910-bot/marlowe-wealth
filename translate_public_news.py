"""Translate only the fixed public-news feed, offline, after collection."""
from collections import Counter
import json
from pathlib import Path
import re
import sys

P=Path(__file__).with_name('public-news.json')
CJK=re.compile(r'[\u3400-\u9fff]')
CURATED={
 'Federal Reserve issues FOMC statement': '美國聯準會發布利率會議聲明',
 'Federal Reserve Board and Federal Open Market Committee release economic projections from the December 8-9 FOMC meeting': '美國聯準會公布 12/8–9 利率會議的經濟預測',
 'SEC Proposes Amendments to Broker-Dealer Financial Responsibility Requirements for Crypto Assets': '美國 SEC 擬修改券商處理加密資產時的財務責任規定',
 'SEC Charges Nasdaq for Failure to Comply With Listing Rule in Its Review of Microcap IPO Applications': '美國 SEC 指控那斯達克審查微型股 IPO 時未遵守上市規則',
 'SEC Proposes Amendments to Reduce Burdens and Streamline Reporting of Securities Loans, Short Positions': '美國 SEC 擬簡化證券借貸與空頭部位的申報規定',
 'SEC Seeks Candidates for Membership on the Investor Advisory Committee': '美國 SEC 徵求投資人諮詢委員會成員',
 'SEC Appoints Steven D. Laughton to Second Term on PCAOB': '美國 SEC 任命 Steven D. Laughton 續任上市公司會計監督委員會委員',
 'SEC Publishes Staff Report on Capital-Raising Dynamics': '美國 SEC 公布幕僚的資金募集趨勢報告',
 'SEC Proposes Amendments to Modernize Investment Adviser Recordkeeping Rule and Address Off-Channel Communications by Investment Advisers, Broker-Dealers, and Other Registrants': '美國 SEC 擬更新投顧留存紀錄規則，並處理投顧、券商等使用非核准管道通訊的問題',
 'SEC Charges 26 Individuals and 8 Foreign and U.S.-based Entities in Ongoing Cross-Border Effort to Protect American Investors and Markets': '美國 SEC 持續跨境執法，指控 26 人及 8 家美國與外國機構',
 'CFTC Staff Extends Temporary No-Action Letter on Capital and Financial Reporting for Certain U.K. Nonbank Swap Dealers': '美國 CFTC 延長對部分英國非銀行交換交易商資本與財務申報的暫不執法措施',
 'SEC Charges Recently Extradited Russian National in $40 Million Fake CD Investment Scheme': '美國 SEC 指控一名近期遭引渡的俄羅斯公民涉 4,000 萬美元假定存憑證投資案',
 'SEC Charges Co-Founders, Former CFO, and Tennessee-Based Whiskey Company Uncle Nearest for Fraudulently Inflating Millions of Dollars of Revenue to Attract Private Investors': '美國 SEC 指控威士忌公司 Uncle Nearest、共同創辦人及前財務長虛增數百萬美元營收以吸引私人投資人',
 'CFTC Approves Final Rule Concerning Event Contracts Involving Enumerated Activities': '美國 CFTC 通過特定活動事件合約的最終規則',
 'SEC Charges Freedom Holding Corp. and CEO Timur Turlov with Fraud': '美國 SEC 指控 Freedom Holding 與執行長 Timur Turlov 涉嫌詐欺',
 'CFTC Seeks Public Comment on Notice of Proposed Rulemaking Designed to Better Protect Retail Market Participants': '美國 CFTC 就保護散戶投資人的擬議規則徵詢公眾意見',
 'SEC Publishes Guidance Regarding Proxy Voting Responsibilities for Investment Advisers': '美國 SEC 發布投顧代理投票責任指引',
 'SEC Charges Morgan Stanley Entities with Security-Based Swap Reporting Violations': '美國 SEC 指控摩根士丹利旗下機構違反證券型交換交易申報規定',
 'CFTC Announces 24/7 Trading Roundtable Participants': '美國 CFTC 公布全天候交易圓桌會議參與名單',
}
SEC_STRUCT=re.compile(r'^(8-K(?:/A)?)\s*-\s*(.+?)\s*\(\d{5,12}\)\s*\((?:Filer|Reporting)\)\s*$',re.I)
PRESERVE=re.compile(r'(?<![A-Za-z])(?:\d[\d,]*(?:\.\d+)?\s*%|\d[\d,]*(?:\.\d+)?|[A-Z]{2,6}/[A-Z]{2,6})(?![A-Za-z])')
COMPANIES={'nasdaq, inc.':'那斯達克公司','the coca-cola company':'可口可樂公司','coca cola co':'可口可樂公司','nvidia corp':'輝達'}
FORM_LABELS={'1.03':'破產或接管','1.05':'重大資安事件','2.02':'營運結果與財務狀況','2.04':'債務義務觸發事件','3.01':'下市通知或未符持續上市標準','4.02':'既有財報或查核報告不再可靠','5.02':'董事或高階主管異動','7.01':'公平揭露資訊','8.01':'其他事件'}

def preferred(a):
 title=a['title']
 if CJK.search(title):return title,'original'
 if title in CURATED:return CURATED[title],'reviewed'
 m=SEC_STRUCT.fullmatch(title)
 if m and a['source']=='美國 SEC｜公司重大事件申報':
  form,name=m.groups(); name=COMPANIES.get(name.lower(),name)
  details=[FORM_LABELS[k] for k in a.get('event_items',[]) if k in FORM_LABELS]
  head=name+('修正重大事件申報' if form.upper().endswith('/A') else '提交重大事件申報')+'（'+form.upper()+'）'
  if details:head+='：'+'、'.join(details[:2])
  return head,'structured'
 return None,None

def string_numbers(t):
 return Counter(re.sub(r'[,\s]','',m) for m in PRESERVE.findall(t))
def machine_ok(src,out):
 if not CJK.search(out) or '<unk>' in out or not 4<=len(out)<=200 or string_numbers(src)!=string_numbers(out):return False
 obligations=[(r'\b(?:proposes?|proposed)\b',r'擬|提議|提案|提出|草案'),(r'\bcharges?\b',r'指控|起訴|控告'),(r'\bapproves?\b',r'批准|核准|通過|同意|核可')]
 return all(not re.search(eng,src,re.I) or re.search(zh,out) for eng,zh in obligations)

def local_model(folder):
 from ctranslate2 import Translator
 from sentencepiece import SentencePieceProcessor
 from opencc import OpenCC
 t=Translator(str(folder/'model'),device='cpu',inter_threads=1,intra_threads=2)
 sp=SentencePieceProcessor(model_file=str(folder/'sentencepiece.model'))
 cc=OpenCC('s2twp')
 def batch(values):
  rows=t.translate_batch([sp.encode(s,out_type=str) for s in values],beam_size=4,max_batch_size=24,batch_type='examples',max_decoding_length=160)
  return [cc.convert(sp.decode(r.hypotheses[0])) for r in rows]
 return batch

def main():
 data=json.loads(P.read_text());assert data['schema']=='mono-public-news-v1'
 items=data['items']
 pending=[]
 for a in items:
  t,k=preferred(a)
  if t:a.update(title_zh=t,translation=k)
  elif not (a.get('translation')=='machine' and CJK.search(a.get('title_zh',''))):pending.append(a)
 if pending:
  model=local_model(Path(sys.argv[1]))
  for at in range(0,len(pending),32):
   batch=pending[at:at+32]
   out=model([a['title'] for a in batch])
   for a,t in zip(batch,out):
    t=' '.join(t.replace('▁',' ').split()).replace('納斯達克','那斯達克').replace('美聯儲','美國聯準會').replace('聯邦儲備委員會','美國聯準會')
    if a['title'].startswith('SEC '):
     t=re.sub(r'^(?:證監會|證交會|證券交易委員會|SEC)\s*','美國 SEC ',t)
    elif a['title'].startswith('CFTC '):
     t=re.sub(r'^(?:商品期貨交易委員會|公平貿易委員會|CFTC)\s*','美國 CFTC ',t)
    if machine_ok(a['title'],t):
     a.update(title_zh=t,translation='machine')
 tmp=P.with_suffix('.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n');tmp.replace(P)
 print('Traditional Chinese headline coverage:',dict(Counter(a.get('translation','unavailable') for a in items)))
if __name__=='__main__':main()
