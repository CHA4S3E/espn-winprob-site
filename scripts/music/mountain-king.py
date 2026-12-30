from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+"/"
NAME='mountain-king'; GENTLE=True; HOOK='A3:2 B3 C4 D4 E4 C4 E4:4 | D#4:2 B3 D#4:4 D4:2 Bb3 D4:4 | A3:2 B3 C4 D4 E4 C4 E4 A4 | G4:2 E4 C4 E4 G4:8'
KEYS=['bst','bsv','cpz','vpz','emi','egt','ubs','bass','tsus','tvib','tstac','bsus','bstac','hsus','vln','vla','vc','mar','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'band.py').read())
# it starts on tiptoe, bassoon and plucked cellos; somebody plugs a guitar in for the verse; by the end the whole mountain's up
reed(fit(top(HK),50,62),'bsv','bsn',Player(.004,.006),1.,.28,0,'bst'); pluck([dict(e,len=2.4) for e in fit(top(HK),44,56)],'cpz','pzl',Player(.003,.005),1.,.35); pluck([dict(e,len=2.2) for e in fit([q for q in top(VS)],66,78)],'vpz','pz',Player(.003,.005),1.,-.35); guitar(top(VS),1.1); reed([e for e in fit(top(VS),50,62)],'bsv','bsn',Player(.006,.007),.7,.28,0,'bst')
section(fit(top(CHO),70,84)); guitar(top(CHO),1.1,-.2)
pluck([dict(e,len=2.4) for e in CO],'vpz','pz',Player(.002,.005),.8,-.3); amps(first=False,gain=1.); hits(A('comp2'),.5); horns(A('ctr'),0,.9); bassline(A('bass')); pluck([dict(e,len=3) for e in A('fill')],'mar','mar',Player(.004,.005),1.,.4,1.,7000); timpani([dict(e,m=e['m']+(12 if e['m']<41 else 0)) for e in A('timp')])
exec(open(HERE+'drums.py').read()); extras(); exec(open(HERE+'mixdown.py').read())
for bi,b in enumerate(bars):
    if bi<8:
        for i in (0,4,8,12): wood(bi*16+i,.6 if i%8==0 else .42,pan=-.5 if (i//4)%2 else .5)
Z['bsn']=eq(Z['bsn'],('hp',70,0,0),('pk',500,.9,1.5)); Z['pz']=eq(Z['pz'],('hp',150,0,0),('hs',4000,.8,4)); Z['pzl']=eq(Z['pzl'],('hp',55,0,0),('hs',3000,.8,4)); Z['wood']=eq(Z['wood'],('hp',500,0,0),('lp',7500,0,0)); hall=room(2.,.026,1.,14); board({'bsn':(-20.5,.12,.2),'pz':(-22.5,.14,.18),'pzl':(-20.5,.12,.16),'mar':(-28.,.14,.2),'wood':(-31.,.12,.18),'timp':(-23.,.05,.25),'amp':(-22.,.12,.04)})
