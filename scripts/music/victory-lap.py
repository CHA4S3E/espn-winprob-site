import os
# The livelier half of the Family League's championship, over front-row.py: a strutting bass, claps, and brass with a grin
NAME='victory-lap'; KEYS=['sbr']; TEMPO=168; FORM='ABAC'; PER=2; SWAY=.16
BASE='front-row'; exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),BASE+'.py')).read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(54,73):
    h=ci%2
    for q,iv,l in (((6,12,2.4),(12,0,3.4),(18,12,2),(22,7,2),(28,12,3)) if h==0 else ((6,12,2.4),(12,7,2.4),(16,0,3),(22,12,2),(28,0,3))): m=lo+iv; add('bass',warm(m,l*S16*.92,.006,.06,1100 if iv else 800,320,.12),T(at+q),(.8 if iv else 1.)*rng.uniform(.95,1.04))
    for q,l,g in (((4,2.6,.8),(12,2.2,.55),(20,3,.8)) if h==0 else ((4,2.6,.8),(14,2.2,.55),(20,2.2,.6),(28,3,.8))):
        for j,m in enumerate(v): add('stb',warm(m+(12 if m<60 else 0),l*S16,.008,.16,2400,750,.14),T(at+q),g*rng.uniform(.93,1.05),-.4+.27*j)
    for q,l,g in (((0,3,.8),(6,3,.75),(12,14,.95)) if ph in(0,4) else ((16,3,.75),(20,3,.8),(24,7,.9)) if ph in(1,5) else ((8,2.4,.8),(12,2.4,.8),(16,2.4,.85),(20,11,1.)) if ph==7 else ()):
        for j,m in enumerate(v): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.18,0,.018,rng.normal(0,4)),2500),T(at+q),g,-.4+.27*j)
    boxes(at,h,ph,((0,.92),(14,.5),(20,.76)) if h==0 else ((0,.92),(12,.45),(20,.76)),sv=.6,clap=.7,hats=(.5,.36),ohat=(28,) if h else ())
exec(open(HERE+'mixdown.py').read()); hall=room(2.6,.026,.8,511); small=room(.6,.01,.88,512); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['stb']=echo(eq(Z['stb'],('hp',270,0,0),('pk',420,.8,-2)),6,.25,.22,2800); Z['brs']=echo(eq(Z['brs'],('hp',240,0,0),('pk',450,.8,-3)),6,.22,.18,2600)
mix({'bass':(-19.,.02,0),'stb':(-25.5,.04,.18),'brs':(-23.,.03,.35)},.8)
