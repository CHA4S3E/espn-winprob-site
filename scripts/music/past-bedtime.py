import os
# The livelier half of the Family League's nights, over string-lights.py: a drowsy beat that leans back, a walking bass, warm chords a
# little late, and small notes climbing
NAME='past-bedtime'; KEYS=['sbr']; TEMPO=144; FORM='ABAC'; PER=2; SWAY=.16; BASE='string-lights'
HERE_=os.path.join(os.path.dirname(os.path.abspath(__file__)),''); exec(next(l for l in open(HERE_+BASE+'.py').read().split('\n') if l.startswith('CH=')))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for ci,s,ph,at,v,lo in bars_(54,72):
    h=ci%2
    for q,iv,l in (((6,12,2.6),(12,0,3.4),(18,7,2.6),(26,12,4)) if h==0 else ((6,0,3),(12,12,2.6),(20,0,3.4),(28,7,3))): m=lo+iv; add('bass',warm(m,l*S16*.95,.01,.09,700,280,.2),T(at+q),(.78 if iv else 1.)*rng.uniform(.94,1.05))
    for q,l,g in (((9,5,.8),(22,4,.65)) if h==0 else ((9,5,.8),(18,3,.5),(26,4,.65))):
        for j,m in enumerate(v): add('stb',warm(m,l*S16,.02,.3,1500,600,.25),T(at+q)+.006*j,g*rng.uniform(.93,1.05),-.35+.23*j)
    for i in (range(2,32,4) if h==0 else range(2,24,4)): add('spk',bubble(v[(i//4+ci)%4]+12,.35),T(at+i),(.7 if i%8==2 else .5)*rng.uniform(.9,1.06),(-.5,.5)[(i//4)%2])
    if ph in(3,7):
        for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(shape(render(e,m,22*S16,.6,0,.2,rng.normal(0,4)),22*S16,.5,1.,.5),1400),T(at+8),.9,(-.35,0,.35)[j])
    boxes(at,h,ph,((0,.85),(14,.5),(20,.7)) if h==0 else ((0,.85),(20,.7),(30,.35)),snare='Snare09',sv=.62,hats=(.5,.36))
    for i in (8,24): tick('tck',at+i,1.,1700,.15)
exec(open(HERE+'mixdown.py').read()); hall=room(2.6,.028,.8,171); small=room(.6,.01,.88,172); trim()
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',800,.9,1.5)),-24,3,.005,.09); Z['stb']=echo(eq(Z['stb'],('hp',240,0,0),('pk',400,.8,-3)),6,.25,.22,2200); Z['spk']=echo(eq(Z['spk'],('hp',450,0,0)),6,.32,.4,2800); Z['brs']=eq(Z['brs'],('hp',240,0,0)); Z['msn']=eq(Z['msn'],('lp',5500,0,0))
mix({'bass':(-19.,.02,0),'stb':(-24.,.04,.2),'spk':(-28.5,.03,.35),'brs':(-29.,.02,.4),'msn':(-25.5,.06,.14),'mhh':(-34.,.03,.04)},.75)
