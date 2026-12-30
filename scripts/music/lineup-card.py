import json,os
# The quick layer that goes over stand-by.py: the same length to the sample, exactly twice the speed, on the same chords. No bar leans
# on the one before it, so it can come in or drop out on any of them. Drum machine, a bass that jumps octaves, soft synth brass
NAME='lineup-card'; KEYS=['fmp','lat','cry','sbr']; TEMPO=172; FORM='AABA'; SOFT=STRICT=True
SRC=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'stand-by.py')).read(); exec(next(l for l in SRC.split('\n') if l.startswith('CH=')))
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=16,ev=[]) for s in FORM for b in range(16)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]
BASS=[[(3,0,1.6),(6,12,1.4),(10,0,1.6),(11,12,1.),(14,12,1.4)],[(2,12,1.4),(6,0,1.6),(8,12,1.2),(11,7,1.2),(14,12,1.4)]]
for ci,c in enumerate(chs):
    r,bs,ns=parse(c); prev=v=voiced(ns,prev,58,76); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo
    for h in (0,1):
        bi=ci*2+h; at=bi*16; ph=bi%16
        for q,iv,l in BASS[h]: # it leaves the first beat to the long note underneath
            m=lo+iv; e=pick(I['lat'],m,1); g=(.95 if iv else 1.)*rng.uniform(.94,1.04); add('bass',tone(render(e,m,l*S16,.04,0,.002),2600 if iv else 1500),T(at+q),g)
        # brass, with the lid on: a long note opening up, then an answer of two short ones
        if ci%2==0 and h==0:
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); y=render(e,m,14*S16,.35,0,.09,rng.normal(0,4)); n=len(y); mix=np.interp(np.arange(n)/SR,[0,6*S16,14*S16],[0,1,.35])[:,None]; add('brs',(tone(y,700)*(1-mix)+tone(y,2300)*mix).astype(np.float32),T(at),.9,(-.35,0,.35)[j])
        if ci%2==1 and h==1:
            for q,l,g in ((6,1.6,.85),(10,3.2,1.)):
                for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.09,0,.008,rng.normal(0,4)),2100),T(at+q),g,(-.35,0,.35)[j])
        # the chord chopped small on the electric piano, and the pulse of bells the slow piece ends on
        for q in ((2,7,12) if h==0 else (4,9)):
            for j,m in enumerate(v): e=pick(I['fmp'],m,.2); add('ep',tone(render(e,m,1.5*S16,.08,.01,.008),3000),T(at+q),.8*rng.uniform(.88,1.05),-.3+.2*j)
        for i in range(0,16,2): m=v[(3,1,2,1)[(i//2)%4]]+12; e=pick(I['cry'],m,1); add('pulse',tone(render(e,m,.08,.1,0,.003),5000),T(at+i),(1. if i%8==0 else .62),-.4 if i%4 else .4)
        # drums: a machine playing it straight, with a drummer's ghost notes between
        last_=ph in(7,15)
        for i,g in ((0,.9),(10,.8))+(((7,.5),) if h else ()): machine('mkk','Kick06',at+i,g,1.,0,1.5,.22)
        for i in (4,12): machine('msn','Snare14',at+i,.8,1.,.03,2.); hit('snare',at+i,.22,.35,.3,.05,0)
        for i,g in ((7,.12),(9,.13),(15,.15))+(((2,.09),) if h else ()): hit('snare',at+i,g*rng.uniform(.85,1.15),.4,.25,.05,.001)
        for i in range(0,16,2): machine('mhh','ClosedHiHat01-01',at+i,(.8 if i%4==2 else .5)*rng.uniform(.9,1.08),1.,.25,4,.05)
        for i in range(16): shake(at+i,(.4 if i%4==2 else .25)*rng.uniform(.85,1.12),1.,-.35)
        if h: machine('moh','OpenHiHat02-01',at+14,.6,1.,.3,3,.16)
        if last_: [machine('mtm',k,at+i,g,1.,pn,3) for k,i,g,pn in (('HighTom02-01',11,.4,.4),('MidTom02-01',13,.5,.05),('LowTom02-01',14,.55,-.35))]
        if ph==0: machine('mcy','Cymbal01-01',at,.5,1.,-.3)
exec(open(HERE+'mixdown.py').read()); hall=room(2.2,.025,.8,41); small=room(.5,.008,.9,42); gate=room(.9,.004,1.,23); gate=(gate*(np.arange(len(gate))/SR<.2)[:,None]).astype(np.float32)
Z['msn']=eq(Z['msn'],('hp',220,0,0),('lp',8000,0,0)); Z['msn']=(Z['msn']*.75+wet(Z['msn'],gate)*.6).astype(np.float32); Z['mkk']=eq(Z['mkk'],('hp',45,0,0),('pk',2500,.9,4)); Z['mhh']=eq(Z['mhh'],('hp',7000,0,0)); Z['moh']=eq(Z['moh'],('hp',6000,0,0)); Z['shk']=eq(Z['shk'],('hp',6000,0,0)); Z['over']=eq(Z['over'],('hp',300,0,0),('lp',9000,0,0)); Z['snare']=eq(Z['snare'],('hp',250,0,0))
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',110,.8,1.5),('pk',900,.9,3)),-24,3,.005,.09); Z['brs']=echo(eq(Z['brs'],('hp',220,0,0),('pk',450,.8,-3)),6,.25,.2,2200); Z['ep']=echo(eq(Z['ep'],('hp',260,0,0)),3,.3,.25,3000); Z['pulse']=eq(Z['pulse'],('hp',1000,0,0)); Z['mtm']=eq(Z['mtm'],('hp',90,0,0))
LV.update({'bass':(-19.,.02,0),'brs':(-22.5,.03,.4),'ep':(-25.5,.05,.2),'pulse':(-33.,.02,.4),'mkk':(-17.5,.02,0),'msn':(-22.,.05,.12),'snare':(-31.,.12,.06),'over':(-34.,.08,.08),'mhh':(-31.,.03,.04),'moh':(-35.,.04,.1),'shk':(-33.,.04,.04),'mtm':(-24.,.05,.2),'mcy':(-31.,.02,.3)})
for k in Z:
    if k not in('bass','mkk'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.7).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
