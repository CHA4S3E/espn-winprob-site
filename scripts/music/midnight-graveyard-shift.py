from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+"/"
NAME='midnight-graveyard-shift'; HOOK='G4:4 C5 Eb5 D5 | C5:6 Eb5:2 Ab5:8 | G5:4 F5 Eb5 C5 | B4:8 G4:4 B4'
KEYS=['emi','egt','gst','upr','bass','vpz','cpz','mar','tsus','tvib','tstac','bsus','bstac','hsus','vln','vla','vc','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'band.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
# a detective who's drawn the cemetery: a guitar with a long shadow, a piano in the low corner, plucked strings creeping, brass round the corner
guitar(top(VS)+top(HK),1.25); piano(fit(top(VS)+top(HK),43,55),'pno',Player(.005,.007),1.,-.25); pluck([dict(e,len=2.4) for e in CO],'vpz','pz',Player(.002,.005),1.,.35); pluck([dict(e,len=2.4) for e in A('comp2')],'cpz','pzl',Player(.003,.005),1.,-.3)
section(fit(top(CHO),67,80)); guitar(top(CHO),1.1,-.2); amps(gain=1.); horns(A('ctr'),0,1.); pad_strings(top=True,gain=.9); bassline(A('bass'),.9); pluck([dict(e,len=3) for e in A('fill')],'mar','mar',Player(.004,.005),1.,.4,1.,7000); timpani([dict(e,m=e['m']+(12 if e['m']<41 else 0)) for e in A('timp')])
exec(open(HERE+'drums.py').read()); extras(); exec(open(HERE+'mixdown.py').read())
Z['pz']=eq(Z['pz'],('hp',150,0,0),('hs',4000,.8,4)); Z['pzl']=eq(Z['pzl'],('hp',55,0,0),('hs',3000,.8,4)); hall=room(2.2,.026,1.,17); Z['lead']=echo(Z['lead'],3,.35,.25,3000); board({'pz':(-23.,.14,.18),'pzl':(-24.,.12,.16),'mar':(-27.,.14,.2),'pno':(-22.5,.12,.14),'timp':(-24.,.05,.25),'lead':(-17.5,.1,.2)})
