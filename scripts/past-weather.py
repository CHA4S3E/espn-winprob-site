# The weather at past Sunday kickoffs in each team's town, for the News Desk's flashbacks -> docs/desk-wxpast.js
#
# Reads NOAA's public archives (no key): hourly airport records and daily snow depths, downloaded first into a folder:
#   https://noaa-ghcnh-pds.s3.amazonaws.com/hourly/access/by-year/<year>/parquet/GHCNh_USW000<station>_<year>.parquet  -> <station>-<year>.parquet
#   https://noaa-ghcn-pds.s3.amazonaws.com/csv/by_station/USW000<station>.csv                                         -> d-<station>.csv
#   https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=<year>&seasontype=2&week=<week>       -> sb-<year>-<week>.json (when the games were)
# then: python3 scripts/past-weather.py <folder> docs/desk-wxpast.js      (needs pyarrow)
# For another season, add its first Sunday to S. Towns only: nothing here says where in a town anyone is.
import pyarrow.parquet as q,sys,glob,json,datetime as dt,re,collections,os
D=sys.argv[1]
T={'branford':['14758','94702'],'boston':['14739'],'springfield':['14775','14703'],'smithfield':['14765'],'dover':['04743','14745','14764'],'statecollege':['54786','14736'],'wilmington':['13748'],'bangor':['14606']}
SN={'branford':['14758','94702','14740'],'boston':['14739'],'springfield':['14740','14775'],'smithfield':['14765'],'dover':['14764','14745'],'statecollege':['54786','14736'],'wilmington':['13748'],'bangor':['14606','14764']}
S={2024:dt.date(2024,9,8),2025:dt.date(2025,9,7),2026:dt.date(2026,9,13)}
snow={}
for f in glob.glob(D+'/d-*.csv'):
  s=f[-9:-4]
  for l in open(f):
    c=l.split(',')
    if c[2]=='SNWD' and c[1]>='20240801' and c[5]=='': snow[(s,c[1])]=int(c[3])
C=['Month','Day','Hour','Minute','temperature','wind_direction','wind_speed','visibility','pres_wx_MW1','pres_wx_MW2','pres_wx_AU1','pres_wx_AU2','pres_wx_AW1','pres_wx_AW2','sky_cover_summation_1','sky_cover_summation_2','sky_cover_summation_3','sky_cover_layer_1','sky_cover_layer_2','sky_cover_layer_3','REM']
SK={'CLR':0,'SKC':0,'FEW':.2,'SCT':.42,'BKN':.75,'OVC':1,'VV':1}
rows={}
def load(s,y):
  k=(s,y)
  if k in rows: return rows[k]
  p=f'{D}/{s}-{y}.parquet';r=collections.defaultdict(list)
  if os.path.exists(p):
    for o in q.read_table(p,columns=C).to_pylist():
      try: r[(int(o['Month']),int(o['Day']))].append(o)
      except: pass
  rows[k]=r;return r
out={}
for t,ss in T.items():
  out[t]={}
  for y,d0 in S.items():
    L=[]
    for w in range(18):
      d=d0+dt.timedelta(7*w)
      if d>=dt.date(2026,12,27): break
      off=4 if d<dt.date(y,11,1)+dt.timedelta((6-dt.date(y,11,1).weekday())%7) else 5
      best=None
      for s in ss:
        A=[]
        for o in load(s,d.year).get((d.month,d.day),[]):
          h=int(o['Hour'])+int(o['Minute'])/60-off
          if 12.4<=h<=16.1:A.append((abs(h-13),o))
        A.sort(key=lambda x:x[0])
        A=[o for _,o in A]
        if not A: continue
        num=lambda k,A=A:next((float(o[k]) for o in A if o[k] not in(None,'')),None)
        tm=num('temperature')
        if tm is None: continue
        wx=[];cl=None;met=0
        for o in A:
          m=re.search(r'\b(METAR|SPECI|K[A-Z]{3} \d{6}Z).*',str(o['REM'] or ''))
          if not m: continue
          b=m.group(0).split(' RMK')[0];met+=1
          cc=[SK[x] for x in re.findall(r'\b(CLR|SKC|FEW|SCT|BKN|OVC|VV)(?=\d|\b)',b)]
          if cl is None and cc: cl=max(cc)
          p=re.search(r' ([+-]?)(?:SH|FZ|TS)*(SN|PL|RA|DZ|UP)',b)
          wx.append((p.group(2),p.group(1)) if p else None)
        r=[x for x in wx if x]
        kind=None;hard=0
        if wx and len(r)>=max(1,len(wx)/3):
          sn=[x for x in r if x[0] in('SN','PL')];kind='snow' if len(sn)*2>=len(r) else 'rain'
          use=sn if kind=='snow' else [x for x in r if x[0] not in('SN','PL')]
          v={'-':.35,'':.65,'+':1};hard=round(sum((.2 if x[0]=='DZ' else v[x[1]]) for x in use)/len(use),2)
        vis=num('visibility');fog=round(max(0,1-vis/9),2) if vis is not None and vis<7 else 0
        ws=num('wind_speed') or 0;wd=num('wind_direction')
        best=[round(tm*9/5+32),round(max(cl or 0,.85 if kind else 0),2) if (cl is not None or kind) else None,{'snow':2,'rain':1}.get(kind,0),hard,fog,round(ws*2.237),int(wd) if wd is not None and wd<=360 else 270,met]
        if best[1] is not None: break
      g=next((snow[(s,d.strftime('%Y%m%d'))] for s in SN[t] if (s,d.strftime('%Y%m%d')) in snow),0)
      if best: best=best[:7]+[round(g/25.4,1)]
      L.append(best)
    out[t][y]=L
