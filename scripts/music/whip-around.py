import json,os
# The livelier half of the game-day pair, over early-window.py: same length, same chords, same easy pace (counted at double, for a finer
# grid). A picked guitar and a bass that skips, claps under the snare, and brass that answers instead of leading
NAME='whip-around'; KEYS=['fmp','lat','sbr','emi','cal']; TEMPO=184; FORM='ABAC'; SOFT=STRICT=True
exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'early-window.py')).read().split('\n') if l.startswith('CH=')))
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=16,ev=[]) for s in FORM for b in range(16)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]
BASS=[[(6,12,2.6),(12,0,4),(20,0,3),(26,12,3)],[(6,0,4),(14,12,3),(20,7,3),(28,12,3)]]
for ci,c in enumerate(chs):
    s=FORM[ci//8]; r,bs,ns=parse(c); prev=v=voiced(ns,prev,59,77); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo; at=ci*32; h=ci%2; ph=ci%8
    for q,iv,l in BASS[h]: m=lo+iv; e=pick(I['lat'],m,1); add('bass',tone(render(e,m,l*S16,.07,0,.008),1900 if iv else 1100),T(at+q),(.85 if iv else 1.)*rng.uniform(.94,1.04))
    for q,k in (((4,1),(10,3),(16,2),(22,1),(28,3)) if h==0 else ((4,2),(10,1),(18,3),(26,2))): e=pick(I['emi'],v[k],.35); add('gtr2',tone(render(e,v[k],3.4*S16,.12,.002,.006),3000),T(at+q)+rng.normal(0,.003),(.85 if q%8==4 else .65)*rng.uniform(.9,1.08),.45)
    for q,l in (((14,5),) if h==0 else ((4,3),(20,5))):
        for j,m in enumerate(v): e=pick(I['fmp'],m,.2); add('ep',tone(render(e,m,l*S16,.15,.01,.014),2700),T(at+q),.8*rng.uniform(.88,1.05),-.3+.2*j)
    # brass: every other bar, two notes and a longer one, rising on the last time round
    if ph in(1,3,5,7):
        for q,l,g in (((6,3,.75),(12,3,.8),(18,10,.95)) if ph in(3,7) else ((18,3.4,.75),(24,7,.85))):
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.22,0,.025,rng.normal(0,4)),1800),T(at+q),g,(-.35,0,.35)[j])
    if s!='A' and h==0:
        for j,m in enumerate(v[2:]): e=pick(I['cal'],m,1); add('calm',tone(render(e,m,28*S16,.8,0,.3,rng.normal(0,4)),2200),T(at),.8,(-.3,.3)[j])
    last_=ph==7
    for i,g in ((0,.9),(12,.6),(20,.75)): machine('mkk','Kick06',at+i,g,1.,0,1,.26)
    for i in (8,24): machine('msn','Snare14',at+i,.62,1.,.03,2.); machine('clp','Clap01',at+i,.6,1.,-.1,0,.2); hit('snare',at+i,.18,.3,.3,.05,0)
    if h: hit('snare',at+30,.11,.35,.25,.05,.001)
    for i in range(0,32,4): machine('mhh','ClosedHiHat02-01' if i%8==4 else 'ClosedHiHat01-01',at+i,(.62 if i%8==4 else .45)*rng.uniform(.9,1.08),1.,.25,4,.07)
    for i in range(0,32,2): shake(at+i,(.34 if i%8==4 else .24 if i%4==0 else .14)*rng.uniform(.85,1.12),1.,-.35)
    if last_: [machine('mtm',k,at+i,g,1.,pn,2) for k,i,g,pn in (('MidTom02-01',26,.4,.2),('LowTom02-01',29,.45,-.3))]
    if ph==0: machine('mcy','Cymbal01-01',at,.45,1.,-.3)
exec(open(HERE+'mixdown.py').read()); hall=room(2.2,.025,.8,61); small=room(.5,.008,.9,62); gate=room(.9,.004,1.,23); gate=(gate*(np.arange(len(gate))/SR<.2)[:,None]).astype(np.float32)
Z['msn']=eq(Z['msn'],('hp',220,0,0),('lp',7000,0,0)); Z['msn']=(Z['msn']*.75+wet(Z['msn'],gate)*.5).astype(np.float32); Z['clp']=eq(Z['clp'],('hp',500,0,0),('lp',6500,0,0)); Z['mkk']=eq(Z['mkk'],('hp',45,0,0),('pk',2500,.9,3)); Z['mhh']=eq(Z['mhh'],('hp',7000,0,0)); Z['shk']=eq(Z['shk'],('hp',6000,0,0)); Z['over']=eq(Z['over'],('hp',300,0,0),('lp',9000,0,0)); Z['snare']=eq(Z['snare'],('hp',250,0,0))
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',110,.8,1.5),('pk',900,.9,3)),-24,3,.005,.09); Z['brs']=echo(eq(Z['brs'],('hp',220,0,0),('pk',450,.8,-3)),6,.25,.2,2200); Z['ep']=echo(eq(Z['ep'],('hp',260,0,0)),3,.3,.25,3000); Z['gtr2']=soften(echo(eq(Z['gtr2'],('hp',220,0,0)),6,.34,.35,3000),.6); Z['calm']=eq(Z['calm'],('hp',300,0,0)); Z['mtm']=eq(Z['mtm'],('hp',90,0,0))
LV.update({'bass':(-19.5,.02,0),'brs':(-24.5,.03,.4),'ep':(-26.5,.05,.2),'gtr2':(-25.,.05,.25),'calm':(-30.,.02,.5),'mkk':(-18.,.02,0),'msn':(-24.,.05,.12),'clp':(-29.,.06,.18),'snare':(-32.,.12,.06),'over':(-35.,.08,.08),'mhh':(-32.,.03,.04),'shk':(-33.,.04,.04),'mtm':(-25.,.05,.2),'mcy':(-32.,.02,.3)})
for k in Z:
    if k not in('bass','mkk'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.7).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
