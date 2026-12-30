import os
# The livelier half of God Rest Ye Merry, Gentlemen, over candlelight.py: small bells, a walking bass, and brass that swells under the tune
NAME='carolers'; KEYS=['lat', 'sbr']; TEMPO=160; FORM='ABCD'; PER=2
BASE='candlelight'; exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),BASE+'.py')).read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(53,71):
    h=ci%2
    for q,iv,l in (((8,0,4),(16,7,4),(24,12,4)) if h==0 else ((8,12,4),(16,0,4),(24,7,4),(30,0,1.6))): m=lo+iv; m=m-12 if m>50 else m; e=pick(I['lat'],m,1); add('bass',tone(render(e,m,l*S16,.08,0,.008),1500),T(at+q),(.8 if iv else 1.)*rng.uniform(.94,1.04))
    for q,l,g in (((4,3,.8),(12,3,.6),(20,3,.8)) if h==0 else ((4,3,.8),(12,3,.6),(20,3,.8),(28,3,.7))):
        for j,m in enumerate(v): add('stb',warm(m,l*S16,.008,.2,1700,550,.16),T(at+q),g*rng.uniform(.93,1.05),-.35+.23*j)
    if h==0:
        for j,m in enumerate((v[0],v[2],v[3])): e=pick(I['sbr'],m,1); add('brs',tone(shape(render(e,m,50*S16,.9,0,.4,rng.normal(0,4)),50*S16,.4,1.,.4),1500),T(at),.9,(-.35,0,.35)[j])
    for i in range(0,32,4): jingle(at+i,.5 if i%8==0 else .26)
    boxes(at,h,ph,((0,.88),(16,.62)) if h==0 else ((0,.88),(16,.62),(28,.4)),snare='Snare09',sv=.55,hats=(.34,.24))
exec(open(HERE+'mixdown.py').read()); hall=room(3.,.03,.8,211); small=room(.7,.01,.88,212); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['stb']=echo(eq(Z['stb'],('hp',240,0,0),('pk',400,.8,-3)),6,.24,.2,2400); Z['brs']=eq(Z['brs'],('hp',230,0,0),('pk',450,.8,-3)); Z['slg']=eq(Z['slg'],('hp',3500,0,0),('hs',8000,.7,-3))
mix({'bass':(-19.,.02,0),'stb':(-25.5,.04,.2),'brs':(-24.,.02,.45),'slg':(-30.5,.05,.14),'mhh':(-37.,.03,.04)},.75)
