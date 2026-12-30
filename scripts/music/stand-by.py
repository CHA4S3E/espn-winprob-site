import json,os
# Room tone with chords in it: one low note a bar that hardly moves, colours drifting over it, a shimmer of hats, and a lot of air.
# At 86 it's half the speed of the lively ones, so either can be laid over the other
NAME='stand-by'; KEYS=['fmp','upr','emi','lat','swp','cry','sst']; TEMPO=86; FORM='AABA'; SOFT=STRICT=True
CH={'A':'Dmaj7/G Cmaj9/G Bm7/G Fmaj7/G Dmaj7/G Cmaj9/G Am9/D Cmaj7/D','B':'Bbmaj7/C Gm9/C Ebmaj7/F Cm9/F Abmaj7/Bb Ebmaj9/Bb Am9/D Cmaj7/D'} # (every chord sits on a note that isn't its own)
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]; hb=Player(0,.006)
for bi,c in enumerate(chs):
    s=FORM[bi//8]; b=bi%8; at=bi*16; r,bs,ns=parse(c); prev=v=voiced(ns,prev,58,76)
    # the electric piano: a chord let go and left to ring, then a note or two of it as it fades
    for j,m in enumerate(v): e=pick(I['fmp'],m,.35); tt=T(at)+hb()+j*.022; first=bi==0; add('ep',tone(render(e,m,(13 if b%2==0 else 9)*S16,1.1,.012 if not first else .05,.022 if not first else .5,rng.normal(0,3)),4200 if not first else 2200),tt,rng.uniform(.8,.95)*(.75 if first else 1),-.25+.16*j); q_=pick(I['cry'],m+12,1); add('sheen',0*render(q_,m+12,1,.1) if first else tone(render(q_,m+12,7*S16,1.2,.02,.06),5200),tt+.003,.85,.25-.16*j)
    for q,k,g in (((7,3,.55),(10,1,.42)) if b%2==0 else ((6,2,.5),(11,3,.5),(14,0,.36))): e=pick(I['fmp'],v[k]+(12 if v[k]<67 else 0),.2); add('ep',tone(render(e,v[k]+(12 if v[k]<67 else 0),5*S16,.9,.012,.02),2800),T(at+q)+hb(),g,.3 if q%2 else -.2)
    w=48+(bs-48)%12
    for m,g in ((w,.8),): e=pick(I['fmp'],m,.3); add('warm',tone(render(e,m,12*S16,1.2,0,.01),1400),T(at)+.01,g,-.1)
    # one deep note, and sometimes the breath before it
    lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo
    for q,l,g in ((0,7,1.),)+(((14,1.6,.45),) if b%2 else ((10,2.5,.5),) if b%4==2 else ()): e=pick(I['lat'],lo,1); add('bass',tone(render(e,lo,l*S16,.18,0,.02 if at+q else .12),700 if at+q else 300),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    # air: a slow sweep and a thin line of strings, coming and going like breathing
    for m,pn in ((v[0],-.35),(v[2],.35)): e=pick(I['swp'],m,1); add('swp',shape(render(e,m,16*S16,1.4,0,.9),16*S16,.5,1.,.55),T(at)-.15,1.,pn)
    if bi>=4:
        for m,pn in ((v[3],.25),(v[1]+12,-.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,15*S16,1.3,0,1.1,rng.normal(0,4)),15*S16,.4,1.,.5),3800),T(at)-.1,1.,pn)
    # a few drops of light, never in the same place twice
    if b==7: # a few soft chimes to turn the corner: each quieter than the last, a little loose in time, and well back in the room
        up=(bi//8)%2; k=(3,4,3,4)[bi//8]; hi=sorted({m+12*o for m in v for o in (0,1,2) if 71<=m+12*o<=88},reverse=not up); hi=hi[-k:] if up else hi[:k]
        for a,m in enumerate(hi):
            g=.9-.17*a; tt=T(at+6+a*1.5)+rng.normal(0,.008)+.012*a; pn=(-.35,-.1,.15,.4)[a]
            e=pick(I['cry'],m,1); add('casc',tone(render(e,m,1.4,1.4,.004,.014),3000),tt,g,pn); e=pick(I['fmp'],m,.1); add('casc',tone(render(e,m,1.2,1.2,0,.008),2600),tt,g*.8,pn)
    if b!=7 and (bi>=8 or b>=6):
        for k,q in enumerate(sorted(rng.choice((2,3,5,9,12,13,15),1 if b%2 else 2,replace=False))): m=v[int(rng.integers(4))]+12; m=m+12 if m<76 else m; g=rng.uniform(.45,.85); pn=rng.uniform(-.7,.7); e=pick(I['cry'],m,1); add('cry',tone(render(e,m,.8,.8,.002,.008),4800),T(at+int(q)),g,pn); e=pick(I['upr'],m,.1); add('twk',tone(render(e,m,1.,.5,0,.001),4200),T(at+int(q))+.004,g,pn)
    if bi>=len(chs)-4:
        for i in range(16): z=(bi-(len(chs)-4))*16+i; m=v[(3,1,2,1)[i%4]]+12; e=pick(I['cry'],m,1); add('pulse',render(e,m,.09,.12,0,.001),T(at+i),(.35+.65*z/64)*(1. if i%4==0 else .62),-.35 if i%2 else .35)
    # a shimmer of hats and a shaker, and one soft click a bar
    if bi>=8 or b>=4:
        up=1. if bi>=8 else .5+.125*(b-4)
        for i in range(16): shake(at+i,(.42 if i%4==2 else .3 if i%2==0 else .24)*rng.uniform(.75,1.15)*up,1.,-.35)
        for i in range(2,16,4): machine('mhh','ClosedHiHat01-01',at+i,.6*up*rng.uniform(.85,1.1),1.,.3,5,.045)
        for i,pn in ((3,-.5),(11,.5)): tick('tck',at+i,.6*up,4200 if i==3 else 5200,pn)
    if bi>=8:
        tick('tck',at+12,1.,2600,.2); machine('mkk','Kick06',at,.55,1.,0,2,.16)
# the tune, if it is one: a guitar and a soft voice of a synth, a handful of notes with rests as long as they are
LT={2:'D5:10 r:2 F5:4 | G5:12 r:4 | r:4 G5:4 F5:4 D5:4 | Eb5:12 r:4 | r:4 C5:4 Eb5:4 G5:4 | F5:10 r:2 D5:4 | E5:12 r:4 | D5:8 r:8',3:'r:8 F#5:4 A5:4 | G5:10 r:2 E5:4 | F#5:12 r:4 | E5:6 C5:6 r:4 | r:8 F#5:4 A5:4 | B5:10 r:2 G5:4 | E5:8 C5:4 B4:4 | D5:12 r:4'}
for si,x in LT.items():
    L=tune(x,si*8,'tune'); whisper(L,'tune',1.,-.05); pluck([dict(e,m=e['m']-12,len=min(e['len']*1.3,16)) for e in L],'emi','gtr2',Player(.012,.008),1.,.2,1.,3600,.35)
exec(open(HERE+'mixdown.py').read()); hall=room(4.2,.04,.8,31); small=room(.7,.01,.8,32)
Z['ep']=echo(eq(Z['ep'],('hp',210,0,0),('pk',380,.8,-4),('hs',2600,.7,-5)),6,.32,.24,3000); Z['sheen']=eq(Z['sheen'],('hp',700,0,0),('hs',5000,.7,2)); Z['warm']=eq(Z['warm'],('hp',90,0,0),('pk',300,.8,-3)); Z['bass']=eq(Z['bass'],('hp',32,0,0))
Z['swp']=eq(Z['swp'],('hp',330,0,0),('pk',480,.7,-4),('hs',3500,.7,2)); Z['sst']=eq(Z['sst'],('hp',480,0,0),('hs',4000,.7,3)); Z['cry']=echo(eq(Z['cry'],('hp',900,0,0)),3,.5,.7,6500); Z['twk']=echo(eq(Z['twk'],('hp',900,0,0),('hs',4000,.7,3)),3,.45,.5,6000); Z['casc']=echo(eq(Z['casc'],('hp',500,0,0),('hs',3000,.7,-4)),6,.38,.4,2600); Z['pulse']=eq(Z['pulse'],('hp',1000,0,0))
Z['tune']=echo(eq(Z['tune'],('hp',250,0,0),('hs',3000,.7,-2)),6,.36,.42,3800); Z['gtr2']=echo(eq(Z['gtr2'],('hp',190,0,0),('pk',350,.9,-2),('hs',2600,.7,-3)),6,.36,.45,3200)
Z['shk']=eq(Z['shk'],('hp',7000,0,0)); Z['mhh']=eq(Z['mhh'],('hp',8000,0,0)); Z['mkk']=eq(Z['mkk'],('hp',55,0,0),('lp',400,0,0))
#        level   room  hall
LV.update({'ep':(-20.5,.03,.42),'sheen':(-31.,.02,.5),'warm':(-27.,.03,.2),'bass':(-19.,.02,0),'sub':(-19.5,0,0),'swp':(-26.,0,.45),'sst':(-28.5,0,.55),'cry':(-34.,.01,.7),'twk':(-33.,.02,.6),'casc':(-33.5,0,.95),'pulse':(-36.5,.01,.5),'tune':(-24.5,.02,.42),'gtr2':(-22.5,.04,.34),'shk':(-33.,.03,.05),'mhh':(-34.,.02,.06),'tck':(-37.,.03,.2),'mkk':(-27.,.02,0)})
def round_off(x,ms=14,amt=.75): # takes the point off each strike: turns down whatever jumps ahead of its own recent level
    k=np.abs(x).max(1); H=64; m=len(k)//H; p=np.sqrt((k[:m*H].reshape(m,H)**2).mean(1))+1e-6; slow=np.copy(p); c=np.exp(-H/SR/(ms/1000*4)); y=0.
    for i in range(m): y=max(p[i]*0+y*c+(1-c)*p[i],p[i]*.0); slow[i]=y
    g=np.minimum(1,(slow*1.6+1e-6)/p)**amt; g=np.convolve(g,np.ones(5)/5,'same'); return (x*np.interp(np.arange(len(x)),np.arange(m)*H,g)[:,None]).astype(np.float32)
for k,g in (('ep',.36),('gtr2',.5)): lo_=signal.sosfiltfilt(signal.butter(2,1300,'lp',fs=SR,output='sos'),Z[k],axis=0).astype(np.float32); Z[k]=round_off(lo_,20,.4)+round_off(Z[k]-lo_,14,1.)*g
WIDE={'cry','casc','pulse','tune','gtr2','twk','sheen'}
for k in Z:
    if k not in('bass','sub'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*(.85 if k in WIDE else .5)).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
