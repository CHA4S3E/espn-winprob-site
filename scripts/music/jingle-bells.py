from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+"/"
NAME='jingle-bells'; HOOK='F#5:4 F#5 F#5:8 | F#5:4 F#5 F#5:8 | F#5:4 A5 D5:6 E5:2 | F#5:12 r:4'
KEYS=['emi','egt','gtr','upr','bass','tsus','tvib','tstac','bsus','bstac','hsus','vln','vla','vc','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'band.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
# a piano with its sleeves rolled up, a guitar that knows the words, and the brass for the part everybody sings
section(fit(top(HK),70,84)); guitar(top(VS)+top(HK),1.15); piano(CO,'pno',Player(.002,.006),1.,-.2,ped=False); section(fit(top(CHO),70,84)); guitar(top(CHO),.8,.25,False)
strum([(a,c) for a,c in at_groups(A('comp2'))],gain=.9); amps(gain=.8); horns(A('ctr')); bassline(A('bass')); bells(A('fill'),.9); bells(up([e for e in fit(top(CHO),70,84) if e['len']>=4],0,.6),.7)
exec(open(HERE+'drums.py').read()); extras(); exec(open(HERE+'mixdown.py').read())
hall=room(1.4,.02,1.,15); board({'jin':(-26.5,.1,.1),'pno':(-21.,.12,.1),'gtr':(-25.,.14,.05),'glk':(-31.,0,.38)})
