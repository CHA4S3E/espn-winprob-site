import json,os
# The night games: the calm half of the primetime pair (final-drive.py goes over it). A low synth turning over and over as its lid
# opens and closes, chords left hanging in the dark above it, and a heartbeat
NAME='floodlights'; KEYS=['fmp','sbl','emi','lat','swp','cry','sst']; TEMPO=88; FORM='AABC'; SOFT=STRICT=True
CH={'A':'Cmaj9/E Bm7/E Gmaj7/E Bm7/E Cmaj9/E Bm7/E Fmaj7/A Am9/D','B':'Ebmaj7/F Cm9/F Abmaj7/Bb Fm9/Bb Fmaj7/G Dm9/G Am9/D Bm7/E','C':'Am9/D Bm7/E Cmaj7/D Bm7/E Fmaj7/G Em9/A Fmaj7/A Bm7/A'}
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]; hb=Player(0,.006)
SEQ=[0,2,1,3,0,2,3,1]
for bi,c in enumerate(chs):
    s=FORM[bi//8]; b=bi%8; at=bi*16; r,bs,ns=parse(c); prev=v=voiced(ns,prev,55,73); first=bi==0
    for j,m in enumerate(v): e=pick(I['fmp'],m,.3); add('ep',tone(render(e,m,14*S16,1.1,.012 if not first else .05,.03 if not first else .5,rng.normal(0,3)),3200 if not first else 2000),T(at)+hb()+j*.018,rng.uniform(.78,.9),-.25+.16*j)
    if not first: # the low synth: eighths, an octave under the chord, brighter and duller again over eight bars
        for i,k in enumerate(SEQ):
            z=(b*8+i)/64; m=v[k]-12; g=(.85 if i%4==0 else .55)*rng.uniform(.93,1.06)*min(1,(bi*8+i-7)/16); e=pick(I['sbl'],m,1); add('seq',tone(render(e,m,1.5*S16,.16,.004,.01),500+1100*np.sin(np.pi*z)**2),T(at+i*2),g,(-.3,.3,-.1,.1)[k])
    lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo
    for q,l,g in ((0,11,1.),)+(((12,3.5,.45),) if b%4==3 else ()): e=pick(I['lat'],lo,1); add('bass',tone(render(e,lo,l*S16,.18,0,.02 if at+q else .12),700 if at+q else 300),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    for m,pn in ((v[0],-.35),(v[2],.35)): e=pick(I['swp'],m,1); add('swp',shape(render(e,m,16*S16,1.4,0,.9),16*S16,.55,1.,.6),T(at)-.15*(at>0),1.,pn)
    if bi>=4:
        for m,pn in ((v[3],.25),(v[1]+12,-.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,15*S16,1.3,0,1.1,rng.normal(0,4)),15*S16,.4,1.,.5),4200),T(at)-.1,1.,pn)
    if b==7:
        up=(bi//8)%2==0; hi=sorted({m+12*o for m in v for o in (0,1,2) if 67<=m+12*o<=83},reverse=not up); hi=hi[-3:] if up else hi[:3]
        for a,m in enumerate(hi):
            for k,vv,at_ in (('cry',1.,.014),('fmp',.8,.008)): e=pick(I[k],m,.1 if k=='fmp' else 1); add('casc',tone(render(e,m,1.4,1.3,.004,at_),2800),T(at+7+a*2)+rng.normal(0,.008),(.85-.17*a)*vv,(-.3,.05,.35)[a])
    elif bi>=8:
        for q in sorted(rng.choice((3,5,9,11,13),1 if b%2 else 2,replace=False)): m=v[int(rng.integers(4))]+12; e=pick(I['cry'],m,1); add('cry',tone(render(e,m,.8,.8,.002,.01),4500),T(at+int(q)),rng.uniform(.5,.85),rng.uniform(-.6,.6))
    if bi>=len(chs)-4:
        for i in range(0,16,2): z=(bi-(len(chs)-4))*16+i; m=v[(3,1,2,1)[(i//2)%4]]+12; e=pick(I['cry'],m,1); add('pulse',tone(render(e,m,.12,.15,0,.004),4500),T(at+i),(.35+.65*z/64)*(1. if i%8==0 else .65),-.3 if i%4 else .3)
    if bi>=4:
        up=1. if bi>=8 else .5+.125*(b-4)
        for i in range(0,16,2): shake(at+i,(.36 if i%4==2 else .2)*rng.uniform(.8,1.12)*up,1.,-.35)
        for i in (4,12): machine('mhh','ClosedHiHat01-01',at+i,.6*up*rng.uniform(.88,1.08),1.,.3,5,.045)
        if bi>=8: tick('tck',at+(12 if b%2 else 6),.8,2800,.25)
    if bi>=8: machine('mkk','Kick06',at,.6,1.,0,1,.2); machine('mkk','Kick06',at+3,.34,1.,0,1,.2)
LT={2:'r:4 D5:4 Bb4:8 | Eb5:10 r:2 D5:4 | Eb5:6 C5:10 | r:4 G5:4 Eb5:8 | E5:6 C5:6 A4:4 | F5:12 r:4 | r:4 E5:4 G5:4 B5:4 | A5:12 r:4',3:'r:8 B4:4 C5:4 | D5:10 r:2 F#5:4 | E5:12 r:4 | r:4 F#5:4 A5:4 D5:4 | C5:10 r:2 E5:4 | G5:12 r:4 | r:4 E5:4 C5:4 A4:4 | B4:12 r:4'}
for si,x in LT.items(): L=tune(x,si*8,'tune'); whisper(L,'tune',1.,-.05); pluck([dict(e,m=e['m']-12,len=min(e['len']*1.3,16)) for e in L],'emi','gtr2',Player(.012,.008),1.,.2,1.,3600,.35)
exec(open(HERE+'mixdown.py').read()); hall=room(4.4,.045,.8,71); small=room(.7,.01,.8,52)
Z['ep']=soften(echo(eq(Z['ep'],('hp',210,0,0),('pk',380,.8,-4)),6,.3,.22,3000),.4); Z['seq']=soften(echo(eq(Z['seq'],('hp',130,0,0),('pk',350,.8,-2)),3,.32,.25,2000),.7); Z['bass']=eq(Z['bass'],('hp',32,0,0)); Z['swp']=eq(Z['swp'],('hp',330,0,0),('pk',480,.7,-4),('hs',3500,.7,2)); Z['sst']=eq(Z['sst'],('hp',480,0,0),('hs',4000,.7,3))
Z['cry']=echo(eq(Z['cry'],('hp',900,0,0)),3,.5,.7,5000); Z['casc']=echo(eq(Z['casc'],('hp',500,0,0),('hs',3000,.7,-4)),6,.36,.4,2600); Z['pulse']=eq(Z['pulse'],('hp',1000,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0),('hs',3000,.7,-2)),6,.34,.42,3800); Z['gtr2']=soften(echo(eq(Z['gtr2'],('hp',190,0,0),('pk',350,.9,-2)),6,.34,.45,3200),.55)
Z['shk']=eq(Z['shk'],('hp',7000,0,0)); Z['mhh']=eq(Z['mhh'],('hp',8000,0,0)); Z['mkk']=eq(Z['mkk'],('hp',55,0,0),('lp',400,0,0))
LV.update({'ep':(-22.,.02,.5),'seq':(-24.,.03,.22),'bass':(-19.,.02,0),'sub':(-19.,0,0),'swp':(-25.,0,.5),'sst':(-28.,0,.55),'cry':(-34.,.01,.7),'casc':(-33.5,0,.9),'pulse':(-36.5,.01,.5),'tune':(-24.5,.02,.42),'gtr2':(-23.,.04,.36),'shk':(-34.,.03,.05),'mhh':(-34.,.02,.06),'tck':(-37.,.03,.2),'mkk':(-24.,.02,0)})
for k in Z:
    if k not in('bass','sub'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*(.5 if k in('swp','sst') else .8)).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
