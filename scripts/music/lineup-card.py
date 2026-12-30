import json,os
# The livelier layer that goes over stand-by.py: the same length to the sample, on the same chords, at the same easy 86 (it's counted at
# 172 only so there's a finer grid to place things on). It can come in or drop out on any bar. Drum machine, a bass that jumps octaves,
# soft synth brass
NAME='lineup-card'; KEYS=['fmp','lat','sbr']; TEMPO=172; FORM='AABA'; SOFT=STRICT=True
SRC=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'stand-by.py')).read(); exec(next(l for l in SRC.split('\n') if l.startswith('CH=')))
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=16,ev=[]) for s in FORM for b in range(16)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]
BASS=[[(6,0,4),(12,12,3),(20,0,5),(28,12,3)],[(6,12,3),(12,0,4),(22,7,3),(28,12,3)]]
for ci,c in enumerate(chs): # one of these is a whole bar of the slow piece: 32 steps, a beat every 8
    r,bs,ns=parse(c); prev=v=voiced(ns,prev,58,76); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo; at=ci*32; h=ci%2; ph=ci%8
    for q,iv,l in BASS[h]: # it leaves the first beat to the long note underneath
        m=lo+iv; e=pick(I['lat'],m,1); add('bass',tone(render(e,m,l*S16,.07,0,.008),1900 if iv else 1100),T(at+q),(.85 if iv else 1.)*rng.uniform(.94,1.04))
    # brass, with the lid on: a long note opening up, then an answer of two
    if h==0:
        for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); y=render(e,m,26*S16,.6,0,.2,rng.normal(0,4)); n=len(y); mix=np.interp(np.arange(n)/SR,[0,12*S16,26*S16],[0,1,.3])[:,None]; add('brs',(tone(y,650)*(1-mix)+tone(y,2000)*mix).astype(np.float32),T(at),.9,(-.35,0,.35)[j])
    else:
        for q,l,g in ((12,3.4,.8),(20,8,.95)):
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.2,0,.02,rng.normal(0,4)),1800),T(at+q),g,(-.35,0,.35)[j])
    # a few chords on the electric piano, between the beats
    for q,l in (((4,3),(14,4)) if h==0 else ((4,3),(18,5))):
        for j,m in enumerate(v): e=pick(I['fmp'],m,.2); add('ep',tone(render(e,m,l*S16,.15,.01,.012),2800),T(at+q),.8*rng.uniform(.88,1.05),-.3+.2*j)
    # drums: snare on two and four, hats in eighths, and only a breath in between
    last_=ph in(3,7)
    for i,g in ((0,.9),(20,.75))+(((14,.45),) if h else ()): machine('mkk','Kick06',at+i,g,1.,0,1,.26)
    for i in (8,24): machine('msn','Snare14',at+i,.75,1.,.03,1.); hit('snare',at+i,.2,.35,.3,.05,0)
    for i,g in ((18,.1),)+(((30,.11),) if h else ()): hit('snare',at+i,g*rng.uniform(.85,1.15),.35,.25,.05,.001)
    for i in range(0,32,4): machine('mhh','ClosedHiHat01-01',at+i,(.72 if i%8==4 else .45)*rng.uniform(.9,1.08),1.,.25,4,.06)
    for i in range(0,32,2): shake(at+i,(.34 if i%8==4 else .24 if i%4==0 else .15)*rng.uniform(.85,1.12),1.,-.35)
    if h: machine('moh','OpenHiHat02-01',at+28,.5,1.,.3,3,.2)
    if ph==7: [machine('mtm',k,at+i,g,1.,pn,2) for k,i,g,pn in (('MidTom02-01',26,.4,.2),('LowTom02-01',29,.45,-.3))]
    if ph==0: machine('mcy','Cymbal01-01',at,.45,1.,-.3)
exec(open(HERE+'mixdown.py').read()); hall=room(2.2,.025,.8,41); small=room(.5,.008,.9,42); gate=room(.9,.004,1.,23); gate=(gate*(np.arange(len(gate))/SR<.2)[:,None]).astype(np.float32)
Z['msn']=eq(Z['msn'],('hp',220,0,0),('lp',8000,0,0)); Z['msn']=(Z['msn']*.75+wet(Z['msn'],gate)*.6).astype(np.float32); Z['mkk']=eq(Z['mkk'],('hp',45,0,0),('pk',2500,.9,4)); Z['mhh']=eq(Z['mhh'],('hp',7000,0,0)); Z['moh']=eq(Z['moh'],('hp',6000,0,0)); Z['shk']=eq(Z['shk'],('hp',6000,0,0)); Z['over']=eq(Z['over'],('hp',300,0,0),('lp',9000,0,0)); Z['snare']=eq(Z['snare'],('hp',250,0,0))
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',110,.8,1.5),('pk',900,.9,3)),-24,3,.005,.09); Z['brs']=echo(eq(Z['brs'],('hp',220,0,0),('pk',450,.8,-3)),6,.25,.2,2200); Z['ep']=echo(eq(Z['ep'],('hp',260,0,0)),3,.3,.25,3000); Z['mtm']=eq(Z['mtm'],('hp',90,0,0))
LV.update({'bass':(-19.,.02,0),'brs':(-23.5,.03,.4),'ep':(-25.5,.05,.2),'mkk':(-17.5,.02,0),'msn':(-22.,.05,.12),'snare':(-31.,.12,.06),'over':(-34.,.08,.08),'mhh':(-31.,.03,.04),'moh':(-35.,.04,.1),'shk':(-33.,.04,.04),'mtm':(-24.,.05,.2),'mcy':(-31.,.02,.3)})
for k in Z:
    if k not in('bass','mkk'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.7).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
