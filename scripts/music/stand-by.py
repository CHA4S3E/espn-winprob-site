import json,os
# Room tone with chords in it: one low note a bar that hardly moves, colours drifting over it, a shimmer of hats, and a lot of air.
# At 86 it's half the speed of the lively ones, so either can be laid over the other
NAME='stand-by'; KEYS=['fmp','upr','emi','lat','swp','cry','sst']; TEMPO=86; FORM='AABA'; SOFT=True
CH={'A':'Gmaj9 Cmaj9/G Gmaj9 A6/G Gmaj9 Cmaj9/G Em9 D9s','B':'Bbmaj9/G Cmaj9/G Gmaj9 Gmaj9 Ebmaj9 F6 Gmaj9 D9s'}
json.dump(dict(tempo=TEMPO,swing=.05,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]; hb=Player(0,.006)
for bi,c in enumerate(chs):
    s=FORM[bi//8]; b=bi%8; at=bi*16; r,bs,ns=parse(c); prev=v=voiced(ns,prev,58,76)
    # the electric piano: a chord let go and left to ring, then a note or two of it as it fades
    for j,m in enumerate(v): e=pick(I['fmp'],m,.35); add('ep',tone(render(e,m,(13 if b%2==0 else 9)*S16,1.1,0,.004,rng.normal(0,3)),3400),T(at)+hb()+j*.022,rng.uniform(.8,.95),-.25+.16*j)
    for q,k,g in (((7,3,.55),(10,1,.42)) if b%2==0 else ((6,2,.5),(11,3,.5),(14,0,.36))): e=pick(I['fmp'],v[k]+(12 if v[k]<67 else 0),.2); add('ep',tone(render(e,v[k]+(12 if v[k]<67 else 0),5*S16,.9,0,.003),3800),T(at+q)+hb(),g,.3 if q%2 else -.2)
    w=48+(bs-48)%12; w=w-12 if w>55 else w
    for m,g in ((w,.8),(w+7,.45)): e=pick(I['fmp'],m,.3); add('warm',tone(render(e,m,12*S16,1.2,0,.01),1400),T(at)+.01,g,-.1)
    # one deep note, and sometimes the breath before it
    lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo
    for q,l,g in ((0,7,1.),)+(((14,1.6,.45),) if b%2 else ((10,2.5,.5),) if b%4==2 else ()): e=pick(I['lat'],lo,1); add('bass',tone(render(e,lo,l*S16,.18,0,.006),900),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    # air: a slow sweep and a thin line of strings, coming and going like breathing
    for m,pn in ((v[0],-.35),(v[2],.35)): e=pick(I['swp'],m,1); add('swp',shape(render(e,m,16*S16,1.4,0,.9),16*S16,.5,1.,.55),T(at)-.15,1.,pn)
    if bi>=4:
        for m,pn in ((v[3],.25),(v[1]+12,-.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,15*S16,1.3,0,1.1,rng.normal(0,4)),15*S16,.4,1.,.5),3800),T(at)-.1,1.,pn)
    # a few drops of light, never in the same place twice
    if bi>=8 or b>=6:
        for k,q in enumerate(sorted(rng.choice((2,3,5,9,12,13,15),2 if b%2 else 3,replace=False))): m=v[int(rng.integers(4))]+12; m=m+12 if m<76 else m; g=rng.uniform(.45,.85); pn=rng.uniform(-.7,.7); e=pick(I['cry'],m,1); add('cry',render(e,m,.6,.6,0,.001),T(at+int(q)),g,pn); e=pick(I['upr'],m,.1); add('twk',tone(render(e,m,1.,.5,0,.001),4200),T(at+int(q))+.004,g,pn)
    # a shimmer of hats and a shaker, and one soft click a bar
    if bi>=8 or b>=4:
        up=1. if bi>=8 else .5+.125*(b-4)
        for i in range(16): shake(at+i,(.42 if i%4==2 else .3 if i%2==0 else .24)*rng.uniform(.75,1.15)*up,1.,-.35)
        for i in range(2,16,4): machine('mhh','ClosedHiHat01-01',at+i,.6*up*rng.uniform(.85,1.1),1.,.3)
    if bi>=8:
        wood(at+12,.5,'claves_pp*',1.,.25); machine('mkk','Kick06',at,.55)
# the tune, if it is one: a guitar and a soft voice of a synth, a handful of notes with rests as long as they are
LT={2:'D5:12 r:4 | r:8 E5:8 | D5:14 r:2 | r:16 | Bb4:10 r:2 D5:4 | C5:12 r:4 | r:4 B4:6 D5:6 | A4:14 r:2',3:'r:16 | r:8 G5:4 E5:4 | F#5:14 r:2 | r:16 | r:8 D5:8 | E5:12 r:4 | r:4 G5:12 | F#5:4 E5:10 r:2'}
for si,x in LT.items():
    L=tune(x,si*8,'tune'); whisper(L,'tune',1.,-.05); pluck([dict(e,m=e['m']-12,len=min(e['len']*1.3,16)) for e in L],'emi','gtr2',Player(.012,.008),1.,.2,1.,3400,.45)
exec(open(HERE+'mixdown.py').read()); hall=room(4.2,.04,.8,31); small=room(.7,.01,.8,32)
Z['ep']=echo(eq(Z['ep'],('hp',170,0,0),('pk',380,.8,-2.5)),6,.38,.3,2600); Z['bass']=eq(Z['bass'],('hp',32,0,0)); Z['swp']=eq(Z['swp'],('hp',220,0,0),('pk',420,.7,-3),('lp',6500,0,0)); Z['sst']=eq(Z['sst'],('hp',380,0,0)); Z['cry']=echo(eq(Z['cry'],('hp',700,0,0),('lp',6500,0,0)),3,.55,.8,4000); Z['twk']=echo(eq(Z['twk'],('hp',600,0,0)),3,.5,.6,4000); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0),('hs',3000,.7,-4)),6,.45,.45,2800); Z['gtr2']=echo(eq(Z['gtr2'],('hp',160,0,0)),6,.45,.5,2600); Z['shk']=eq(Z['shk'],('hp',2500,0,0),('lp',11000,0,0)); Z['wood']=eq(Z['wood'],('hp',500,0,0),('lp',3800,0,0))
LV.update({'ep':(-20.5,.05,.34),'bass':(-19.,.02,0),'sub':(-19.5,0,0),'swp':(-24.5,0,.45),'sst':(-28.5,0,.55),'cry':(-31.5,.03,.6),'twk':(-31.5,.03,.6),'tune':(-28.,.02,.55),'gtr2':(-26.,.04,.45),'shk':(-29.5,.08,.08),'mhh':(-31.,.06,.1),'warm':(-22.,.04,.25),'mkk':(-22.,.03,.02),'wood':(-34.,.1,.5)})
for k in Z:
    if k not in('bass','sub'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.45).astype(np.float32)
finish()
