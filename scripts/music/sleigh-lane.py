import os
# The livelier half of the Christmas pair, over first-snow.py: a soft beat with sleigh bells in it, a round bass, and brass like a window
# lit across the street
NAME='sleigh-lane'; KEYS=['lat','sbr','fmp']; TEMPO=168; FORM='ABAC'; PER=2; BASE='first-snow'
HERE_=os.path.join(os.path.dirname(os.path.abspath(__file__)),''); exec(next(l for l in open(HERE_+BASE+'.py').read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(56,74):
    h=ci%2
    for q,iv,l in (((6,0,3),(12,12,3),(20,0,4),(28,12,3)) if h==0 else ((6,12,3),(12,0,4),(20,7,3),(28,12,3))): m=lo+iv; e=pick(I['lat'],m,1); add('bass',tone(render(e,m,l*S16,.07,0,.008),1700 if iv else 1000),T(at+q),(.8 if iv else 1.)*rng.uniform(.94,1.04))
    for q,l in (((4,3),(14,4),(22,3)) if h==0 else ((4,3),(18,5))):
        for j,m in enumerate(v): e=pick(I['fmp'],m,.2); add('ep',tone(render(e,m,l*S16,.15,.01,.014),2800),T(at+q),.8*rng.uniform(.88,1.05),-.3+.2*j)
    if ph%2:
        for q,l,g in (((12,3.4,.8),(20,9,.95)) if ph in(3,7) else ((20,8,.85),)):
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.25,0,.03,rng.normal(0,4)),1700),T(at+q),g,(-.35,0,.35)[j])
    for i in range(0,32,4): jingle(at+i,.5 if i%8==4 else .3)
    boxes(at,h,ph,((0,.9),(14,.5),(20,.72)) if h==0 else ((0,.9),(20,.72)),sv=.62,hats=(.4,.3))
exec(open(HERE+'mixdown.py').read()); hall=room(2.6,.028,.8,191); small=room(.6,.01,.88,192); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['ep']=soften(echo(eq(Z['ep'],('hp',260,0,0)),6,.28,.22,2800),.6); Z['brs']=echo(eq(Z['brs'],('hp',240,0,0),('pk',450,.8,-3)),6,.25,.22,2200); Z['slg']=eq(Z['slg'],('hp',3500,0,0),('hs',8000,.7,-3))
mix({'bass':(-19.,.02,0),'ep':(-25.,.05,.2),'brs':(-24.5,.03,.4),'slg':(-31.,.05,.12),'mhh':(-36.,.03,.04)},.75)
