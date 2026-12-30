import os
# The livelier half of championship week, over one-night.py: marching toms, a driving bass, and the brass at last in the room
NAME='hoist'; KEYS=['sbr', 'lat']; TEMPO=152; FORM='ABCA'; PER=2
BASE='one-night'; exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),BASE+'.py')).read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(53,72):
    h=ci%2
    for q,iv,l in (((4,0,2.4),(8,12,3),(14,0,1.8),(16,12,3),(22,0,1.8),(24,12,3),(30,7,1.8)) if h==0 else ((4,0,2.4),(8,12,3),(16,0,3),(20,7,2.4),(24,12,4))): m=lo+iv; e=pick(I['lat'],m,1); add('bass',tone(render(e,m,l*S16,.06,0,.007),1700 if iv else 1100),T(at+q),(.8 if iv else 1.)*rng.uniform(.94,1.04))
    if h==0:
        for j,m in enumerate(v): e=pick(I['sbr'],m,1); y=render(e,m,28*S16,.6,0,.14,rng.normal(0,4)); n=len(y); mx=np.interp(np.arange(n)/SR,[0,18*S16,28*S16],[0,1,.4])[:,None]; add('brs',(tone(y,750)*(1-mx)+tone(y,2300)*mx).astype(np.float32),T(at),.85,-.4+.27*j)
    else:
        for q,l,g in (((6,3,.75),(12,3,.8),(16,12,.95)) if ph in(3,7) else ((12,3.4,.75),(18,8,.85))):
            for j,m in enumerate(v): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.22,0,.022,rng.normal(0,4)),2100),T(at+q),g,-.4+.27*j)
    for q in (range(2,32,4)): add('stb',warm(v[(q//4+ci)%4]+12,1.6*S16,.007,.14,1900,500,.1),T(at+q),.7*rng.uniform(.9,1.06),(-.45,.45)[(q//4)%2])
    boxes(at,h,ph,((0,.92),(12,.45),(20,.72)) if h==0 else ((0,.92),(14,.5),(20,.72)),sv=.68,clap=.3,hats=(.42,.3))
    for i,k,g in ((6,'MidTom02-01',.34),(14,'LowTom02-01',.4),(22,'MidTom02-01',.34),(28,'LowTom02-01',.42)): machine('mtm',k,at+i,g,1.,.3 if k[0]=='M' else -.3,-1)
exec(open(HERE+'mixdown.py').read()); hall=room(3.2,.032,.78,311); small=room(.8,.012,.85,312); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['brs']=eq(Z['brs'],('hp',220,0,0),('pk',430,.8,-3)); Z['stb']=echo(eq(Z['stb'],('hp',300,0,0)),6,.28,.25,2600)
mix({'bass':(-19.,.02,0),'brs':(-22.5,.03,.4),'stb':(-29.,.04,.25),'msn':(-24.,.05,.2),'mtm':(-25.,.05,.3)},.8)
