from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='one-trophy'; HOOK='D5:6 A4:2 D5:4 F5 | E5:6 C5:2 G5:8 | F5:4 D5 Bb5:6 A5:2 | A5:4 G5 E5 C#5'
KEYS=['hsus','tsus','tvib','tstac','bsus','bstac','tub','vsp','csp','vln','vla','vc','bass','hrp']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
low=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]; seen=set()
hk=A('hook'); hm=A('mel','horn'); tm=[e for e in A('mel','trumpet')+A('mel2','trumpet') if not((e['at'],e['m']) in seen or seen.add((e['at'],e['m'])))]; vs=[e for e in hm if e['mode']!='t']; end=[e for e in hm if e['mode']=='t']
# the opening and the choruses: trumpets, trombones an octave under them, violins on top. The verses: three french horns, low and serious
line(tm+hk,'solo',Player(.005,.007),.06,.95); line(low(tm+hk,0,.85),'brass',Player(.012,.009),-.25,.6,5); line(low(tm+hk,-12),'brass',Player(.011,.009),.33,.7,0,low=True)
for i,(pan,d) in enumerate(((-.4,0),(-.15,5),(-.5,-5))): bow(vs+[dict(e,v=e['v']*.62) for e in end]+low(hk,-12,.8),'hsus','horn',Player(.004+.005*i,.008),.9,pan,0,d)
bow(tm,'vln','lead',Player(.006,.009),1.,-.3); bow(tm,'vla','lead',Player(.009,.01),.8,.15,-12); bow([dict(e,m=e['m']+(12 if e['m']<=74 else 0)) for e in tm if e['mode']=='t'],'vln','lead',Player(.011,.009),.7,-.5,0,6)
# the engine: cellos and violins on short bows
co=A('comp'); spic(co,'csp','spic',Player(.003,.005),1.,.3); spic([e for e in co if e['mode'] in 'ft' or e['at']<64],'vsp','spic',Player(.004,.005),.8,-.35,12)
pad_strings(top=True,high=True,gain=1.); bow(A('ctr'),'vc','cel',Player(.006,.01),1.,.42); horns([e for e in A('ctr') if e['mode'] in 'ft'],0,.6)
swells(A('comp2')); bs=A('bass'); bassline(bs,.95); tubas([e for e in bs if e['mode'] in 'fte' or e['at']<64])
pluck([dict(e,len=8) for e in A('fill')],'hrp','harp',Player(.004,.006),1.,.3)
for bi,b in enumerate(bars): # a harp sweeps up into each chorus
    if b['b']==b['n']-1 and bi+1<len(bars) and bars[bi+1]['mode'] in 'ft':
        pc=sorted({e['m']%12 for e in co if bi*16+8<=e['at']<bi*16+16}); ns=[m for m in range(50,92) if m%12 in pc]; pluck([dict(m=m,v=.45+.4*i/len(ns),len=9,at=bi*16+11+4.8*i/len(ns),mode='f') for i,m in enumerate(ns)],'hrp','harp',Player(0,.001),.9,.25)
gi=[(e['at'],e['v']) for e in ev if e['inst']=='taiko' and e['at']>=64 and e['at']<END]
for bi in range(4): gi+=[(bi*16+i,v) for i,v in ((0,1.),(3,.5),(6,.7),(8,.9),(11,.5),(14,.7))]
gi+=[(60,.8),(61,.6),(62,.8),(63,.95),(END,1.)]
tp=[dict(e,m=e['m']+(12 if e['m']<41 else 0),v=min(1.,e['v']*1.1)) for e in A('timp')]+[dict(m=50,v=.95,at=0),dict(m=48,v=.85,at=16),dict(m=46,v=.85,at=32)]+roll(48,16,45,.3,.95)
for bi,b in enumerate(bars):
    if b['mode']=='e' and b['b']==1: tp+=roll(bi*16,16,50,.25,.6)
timpani(tp); giants(gi)
exec(open(HERE+'drums.py').read()); exec(open(HERE+'mixdown.py').read()); hall=room(2.8,.035,1.1,3)
Z['horn']=eq(Z['horn'],('hp',110,0,0),('pk',350,.9,-1.5),('hs',2500,.7,5)); Z['lead']=eq(Z['lead'],('hp',170,0,0),('hs',5500,.8,4)); Z['spic']=eq(Z['spic'],('hp',110,0,0),('pk',2500,.8,2),('hs',6000,.8,3)); Z['cel']=eq(Z['cel'],('hp',80,0,0)); Z['chord']=eq(Z['chord'],('hp',90,0,0),('pk',380,.9,-2.)); Z['tuba']=eq(Z['tuba'],('hp',35,0,0)); Z['timp']=eq(Z['timp'],('hp',50,0,0),('hs',1500,.7,5)); Z['giant']=eq(Z['giant'],('hp',38,0,0),('pk',75,1.,2),('hs',1800,.7,6)); Z['harp']=eq(Z['harp'],('hp',120,0,0),('hs',3500,.8,4)); Z['cym']=eq(Z['cym'],('hs',7000,.7,4))
LV.update({'horn':(-18.5,.05,.36),'solo':(-18.5,.06,.28),'brass':(-20.,.05,.32),'lead':(-20.,.05,.36),'spic':(-22.5,.08,.24),'cel':(-25.,.05,.4),'chord':(-22.5,.05,.34),'tuba':(-23.,.05,.2),'bass':(-19.5,.02,0),'str':(-24.,.05,.42),'harp':(-24.,.05,.34),'timp':(-19.5,.05,.28),'giant':(-19.5,.08,.24),'kick':(-19.,.06,.05),'snare':(-20.,.16,.2),'over':(-21.5,.12,.12),'cym':(-27.,.06,.06),'tamb':(-30.,.1,.15)})
finish()
