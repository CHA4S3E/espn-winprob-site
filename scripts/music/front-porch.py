from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='front-porch'; GENTLE=True; HOOK='D5:4 B4:2 D5 G5:8 | E5:4 C5:2 E5 G5:8 | D5:2 E5 D5 B4 G4:4 B4 | A4:4 B4:2 C5 D5:8'
KEYS=['ocv','hmc','hmv','gtr','stk','ubs','mr3','cla']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
up=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]; hk=A('hook'); wh=A('mel','whistle'); st=A('mel','steel')+A('mel2','steel'); seen=set(); st=[e for e in st if not((e['at'],e['m']) in seen or seen.add((e['at'],e['m'])))]
vs=[e for e in wh if e['mode']!='t']; end=[e for e in wh if e['mode']=='t']
# a harmonica starts it off and has the choruses; an ocarina, the nearest thing to somebody whistling, has the verses and comes back over the last one
reed(hk+up(st,-12),'hmv','harm',Player(.004,.008),1.,-.1,0,'hmc',8500); reed(up(vs,0,1.18)+end,'ocv','whis',Player(.004,.008),1.,.12,0,None,9000)
# everyone's got something to strum: the little one in the middle, a guitar each side; the second guitar only for the choruses
co=at_groups(A('comp')); sm=Player(.002,.006)
for at,c in co:
    ns=sorted({e['m']+12 for e in c})[:4]; ns=[m if m<=79 else m-12 for m in ns]; dn=at%4==0 or at>=END; acc=c[0]['v']*LIFT[c[0]['mode']]*(1. if dn else .72)*rng.uniform(.9,1.08)
    for j,m in enumerate(sorted(ns,reverse=not dn)): s=pick(I['stk'],m,np.clip(acc*.7,0,1)); add('stk',render(s,m,(2. if at<END else 9)*S16,.08,0,.001),T(at)+sm()+j*(.009 if dn else .006)*(1 if at<END else 3),acc*(1-.05*j),.12)
strum([(at,c) for at,c in co if at%2==0 or at>=END],pans=(-.72,),gain=.9); strum([(at,c) for at,c in co if c[0]['mode'] in 'ft'],pans=(.75,),gain=.8)
pluck([dict(e,len=5) for e in A('comp2')],'gtr','pick',Player(.004,.006),1.,.6,1.,8000,.5)
bp=Player(.002,.005)
for e in A('bass'): s=pick(I['ubs'],e['m'],np.clip(e['v']*.8,0,1)); add('upb',render(s,e['m'],min(e['len']*S16*1.2,3.),.08,0,.001),T(e['at'])+bp(),e['v']*rng.uniform(.93,1.05))
pluck([dict(e,len=5) for e in A('fill')],'mr3','mar',Player(.003,.005),1.,.45,1.,9000,.8); reed(A('ctr'),'cla','clar',Player(.007,.009),1.,-.4)
# somebody sitting on a box, a shaker, and hand claps when it gets going
for bi,b in enumerate(bars):
    at=bi*16; md=b['mode']; big=md in 'ft'; last_=b['b']==b['n']-1; w=1.1 if md=='t' else 1.
    if md=='e':
        if b['b']==0: box('low',at,.8)
        if b['b']==b['n']-1: pass
        continue
    for i,v in ((0,.8),(8,.68))+(((6,.42),(10,.5)) if big else ((7,.3),)): box('low',at+i,v*w)
    for i in (4,12): box('slap',at+i,(.62 if big else .45)*w)
    for i,v in ((3,.25),(11,.25),(15,.3)): box('mid',at+i,v*w)
    for i in range(16):
        if i%2==0 or big or i%4==3: shake(at+i,(.75 if i%4==0 else .5 if i%2==0 else .34)*rng.uniform(.88,1.08))
    if big or bi>=8 and bi>=4 and b['b']>=4:
        for i in (4,12): claps(at+i,.85 if big else .5)
    if last_ and md!='e' and bi>4: [box(k,at+i,v) for k,i,v in (('slap',13,.4),('slap',14,.55),('low',15,.6))]
    if md=='t':
        for i in range(2,16,4): tap('tamb',at+i,.5,'Tambourine 1/Tamb1_Hit*',1.,.5)
ev=[e for e in ev if e['role']!='drums']; exec(open(HERE+'mixdown.py').read()); hall=room(1.3,.02,1.,7); small=room(.45,.006,1.,8)
Z['harm']=eq(Z['harm'],('hp',250,0,0),('pk',2600,.9,-4.),('hs',4200,.7,-7)); Z['whis']=eq(Z['whis'],('hp',350,0,0),('hs',5000,.7,1.)); Z['stk']=eq(Z['stk'],('hp',200,0,0),('pk',500,1.,-2),('hs',5000,.8,3)); Z['pick']=eq(Z['pick'],('hp',110,0,0),('pk',250,1.,-3),('hs',6000,.8,4)); Z['upb']=squash(eq(Z['upb'],('hp',38,0,0),('pk',95,.8,2),('pk',900,.9,4)),-26,3.,.012,.16); Z['caj']=squash(eq(Z['caj'],('hp',50,0,0),('pk',95,1.,3),('pk',350,1.,-3),('hs',3500,.7,5)),-24,2.5,.008,.12); Z['shk']=eq(Z['shk'],('hp',1500,0,0)); Z['clp']=eq(Z['clp'],('hp',400,0,0))
LV.update({'harm':(-18.5,.14,.12),'whis':(-18.5,.1,.22),'stk':(-22.5,.14,.04),'gtr':(-23.,.14,.04),'pick':(-24.5,.14,.05),'upb':(-16.8,.05,.01),'mar':(-24.,.12,.14),'clar':(-26.,.1,.18),'caj':(-18.5,.14,.03),'shk':(-31.,.1,.03),'clp':(-25.5,.22,.06),'tamb':(-31.,.12,.05)})
finish()
