import os
# The livelier half of the Awards Show, over red-carpet.py: the house band stands up. A swung beat, big soft brass, and an organ underneath
NAME='standing-ovation'; KEYS=['sbr']; TEMPO=164; FORM='ABAC'; PER=2; SWAY=.24
BASE='red-carpet'; exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),BASE+'.py')).read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(54,73):
    h=ci%2
    for q,iv,l in (((4,7,3),(8,12,3),(14,7,2),(20,0,3),(28,12,3)) if h==0 else ((4,0,3),(8,7,3),(16,12,3),(22,7,2),(26,0,4))): m=lo+iv; add('bass',warm(m,l*S16*.9,.007,.07,1000,320,.14),T(at+q),(.8 if iv else 1.)*rng.uniform(.94,1.05))
    for j,m in enumerate(v): add('org',reeds(m,30*S16,[(1,1),(2,.5),(3,.3),(4,.1)],.05,.2),T(at),.8)
    for q,l,g in (((6,2,.8),(14,2,.75),(20,8,.9)) if h==0 else ((6,2,.8),(14,4,.85)) if ph not in(3,7) else ((4,2,.75),(8,2,.8),(12,2,.85),(16,14,1.))):
        for j,m in enumerate(v): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.16,0,.016,rng.normal(0,4)),2200),T(at+q),g,-.4+.27*j)
    boxes(at,h,ph,((0,.88),(14,.45),(20,.7)) if h==0 else ((0,.88),(12,.42),(20,.7)),sv=.55,clap=.5,hats=(.52,.38),ohat=(28,) if h else ())
exec(open(HERE+'mixdown.py').read()); hall=room(2.2,.025,.8,351); small=room(.6,.01,.88,352); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['org']=eq(Z['org'],('hp',250,0,0),('pk',420,.8,-2)); Z['brs']=echo(eq(Z['brs'],('hp',230,0,0),('pk',450,.8,-3)),6,.22,.16,2400)
mix({'bass':(-19.,.02,0),'org':(-29.,.04,.2),'brs':(-23.,.03,.3)},.75)
