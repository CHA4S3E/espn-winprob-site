from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='long-road-home'; GENTLE=True; HOOK='B4:6 E5:2 G5:8 | E5:6 D5:2 C5:8 | D5:6 B4:2 G4:8 | A4:4 B4 D5:8'
KEYS=['egt','gtr','upr','bass','vla','vc','vln','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
up=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]; hk=A('hook'); vs=A('mel','clean'); cho=A('mel','horn'); h2=A('mel2','horn'); co=A('comp')
end=[e for e in vs if e['mode']=='t']; vs=[e for e in vs if e['mode']!='t']; tune=[e for e in cho]+[dict(e,m=e['m']-12) for e in end]
# an electric guitar tells it: by itself in the verses, with its octave above in the choruses, each note let ring into the next
def ring(L,gain,pan,lo,soft,late=.01): pluck([dict(e,len=e['len']*1.15+1) for e in L],'egt','ldg',Player(late,.008),gain,pan,1.,lo,soft)
ring(hk+vs,1.35,-.06,5600,.8); ring(up(tune,12),1.,-.06,6200,.85); ring(tune,.75,.14,5000,.8,.016)
# the road under it: one acoustic guitar picked with the fingers all the way, two more strumming when it opens up
pluck([dict(e,len=9 if e['m']<55 else 6,v=e['v']*(1.05 if e['at']%8==0 else .8)) for e in co],'gtr','pick',Player(.003,.007),1.,-.35,1.,8500,.6)
sl=[]
for at,ln,low,root,md in chords(): # (strummed: down on the beats, with a lift before the next bar)
    if md in 'ft':
        ns=[e for e in co if at<=e['at']<at+ln]; g=[dict(ns[0],m=m,v=.85) for m in sorted({e['m'] for e in ns})]; sl+=[(at+q,[dict(e,v=e['v']*v,mode=md) for e in g]) for q,v in ((0,1.),(6,.6),(8,.85),(12,.7),(14,.6)) if q<ln]
strum(sl,gain=.9)
piano([dict(e,v=e['v']*.7) for e in A('comp2')]+[dict(e,m=e['m']-(12 if e['m']>=48 else 0),v=.5) for e in A('bass') if e['at']%16==0 and e['mode']!='m']+[dict(e,v=.62) for at,c in at_groups([e for e in co if e['mode']=='m' and 55<=e['m']<=69 and e['at']%16<8]) for e in c],'pno',Player(.005,.008),1.,.12,ped=True,soft=.05,lo=6000,spread=.012)
# a cello line and a little warmth, only once it's going
bow(A('ctr'),'vc','cel',Player(.008,.012),1.,.35); pad_strings(top=False,modes='imudfte',gain=.8); bow([dict(e,v=e['v']*.8) for e in tune if e['mode']=='t'],'vla','cel',Player(.01,.012),.7,-.3)
bassline(A('bass'),.97); bells([e for e in A('fill') if e['mode']=='t'],.6)
# brushes in the verses, sticks in the choruses, never in a hurry
ev=[e for e in ev if e['role']!='drums' or e['inst'] in('swell','crash') and e['at']>=64]; exec(open(HERE+'drums.py').read()); kit('brush','snare_14/brush/top','snare_14/brush/oh'); kit('ride','ride_22/rd/cl','ride_22/rd/oh')
for bi,b in enumerate(bars):
    at=bi*16; md=b['mode']; big=md in 'ft'; last_=b['b']==b['n']-1; w=1.12 if md=='t' else 1.
    if md=='e':
        if b['b']==0: hit('kick',at,.6,.7,.4); hit('ride',at,.5,.4,.45,.3)
        continue
    hit('kick',at,.62*w if big else .45,.8,.35); hit('kick',at+(10 if bi%2 else 9 if not big else 10),.42*w if big else .28,.7,.3); 
    if big: hit('snare',at+8,.68*w,.85,.6,.06,.004,.008)
    else: hit('brush',at+8,.7,.42,.3,.05,.005,.008)
    for i in range(0,16,2):
        v=(.5 if i%4==0 else .3)*rng.uniform(.88,1.1)
        if big: hit('ride',at+i,v*1.1*w,.4,.45,.3,.005)
        elif i%4==0 or i in(6,14): hit('hat',at+i,v*.8,.3,.25,.35,.006)
    if not big: hit('brush',at+14,.25,.34,.2,-.1,.008)
    if last_ and bi>4 and not (md=='m' and False): [hit(k,at+i,v*w,.6,.45,pn) for k,i,v,pn in (('tomh',12,.5,.3),('tomm',13,.42,0),('toml',14,.62,-.35))]
exec(open(HERE+'mixdown.py').read())
Z['ldg']=echo(squash(eq(Z['ldg'],('hp',130,0,0),('pk',330,1.,-2),('pk',2300,.8,3),('hs',5000,.8,2)),-25,2.4,.015,.2),3,.3,.28,3000); Z['pick']=squash(eq(Z['pick'],('hp',85,0,0),('pk',220,1.,-3),('pk',3000,.8,2.5),('hs',7000,.8,5)),-25,2.2,.012,.16); Z['pno']=squash(eq(Z['pno'],('hp',60,0,0),('pk',320,1.,-3),('hs',5000,.8,3)),-26,2.2,.02,.22); Z['cel']=eq(Z['cel'],('hp',80,0,0),('pk',300,.9,-1.5))
LV.update({'ldg':(-18.,.12,.2),'pick':(-20.,.16,.08),'gtr':(-25.,.14,.05),'pno':(-22.5,.12,.14),'cel':(-24.5,.05,.36),'str':(-28.,.05,.4),'bass':(-17.2,.02,0),'kick':(-18.,.06,.02),'snare':(-19.,.18,.12),'over':(-23.5,.14,.08),'cym':(-31.,.08,.05),'glk':(-34.,0,.4)})
finish()
