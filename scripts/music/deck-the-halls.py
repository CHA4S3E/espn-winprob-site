from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+"/"
NAME='deck-the-halls'; HOOK='C6:6 Bb5:2 A5:4 G5 | F5:4 G5 A5 F5 | G5:2 A5 Bb5 G5 A5:6 G5:2 | F5:4 E5 F5:8'
KEYS=['emi','egt','gtr','upr','bass','tsus','tvib','tstac','bsus','bstac','hsus','vln','vla','vc','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'band.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
# the whole band has the first line; a guitar and a piano share the verse, the brass has the choruses, and small bells run all the way through
section(fit(top(HK),70,84)); guitar(top(VS)+top(HK)); piano(up(fit(top(VS),70,84),0,.8),'pno',Player(.006,.006),.8,.2,ped=False); section(fit(top(CHO),70,84)); guitar(top(CHO),.7,.3,False)
strum(at_groups(CO)); amps(gain=.9); hits(A('comp2'),.45); horns(A('ctr')); pad_strings(top=False,gain=.8); bassline(A('bass')); bells(A('fill')); bells(up([e for e in fit(top(CHO),70,84) if e['len']>=4],0,.7),.8)
exec(open(HERE+'drums.py').read()); extras(); exec(open(HERE+'mixdown.py').read())
hall=room(1.6,.02,1.,11); board({'jin':(-26.5,.1,.1),'pno':(-23.5,.12,.1)})
