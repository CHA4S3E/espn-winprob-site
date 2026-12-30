import json,os
# The livelier half of the primetime pair, over floodlights.py: same length, same chords. A steady kick on every beat, a bass on the gaps
# between them, a big snare that shuts like a door, and wide synth brass
NAME='final-drive'; KEYS=['lat','sbr','sbl']; TEMPO=200; FORM='AABC'; SOFT=STRICT=True
exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'floodlights.py')).read().split('\n') if l.startswith('CH=')))
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=16,ev=[]) for s in FORM for b in range(16)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]
BASS=[[(4,0,3),(12,0,3),(20,12,3),(28,0,3)],[(4,0,3),(12,12,3),(20,0,3),(28,7,3)]]
for ci,c in enumerate(chs):
    s=FORM[ci//8]; r,bs,ns=parse(c); prev=v=voiced(ns,prev,55,73); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo; at=ci*32; h=ci%2; ph=ci%8
    for q,iv,l in BASS[h]: m=lo+iv; e=pick(I['lat'],m,1); add('bass',tone(render(e,m,l*S16,.07,0,.008),1900 if iv else 1100),T(at+q),(.85 if iv else 1.)*rng.uniform(.94,1.04))
    for i in range(0,32,2): k=(0,1,2,3,2,1)[(i//2+ci)%6]; m=v[k]+12; e=pick(I['sbl'],m,1); add('arp',tone(render(e,m,1.2*S16,.1,.003,.006),1500),T(at+i),(.75 if i%8==0 else .48),(-.5,.5)[(i//2)%2])
    # brass, low and with the lid nearly shut: it opens over a bar and a half, and answers itself once in eight
    if ph in(0,2,4):
        for j,m in enumerate((v[0],v[2],v[3])): e=pick(I['sbr'],m,1); y=render(e,m,42*S16,.8,0,.3,rng.normal(0,4)); n=len(y); mix=np.interp(np.arange(n)/SR,[0,22*S16,42*S16],[0,1,.2])[:,None]; add('brs',(tone(y,500)*(1-mix)+tone(y,1700)*mix).astype(np.float32),T(at),.9,(-.35,0,.35)[j])
    if ph in(6,7):
        for q,l,g in (((20,8,.8),) if ph==6 else ((4,3.4,.75),(10,14,.95))):
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.25,0,.03,rng.normal(0,4)),1700),T(at+q),g,(-.35,0,.35)[j])
    last_=ph==7
    for i in (0,8,16,24): machine('mkk','Kick06',at+i,.9 if i%16==0 else .8,1.,0,1,.22)
    for i in (8,24): machine('msn','Snare14',at+i,.75,1.,.03,-1.)
    for i in (4,12,20,28): machine('mhh','OpenHiHat02-01',at+i,.55*rng.uniform(.93,1.05),1.,.2,3,.1)
    for i in (0,8,16,24): machine('mhh','ClosedHiHat01-01',at+i,.35,1.,.2,3,.05)
    if h: machine('mtm','LowTom02-01',at+27,.4,1.,-.25,0)
    if last_: [machine('mtm',k,at+i,g,1.,pn,2) for k,i,g,pn in (('MidTom02-01',26,.4,.2),('LowTom02-01',29,.45,-.3))]
    if ph==0: machine('mcy','Cymbal01-01',at,.45,1.,-.3)
exec(open(HERE+'mixdown.py').read()); hall=room(2.8,.03,.8,81); small=room(.5,.008,.9,62); gate=room(.9,.004,1.,23); gate=(gate*(np.arange(len(gate))/SR<.26)[:,None]).astype(np.float32)
Z['msn']=eq(Z['msn'],('hp',220,0,0),('lp',7000,0,0)); Z['msn']=(Z['msn']*.75+wet(Z['msn'],gate)*.8).astype(np.float32); Z['mkk']=eq(Z['mkk'],('hp',45,0,0),('pk',2500,.9,3)); Z['mhh']=eq(Z['mhh'],('hp',7000,0,0)); Z['arp']=echo(eq(Z['arp'],('hp',350,0,0)),3,.35,.3,2600)
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',110,.8,1.5),('pk',900,.9,3)),-24,3,.005,.09); Z['brs']=echo(eq(Z['brs'],('hp',220,0,0),('pk',450,.8,-3)),6,.25,.2,2200); Z['mtm']=eq(Z['mtm'],('hp',90,0,0))
LV.update({'bass':(-19.,.02,0),'brs':(-22.5,.02,.45),'arp':(-28.,.02,.25),'mkk':(-18.,.02,0),'msn':(-22.5,.04,.2),'mhh':(-33.,.03,.05),'mtm':(-27.,.05,.25),'mcy':(-32.,.02,.35)})
for k in Z:
    if k not in('bass','mkk'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.7).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
