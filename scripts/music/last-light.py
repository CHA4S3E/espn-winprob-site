import os
# New Year's: the calm half (midnight-toast.py goes over it). Small lights running up and down behind everything, and Auld Lang Syne (1799) on a voice that slides
NAME='last-light'; KEYS=['cry', 'sst']; TEMPO=90; FORM='ABCA'
CH={'A': 'Fmaj9/G Cmaj9/F Fmaj9/G Em7/A Abmaj7/Bb Ebmaj7/F Dm9/G Fmaj7/G', 'B': 'Cmaj9/F Dm9/G Am7/D Fmaj9/G Cmaj9/F Dm9/G Fmaj7/G Cmaj9/F', 'C': 'Am9/D Dm9/G Em7/A Fmaj9/G Cmaj9/F Dm9/G Am7/D Cmaj9/F'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(55,74):
    for m in v: add('pad',cloud(m,16*S16,.6 if bi else 1.2,1.5,6),T(at)-.1*(at>0),.8)
    for j,m in enumerate(v): add('chd',warm(m,12*S16,.06 if bi else .5,.8,1500,650,.8),T(at)+.012*j,.8,-.3+.2*j)
    run=[v[0],v[1],v[2],v[3],v[0]+12,v[1]+12,v[2]+12,v[1]+12]; run=run+run[::-1]
    for i,m in enumerate(run): # the lights: up and back every bar, brighter at the top
        if bi==0 and i<8: continue
        g=(.35+.45*np.sin(np.pi*(i+.5)/16))*min(1,(bi*16+i)/64+.2)*rng.uniform(.88,1.08); add('lit',bubble(m,.25),T(at+i),g,.6*np.sin(np.pi*2*i/16))
        if i%4==2: add('gls',tone(render(pick(I['cry'],m+12,1),m+12,.7,.8,.003,.014),3600),T(at+i),g*.7,-.5*np.sin(np.pi*2*i/16))
    for q,l,g in ((0,10,1.),)+(((12,3.4,.5),) if b%2 else ()): add('bass',warm(lo,l*S16,.02 if at+q else .2,.25,380,210,.4),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    if bi>=8: machine('mkk','Kick06',at,.5,1.,0,2,.18); machine('mkk','Kick06',at+8,.38,1.,0,2,.18); tick('tck',at+4,.7,2600,.3); tick('tck',at+12,.7,2200,-.2)
    if s in 'BC' and b%2==0:
        for m,pn in ((v[3],.3),(v[1]+12,-.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,31*S16,1.4,0,1.,rng.normal(0,4)),31*S16,.35,1.,.5),3800),T(at)-.1,1.,pn)
LT={1: 'C5:6 C5:2 C5:4 E5:4 | D5:6 C5:2 D5:4 E5:4 | C5:6 C5:2 E5:4 G5:4 | A5:12 A5:4 | G5:6 E5:2 E5:4 C5:4 | D5:6 C5:2 D5:4 E5:4 | C5:6 A4:2 A4:4 G4:4 | C5:12 A5:4', 2: 'G5:6 E5:2 E5:4 C5:4 | D5:6 C5:2 D5:4 A5:4 | G5:6 E5:2 E5:4 G5:4 | A5:12 A5:4 | G5:6 E5:2 E5:4 C5:4 | D5:6 C5:2 D5:4 E5:4 | C5:6 A4:2 A4:4 G4:4 | C5:12 r:4'}
for si,x in LT.items(): L=tune(x,si*8,'tune'); glide(L,'tune',1.,0)
exec(open(HERE+'mixdown.py').read()); hall=room(3.8,.035,.8,261); small=room(.7,.01,.85,262); trim()
Z['pad']=eq(Z['pad'],('hp',200,0,0),('pk',380,.8,-4)); Z['chd']=eq(Z['chd'],('hp',210,0,0),('pk',400,.8,-3)); Z['lit']=echo(eq(Z['lit'],('hp',300,0,0)),3,.3,.25,3400); Z['gls']=echo(eq(Z['gls'],('hp',900,0,0)),6,.4,.6,3600); Z['sst']=eq(Z['sst'],('hp',450,0,0)); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',240,0,0)),6,.3,.32,2800)
mix({'pad':(-25.,0,.4),'chd':(-24.,.03,.28),'lit':(-26.5,.03,.32),'gls':(-35.,.01,.65),'sst':(-29.,0,.5),'bass':(-20.,.02,0),'sub':(-20.,0,0),'tune':(-22.5,.03,.36),'mkk':(-25.5,.02,0)},.8)
