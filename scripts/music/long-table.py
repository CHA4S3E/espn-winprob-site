from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+"/"
NAME='long-table'; HOOK='A4:2 D5 F#5:4 E5 D5 | G5:6 F#5:2 D5:8 | F#5:2 A5 A5:4 F#5 D5 | E5:8 A4:4 C#5'
KEYS=['emi','egt','gtr','upr','bass','hmc','hsus','bsus','vln','vla','vc','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'band.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
# everyone's favourite uncle has a guitar: acoustics and an old piano, the tune on an electric, a harmonica after the second helping, warm horns
guitar(top(VS)+top(HK),1.2); guitar(top(CHO),1.1,-.15); piano(up(fit(top(CHO)+top(HK),68,80),0,.85),'pno',Player(.006,.007),1.,.2); piano(up(fit(top(CHO),56,68),0,.6),'pno',Player(.006,.007),1.,.2)
reed(up(fit([e for e in top(CHO) if e['mode']=='t'],69,80),0,.9),'hmc','hrm',Player(.008,.008),.8,-.35,cut=4200)
strum(at_groups(A('comp2')) if A('comp2') else at_groups(CO)); strum([(a,c) for a,c in at_groups(CO) if c[0]['mode'] not in 'ft' and a%4==0],gain=.9); piano([dict(e,v=e['v']*.6) for a,c in at_groups(CO) if a%8==0 for e in c],'pno',Player(.003,.007),.8,-.1,spread=.012); amps(gain=.6); horns(A('ctr'),0,1.); trombones(up(A('ctr'),-12),.6); pad_strings(top=False,gain=.9); bassline(A('bass'),.92); bells(A('fill'),.6)
exec(open(HERE+'drums.py').read()); extras(); exec(open(HERE+'mixdown.py').read())
Z['hrm']=eq(Z['hrm'],('hp',250,0,0)); hall=room(1.5,.02,1.,18); board({'pno':(-22.,.12,.12),'hrm':(-24.5,.08,.2),'snare':(-20.,.18,.05),'gtr':(-21.5,.14,.05),'amp':(-26.,.12,.04)})
