from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='confetti'; HOOK='G4:2 B4 D5 G5 B5:4 A5:2 G5 | A5:6 F#5:2 D5:8 | G5:2 G5 B5:4 E5 G5 | E5:4 G5 C6:8'
KEYS=['hsus','tsus','tvib','tstac','bsus','bstac','tub','upr','gtr','bass','vln','vla','vc','glk','pic','pis','hrp']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
up=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]; hk=A('hook'); co=A('comp')
tr=A('mel','trumpet'); vs=[e for e in tr if e['mode'] not in 'ft']; seen=set(); al=[e for e in A('mel')+A('mel2') if e['mode'] in 'ft' and not((e['at'],e['m']) in seen or seen.add((e['at'],e['m'])))]
# (the site plays a harmony under some of these: the tune is the highest note at a time)
top={}
for e in al: top[e['at']]=e if e['at'] not in top or e['m']>top[e['at']]['m'] else top[e['at']]
cho=list(top.values()); under=[e for e in al if e is not top[e['at']]]; last=[e for e in cho if e['mode']=='t']
# trumpets in the verses; violins sing the choruses with trumpets and trombones behind them; a piccolo dances over the last one
line(vs+hk+cho,'solo',Player(.005,.007),.06,.95); line(up(cho+hk,0,.85),'brass',Player(.012,.009),-.25,.6,5); line(up(cho+hk,-12),'brass',Player(.011,.009),.33,.7,0,low=True); line(under,'brass',Player(.010,.008),.2,.5,3)
bow(cho,'vln','lead',Player(.005,.008),1.,-.3); bow(cho,'vln','lead',Player(.010,.009),.7,-.45,0,5); bow(cho,'vla','lead',Player(.008,.009),.85,.2,-12)
reed(up(last,12) if max(e['m'] for e in last)<=88 else last,'pic','picc',Player(.004,.007),1.,.4,0,'pis')
# piano and two acoustic guitars keep it bouncing
piano([dict(e,v=e['v']*.8) for e in co]+[dict(c[0],m=min(e['m'] for e in c)-12,v=c[0]['v']*.65) for at,c in at_groups(co) if at%8==0],'pno',Player(.002,.006),1.,-.05)
strum([x for x in at_groups(co) if x[1][0]['mode'] in 'ft' or x[0]<64 or x[0]>=END])
hits([dict(e,v=min(1.05,e['v'])) for e in A('comp2')],.5,4.); horns(A('ctr'),0,.9); pad_strings(high=True)
bassline(A('bass')); tubas([dict(e,len=1.8) for e in A('bass') if e['at']%8==0 and (e['mode'] in 'ft' or e['at']<64)])
bells(up(A('fill'),0),1.); bells([dict(e,v=.55) for e in cho if e['len']>=4],.8)
for bi,b in enumerate(bars): # a harp sweeps up into each chorus
    if b['b']==b['n']-1 and bi+1<len(bars) and bars[bi+1]['mode'] in 'ft':
        pc=sorted({e['m']%12 for e in co if bi*16+8<=e['at']<bi*16+16}); ns=[m for m in range(50,94) if m%12 in pc]; pluck([dict(m=m,v=.45+.4*i/len(ns),len=9,at=bi*16+11+4.8*i/len(ns),mode='f') for i,m in enumerate(ns)],'hrp','harp',Player(0,.001),.9,.25)
timpani([dict(e,m=e['m']+(12 if e['m']<41 else 0),v=min(1.,e['v'])) for e in A('timp')]+[dict(m=43,v=.9,at=0),dict(m=43,v=.8,at=32)]+roll(60,4,50,.4,.9))
# drums: hand claps go with it
exec(open(HERE+'drums.py').read())
exec(open(HERE+'mixdown.py').read())
Z['pno']=squash(eq(Z['pno'],('hp',90,0,0),('pk',330,1.,-3),('pk',2600,.8,2.5),('hs',6500,.8,3)),-24,2.2,.02,.2); Z['lead']=eq(Z['lead'],('hp',170,0,0),('hs',5500,.8,4)); Z['picc']=eq(Z['picc'],('hp',500,0,0)); Z['tuba']=eq(Z['tuba'],('hp',35,0,0)); Z['timp']=eq(Z['timp'],('hp',50,0,0),('hs',1500,.7,5)); Z['harp']=eq(Z['harp'],('hp',120,0,0),('hs',3500,.8,4))
LV.update({'solo':(-18.5,.07,.24),'brass':(-21.,.06,.28),'lead':(-18.8,.05,.34),'picc':(-28.,.04,.28),'pno':(-22.,.12,.1),'gtr':(-25.,.14,.05),'hits':(-22.,.1,.24),'horn':(-24.5,.05,.36),'str':(-25.,.05,.42),'tuba':(-25.,.05,.15),'bass':(-17.5,.02,0),'glk':(-30.,0,.35),'harp':(-24.,.05,.32),'timp':(-21.5,.05,.25),'tamb':(-29.5,.1,.12),'over':(-21.5,.12,.07)})
finish()
