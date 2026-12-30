import json,os
# Sunday, late morning: the calm half of the game-day pair (whip-around.py goes over it). The one played on real things: a piano rolling,
# an acoustic guitar, an upright bass, a vibraphone and a flute, and hardly any drums
NAME='early-window'; KEYS=['upr','gtr','ubs','vib','flu','sst']; TEMPO=92; FORM='ABAC'; SOFT=STRICT=True
CH={'A':'Emaj7/A Dmaj9/A C#m7/A Gmaj7/A Emaj7/A Dmaj9/A Bm9/E Dmaj7/E','B':'Cmaj7/D Am9/D Fmaj7/G Dm9/G Bbmaj7/C Fmaj9/C Bm9/E Dmaj7/E','C':'F#m7/D E6/D C#m7/F# Amaj9/F# F#m7/D E6/D Bm9/E Dmaj7/E'}
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
prev=None; chs=[c for s in FORM for c in CH[s].split()]; hb=Player(0,.006)
ROLL=[(0,0),(2,2),(4,1),(6,3),(8,2),(10,1),(12,3),(14,2)]
for bi,c in enumerate(chs):
    s=FORM[bi//8]; b=bi%8; at=bi*16; r,bs,ns=parse(c); prev=v=voiced(ns,prev,59,77); first=bi==0
    for q,g in (((0,.8),(6,.6),(12,.65)) if b%2==0 else ((4,.7),(10,.6))): # the guitar: fingers, all the strings nearly together, in a two-bar lilt
        if first and q==0: continue
        for j,m in enumerate(v): e=pick(I['gtr'],m,.2); add('gtrs',tone(render(e,m,5.5*S16,.25,.003,.008),3600),T(at+q)+hb()+j*.007,g*rng.uniform(.85,1.05),.42)
    for q,k in ROLL: # the piano: felt on the hammers, leaning on a different note as it goes round
        if first and q<4 or b%4==3 and q in(10,14): continue
        g=(.8 if q%8==0 else .55 if q%4==0 else .42)*rng.uniform(.85,1.12); e=pick(I['upr'],v[k],.15); add('roll',tone(render(e,v[k],4.5*S16,.7,.004,.012),2600),T(at+q)+hb(),g,(-.4,.3,-.1,.45)[k])
    lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo
    for q,m,l,g in ((0,lo,8.5,1.),(10,lo+(7 if b%2 else 0),5,.6))+(((15,lo,1,.3),) if b%4==1 else ()): e=pick(I['ubs'],m,.35); add('bass',tone(render(e,m,l*S16,.14,0,.006 if at+q else .05),1600 if at+q else 500),T(at+q)+rng.normal(0,.003)*(at+q>0),g)
    if bi>=4:
        for m,pn in ((v[3],.25),(v[1]+12,-.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,15*S16,1.3,0,1.1,rng.normal(0,4)),15*S16,.4,1.,.5),4200),T(at)-.1,1.,pn)
    if b==7:
        up=(bi//8)%2==0; hi=sorted({m+12*o for m in v for o in (0,1,2) if 71<=m+12*o<=86},reverse=not up); hi=hi[-3:] if up else hi[:3]
        for a,m in enumerate(hi):
            for vv in (1.,): e=pick(I['vib'],m,.2); add('casc',tone(render(e,m,1.6,1.3,.004,.01),3200),T(at+7+a*2)+rng.normal(0,.008),(.85-.17*a)*vv,(-.3,.05,.35)[a])
    if bi>=len(chs)-4:
        for i in range(0,16,2): z=(bi-(len(chs)-4))*16+i; m=v[(3,1,2,1)[(i//2)%4]]+12; e=pick(I['vib'],m,.15); add('pulse',tone(render(e,m,.12,.15,0,.004),4500),T(at+i),(.35+.65*z/64)*(1. if i%8==0 else .65),-.3 if i%4 else .3)
    if bi>=4:
        up=1. if bi>=8 else .5+.125*(b-4)
        for i in range(0,16,2): shake(at+i,(.42 if i%4==2 else .28)*rng.uniform(.8,1.12)*up,1.,-.35)
        for i in ((0,6,12) if b%2==0 else (4,10)): wood(at+i,.4*up,'claves_pp*',1.,.3) # the click that says which way the rhythm leans
    if bi>=8: hit('kick',at,.22,.7,.1,0,0); hit('kick',at+10,.14,.6,.1,0,0)
LT={1:'r:4 E5:4 G5:8 | B5:10 r:2 A5:4 | A5:6 E5:6 r:4 | r:4 D5:4 A5:8 | D5:6 F5:6 A5:4 | G5:12 r:4 | r:4 F#5:4 A5:4 C#6:4 | F#5:12 r:4',3:'r:8 A5:4 C#6:4 | B5:10 r:2 G#5:4 | E5:12 r:4 | r:4 B4:4 C#5:4 E5:4 | A5:10 r:2 F#5:4 | G#5:12 r:4 | r:4 A5:4 F#5:4 D5:4 | E5:12 r:4'}
for si,x in LT.items(): # the vibraphone has the tune, and the flute takes it the second time with the vibraphone an octave under
    L=tune(x,si*8,'tune')
    if si==1: [add('tune',render(pick(I['vib'],n['m'],1),n['m'],n['len']*S16+.02,.22,0,.004),T(n['at'])+rng.normal(0,.005),n['v'],-.12) for n in L]
    else: reed(L,'flu','tune',Player(.004,.006),.8,-.08,cut=4600); [add('und',render(pick(I['vib'],n['m']-12,1),n['m']-12,n['len']*S16+.02,.25,0,.006),T(n['at'])+.01,n['v'],.2) for n in L]
exec(open(HERE+'mixdown.py').read()); hall=room(3.6,.035,.8,51); small=room(.7,.01,.8,52)
Z['gtrs']=soften(eq(Z['gtrs'],('hp',170,0,0),('pk',300,.8,-3),('hs',4000,.7,1)),.6); Z['roll']=soften(echo(eq(Z['roll'],('hp',230,0,0),('pk',420,.8,-3),('hs',3000,.7,2)),6,.3,.22,3000),.6); Z['bass']=squash(eq(Z['bass'],('hp',36,0,0),('ls',95,.8,2.5)),-26,2.5,.01,.12); Z['wood']=eq(Z['wood'],('hp',500,0,0),('lp',4200,0,0)); Z['sst']=eq(Z['sst'],('hp',480,0,0),('hs',4000,.7,3))
Z['casc']=echo(eq(Z['casc'],('hp',500,0,0),('hs',3000,.7,-4)),6,.36,.4,2600); Z['pulse']=eq(Z['pulse'],('hp',1000,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0),('hs',3000,.7,-2)),6,.34,.42,3800)
Z['shk']=eq(Z['shk'],('hp',7000,0,0))
LV.update({'roll':(-22.5,.06,.26),'gtrs':(-24.,.07,.2),'bass':(-17.5,.05,.03),'sst':(-28.5,0,.5),'casc':(-31.5,0,.7),'pulse':(-36.,.02,.4),'tune':(-23.,.04,.36),'und':(-29.,.04,.4),'shk':(-33.,.04,.05),'wood':(-34.,.08,.2),'kick':(-29.,.04,.02),'over':(-40.,.05,.05)})
for k in Z:
    if k not in('bass','sub'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*(.5 if k in('sst',) else .8)).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
