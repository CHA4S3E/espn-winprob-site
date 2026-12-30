from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='under-the-lights'; HOOK='D5:6 C5:2 A4:8 | Bb4:4 D5 F5:8 | A5:6 G5:2 F5:4 C5 | E5:4 G5 C5:8'
KEYS=['hsus','tsus','tvib','tstac','bsus','bstac','tub','vsp','csp','vln','vla','vc','bass','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
hk=A('hook'); hm=A('mel','horn'); tm=A('mel','trumpet')+A('mel2','trumpet'); CH=chords(); low=lambda L,o:[dict(e,m=e['m']+o) for e in L]
# french horns have the verses, three of them; trombones with them for the opening and the last chorus
for i,(pan,d) in enumerate(((-.4,0),(-.15,5),(-.5,-5))): bow(hm+low(hk,-12),'hsus','horn',Player(.004+.005*i,.008),.9,pan,0,d)
big=low(hk,-24)+[dict(e,m=e['m']-12) for e in hm if e['mode']=='t']; line([e for e in big if e['m']>=36],'brass',Player(.01,.009),.35,.8,0,low=True)
# the choruses: trumpets, and violins in octaves
line(tm,'solo',Player(.005,.007),.08,.9); line([dict(e,v=e['v']*.85) for e in tm],'brass',Player(.012,.009),-.25,.55,5); bow(tm,'vln','lead',Player(.006,.009),1.,-.3); bow(tm,'vla','lead',Player(.009,.01),.8,.15,-12)
# the engine: cellos with the pattern, violins on top of it when it's big
co=A('comp'); spic(co,'csp','spic',Player(.003,.005),1.,.3,-12 if 0 else 0); spic([e for e in co if e['mode'] in 'ft' or e['at']<64],'vsp','spic',Player(.004,.005),.75,-.35,12)
pad_strings(top=True,gain=1.); bow(A('ctr'),'vc','cel',Player(.006,.01),1.,.42)
for at,c in at_groups(A('comp2')): # long brass chords, swelling
    for j,e in enumerate(sorted(c,key=lambda e:e['m'])): m=e['m']-12*(j==0); s=pick(I['bsus' if m<=65 else 'tsus'],m,.6); sec=e['len']*S16; add('chord',tone(shape(render(s,m,sec*.98,.25,0,.03,rng.normal(0,3)),sec,.7,.9,1.15),6500),T(at)-.03+rng.normal(0,.006),.7*e['v'],(-.3,.1,.4,-.1)[j%4])
bs=A('bass'); bassline(bs,.95)
for e in bs:
    if e['mode'] in 'fte' or e['at']<64: sec=e['len']*S16; s=pick(I['tub'],e['m'],.5); add('tuba',render(s,e['m'],sec*.95,.15,0,.01),T(e['at'])-.03,e['v'],0)
bells(A('fill'),.9)
gi=[]; tp=[]
for bi,b in enumerate(bars):
    at=bi*16; f=b['mode'] in 'ft' or bi<4
    if b['mode']=='e': gi+=[(at,1.)] if b['b']==0 else []; tp+=[(at+i,.35+.05*i) for i in range(0,16,2)] if b['b']==1 else []; continue
    gi+=[(at,.95 if f else .55)]+([(at+6,.5),(at+10,.62),(at+14,.5)] if f else [])
    if f and b['b']%4==3: gi+=[(at+12,.8),(at+13,.6),(at+15,.85)]
rt={bi:next((r for a,l,r,_,_ in CH if a<=bi*16<a+l),38) for bi in range(len(bars))}
timpani([dict(m=rt[bi]+(12 if rt[bi]<40 else 0),v=.9 if b['mode']!='t' else 1.,at=bi*16) for bi,b in enumerate(bars) if (b['mode'] in 'fte' or bi<4) and b['b']%2==0 and not(b['mode']=='e' and b['b'])]+[dict(m=45,v=.4+.13*i,at=bi*16+12+i) for bi,b in enumerate(bars) for i in range(4) if (b['b']==b['n']-1 or bi==3) and b['mode']!='e'])
giants(gi)
exec(open(HERE+'drums.py').read()); exec(open(HERE+'mixdown.py').read())
hall=room(2.8,.035,1.,3)
Z['horn']=eq(Z['horn'],('hp',110,0,0),('pk',350,.9,-1.5),('hs',2500,.7,5)); Z['lead']=eq(Z['lead'],('hp',170,0,0),('hs',5500,.8,3)); Z['spic']=eq(Z['spic'],('hp',110,0,0),('pk',2500,.8,2),('hs',6000,.8,3)); Z['cel']=eq(Z['cel'],('hp',80,0,0)); Z['chord']=eq(Z['chord'],('hp',90,0,0),('pk',380,.9,-2.)); Z['tuba']=eq(Z['tuba'],('hp',35,0,0)); Z['timp']=eq(Z['timp'],('hp',50,0,0),('hs',1500,.7,5)); Z['cym']=eq(Z['cym'],('hs',7000,.7,3)); Z['giant']=eq(Z['giant'],('hp',38,0,0),('pk',75,1.,2),('hs',1800,.7,6))
LV.update({'horn':(-18.,.05,.36),'solo':(-19.5,.06,.3),'brass':(-21.,.05,.32),'lead':(-20.5,.05,.36),'spic':(-21.5,.08,.24),'cel':(-24.,.05,.4),'chord':(-22.5,.05,.34),'tuba':(-23.,.05,.2),'bass':(-19.5,.02,0),'str':(-25.,.05,.42),'timp':(-19.5,.05,.28),'giant':(-19.5,.08,.24),'kick':(-18.5,.06,.05),'snare':(-19.5,.16,.2),'over':(-23.,.12,.12),'glk':(-31.,0,.4)})
finish()
