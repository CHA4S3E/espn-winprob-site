import os
# The Awards Show: the calm half (standing-ovation.py goes over it). A lounge after hours: wavering keys, brushes of noise, a sly slow bass and a muted lead
NAME='red-carpet'; KEYS=['cal']; TEMPO=82; FORM='ABAC'; SWAY=.24
CH={'A': 'Ebmaj9/F Bbmaj7/F Ebmaj9/F Dm7/G Cm9/F Gm7/C Ebmaj7/F Ebmaj7/F', 'B': 'Gm7/C Dm7/G Ebmaj7/F Cm9/F Gm7/C Dm7/G Cm9/F Ebmaj7/F', 'C': 'Gbmaj7/Ab Dbmaj7/Ab Gbmaj7/Ab Ebm9/Ab Ebmaj7/F Dm7/G Cm9/F Ebmaj7/F'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(54,73):
    for q,l,g in (((0,7,.85),(7,3,.5),(11,4,.65)) if b%2==0 else ((0,5,.8),(6,3,.5),(10,5,.65))):
        for j,m in enumerate(v): y=glow(m,l*S16,3.6,.9,.3); add('key',shape(y,l*S16,.05,1.,1.) if at+q==0 else y,T(at+q)+.009*j,g*rng.uniform(.92,1.05),-.25+.17*j)
    for m in v[1:]: add('pad',cloud(m,16*S16,.8,1.4,4),T(at)-.1*(at>0),.8)
    for q,iv,l,g in (((0,0,6,1.),(9,7,2,.55),(12,12,3,.6)) if b%2==0 else ((0,0,7,1.),(11,12,1.6,.5),(14,-1,1.6,.55))): m=lo+iv; add('bass',warm(m,l*S16,.012 if at+q else .15,.12,480 if at+q else 240,240,.3),T(at+q),g); add('sub',sub(m,l*S16),T(at+q),g*.9)
    if bi>=4:
        for i in range(0,16,2): machine('brh','ShakerLong01',at+i,(.42 if i%8==4 else .2)*rng.uniform(.9,1.08),1.,-.25,-5)
        tick('tck',at+4,.8,1500,.25); tick('tck',at+12,.8,1500,.25)
    if bi>=8: machine('mkk','Kick06',at,.5,1.,0,1,.2); machine('mkk','Kick06',at+7,.28,1.,0,1,.2)
LT={1: 'D5:6 F5:10 | r:4 A4:4 C5:8 | D5:6 Bb4:10 | G4:12 r:4 | Bb4:4 D5:4 F5:8 | A5:6 F5:10 | r:4 Eb5:4 D5:4 Bb4:4 | G4:12 r:4', 3: 'F5:6 Db5:10 | Ab5:6 F5:10 | r:4 Db5:4 F5:8 | Eb5:12 r:4 | D5:6 G5:10 | F5:6 C5:10 | r:4 D5:4 Eb5:4 G5:4 | D5:12 r:4'}
for si,x in LT.items(): L=tune(x,si*8,'tune'); reed(L,'cal','tune',Player(.01,.006),1.,.05,cut=1500); [add('dbl',bubble(n['m']+12,.5),T(n['at'])+.012,n['v'],-.35) for n in L]
exec(open(HERE+'mixdown.py').read()); hall=room(2.8,.028,.8,341); small=room(.8,.012,.85,342); trim()
Z['key']=eq(Z['key'],('hp',190,0,0),('pk',380,.8,-3)); Z['pad']=eq(Z['pad'],('hp',300,0,0)); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0)),6,.26,.26,2400); Z['dbl']=echo(eq(Z['dbl'],('hp',600,0,0)),6,.36,.45,2800); Z['brh']=eq(Z['brh'],('hp',3500,0,0),('lp',9000,0,0))
mix({'key':(-21.,.04,.24),'pad':(-28.,0,.5),'bass':(-19.,.02,0),'sub':(-20.5,0,0),'tune':(-23.,.03,.34),'dbl':(-34.,.02,.5),'brh':(-37.,.04,.1),'tck':(-37.,.05,.25),'mkk':(-26.,.02,0)},.75)
