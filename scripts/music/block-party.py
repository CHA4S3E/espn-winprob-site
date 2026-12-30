import os
# The livelier half of the Family League's Sunday, over backyard.py: a funky bass, organ chops, claps, and brass in short answers
NAME='block-party'; KEYS=['sbr']; TEMPO=192; FORM='ABAC'; PER=2; BASE='backyard'
HERE_=os.path.join(os.path.dirname(os.path.abspath(__file__)),''); exec(next(l for l in open(HERE_+BASE+'.py').read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_():
    h=ci%2
    for q,iv,l in (((4,12,1.6),(10,0,2.4),(14,10,1.6),(16,12,1.6),(22,0,3),(28,7,2.4)) if h==0 else ((4,12,1.6),(10,0,2.4),(18,0,3),(24,12,1.6),(27,10,1.6),(30,12,1.4))): m=lo+(iv if iv!=10 else 7); add('bass',warm(m,l*S16*.9,.005,.05,1300 if iv else 800,320,.1),T(at+q),(.75 if iv else 1.)*rng.uniform(.94,1.05))
    for q,l in (((6,1.6),(12,2.6),(20,1.6),(26,2.6)) if h==0 else ((4,2.6),(12,1.6),(18,2.6),(28,1.6))): # an organ, chopped
        for j,m in enumerate(v): add('org',tone_(m,l*S16,[(1,1),(2,.55),(3,.28),(4,.2)],3.,.006,.05),T(at+q),.8*rng.uniform(.92,1.05),-.4+.12*j)
    if ph%2:
        for q,l,g in (((16,2,.8),(20,2,.8),(24,6,.95)) if ph in(3,7) else ((22,2,.75),(26,4,.85))):
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.12,0,.012,rng.normal(0,4)),2600),T(at+q),g,(-.35,0,.35)[j])
    boxes(at,h,ph,((0,.9),(10,.5),(16,.7),(22,.6)) if h==0 else ((0,.9),(12,.55),(20,.75)),clap=.65,sv=.55,hats=(.55,.45),ohat=(28,) if h else (12,))
exec(open(HERE+'mixdown.py').read()); hall=room(1.8,.02,.8,151); small=room(.5,.008,.9,152); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['org']=echo(eq(Z['org'],('hp',260,0,0)),6,.2,.15,2800); Z['brs']=echo(eq(Z['brs'],('hp',240,0,0),('pk',450,.8,-3)),6,.25,.2,2600)
mix({'bass':(-19.,.02,0),'org':(-25.,.05,.16),'brs':(-25.,.03,.25)},.75)