# For the weekly recaps and flashbacks: a week that had more snow while its games were on than it did at 1 PM that Sunday. Every hour of every
# game that week, Thursday to Monday and any day between, and the snowiest one is kept: { town: { year: { week: row } } }
score=lambda b: (1+b[3] if b[2]==2 else 0)+min(b[7],6)/6
def hour(ss,t,h):
  for s in ss:
    A=[]
    for d in {(h+dt.timedelta(minutes=m)).date() for m in(-36,36)}:
      for o in load(s,d.year).get((d.month,d.day),[]):
        at=dt.datetime(d.year,d.month,d.day,int(o['Hour']),int(o['Minute']))
        m=re.search(r'\b(METAR|SPECI|K[A-Z]{3} \d{6}Z).*',str(o['REM'] or ''))
        if m and abs((at-h).total_seconds())<=2160: A.append((abs((at-h).total_seconds()),o,m.group(0).split(' RMK')[0]))
    A.sort(key=lambda x:x[0]);num=lambda k:next((float(o[k]) for _,o,_ in A if o[k] not in(None,'')),None)
    if not A or num('temperature') is None: continue
    sn=[m.group(1) for _,_,b in A for m in[re.search(r' ([+-]?)(?:SH|BL|DR|FZ|TS)*(?:SN|PL)',b)] if m and not re.search(r' (?:BL|DR)SN',b)]
    fall=len(sn)*2>=len(A);cc=[SK[x] for x in re.findall(r'\b(CLR|SKC|FEW|SCT|BKN|OVC|VV)(?=\d|\b)',A[0][2])];vis=num('visibility');wd=num('wind_direction')
    g=next((snow[(z,h2)] for h2 in[(h-dt.timedelta(hours=5)).strftime('%Y%m%d')] for z in SN[t] if (z,h2) in snow),0)
    return [round(num('temperature')*9/5+32),round(max(max(cc) if cc else 1,.85 if fall else 0),2),2 if fall else 0,round(sum({'-':.35,'':.65,'+':1}[x] for x in sn)/len(sn),2) if fall else 0,round(max(0,1-vis/9),2) if vis is not None and vis<7 else 0,round((num('wind_speed') or 0)*2.237),int(wd) if wd is not None and wd<=360 else 270,round(g/25.4,1),0,(h-dt.timedelta(hours=5)).strftime('%A')]
  return None
snowy={}
for t,ss in T.items():
  for y in S:
    for w in range(1,19):
      p=f'{D}/sb-{y}-{w}.json'
      if w>len(out[t][y]) or not out[t][y][w-1] or not os.path.exists(p): continue
      hs=sorted({dt.datetime.strptime(e['date'],'%Y-%m-%dT%H:%MZ').replace(minute=0)+dt.timedelta(hours=i) for e in json.load(open(p))['events'] for i in range(1,4)})
      L=[b for b in(hour(ss,t,h) for h in hs) if b];top=max(L,key=score,default=None);sun=out[t][y][w-1]
      if top and score(top)>score(sun)+.05: snowy.setdefault(t,{}).setdefault(y,{})[w]=top
miss=[(t,y,i+1) for t in out for y in out[t] for i,b in enumerate(out[t][y]) if not b or b[1] is None]
print('missing',miss)
row=lambda b: None if not b or b[1] is None else [b[0],b[1],b[2],b[3],b[4],b[5],b[6],b[7]]
js='''// desk-wxpast.js -- the weather in each team's town at past weeks' Sunday kickoffs (1 PM Eastern), for flashbacks.
//
// Measured, not modeled: NOAA's hourly airport records (GHCNh) and its daily snow depths. One row per NFL week:
//   [temp F, cloud 0-1, 0 none / 1 rain / 2 snow, how hard 0-1, fog 0-1, wind mph, from degrees, inches of snow lying]
// Made by scripts/past-weather.py; run it again once a season's over to add that season.
window.DeskWxPast = {
'''
for t in out:
  js+="  "+t+": {\n"+"".join(f"    {y}: "+json.dumps([row(b) for b in out[t][y]],separators=(',',':'))+",\n" for y in out[t])+"  },\n"
js+="};\n"
js+="// (for the weekly recaps and flashbacks: the snowiest hour of that week's games, where that was snowier than Sunday at 1; its last two are thunder and the day it was)\nwindow.DeskWxSnow = {\n"+"".join(f"  {t}: "+re.sub(r'"(\d+)":',r'\1:',json.dumps(v,separators=(",",":")))+",\n" for t,v in snowy.items())+"};\n"
open(sys.argv[2],'w').write(js)
