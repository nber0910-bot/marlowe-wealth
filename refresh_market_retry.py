import json, subprocess, sys, time, datetime, os
from pathlib import Path
p=Path('market.json')
for attempt in range(4):
    result=subprocess.run([sys.executable,'update_market.py'])
    data=json.loads(p.read_text()) if p.exists() else {}
    if result.returncode==0 and not data.get('update_status',{}).get('failed_ids') and data.get('updated_at'):
        break
    if attempt<3: time.sleep(300)
else:
    print('Partial or failed refresh; retained quotes remain available.')
now=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
if result.returncode==0 and data.get('update_status',{}).get('successful_ids'):
    if now.hour in (20,21):
        data['formal_archive_date']=now.date().isoformat()
        p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
        subprocess.run([sys.executable,'archive_market.py'],check=True)
else:
    sys.exit('No successful asset refresh')
