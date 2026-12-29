from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='red-eye'; GENTLE=True; HOOK='r:8 D5:2 F5 A5:4 | G5:6 E5:2 D5:8 | r:8 Bb5:2 A5 F5:4 | E5:4 D5 C5:8'
KEYS=['upr','egt','ubs','cla','flu','vln','vla','vc']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
hk=A('hook'); mel=A('mel'); vs=A('mel','vibes'); fl=A('mel','flute')+A('mel2','flute')
def breath(L,k,b,pl,gain,pan,late=0.,oc=0,cut=9000): # one player, taking their time: a little behind the beat, long notes leaning in and falling away
    L=sorted(L,key=lambda e:e['at'])
    for i,e in enumerate(L):
        pv=L[i-1] if i else None; nx=L[i+1] if i+1<len(L) else None; sec=e['len']*S16; j=pv is not None and pv['at']+pv['len']>=e['at']-.01 and pv['m']!=e['m']; jn=nx is not None and nx['at']<=e['at']+e['len']+.01; s=pick(I[k],e['m']+oc,np.clip(e['v']*.6,0,1)); y=render(s,e['m']+oc,sec*(1.01 if jn else .9),.1 if jn else .28,.05 if j else 0,.05 if j else .012,rng.normal(0,3))
        if sec>.6: y=shape(y,sec,.88,1.,.82)
        add(b,tone(y,cut),T(e['at'])+late+pl()+(0 if e['at']%16==0 else rng.uniform(0,.018))-(0 if j else min(.03,s['atk'])),gain*e['v'],pan)
# the verses: LEAD_BY=guitar (its own line, with the octave under the long notes) or clarinet, low and warm. A flute has the
# choruses, with the guitar quietly under it an octave down
BY=os.environ.get('LEAD_BY','guitar')
if BY=='clarinet': breath(vs,'cla','tune',Player(.0,.006),1.,.1,.022,-12 if min(e['m'] for e in vs)>66 else 0,5200)
else: pluck([dict(e,len=e['len']*1.06) for e in vs]+[dict(e,m=e['m']-12,len=e['len']*1.06,v=e['v']*.5) for e in vs if e['len']>=6],'egt','tune',Player(.018,.007),1.,.08,1.,3600,.62)
breath(fl,'flu','flute',Player(.0,.006),1.,-.12,.015)
pluck([dict(e,m=e['m']-12,len=e['len']*1.05,v=e['v']*.75) for e in fl],'egt','jazz',Player(.02,.006),.8,.3,1.,2600,.45)
pluck([dict(e,len=e['len']*1.1,v=e['v']*.8) for e in hk]+[dict(e,m=e['m']-12,v=e['v']*.6) for e in hk],'egt','jazz',Player(.012,.006),1.,.3,1.,2800,.5)
pluck([dict(e,len=3.5,v=e['v']*.7) for e in A('comp2')],'egt','jazz',Player(.01,.006),.6,.38,1.,2400,.4)
# the piano, close and soft: rootless chords, each hand a breath apart
piano([dict(e,v=e['v']*.62) for e in A('comp')],'pno',Player(.006,.006),1.,-.18,ped=True,soft=.05,lo=5200,spread=.014)
# upright bass
bp=Player(.006,.005)
for e in A('bass'): sec=e['len']*S16*.97; s=pick(I['ubs'],e['m'],np.clip(e['v']*.62,0,1)); add('upb',render(s,e['m'],min(sec,3.5),.09,0,.001,rng.normal(0,3)),T(e['at'])+bp(),e['v']*rng.uniform(.93,1.05))
pad_strings(top=True,gain=.8); bow([dict(e,v=e['v']*.8) for e in A('ctr')],'vc','cel',Player(.008,.012),.9,.4)
# brushes and a ride cymbal, instead of the machine-like hats
ev=[e for e in ev if e['role']!='drums']; exec(open(HERE+'drums.py').read())
kit('brush','snare_14/brush/top','snare_14/brush/oh'); kit('ride','ride_22/rd/cl','ride_22/rd/oh'); kit('side','snare_14/sidestick/top','snare_14/sidestick/oh')
for bi,b in enumerate(bars):
    at=bi*16; md=b['mode']; big=md in 'ft'; w=.85 if md in 'mi' and bi>=4 else .75 if bi<4 else 1.
    if md=='e':
        if b['b']==0: hit('ride',at,.5,.5,.5,.3); hit('kick',at,.3,.5,.3)
        continue
    if md!='d':
        for i,v in ((0,.42),(4,.5),(7,.24),(8,.4),(12,.52),(15,.26)): hit('ride',at+i,v*w*rng.uniform(.88,1.1),.42,.45,.3,.006,.004)
        for i,v in ((4,.6),(12,.66)): hit('brush',at+i,v*w,.9,.6,-.05,.006,.012)
        for i,v in ((2,.2),(7,.24),(10,.2),(15,.28)): hit('brush',at+i,v*w*rng.uniform(.8,1.1),.8,.5,-.12,.008,.01)
        if big: hit('side',at+12,.35,.5,.4,.1,.005,.008)
    hit('kick',at,.34*w,.7,.3); hit('kick',at+(10 if bi%2 else 7),.2*w,.6,.25)
exec(open(HERE+'mixdown.py').read()); hall=room(1.7,.022,.7,5); small=room(.7,.008,.9,6)
Z['tune']=squash(eq(Z['tune'],('hp',110,0,0),('pk',330,1.,-2),('pk',1800,.8,2.)),-24,2.2,.015,.2); Z['flute']=eq(Z['flute'],('hp',220,0,0)); Z['jazz']=eq(Z['jazz'],('hp',110,0,0),('pk',300,1.,-2)); Z['pno']=squash(eq(Z['pno'],('hp',80,0,0),('pk',300,1.,-3)),-28,2.,.02,.25); Z['upb']=squash(eq(Z['upb'],('hp',38,0,0),('pk',95,.8,2),('pk',900,.9,3)),-26,3.,.012,.16); Z['cel']=eq(Z['cel'],('hp',80,0,0)); Z['cym']=eq(Z['cym'],('lp',11000,0,0))
LV.update({'tune':(-18.5,.13,.24),'flute':(-19.,.08,.3),'jazz':(-22.5,.14,.16),'pno':(-20.,.14,.12),'upb':(-17.,.06,.02),'cel':(-28.,.05,.4),'str':(-30.,.05,.45),'kick':(-24.,.06,.02),'snare':(-26.,.2,.1),'over':(-29.,.14,.08),'cym':(-31.,.1,.08)})
finish()
