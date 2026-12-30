import json,os
# The livelier half of the Family League pair, over porch-light.py: same length, same chords, same easy lilt (counted at double, for a
# finer grid). A bouncing bass, bright synth brass answering, chords on the off beats, and a drum machine with the claps left in
NAME='full-house'; KEYS=['sbr']; TEMPO=160; FORM='ABAC'; SOFT=STRICT=True; SWAY=.22
exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'porch-light.py')).read().split('\n') if l.startswith('CH=')))
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=16,ev=[]) for s in FORM for b in range(16)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); sway(SWAY,2)
prev=None; chs=[c for s in FORM for c in CH[s].split()]
BASS=[[(6,12,2.4),(12,0,3.4),(18,7,2),(22,12,2.4),(28,0,3)],[(6,12,2.4),(12,0,3.4),(20,0,3),(26,12,2),(30,7,1.8)]]
for ci,c in enumerate(chs):
    r,bs,ns=parse(c); prev=v=voiced(ns,prev,55,73); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo; at=ci*32; h=ci%2; ph=ci%8
    for q,iv,l in BASS[h]: m=lo+iv; add('bass',warm(m,l*S16*.9,.006,.06,1100 if iv else 800,320,.12),T(at+q),(.8 if iv else 1.)*rng.uniform(.95,1.04))
    for q,l,g in (((4,2.6,.8),(14,2.2,.55),(20,3,.75)) if h==0 else ((4,2.6,.8),(12,2.2,.55),(18,2.2,.6),(28,3,.75))):
        for j,m in enumerate(v): add('stb',warm(m+(12 if m<60 else 0),l*S16,.008,.16,2300,700,.14),T(at+q),g*rng.uniform(.93,1.05),-.35+.23*j)
    if ph in(1,3,5,7):
        for q,l,g in (((8,3,.75),(14,3,.8),(20,10,.95)) if ph in(3,7) else ((20,3,.75),(26,6,.85))):
            for j,m in enumerate(v[1:]): e=pick(I['sbr'],m,1); add('brs',tone(render(e,m,l*S16,.2,0,.02,rng.normal(0,4)),2400),T(at+q),g,(-.35,0,.35)[j])
    for i in (range(16,32,2) if h else range(0,8,2)): k=(3,2,1,2)[(i//2)%4]; add('spk',bubble(v[k]+24 if v[k]<62 else v[k]+12,.3),T(at+i),(.7 if i%8==0 else .45),(-.5,.5)[(i//2)%2])
    for i,g in ((0,.9),(14,.5),(20,.78)): machine('mkk','Kick06',at+i,g,1.,0,2,.22)
    for i in (8,24): machine('msn','Snare09',at+i,.7,1.,.03,-1.); machine('clp','Clap01',at+i,.7,1.,-.08,0,.3)
    if h: machine('clp','Clap01',at+30,.35,1.,.2,0,.15)
    for i in range(0,32,4): machine('mhh','ClosedHiHat02-01' if i%8==4 else 'ClosedHiHat01-01',at+i,(.62 if i%8==4 else .42)*rng.uniform(.93,1.06),1.,.25,3,.07)
    for i in range(2,32,4): machine('mhh','ClosedHiHat01-01',at+i,.24*rng.uniform(.9,1.1),1.,-.2,4,.04)
    if ph==7: [machine('mtm',k,at+i,g,1.,pn,3) for k,i,g,pn in (('HighTom02-01',24,.4,.35),('MidTom02-01',27,.42,0),('LowTom02-01',30,.45,-.35))]
    if ph==0: machine('mcy','Cymbal01-01',at,.42,1.,-.3)
exec(open(HERE+'mixdown.py').read()); hall=room(2.,.022,.8,131); small=room(.5,.008,.9,132)
Z['msn']=eq(Z['msn'],('hp',200,0,0),('lp',7000,0,0)); Z['clp']=eq(Z['clp'],('hp',500,0,0),('lp',7000,0,0)); Z['mkk']=eq(Z['mkk'],('hp',45,0,0),('pk',2500,.9,3)); Z['mhh']=eq(Z['mhh'],('hp',7000,0,0)); Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',900,.9,2)),-24,3,.005,.09); Z['stb']=echo(eq(Z['stb'],('hp',260,0,0),('pk',420,.8,-2)),6,.25,.22,2800); Z['brs']=echo(eq(Z['brs'],('hp',240,0,0),('pk',450,.8,-3)),6,.25,.2,2600); Z['spk']=echo(eq(Z['spk'],('hp',500,0,0)),6,.3,.35,3200)
LV.update({'bass':(-19.,.02,0),'stb':(-24.5,.04,.18),'brs':(-24.5,.03,.32),'spk':(-31.,.03,.35),'mkk':(-18.,.02,0),'msn':(-26.,.06,.12),'clp':(-26.,.06,.16),'mhh':(-32.,.03,.04),'mtm':(-27.,.05,.2),'mcy':(-33.,.02,.3)})
for k in Z:
    if k not in('bass','mkk'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.75).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
