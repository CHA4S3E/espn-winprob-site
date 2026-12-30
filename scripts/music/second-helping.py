import os
# The livelier half of Thanksgiving, over golden-hour.py: a full, easy beat, round bass, soft claps, and brass with its collar undone
NAME='second-helping'; KEYS=['sbr']; TEMPO=152; FORM='ABAC'; PER=2; SWAY=.12
BASE='golden-hour'; exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),BASE+'.py')).read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(54,73):
    h=ci%2
    for q,iv,l in (((6,12,2.4),(12,0,4),(20,7,3),(28,12,3)) if h==0 else ((6,0,3),(14,12,2.4),(20,0,4),(28,7,3))): m=lo+iv; add('bass',warm(m,l*S16*.94,.008,.08,850,300,.16),T(at+q),(.78 if iv else 1.)*rng.uniform(.94,1.05))
    for q,l,g in (((4,4,.8),(14,2.6,.5),(20,4,.75)) if h==0 else ((4,4,.8),(18,2.6,.5),(26,4,.75))):
        for j,m in enumerate(v): add('stb',glow(m,l*S16,5.,.6),T(at+q)+.007*j,g*rng.uniform(.93,1.05),-.35+.23*j)
    if ph%2:
        for q,l,g in (((8,3.4,.75),(14,3.4,.8),(20,10,.95)) if ph in(3,7) else ((18,3.4,.75),(24,7,.85))):
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.25,0,.03,rng.normal(0,4)),1900),T(at+q),g,(-.35,0,.35)[j])
    boxes(at,h,ph,((0,.88),(12,.45),(20,.7)) if h==0 else ((0,.88),(20,.7),(30,.35)),sv=.55,clap=.45,hats=(.5,.36),ohat=(28,) if h else ())
exec(open(HERE+'mixdown.py').read()); hall=room(2.2,.025,.8,251); small=room(.6,.01,.88,252); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',800,.9,2)),-24,3,.005,.09); Z['stb']=echo(eq(Z['stb'],('hp',230,0,0)),6,.24,.2,2400); Z['brs']=echo(eq(Z['brs'],('hp',240,0,0),('pk',450,.8,-3)),6,.25,.2,2300)
mix({'bass':(-19.,.02,0),'stb':(-24.5,.04,.2),'brs':(-24.5,.03,.32)},.75)
