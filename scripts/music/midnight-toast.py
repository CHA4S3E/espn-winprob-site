import os
# The livelier half of New Year's, over last-light.py: a kick on every beat, hats on the gaps, a bass that climbs, and brass with its face to the sky
NAME='midnight-toast'; KEYS=['sbr']; TEMPO=180; FORM='ABCA'; PER=2
BASE='last-light'; exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),BASE+'.py')).read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(55,74):
    h=ci%2
    for i in range(4,32,8): iv=(0,0,12,7)[i//8] if h else (0,12,0,12)[i//8]; add('bass',warm(lo+iv,3*S16,.006,.06,1000,330,.12),T(at+i),(.8 if iv else 1.)*rng.uniform(.95,1.04))
    for q,l in (((6,2),(12,2),(22,2),(28,3)) if h==0 else ((6,2),(12,2),(20,2),(26,4))):
        for j,m in enumerate(v): add('stb',warm(m+(12 if m<60 else 0),l*S16,.008,.18,2300,700,.14),T(at+q),.8*rng.uniform(.93,1.05),-.35+.23*j)
    if h==0:
        for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); y=render(e,m,28*S16,.5,0,.15,rng.normal(0,4)); n=len(y); mx=np.interp(np.arange(n)/SR,[0,20*S16,28*S16],[0,1,.4])[:,None]; add('brs',(tone(y,800)*(1-mx)+tone(y,2500)*mx).astype(np.float32),T(at),.9,(-.35,0,.35)[j])
    elif ph in(3,7):
        for q,l,g in ((8,3,.8),(14,3,.8),(20,9,.95)):
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.2,0,.02,rng.normal(0,4)),2300),T(at+q),g,(-.35,0,.35)[j])
    boxes(at,h,ph,tuple((i,.85 if i%16==0 else .75) for i in (0,8,16,24)),sv=.5,clap=.6,hats=(.3,.22),ohat=(4,12,20,28))
exec(open(HERE+'mixdown.py').read()); hall=room(2.6,.028,.8,271); small=room(.6,.01,.88,272); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['stb']=echo(eq(Z['stb'],('hp',260,0,0),('pk',420,.8,-2)),6,.25,.22,2800); Z['brs']=echo(eq(Z['brs'],('hp',240,0,0),('pk',450,.8,-3)),6,.22,.18,2500)
mix({'bass':(-19.,.02,0),'stb':(-26.,.04,.18),'brs':(-24.,.03,.36),'mhh':(-33.,.03,.05)},.75)
