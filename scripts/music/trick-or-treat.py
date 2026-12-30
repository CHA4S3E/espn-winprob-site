import os
# The livelier half of Halloween, over midnight-hall.py: a sneaking bass, an organ in short breaths, and a beat with its shoes off
NAME='trick-or-treat'; KEYS=['lat']; TEMPO=168; FORM='ABAC'; PER=2
BASE='midnight-hall'; exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),BASE+'.py')).read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(52,70):
    h=ci%2
    for q,iv,l in (((4,0,1.8),(8,12,1.8),(14,10,1.8),(20,0,2.6),(28,12,1.8)) if h==0 else ((4,0,1.8),(8,12,1.8),(16,0,2.6),(22,7,1.8),(26,12,1.8),(30,11,1.4))): m=lo+(7 if iv==10 else iv if iv!=11 else 1); e=pick(I['lat'],m,1); add('bass',tone(render(e,m,l*S16,.05,0,.006),1700 if iv else 1000),T(at+q),(.8 if iv else 1.)*rng.uniform(.94,1.04))
    for q,l in (((6,1.4),(12,1.4),(22,1.4)) if h==0 else ((6,1.4),(12,1.4),(20,1.4),(26,3))):
        for j,m in enumerate(v): add('org',tone_(m,l*S16,[(1,1),(2,.35),(3,.4),(6,.12)],3.,.008,.06),T(at+q),.8*rng.uniform(.92,1.05),-.4+.27*j)
    if ph in(3,7):
        for i,k in enumerate((3,2,1,0)): add('spk',bubble(v[k]+12,.3),T(at+16+i*4),.75-.1*i,(-.5,-.2,.2,.5)[i])
    boxes(at,h,ph,((0,.88),(6,.45),(20,.68)) if h==0 else ((0,.88),(14,.45),(20,.68)),snare='Snare09',sv=.6,hats=(.42,.3))
    for i in (8,24): tick('tck',at+i,1.,1500,-.2)
    if h: machine('mtm','LowTom02-01',at+30,.4,1.,-.3,0)
exec(open(HERE+'mixdown.py').read()); hall=room(3.2,.035,.78,231); small=room(.8,.012,.88,232); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['org']=echo(eq(Z['org'],('hp',260,0,0)),6,.26,.25,2400); Z['spk']=echo(eq(Z['spk'],('hp',450,0,0)),6,.35,.45,2600)
mix({'bass':(-18.5,.02,0),'org':(-25.5,.05,.28),'spk':(-32.,.03,.45),'mhh':(-34.,.03,.05)},.8)
