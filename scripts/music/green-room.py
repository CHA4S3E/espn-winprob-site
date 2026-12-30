import os
# While a recap's being made: a waiting room with good speakers. A deep slow bass, hats ticking over the top of it, hardly anything
# between them, and a few notes of glass now and then to say it won't be long. Nothing goes over it
NAME='green-room'; KEYS=['lat','cry','swp']; TEMPO=70; FORM='ABAC'
CH={'A':'Gm9/C Gm9/C Ebmaj7/F Ebmaj7/F Gm9/C Gm9/C Dm7/G Dm7/G','B':'Ebmaj7/F Ebmaj7/F Cm9/F Cm9/F Abmaj7/Bb Abmaj7/Bb Dm7/G Dm7/G','C':'Bbmaj7/C Bbmaj7/C Am7/D Am7/D Ebmaj7/F Ebmaj7/F Cm9/F Dm7/G'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(55,73):
    for q,iv,l,g in (((0,0,3.2,1.),(6,0,1.4,.7),(10,12,1.6,.55)) if b%2==0 else ((0,0,2.4,1.),(3,0,1.2,.6),(9,7,1.4,.55),(12,0,2.6,.8))): m=lo+iv; e=pick(I['lat'],m,1); add('bass',tone(render(e,m,l*S16,.09,0,.006 if at+q else .08),900 if at+q else 300),T(at+q),g*rng.uniform(.95,1.04)); add('sub',sub(m,l*S16),T(at+q),g)
    for m in v: add('pad',cloud(m,16*S16,.7,1.6,4),T(at)-.12*(at>0),.8)
    if b%2==0: e=pick(I['swp'],v[2],1); add('swp',shape(render(e,v[2],30*S16,1.6,0,1.2),30*S16,.4,1.,.4),T(at)-.1*(at>0),1.,.35 if b%4 else -.35)
    for q,l in (((3,1.2),(11,2.2)) if b%2==0 else ((6,1.2),(14,1.4))): # small chords, dropped in and left to echo
        if bi==0: continue
        for j,m in enumerate(v): add('stb',warm(m+(12 if m<61 else 0),l*S16,.008,.16,1700,500,.12),T(at+q),.7*rng.uniform(.9,1.05),-.45+.3*j)
    up_=1. if bi>=4 else .45+.14*bi
    for i in range(16): machine('mhh','ClosedHiHat01-01',at+i,(.62 if i%4==2 else .4 if i%2==0 else .24)*up_*rng.uniform(.9,1.08),1.,.22 if i%2 else -.1,4,.04)
    if bi>=2: machine('mhh','OpenHiHat02-01',at+(14 if b%2 else 6),.34*up_,1.,.3,4,.12); machine('mkk','Kick06',at,.8,1.,0,0,.24); machine('mkk','Kick06',at+(9 if b%2 else 10),.5,1.,0,0,.24); machine('rim','Claves01',at+4,.4,1.,-.25,-7); machine('rim','Claves01',at+12,.5,1.,.2,-7)
LT={1:'r:8 D5:4 G5:4 | F5:10 r:6 | r:16 | r:8 Eb5:4 D5:4 | r:8 G5:8 | r:4 Eb5:4 C5:8 | r:16 | r:8 F5:4 A4:4',3:'r:8 F5:4 D5:4 | A5:12 r:4 | r:8 E5:4 G5:4 | C5:12 r:4 | r:8 Bb4:4 D5:4 | G5:12 r:4 | r:8 Eb5:8 | D5:12 r:4'}
for si,x in LT.items():
    for n in tune(x,si*8,'tune'): add('tune',tone(render(pick(I['cry'],n['m'],1),n['m'],n['len']*S16,.9,.003,.012),4200),T(n['at']),n['v'],.1); add('dbl',glow(n['m'],n['len']*S16,3.4,1.),T(n['at']),n['v'],-.1)
exec(open(HERE+'mixdown.py').read()); hall=room(3.,.03,.8,401); small=room(.6,.009,.9,402); trim()
Z['bass']=eq(Z['bass'],('hp',32,0,0),('ls',95,.8,3)); Z['pad']=eq(Z['pad'],('hp',260,0,0),('pk',420,.8,-4)); Z['swp']=eq(Z['swp'],('hp',350,0,0)); Z['stb']=echo(eq(Z['stb'],('hp',320,0,0)),3,.45,.5,2800); Z['tune']=echo(eq(Z['tune'],('hp',400,0,0)),6,.35,.35,3600); Z['dbl']=echo(eq(Z['dbl'],('hp',260,0,0)),6,.3,.26,2800); Z['rim']=eq(Z['rim'],('hp',500,0,0))
mix({'bass':(-17.5,.02,0),'sub':(-19.,0,0),'pad':(-29.,0,.45),'swp':(-30.,0,.5),'stb':(-28.,.04,.3),'mhh':(-26.5,.03,.06),'mkk':(-19.5,.02,0),'rim':(-33.,.08,.3),'tune':(-30.,.02,.5),'dbl':(-24.5,.03,.35)},.8)
