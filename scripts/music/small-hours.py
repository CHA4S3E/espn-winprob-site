import os
# Overnight, the other one: with nothing over it and no drums. Wavering keys a long way apart, glass, and a pad like a held breath
NAME='small-hours'; KEYS=['cry', 'sst']; TEMPO=64; FORM='ABA'
CH={'A': 'Cmaj9/D Gmaj7/D Cmaj9/D Bm7/E Am9/D Gmaj7/A Cmaj7/D Cmaj7/D', 'B': 'Ebmaj7/F Bbmaj7/F Ebmaj7/F Dm7/G Cmaj7/D Bm7/E Am9/D Cmaj7/D'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(54,72):
    for j,m in enumerate(v): add('key',glow(m,14*S16,2.4,2.6) if bi else shape(glow(m,14*S16,2.4,2.6),14*S16,.03,1.,1.),T(at)+.05*j,.8,-.3+.2*j)
    for m in v: add('pad',cloud(m-12 if m>64 else m,16*S16,1.6,2.8,3),T(at)-.4*(at>0),.8)
    add('sub',sub(lo,14*S16),T(at)+.02,.8 if at else .5); add('low',cloud(lo+12,16*S16,1.,2.2,3),T(at)-.2*(at>0),.8)
    if b%2:
        m=v[int(rng.integers(4))]+12; add('gls',tone(render(pick(I['cry'],m,1),m,1.6,1.8,.004,.05),2800),T(at+int(rng.integers(5,12))),rng.uniform(.6,.9),rng.uniform(-.6,.6))
    if s=='B' and b%2==0:
        for m,pn in ((v[1]+12,-.3),(v[3],.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,30*S16,2.4,0,1.8),30*S16,.3,1.,.3),2600),T(at),1.,pn)
LT={0: 'r:16 | D5:12 r:4 | r:16 | r:8 F#5:8 | r:16 | B4:12 r:4 | r:16 | r:8 E5:8', 1: 'G4:6 Bb4:10 | D5:12 r:4 | r:8 G5:8 | F5:12 r:4 | r:8 E5:8 | D5:12 r:4 | r:8 B4:4 C5:4 | B4:12 r:4', 2: 'r:16 | B4:12 r:4 | r:16 | r:8 A4:8 | r:16 | F#5:12 r:4 | r:16 | r:8 G4:8'}
for si,x in LT.items(): glide(tune(x,si*8,'tune'),'tune',1.,.05)
exec(open(HERE+'mixdown.py').read()); hall=room(6.,.05,.74,361); small=room(1.,.015,.8,362)
Z['key']=eq(Z['key'],('hp',170,0,0),('pk',360,.8,-3)); Z['pad']=eq(Z['pad'],('hp',150,0,0),('pk',350,.7,-3)); Z['low']=eq(Z['low'],('hp',60,0,0),('lp',900,0,0)); Z['gls']=echo(eq(Z['gls'],('hp',700,0,0)),6,.45,.7,2600); Z['sst']=eq(Z['sst'],('hp',400,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',240,0,0),('lp',2200,0,0)),6,.4,.45,2000)
mix({'key':(-21.,.02,.45),'pad':(-23.,0,.4),'low':(-24.5,0,.1),'sub':(-22.,0,0),'gls':(-34.,.01,.8),'sst':(-31.,0,.6),'tune':(-26.,.02,.7)},.75,('sub',))
