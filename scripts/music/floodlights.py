import json,os
# The night games: the calm half of the primetime pair (final-drive.py goes over it). The one with nothing in it but synths: a low
# pattern turning over as its lid opens and closes, wide slow chords, and one deep voice with the tune
NAME='floodlights'; KEYS=['sbl','lat','swp','sst','sbr','cal']; TEMPO=100; FORM='AABC'; SOFT=STRICT=True
CH={'A':'Cmaj9/E Bm7/E Gmaj7/E Bm7/E Cmaj9/E Bm7/E Fmaj7/A Am9/D','B':'Ebmaj7/F Cm9/F Abmaj7/Bb Fm9/Bb Fmaj7/G Dm9/G Am9/D Bm7/E','C':'Am9/D Bm7/E Cmaj7/D Bm7/E Fmaj7/G Em9/A Fmaj7/A Bm7/A'}
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]; hb=Player(0,.006)
SEQ=[0,2,1,3,0,2,3,1]
for bi,c in enumerate(chs):
    s=FORM[bi//8]; b=bi%8; at=bi*16; r,bs,ns=parse(c); prev=v=voiced(ns,prev,55,73); first=bi==0
    if b%2==0: # brass, so far off it's only a colour
        for j,m in enumerate(v): e=pick(I['sbr'],m,1); add('far',tone(shape(render(e,m,15*S16,1.6,0,.9,rng.normal(0,5)),15*S16,.4,1.,.4),900),T(at)-.05*(at>0),.8,-.45+.3*j)
    if not first: # the low synth: eighths, an octave under the chord, brighter and duller again over eight bars
        for i,k in enumerate(SEQ):
            z=(b*8+i)/64; m=v[k]-12; g=(.85 if i%4==0 else .55)*rng.uniform(.93,1.06)*min(1,(bi*8+i-7)/16); e=pick(I['sbl'],m,1); add('seq',tone(render(e,m,1.3*S16,.14,.004,.008),600+1500*np.sin(np.pi*z)**2),T(at+i*2),g,(-.3,.3,-.1,.1)[k])
    lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo
    for q,l,g in ((0,11,1.),)+(((12,3.5,.45),) if b%4==3 else ()): e=pick(I['lat'],lo,1); add('bass',tone(render(e,lo,l*S16,.18,0,.02 if at+q else .12),700 if at+q else 300),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    for m,pn in ((v[0],-.35),(v[2],.35)): e=pick(I['swp'],m,1); add('swp',shape(render(e,m,16*S16,1.4,0,.9),16*S16,.55,1.,.6),T(at)-.15*(at>0),1.,pn)
    if bi>=4:
        for m,pn in ((v[3],.25),(v[1]+12,-.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,15*S16,1.3,0,1.1,rng.normal(0,4)),15*S16,.4,1.,.5),4200),T(at)-.1,1.,pn)
    if bi>=len(chs)-4: # the pattern doubles itself an octave up and grows, for the quick half to come in on
        for i in range(0,16,2): z=(bi-(len(chs)-4))*16+i; m=v[SEQ[i//2]]; e=pick(I['sbl'],m,1); add('pulse',tone(render(e,m,.1,.12,.002,.006),900+1300*z/64),T(at+i+1),.3+.6*z/64,-.35 if i%4 else .35)
    if bi>=4:
        up=1. if bi>=8 else .5+.125*(b-4)
        for i in (2,6,10,14): machine('mhh','ClosedHiHat01-01',at+i,.55*up*rng.uniform(.92,1.05),1.,.25,3,.05)
    if bi>=8: machine('mkk','Kick06',at,.6,1.,0,1,.2); machine('mkk','Kick06',at+3,.34,1.,0,1,.2)
LT={1:'B4:16 | A4:10 F#4:6 | G4:16 | F#4:16 | E4:10 G4:6 | F#4:16 | E4:10 C5:6 | B4:16',3:'r:8 B4:4 C5:4 | D5:10 r:2 F#5:4 | E5:12 r:4 | r:4 F#5:4 A5:4 D5:4 | C5:10 r:2 E5:4 | G5:12 r:4 | r:4 E5:4 C5:4 A4:4 | B4:12 r:4'}
for si,x in LT.items(): L=tune(x,si*8,'tune'); reed(L,'cal','tune',Player(0,.004),1.,0,cut=1900); reed(L,'sbl','low',Player(.008,.004),.8,0,oc=-12,cut=800)
exec(open(HERE+'mixdown.py').read()); hall=room(4.4,.045,.8,71); small=room(.7,.01,.8,52)
Z['far']=eq(Z['far'],('hp',200,0,0),('pk',400,.8,-3)); Z['low']=eq(Z['low'],('hp',110,0,0)); Z['seq']=soften(echo(eq(Z['seq'],('hp',130,0,0),('pk',350,.8,-2)),3,.32,.25,2000),.7); Z['bass']=eq(Z['bass'],('hp',32,0,0)); Z['swp']=eq(Z['swp'],('hp',330,0,0),('pk',480,.7,-4),('hs',3500,.7,2)); Z['sst']=eq(Z['sst'],('hp',480,0,0),('hs',4000,.7,3))
Z['pulse']=echo(eq(Z['pulse'],('hp',300,0,0)),3,.35,.3,3000); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0),('hs',3000,.7,-2)),6,.34,.42,3800)
Z['mhh']=eq(Z['mhh'],('hp',8000,0,0)); Z['mkk']=eq(Z['mkk'],('hp',55,0,0),('lp',400,0,0))
LV.update({'seq':(-20.5,.02,.16),'far':(-25.,0,.55),'bass':(-19.5,.02,0),'sub':(-18.5,0,0),'swp':(-24.,0,.5),'sst':(-28.5,0,.55),'pulse':(-30.,.02,.3),'tune':(-23.,.02,.42),'low':(-27.,.02,.2),'mhh':(-35.,.02,.08),'tck':(-37.,.03,.2),'mkk':(-24.,.02,0)})
for k in Z:
    if k not in('bass','sub'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*(.5 if k in('swp','sst') else .8)).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
