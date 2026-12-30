from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+"/"
NAME='simple-gifts'; HOOK='D6:8 B5:6 A5:2 | B5:2 C6 B5 A5 G5:6 A5:2 | A5:4 A5 B5 A5:2 G5 | G5:8 D5:4 G5'
KEYS=['emi','egt','gtr','upr','bass','hmc','hsus','vln','vla','vc','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'band.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
# a band on a back porch at sundown: piano and guitar trade the verse, a harmonica comes in on the last chorus, nobody in a hurry
ph=[e for e in top(VS) if e['bn']<4]; pg=[e for e in top(VS) if e['bn']>=4]
piano(fit(ph+top(HK),70,82)+up(fit(ph+top(HK),70,82),-12,.65),'pno',Player(.0,.007),1.,.1); guitar(pg+top(HK)); guitar(top(CHO),1.15); piano(up(fit(top(CHO),70,82),0,.75),'pno',Player(.008,.007),.8,.15)
reed(up(fit([e for e in top(CHO) if e['mode']=='t'],69,80),0,.9),'hmc','hrm',Player(.008,.008),.8,-.3,cut=4200)
piano([dict(e,v=e['v']*.6) for a,c in at_groups(CO) if a%8==0 for e in c],'pno',Player(.003,.007),.8,-.1,spread=.012)
strum(at_groups(CO)); pluck([dict(e,len=4) for e in A('comp2')],'egt','jng',Player(.003,.005),1.,.45,1.,7000,.6); horns(A('ctr'),0,.9); pad_strings(top=False,gain=.9); bassline(A('bass'),.92); bells(A('fill'),.7)
exec(open(HERE+'drums.py').read()); extras(); exec(open(HERE+'mixdown.py').read())
Z['jng']=eq(Z['jng'],('hp',250,0,0),('pk',3200,.8,4)); Z['hrm']=eq(Z['hrm'],('hp',250,0,0)); hall=room(1.5,.02,1.,13); board({'pno':(-19.5,.12,.12),'jng':(-26.,.12,.12),'hrm':(-24.5,.08,.2),'snare':(-20.,.18,.05),'gtr':(-21.5,.14,.05)})
