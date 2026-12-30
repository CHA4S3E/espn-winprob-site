import json,os
# The Family League: the calm half (full-house.py goes over it). Two guitars picked across each other, a warm bass, a harmonica and a
# clean electric taking turns with the tune
NAME='porch-light'; KEYS=['gtr','egt','bass','hmc','hmv','kpn']; TEMPO=80; FORM='ABAC'; SOFT=STRICT=True
CH={'A':'Gmaj7/D Cmaj9/D Gmaj7/D Cmaj9/D Am7/G Gmaj7/B Cmaj9/D D6/C','B':'Em7/G D6/G Cmaj9/G Gmaj7/D Em7/A Am7/D Cmaj9/D Cmaj9/D','C':'Fmaj7/G Cmaj9/G Fmaj7/G Cmaj9/G Ebmaj7/F Bbmaj7/C Am7/D Cmaj9/D'}
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]; h1=Player(0,.005); h2=Player(.003,.006)
P1=[(0,0),(3,2),(4,1),(6,3),(8,0),(10,2),(12,3),(14,1)]; P2=[(2,3),(5,1),(8,2),(11,3),(14,0)]
for bi,c in enumerate(chs):
    b=bi%8; at=bi*16; r,bs,ns=parse(c); prev=v=voiced(ns,prev,55,73); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo; first=bi==0
    for q,k in P1: # one low on the left, thumb and three fingers
        m=v[k]-(12 if k==0 and v[0]-12>=43 else 0); e=pick(I['gtr'],m,.25); add('pk1',tone(render(e,m,6*S16,.35,.003 if not(first and q==0) else .02,.006 if not(first and q==0) else .1),3400 if at+q>4 else 1500),T(at+q)+h1(),(.7 if at+q<5 else .85 if q%8==0 else .6)*rng.uniform(.88,1.08),-.5)
    if bi>=4:
        for q,k in P2: m=v[k]+12; m=m-12 if m>81 else m; e=pick(I['gtr'],m,.2); add('pk2',tone(render(e,m,5*S16,.4,.003,.006),3600),T(at+q)+h2(),rng.uniform(.5,.72),.5)
    for q,m,l,g in ((0,lo,9,1.),)+(((12,lo+7 if lo+7<=45 else lo,3,.6),) if b%2 else ((10,lo,4,.55),)): e=pick(I['bass'],m,.35); add('bass',tone(render(e,m,l*S16,.15,0,.01 if at+q else .08),900),T(at+q),g)
    if bi>=8 and b%2==0: # a chord on an old upright, let go
        for j,m in enumerate(v): e=pick(I['kpn'],m,.2); add('kpn',tone(render(e,m,20*S16,1.2,.003,.02),2400),T(at)+j*.02,.8,-.2+.13*j)
    if bi>=8:
        for i in range(0,16,2): shake(at+i,(.4 if i%8==4 else .24 if i%4==0 else .15)*rng.uniform(.82,1.12),1.,-.3)
        hit('kick',at,.24,.7,.1,0,0); hit('kick',at+10,.16,.6,.1,0,0); wood(at+12,.4,'claves_pp*',1.,.2)
LT={1:'r:4 B4:4 D5:8 | A4:10 B4:6 | E5:12 r:4 | D5:8 B4:8 | r:4 E5:4 G5:8 | E5:6 C5:10 | r:4 D5:4 E5:4 G5:4 | D5:14 r:2',2:'r:8 D5:4 G5:4 | E5:12 r:4 | r:8 D5:4 B5:4 | G5:12 r:4 | r:4 A5:4 G5:4 E5:4 | D5:12 r:4 | r:4 E5:4 D5:4 B4:4 | A4:14 r:2',3:'C5:6 E5:10 | G5:12 r:4 | r:4 A5:4 G5:4 E5:4 | D5:12 r:4 | r:4 D5:4 G5:8 | F5:10 D5:6 | r:4 E5:4 C5:4 A4:4 | B4:14 r:2'}
for si,x in LT.items():
    L=tune(x,si*8,'tune')
    if si==2: reed(L,'hmc','tune',Player(.004,.008),.85,-.05,cut=3400)
    else: pluck(L,'egt','tune',Player(.004,.007),1.,.08,1.,3400,.4)
exec(open(HERE+'mixdown.py').read()); hall=room(2.6,.025,.8,101); small=room(.8,.012,.85,102)
Z['pk1']=soften(eq(Z['pk1'],('hp',95,0,0),('pk',250,.8,-3),('hs',2500,.7,-2)),.42); Z['pk2']=soften(eq(Z['pk2'],('hp',240,0,0),('hs',2500,.7,-2)),.42); Z['bass']=squash(eq(Z['bass'],('hp',36,0,0),('ls',95,.8,2)),-26,2.5,.01,.12); Z['kpn']=soften(eq(Z['kpn'],('hp',220,0,0),('pk',380,.8,-3)),.6); Z['tune']=soften(echo(eq(Z['tune'],('hp',260,0,0),('hs',3000,.7,-2)),6,.28,.3,2800),.7); Z['shk']=eq(Z['shk'],('hp',5000,0,0)); Z['wood']=eq(Z['wood'],('hp',500,0,0),('lp',3000,0,0))
LV.update({'pk1':(-21.5,.07,.14),'pk2':(-25.5,.07,.2),'bass':(-19.,.04,.02),'kpn':(-27.5,.06,.3),'tune':(-23.,.05,.28),'shk':(-34.,.05,.05),'wood':(-41.,.1,.3),'kick':(-28.,.05,.02),'over':(-40.,.05,.05)})
for k in Z:
    if k!='bass': c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.75).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
