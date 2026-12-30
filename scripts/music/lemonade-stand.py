from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='lemonade-stand'; GENTLE=True; HOOK='E5:2 G5 C6:4 G5:2 E5 C5:4 | C#5:2 E5 A5:4 G5:2 E5 C#5:4 | D5:2 F5 A5:4 F5:2 D5 A4:4 | B4:2 D5 F5 D5 G5:8'
KEYS=['kpn','cla','xyl','tsus','tvib','tstac','bsus','bstac','stk','ubs','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['kpn']: s['c']=0. if abs(s['c'])>18 else s['c']
up=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]; hk=A('hook'); cl=A('mel','clar'); seen=set(); mb=[e for e in A('mel','marimba')+A('mel2','marimba') if not((e['at'],e['m']) in seen or seen.add((e['at'],e['m'])))]
vs=[e for e in cl if e['mode']!='t']; end=[e for e in cl if e['mode']=='t']
def old(L,gain=1.,pan=0.,**k): # an old upright that hasn't been tuned in a while: each note's strings a hair apart
    for d,g in ((-5,1.),(6,.7)): piano(L,'pno',Player(.001,.005),gain*g,pan,ped=False,key='kpn',det=d,lo=10000,**k)
# the piano strides all the way through, left hand bouncing, and kicks it off by itself on top
old([dict(e,len=max(1.5,e['len']),v=e['v']*(.95 if e['m']<53 else .8)) for e in A('comp')],1.,-.12); old(hk+up(hk,-12,.7),1.,.12); old(up(end,0,.8),.8,.12)
# a clarinet has the verses, a xylophone runs away with the choruses; a trumpet and a trombone barge in for the last one
reed(vs+hk[-4:],'cla','clar',Player(.003,.007),1.45,.1,0,None,9000); reed(up(end,0,.95),'cla','clar',Player(.007,.008),.8,.2)
pluck([dict(e,len=3) for e in mb],'xyl','xyl',Player(.002,.004),1.,-.25,1.,12000,.7); reed(up([e for e in mb if e['mode']=='f'],-12,.8),'cla','clar',Player(.006,.008),1.2,.2)
line(up(end,-12),'solo',Player(.004,.007),.0,1.)
trombones([dict(e,len=e['len']*.9) for e in A('ctr')],1.,'tbn',-.4)
low=[e for e in A('bass') if e['mode']=='t']
for e in low: s=pick(I['bstac'],e['m']+12 if e['m']<40 else e['m'],.75); add('tbn',render(s,e['m']+12 if e['m']<40 else e['m'],.3,.1,0,.003),T(e['at'])-.02,.9*e['v'],-.4)
# off beats on the little strummer; the bass on the beats
for at,c in at_groups(A('comp2')):
    for j,m in enumerate(sorted({e['m']+12 if e['m']<62 else e['m'] for e in c})): s=pick(I['stk'],m,.55); add('stk',render(s,m,1.3*S16,.05,0,.001),T(at)+j*.005,c[0]['v'],.5)
for e in A('bass'): s=pick(I['ubs'],e['m'],np.clip(e['v']*.85,0,1)); add('upb',render(s,e['m'],min(max(e['len'],5)*S16*.8,2.),.07,0,.001),T(e['at'])+rng.normal(.002,.004),e['v'])
bells(A('fill'),.7)
# drums: brushes, woodblocks, and a slapstick where the joke lands
B_='Woodblock/wood_click'
ev=[e for e in ev if e['role']!='drums']; exec(open(HERE+'drums.py').read()); kit('brush','snare_14/brush/top','snare_14/brush/oh')
for bi,b in enumerate(bars):
    at=bi*16; md=b['mode']; big=md in 'ft'; last_=b['b']==b['n']-1
    if md=='e':
        if b['b']==0: hit('kick',at,.6,.7,.4); hit('crash',at,.35,.3,.35,-.4)
        continue
    hit('kick',at,.6,.8,.35); hit('kick',at+8,.52,.8,.35)
    for i,v in ((4,.72),(12,.76),(2,.26),(7,.32),(10,.26),(15,.36)): hit('brush',at+i,v*rng.uniform(.9,1.08)*(1.1 if big else 1.),.9,.5,.05,.004,.004)
    if last_: [tap('wb',at+i,v,B_+'_f*',1.,pn,d) for i,v,pn,d in ((8,.8,-.2,3),(10,.7,.1,1),(12,.8,.3,-2),(14,.9,.5,-5))]
    else: tap('wb',at+6,.55,B_+'_mp*',1.,.4,0); tap('wb',at+14,.6,B_+'_mp*',1.,.4,-3)
    if md=='t' and b['b']%2: tap('wb',at+11,.6,B_+'_f*',1.,-.4,4)
    if last_ and bi>4: tap('slap',at+15,.8,'Slapstick/slapstick_rr*',1.,.2)
exec(open(HERE+'mixdown.py').read()); hall=room(1.2,.018,1.,9); small=room(.45,.006,1.1,8)
Z['pno']=squash(eq(Z['pno'],('hp',60,0,0),('pk',300,1.,-3),('pk',1800,.8,2.),('hs',4000,.8,5)),-25,2.4,.012,.15); Z['clar']=eq(Z['clar'],('hp',150,0,0)); Z['xyl']=eq(Z['xyl'],('hp',300,0,0),('hs',5000,.7,-1)); Z['tbn']=eq(Z['tbn'],('hp',70,0,0)); Z['stk']=eq(Z['stk'],('hp',250,0,0),('hs',5000,.8,3)); Z['upb']=squash(eq(Z['upb'],('hp',38,0,0),('pk',95,.8,2),('pk',900,.9,4)),-26,3.,.012,.16)
LV.update({'pno':(-17.8,.16,.04),'clar':(-19.,.12,.12),'xyl':(-20.,.14,.1),'solo':(-19.5,.12,.1),'tbn':(-22.,.12,.1),'stk':(-27.,.14,.04),'upb':(-18.,.05,.01),'kick':(-21.,.06,.01),'snare':(-22.,.2,.04),'over':(-26.,.14,.03),'wb':(-24.,.16,.08),'slap':(-25.,.16,.1),'cym':(-31.,.1,.05),'glk':(-32.,0,.3)})
finish()
