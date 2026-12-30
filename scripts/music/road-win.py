import os
# The livelier half of bowl season, over neutral-site.py: a broken beat, a bass that answers it, and chords thrown across the stereo
NAME='road-win'; KEYS=['lat', 'sbr']; TEMPO=188; FORM='ABAC'; PER=2
BASE='neutral-site'; exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),BASE+'.py')).read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(56,75):
    h=ci%2
    for q,iv,l in (((6,12,2),(10,0,3),(20,0,2),(23,12,2),(28,7,2.6)) if h==0 else ((6,12,2),(12,0,3),(18,7,2),(22,0,3),(28,12,2.6))): m=lo+iv; e=pick(I['lat'],m,1); add('bass',tone(render(e,m,l*S16,.05,0,.006),2000 if iv else 1200),T(at+q),(.8 if iv else 1.)*rng.uniform(.94,1.04))
    for i,q in enumerate((3,10,16,22,29) if h==0 else (4,10,18,24)):
        for j,m in enumerate(v): add('stb',warm(m+12 if m<62 else m,1.8*S16,.007,.16,2400,650,.12),T(at+q)+.003*j,.8*rng.uniform(.92,1.05),(-.6 if i%2 else .6)*(.6+.13*j))
    if ph in(3,7):
        for q,l,g in ((12,3,.8),(18,12,.95)):
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.2,0,.02,rng.normal(0,4)),2300),T(at+q),g,(-.35,0,.35)[j])
    boxes(at,h,ph,((0,.9),(6,.5),(20,.72)) if h==0 else ((0,.9),(14,.5),(22,.66)),sv=.62,clap=.25,hats=(.5,.36),ohat=(14,) if h else ())
    for i,g in ((18,.28),(30,.32)) if h else ((14,.26),): machine('msn','Snare09',at+i,g,1.,-.15,2)
exec(open(HERE+'mixdown.py').read()); hall=room(2.2,.025,.82,331); small=room(.5,.008,.9,332); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['stb']=echo(eq(Z['stb'],('hp',280,0,0),('pk',420,.8,-2)),6,.28,.26,3000); Z['brs']=echo(eq(Z['brs'],('hp',240,0,0),('pk',450,.8,-3)),6,.25,.2,2500)
mix({'bass':(-19.,.02,0),'stb':(-24.5,.04,.2),'brs':(-26.,.03,.35)},.85)
