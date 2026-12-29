from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='front-page'; HOOK='D5:2 G5 B5:4 A5:2 G5 D5:4 | E5:2 G5 B5:4 A5:2 G5 E5:4 | E5:2 G5 C6:4 B5:2 G5 E5:4 | D5:4 F#5 A5:8'; KEYS=['upr','egt','gtr','bass','vln','vla','vc','hsus','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
comp=A('comp'); mel=A('mel','piano'); big=A('mel','lead')+[dict(e,v=e['v']*1.15) for e in A('mel2','lead')]
# the piano: the tune on top, the left hand under it. In the choruses it only fills out the chords
hk=A('hook'); piano(hk+[dict(e,m=e['m']-12,v=e['v']*.7) for e in hk],'pno',Player(.0,.006),1.05,.12); bow([e for e in hk if e['at']>=32],'vln','lead',Player(.004,.008),.7,-.25)
piano(mel,'pno',Player(.0,.006),1.05,.12)
low=[]
for at,c in at_groups(comp):
    c=sorted(c,key=lambda e:e['m']); q=c[0]['mode']
    if q in 'mdi u': low+= [dict(c[0],m=c[0]['m']-12,v=c[0]['v']*.8)]+[dict(e,v=e['v']*.62) for e in (c[1:] if len(c)>2 else c)] if at%16==0 or len(c)>2 else [dict(e,v=e['v']*.55) for e in c]
    else: low+=[dict(e,v=e['v']*.78) for e in c]+([dict(c[0],m=c[0]['m']-12,v=c[0]['v']*.7)] if len(c)>2 else [])
piano(low,'pno',Player(.002,.006),.8,-.05,soft=.05)
piano([dict(e,v=e['v']*.8) for e in A('mel2','piano')],'pno',Player(.0,.006),.7,.12)
# the choruses: violins have it, seconds and violas an octave below, horns under the last one
bow(big,'vln','lead',Player(.004,.008),1.,-.25); bow(big,'vln','lead',Player(.010,.009),.75,-.42,0,6); bow(big,'vla','lead',Player(.007,.009),.85,.2,-12)
horns([e for e in big if e['mode'] in 'te'],-12,.8)
# the picked guitar
pk=A('comp2'); pluck([dict(e,len=max(3,e['len']*1.7)) for e in pk],'egt','egt',Player(.003,.006),.9,.55)
# acoustic guitars for the choruses
strum([x for x in at_groups([e for e in comp if e['mode'] in 'fte' or e['at']<64])])
bassline(A('bass')); pad_strings(top=True,modes='iumd'); pad_strings(top=False,modes='fte',gain=.9)
bow(A('ctr'),'vc','cel',Player(.006,.01),.9,.42); bells(A('fill'),.8)
exec(open(HERE+'drums.py').read())
p3=open(HERE+'mixdown.py').read(); exec(p3)
if 'pno' in Z: Z['pno']=squash(eq(Z['pno'],('hp',70,0,0),('pk',330,1.,-3),('pk',2600,.8,2.5),('hs',6500,.8,3)),-24,2.2,.02,.2)
Z['lead']=eq(Z['lead'],('hp',170,0,0),('pk',1100,.9,-1.),('hs',5500,.8,3)); Z['cel']=eq(Z['cel'],('hp',80,0,0),('pk',300,.9,-1.5)); Z['egt']=squash(eq(Z['egt'],('hp',160,0,0),('pk',350,1.,-3),('pk',2800,.8,3)),-26,2.5,.01,.15)
LV.update({'pno':(-18.2,.12,.1),'lead':(-18.4,.05,.34),'cel':(-24.,.05,.4),'egt':(-26.5,.12,.2),'gtr':(-26.5,.14,.05),'str':(-26.,.05,.42),'horn':(-25,.05,.4),'over':(-22.5,.12,.05),'snare':(-18.5,.16,.07)})
finish()
