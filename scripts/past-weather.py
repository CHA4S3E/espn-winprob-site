# The weather at past Sunday kickoffs in each team's town, for the News Desk's flashbacks -> docs/desk-wxpast.js
#
# Reads NOAA's public archives (no key): hourly airport records and daily snow depths, downloaded first into a folder:
#   https://noaa-ghcnh-pds.s3.amazonaws.com/hourly/access/by-year/<year>/parquet/GHCNh_USW000<station>_<year>.parquet  -> <station>-<year>.parquet
#   https://noaa-ghcn-pds.s3.amazonaws.com/csv/by_station/USW000<station>.csv                                         -> d-<station>.csv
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
open(sys.argv[2],'w').write(js)
