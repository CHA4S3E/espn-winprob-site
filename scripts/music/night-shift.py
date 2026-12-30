import json,os
# After the games, until morning: the quietest one, with nothing over it. No drums: slow pads, a guitar whose notes come up out of
# nothing, and a piano somewhere down the hall
NAME='night-shift'; KEYS=['kpn','emi','swp']; TEMPO=60; FORM='ABA'; SOFT=STRICT=True
CH={'A':'Dbmaj9/Eb Abmaj7/Eb Gbmaj7/Ab Dbmaj7/Ab Dbmaj9/Eb Abmaj7/Eb Bbm9/Eb Gbmaj7/Ab','B':'Emaj7/F# Bmaj9/F# Dmaj7/E Amaj9/E Gbmaj7/Ab Dbmaj7/Ab Bbm9/Eb Abmaj7/Eb'}
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]
for bi,c in enumerate(chs):
    b=bi%8; at=bi*16; r,bs,ns=parse(c); prev=v=voiced(ns,prev,54,72); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo
    for j,m in enumerate(v): add('pad',cloud(m,16*S16,1.1,2.6,5),T(at)-.3*(at>0),.8)
    add('low',cloud(lo+12,16*S16,.9,2.2,3),T(at)-.2*(at>0),.8); add('sub',sub(lo,14*S16),T(at)+.02,.8 if at else .5)
    e=pick(I['swp'],v[2],1); add('swp',shape(render(e,v[2],16*S16,2.,0,1.4),16*S16,.5,1.,.5),T(at)-.3*(at>0),1.,.25 if b%2 else -.25)
    for q,k,pn in (((2,1,-.5),(8,3,.45)) if b%2==0 else ((4,2,.5),(10,0,-.4))): # the guitar, the volume opened after the string is struck
        m=v[k]+(12 if v[k]<62 else 0); e=pick(I['emi'],m,.5); add('swell',tone(render(e,m,7*S16,1.6,.06,.7,rng.normal(0,2)),2400),T(at+q),rng.uniform(.75,1.),pn)
LT={0:'r:16 | r:8 Eb5:8 | r:16 | r:8 F5:4 C5:4 | r:16 | r:8 G5:8 | r:16 | r:8 Bb4:8',1:'r:4 G#4:4 B4:8 | C#5:12 r:4 | r:4 F#4:4 A4:8 | B4:12 r:4 | r:8 Bb4:4 Db5:4 | F5:12 r:4 | r:8 Ab4:4 C5:4 | Eb5:12 r:4',2:'r:16 | r:8 C5:4 Eb5:4 | r:16 | Ab4:12 r:4 | r:16 | r:8 G5:4 Eb5:4 | r:16 | r:8 Db5:8'}
for si,x in LT.items():
    for n in tune(x,si*8,'tune'): e=pick(I['kpn'],n['m'],.25); add('tune',tone(render(e,n['m'],n['len']*S16,1.2,.003,.02),2600),T(n['at'])+rng.normal(0,.012),n['v']*rng.uniform(.88,1.05),.08)
exec(open(HERE+'mixdown.py').read()); hall=room(5.5,.05,.75,91); small=room(1.,.015,.8,92)
Z['pad']=eq(Z['pad'],('hp',150,0,0),('pk',350,.7,-4)); Z['low']=eq(Z['low'],('hp',60,0,0),('lp',900,0,0)); Z['swp']=eq(Z['swp'],('hp',330,0,0),('lp',5000,0,0)); Z['swell']=echo(eq(Z['swell'],('hp',220,0,0)),6,.42,.5,2200); Z['tune']=soften(echo(eq(Z['tune'],('hp',220,0,0),('hs',2500,.7,-3)),6,.35,.35,2200),.6)
LV.update({'pad':(-21.5,0,.4),'low':(-24.,0,.1),'sub':(-22.,0,0),'swp':(-27.,0,.6),'swell':(-24.,.02,.6),'tune':(-24.,.04,.7)})
for k in Z:
    if k!='sub': c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.65).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
