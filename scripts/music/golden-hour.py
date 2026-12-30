import os
# Thanksgiving: the calm half (second-helping.py goes over it). A pump organ of a pad, a low sun, and Simple Gifts (1848) on a reedy synth
NAME='golden-hour'; KEYS=['cal', 'sst']; TEMPO=76; FORM='ABAC'; SWAY=.12
CH={'A': 'Dmaj9/G Dmaj7/G Cmaj9/D Gmaj7/A Dmaj9/G Bm9/E Em9/A Gmaj7/A', 'B': 'Dmaj9/G Bm7/G Em9/A A6/B Dmaj9/G Bm9/E Em9/A Gmaj7/A', 'C': 'Dmaj9/G Bm7/G Dmaj7/E A6/B Gmaj9/A Bm9/E Em9/A Gmaj7/A'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(54,73):
    for j,m in enumerate(v): add('pmp',reeds(m,15.6*S16,[(1,1),(2,.42),(3,.22),(4,.12),(5,.05)],.35 if bi else .9),T(at)-.08*(at>0),.8,-.3+.2*j)
    for q,k in (((4,1),(7,2),(12,3)) if b%2==0 else ((3,2),(8,3),(11,1),(14,2))): add('sun',warm(v[k]+12,3*S16,.012,.5,1700,600,.2),T(at+q),rng.uniform(.5,.75)*min(1,(bi+1)/4),(-.45,.45)[q%2])
    if bi>=8 and b%2==0:
        for m,pn in ((v[3],.3),(v[1]+12,-.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,31*S16,1.6,0,1.3,rng.normal(0,4)),31*S16,.35,1.,.5),3400),T(at)-.1,1.,pn)
    for q,l,g in ((0,10,1.),)+(((12,3.4,.5),) if b%2 else ()): add('bass',warm(lo,l*S16,.02 if at+q else .2,.25,380,210,.4),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    if bi>=8:
        for i in range(0,16,2): machine('shm','Shaker04',at+i,(.45 if i%8==4 else .26)*rng.uniform(.9,1.08),1.,-.3)
        machine('mkk','Kick06',at,.5,1.,0,1,.2); machine('mkk','Kick06',at+10,.32,1.,0,1,.2)
LT={1: 'D5:4 D5:2 E5:2 F#5:2 D5:2 F#5:2 G5:2 | A5:4 A5:2 G5:2 F#5:4 E5:2 D5:2 | E5:4 E5:4 E5:4 D5:4 | E5:4 F#5:2 E5:2 C#5:4 A4:4 | D5:4 D5:2 E5:2 F#5:2 D5:2 F#5:2 G5:2 | A5:4 G5:4 F#5:4 E5:2 D5:2 | E5:4 E5:4 F#5:4 E5:2 D5:2 | D5:12 r:4', 3: 'A5:8 F#5:6 E5:2 | F#5:2 G5:2 F#5:2 E5:2 D5:6 E5:2 | F#5:4 F#5:2 G5:2 A5:4 F#5:4 | E5:4 E5:2 F#5:2 E5:4 A4:4 | D5:8 D5:6 E5:2 | F#5:4 F#5:2 G5:2 A5:4 G5:2 F#5:2 | E5:4 E5:4 F#5:4 E5:2 D5:2 | D5:12 r:4'}
for si,x in LT.items(): L=tune(x,si*8,'tune'); reed(L,'cal','tune',Player(0,.004),1.,.04,cut=2300); [add('dbl',glow(n['m'],n['len']*S16,4.,1.2),T(n['at']),n['v'],-.12) for n in L]
exec(open(HERE+'mixdown.py').read()); hall=room(3.,.03,.8,241); small=room(.8,.012,.85,242); trim()
Z['pmp']=eq(Z['pmp'],('hp',180,0,0),('pk',380,.8,-4)); Z['sun']=echo(eq(Z['sun'],('hp',350,0,0)),6,.34,.35,2800); Z['sst']=eq(Z['sst'],('hp',450,0,0)); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0)),6,.26,.26,2600); Z['dbl']=eq(Z['dbl'],('hp',250,0,0))
mix({'pmp':(-22.,.03,.3),'sun':(-28.,.03,.38),'sst':(-30.,0,.5),'bass':(-20.,.02,0),'sub':(-20.,0,0),'tune':(-23.5,.03,.32),'dbl':(-28.,.03,.35),'mkk':(-26.,.02,0),'shm':(-36.,.03,.06)},.75)
