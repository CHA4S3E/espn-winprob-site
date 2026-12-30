from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+"/"
NAME='god-rest-ye'; HOOK='E5:4 B5 B5 A5 | G5:4 F#5 E5 D5 | E5:4 F#5 G5 A5 | B5:8 A5:4 B5'
KEYS=['emi','egt','gtr','ubs','bass','tsus','tvib','tstac','bsus','bstac','hsus','vln','vla','vc','csp','cpz','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'band.py').read())
# played like a folk song that found a rock band: guitar over plucked cellos for the verse, trombones and big drums for the choruses
guitar(top(VS)+top(HK),1.2); pluck([dict(e,len=3) for e in up(fit(top(VS)+top(HK),50,62),0,.8)],'cpz','pzl',Player(.006,.006),1.,.35); section(fit(top(CHO),68,82)); guitar(top(CHO),1.,-.2)
st=[(a,c) for a,c in at_groups(CO) if a%8 in(0,3,4,6)]; strum(st); amps(gain=1.); spic([e for e in CO if e['mode'] in 'ft' and e['at']%2==0],'csp','spic',Player(.004,.005),.8,.3,-12); horns(A('ctr'),0,.9); pad_strings(top=False,gain=.9); bassline(A('bass'),.92); bells(A('fill'),.8); timpani([dict(e,m=e['m']+(12 if e['m']<41 else 0)) for e in A('timp') if e['mode'] in 'te'])
exec(open(HERE+'drums.py').read()); extras(); exec(open(HERE+'mixdown.py').read())
giants([(bi*16+q,v) for bi,b in enumerate(bars) if b['mode'] in 'ft' for q,v in ((0,.8),(10,.5))])
Z['pzl']=eq(Z['pzl'],('hp',55,0,0),('hs',3000,.8,4)); Z['spic']=eq(Z['spic'],('hp',110,0,0),('hs',5000,.8,3)); hall=room(2.,.024,1.,12); board({'pzl':(-22.,.12,.16),'spic':(-26.,.08,.22),'timp':(-24.,.05,.25),'over':(-23.,.13,.06),'brass':(-19.5,.07,.28)})
