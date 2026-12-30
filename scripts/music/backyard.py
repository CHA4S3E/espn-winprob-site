import os
# The Family League on a Sunday: the calm half (block-party.py goes over it). Little plucked synths trading a pattern, a reedy lead, and
# a bass that hops
NAME='backyard'; KEYS=['cal','sst']; TEMPO=96; FORM='ABAC'
CH={'A':'Bbmaj9/C Fmaj7/C Bbmaj9/C Dm7/G Gm9/C Am7/D Bbmaj7/C Bbmaj7/C','B':'Gm9/C Am7/D Bbmaj7/C Dm7/G Ebmaj7/F Bbmaj9/F Gm9/C Bbmaj7/C','C':'Dbmaj7/Eb Abmaj7/Eb Dbmaj7/Eb Cm7/F Bbmaj7/C Am7/D Gm9/C Bbmaj7/C'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_():
    for m in v: add('pad',cloud(m,16*S16,.4 if bi else .9,1.2,5),T(at)-.08*(at>0),.8)
    for q,k in (((0,0),(3,2),(6,1),(8,3),(11,2),(14,1)) if b%2==0 else ((0,3),(3,1),(6,2),(10,0),(12,1),(14,3))): # one plucking, one answering an octave up
        if bi==0 and q<6: continue
        up=min(1,(bi*16+q)/40+.3); add('plk',warm(v[k],1.4*S16,.006,.16,2400,520,.09),T(at+q),(.85 if q in(0,8) else .62)*up*rng.uniform(.9,1.06),-.4)
        if bi>=4: add('ans',warm(v[(k+2)%4]+12,1.*S16,.006,.14,2600,600,.07),T(at+q+1),.5*rng.uniform(.88,1.08),.45)
    for q,iv,l,g in ((0,0,3.4,1.),(6,0,1.6,.6),(8,12,1.6,.6))+(((13,7,2.4,.6),) if b%2 else ()): m=lo+iv; add('bass',warm(m,l*S16,.01 if at+q else .12,.1,520 if at+q else 220,240,.18),T(at+q),g); add('sub',sub(m,l*S16),T(at+q),g*(.6 if iv else 1))
    if bi>=8:
        for i in range(0,16,2): machine('shm','Shaker04',at+i,(.55 if i%4==2 else .32)*rng.uniform(.9,1.08),1.,-.3)
        machine('mkk','Kick06',at,.55,1.,0,2,.18); machine('mkk','Kick06',at+8,.4,1.,0,2,.18); tick('tck',at+4,.8,2600,.3); tick('tck',at+12,.8,2100,-.2)
    if bi>=16 and b%2==0:
        for m,pn in ((v[2]+12,.3),(v[0]+12,-.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,31*S16,1.4,0,1.2,rng.normal(0,4)),31*S16,.35,1.,.5),3800),T(at)-.1,1.,pn)
LT={1:'D5:6 F5:2 A5:8 | G5:10 r:2 E5:4 | D5:6 F5:10 | r:4 C5:4 D5:8 | G5:6 D5:10 | r:4 F5:4 D5:4 C5:4 | D5:6 Bb4:10 | A4:12 r:4',3:'F5:6 C5:10 | Eb5:6 G5:10 | r:4 Ab5:4 F5:8 | G5:10 r:2 Eb5:4 | F5:6 D5:10 | r:4 E5:4 G5:8 | A5:6 F5:10 | D5:12 r:4'}
for si,x in LT.items(): L=tune(x,si*8,'tune'); reed(L,'cal','tune',Player(0,.004),1.,.05,cut=3000)
exec(open(HERE+'mixdown.py').read()); hall=room(2.4,.025,.8,141); small=room(.6,.01,.85,142); trim()
Z['pad']=eq(Z['pad'],('hp',190,0,0),('pk',380,.8,-4)); Z['plk']=echo(eq(Z['plk'],('hp',220,0,0)),6,.28,.25,2600); Z['ans']=echo(eq(Z['ans'],('hp',400,0,0)),6,.3,.35,2800); Z['bass']=eq(Z['bass'],('hp',36,0,0)); Z['sst']=eq(Z['sst'],('hp',480,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',260,0,0)),6,.3,.3,2800)
mix({'pad':(-25.,0,.35),'plk':(-22.5,.05,.2),'ans':(-28.,.05,.3),'bass':(-19.5,.02,0),'sub':(-20.5,0,0),'sst':(-30.,0,.5),'tune':(-24.,.03,.3),'mkk':(-25.,.02,0)},.75)
