from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+"/"
NAME='sleigh-to-the-stadium'; HOOK='G5:2 A5 G5 E5 C5:4 E5 | G5:6 E5:2 C5:8 | D5:2 E5 F5 A5 C6:4 A5 | B5:8 G5:4 B5'
KEYS=['emi','egt','gst','upr','ubs','bass','vib','tsus','tvib','tstac','bsus','bstac','hsus','vln','vla','vc','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'band.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
# a swinging little band: guitar and vibraphone on the tune, piano comping, and a horn section that's been waiting all night
section(fit(top(HK),70,84),.9); guitar(top(VS)+top(HK),1.15)
for e in fit(top(CHO)+[q for q in top(VS) if q['bn']>=4],67,81): s=pick(I['vib'],e['m'],1); add('vib',render(s,e['m'],e['len']*S16+.15,.4,0,.002),T(e['at'])+rng.normal(.006,.004),e['v']*.9,.3)
section(fit(top(CHO),68,82)); guitar(top(CHO),.9,-.2,False)
piano(CO,'pno',Player(.003,.006),1.,-.25,ped=False); chop(A('comp2'),'jng',gain=1.,pan=.45); hits([e for e in A('comp2') if e['mode'] in 'ft' and e['at']%16 in(6,14)],.5); horns(A('ctr')); pad_strings(top=False,gain=.8); bassline(A('bass'),.9); bells(A('fill'),.8)
exec(open(HERE+'drums.py').read()); extras(); exec(open(HERE+'mixdown.py').read())
Z['vib']=eq(Z['vib'],('hp',250,0,0)); Z['jng']=eq(Z['jng'],('hp',250,0,0),('pk',3200,.8,3)); hall=room(1.5,.02,1.,16); board({'vib':(-23.,.1,.2),'jng':(-27.,.12,.1),'pno':(-22.,.12,.1),'jin':(-28.,.1,.1)})
