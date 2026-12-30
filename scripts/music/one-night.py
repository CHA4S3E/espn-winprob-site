import os
# Championship week: the calm half (hoist.py goes over it). A wide choir, brass a long way off, slow low drums, and a horn of a synth with the tune
NAME='one-night'; KEYS=['sbr', 'sst']; TEMPO=76; FORM='ABCA'
CH={'A': 'Cm9/F Abmaj7/Bb Cm9/F Gm7/C Abmaj9/Bb Ebmaj7/F Dbmaj7/Eb Abmaj7/Bb', 'B': 'Abmaj7/Bb Gm7/C Fm9/Bb Cm7/F Abmaj7/Bb Gm7/C Dbmaj7/Eb Abmaj7/Bb', 'C': 'Dbmaj7/Eb Abmaj7/Bb Gm7/C Cm7/F Dbmaj7/Eb Abmaj7/Bb Fm9/Bb Abmaj7/Bb'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(53,72):
    for m in v: add('cho',cloud(m,16*S16,.8 if bi else 1.4,1.8,8),T(at)-.15*(at>0),.8)
    if b%2==0:
        for j,m in enumerate(v): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,31*S16,1.6,0,1.2,rng.normal(0,4)),31*S16,.4,1.,.5),3200),T(at)-.1*(at>0),.9,-.5+.33*j)
        for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('far',tone(shape(render(e,m,20*S16,1.2,0,.8,rng.normal(0,4)),20*S16,.2,1.,.3),900),T(at+8),.8,(-.4,0,.4)[j])
    if bi:
        for q,k in (((2,0),(6,2),(10,1),(14,3)) if b%2==0 else ((4,3),(8,1),(12,2))): add('stp',warm(v[k],2.5*S16,.01,.4,1300,420,.18),T(at+q),rng.uniform(.6,.85)*min(1,bi/3),(-.4,.4)[(q//2)%2])
    for q,l,g in ((0,11,1.),)+(((12,3.4,0.5),) if b%2==2-1 else ()): add('bass',warm(lo,l*S16,.02 if at+q else .2,.25,380,210,.4),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    if bi>=4:
        for q,g in ((0,.55),(3,.3))+(((12,.35),(14,.45)) if b%4==3 else ()): machine('drm','LowTom02-01',at+q,g*min(1,(bi-2)/6),1.,-.12,-5,.5)
    if bi>=8: machine('mkk','Kick06',at,.5,1.,0,-1,.26)
LT={1: 'G4:4 C5:4 Eb5:8 | D5:12 r:4 | F4:4 C5:4 G5:8 | Eb5:12 r:4 | G5:6 Eb5:10 | F5:6 D5:10 | F5:4 Ab5:4 C5:8 | Eb5:12 r:4', 2: 'Ab5:8 F5:8 | G5:12 r:4 | r:4 D5:4 F5:4 Bb5:4 | G5:12 r:4 | F5:6 C5:10 | Eb5:6 C5:10 | r:4 Ab4:4 C5:4 Eb5:4 | G5:12 r:4'}
for si,x in LT.items():
    L=tune(x,si*8,'tune'); glide([dict(n,m=n['m']-12) for n in L],'und',1.,-.1)
    for n in L:
        e=pick(I['sbr'],n['m'],1); add('tune',tone(shape(render(e,n['m'],n['len']*S16,.35,0,.05,rng.normal(0,2)),n['len']*S16,.75,1.,.8),1900),T(n['at']),n['v'],.04)
exec(open(HERE+'mixdown.py').read()); hall=room(4.8,.045,.78,301); small=room(1.,.016,.85,302); trim()
Z['cho']=eq(Z['cho'],('hp',200,0,0),('pk',380,.8,-3),('pk',850,1.2,4)); Z['sst']=eq(Z['sst'],('hp',300,0,0),('pk',480,.8,-3)); Z['far']=eq(Z['far'],('hp',200,0,0)); Z['stp']=echo(eq(Z['stp'],('hp',220,0,0)),6,.35,.35,2400); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',220,0,0)),6,.24,.22,2400); Z['und']=eq(Z['und'],('hp',150,0,0)); Z['drm']=eq(Z['drm'],('hp',45,0,0),('lp',900,0,0))
mix({'cho':(-23.,0,.45),'sst':(-27.,0,.5),'far':(-29.,0,.7),'stp':(-27.,.04,.35),'bass':(-20.,.02,0),'sub':(-20.,0,0),'drm':(-27.,.05,.4),'tune':(-23.,.03,.42),'und':(-30.,.02,.3),'mkk':(-26.,.02,0)},.8)
