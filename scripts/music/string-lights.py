import os
# The Family League after dark: the calm half (past-bedtime.py goes over it). Round keys wavering from side to side, a choir of a pad, a
# slow bass, and hardly a sound after that
NAME='string-lights'; KEYS=['sst']; TEMPO=72; FORM='ABAC'; SWAY=.16
CH={'A':'Abmaj9/Bb Ebmaj7/Bb Abmaj9/Bb Gm7/C Fm9/Bb Ebmaj9/Bb Abmaj7/Bb Abmaj7/Bb','B':'Cm7/F Abmaj7/Bb Gm7/C Fm9/Bb Cm7/F Abmaj7/Bb Fm9/Bb Abmaj7/Bb','C':'Gbmaj7/Ab Dbmaj7/Ab Gbmaj7/Ab Bbm7/Eb Abmaj7/Bb Gm7/C Fm9/Bb Abmaj7/Bb'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(54,72):
    for j,m in enumerate(v): add('key',glow(m,11*S16,4.6,1.8) if bi else shape(glow(m,11*S16,4.6,1.8),11*S16,.05,1.,1.),T(at)+j*.03+rng.normal(0,.004)*(at>0),.85,-.2+.13*j)
    for q,k in (((7,2),(10,3),(13,1)) if b%2==0 else ((6,3),(11,1))): add('key',glow(v[k],5*S16,4.6,1.2),T(at+q),rng.uniform(.42,.6),.25 if q%2 else -.25)
    for j,m in enumerate(v[1:]): add('pad',cloud(m,16*S16,.8,1.8,7),T(at)-.15*(at>0),.8)
    for q,m,l,g in ((0,lo,10,1.),)+(((12,lo+7 if lo+7<46 else lo-5,3.4,.55),) if b%2 else ()): add('bass',warm(m,l*S16,.03 if at+q else .2,.3,330,200,.5),T(at+q),g); add('sub',sub(m,l*S16),T(at+q),g)
    if bi>=8:
        for q in sorted(rng.choice((3,5,9,14),1 if b%2 else 2,replace=False)): m=v[int(rng.integers(4))]+24; m=m-12 if m>91 else m; add('spk',bubble(m,.4),T(at+int(q)),rng.uniform(.4,.7),rng.uniform(-.7,.7))
        for i in range(0,16,2): machine('shm','Shaker04',at+i,(.45 if i%8==4 else .26)*rng.uniform(.88,1.08),1.,-.3)
        machine('mkk','Kick06',at,.5,1.,0,1,.2); machine('mkk','Kick06',at+10,.3,1.,0,1,.2); tick('tck',at+12,.7,1900,.2)
LT={1:'G4:8 Bb4:8 | C5:12 r:4 | D5:8 Bb4:8 | G4:12 r:4 | Eb5:8 G5:8 | G5:4 Eb5:12 | r:4 C5:4 Eb5:4 F5:4 | Eb5:12 r:4',3:'Bb4:6 F5:10 | Ab4:6 F5:10 | r:4 Db5:4 Bb4:8 | Db5:12 r:4 | C5:6 G5:10 | F5:6 D5:10 | r:4 C5:4 Eb5:8 | C5:12 r:4'}
for si,x in LT.items():
    for n in tune(x,si*8,'tune'): add('tune',glow(n['m'],n['len']*S16,5.4,2.4,.3),T(n['at']),n['v'],.03); e=pick(I['sst'],n['m'],1); add('und',tone(render(e,n['m'],n['len']*S16,.6,0,.12,rng.normal(0,3)),2200),T(n['at']),n['v']*.8,-.1)
exec(open(HERE+'mixdown.py').read()); hall=room(4.,.04,.8,161); small=room(.8,.012,.85,162); trim()
Z['key']=eq(Z['key'],('hp',170,0,0),('pk',350,.8,-3)); Z['pad']=eq(Z['pad'],('hp',300,0,0),('pk',700,1.2,5),('pk',1100,1.4,3)); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['spk']=echo(eq(Z['spk'],('hp',700,0,0)),6,.45,.7,3000); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0)),6,.36,.4,2600); Z['und']=eq(Z['und'],('hp',300,0,0))
mix({'key':(-20.5,.03,.3),'pad':(-26.,0,.5),'bass':(-20.5,.02,0),'sub':(-20.,0,0),'spk':(-35.,.02,.6),'tune':(-23.,.03,.4),'und':(-31.,0,.5),'mkk':(-26.,.02,0),'shm':(-37.,.03,.06)},.8)
