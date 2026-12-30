import json,os
# Three layers, one on top of the other (LAYER=1, 2 or 3; without it, the piece builds through them): 1 pads, bass and a shimmer of
# percussion; 2 the drums, piano chords and the twinkle; 3 the tune, strings and a little guitar
NAME='lineup-card'; KEYS=['fmp','upr','emi','lat','swp','cry','sst','cal']; TEMPO=172; FORM='AABABCAB'; SOFT=True
CH={'A':'Dmaj9 Dmaj9 Bm9 Bm9 Gmaj9 Gmaj9 Em9 A13s','B':'Gmaj9 A6/G F#m7 Bm9 Em9 A9s Dmaj9 Dmaj9','C':'Fmaj9 Fmaj9 Cmaj9 Cmaj9 Bbmaj9 Bbmaj9 Gm9 A13s'}
json.dump(dict(tempo=TEMPO,swing=.04,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
LAY=int(os.environ.get('LAYER','0')); lay=lambda bi: LAY or (1 if bi<16 else 2 if bi<32 else 3)
TUNE={'B':'r:4 D5:6 F#5:6 | A5:14 r:2 | r:4 C#5:6 E5:6 | F#5:14 r:2 | r:4 B4:6 D5:6 | G5:10 F#5:6 | E5:16 | r:16','C':'C5:10 E5:6 | A5:14 r:2 | G5:10 E5:6 | D5:14 r:2 | D5:10 F5:6 | C6:14 r:2 | Bb5:10 G5:6 | C#5:16','A':'r:16 | F#5:6 E5:10 | r:16 | D5:6 C#5:10 | r:16 | B4:6 D5:10 | G5:16 | F#5:16'}
STAB={'A':[[(0,5),(10,4)],[(6,6)]],'B':[[(0,6),(11,4)],[(6,8)]],'C':[[(0,12)],[(4,10)]]}
BASS={'A':[[(0,0,3),(6,0,2),(10,7,3)],[(3,0,3),(8,7,2),(11,12,3)]],'B':[[(0,0,4),(6,7,2),(10,12,3)],[(3,0,3),(8,7,3),(14,-1,2)]],'C':[[(0,0,7),(10,7,4)],[(0,0,5),(8,12,3),(12,7,3)]]}
prev=None; chs=[c for s in FORM for c in CH[s].split()]; hb=Player(0,.004)
for bi,c in enumerate(chs):
    s=FORM[bi//8]; b=bi%8; at=bi*16; ly=lay(bi); r,bs,ns=parse(c); prev=v=voiced(ns,prev); nr=parse(chs[(bi+1)%len(chs)])[1]
    if not(bi and chs[bi-1]==c and b%8): # the pad holds as long as the chord does
        ln=16*(2 if bi+1<len(chs) and chs[bi+1]==c and (b+1)%8 else 1)
        for j,m in enumerate(v): # synth strings and a slow sweep behind them, over the warm bed
            add('pad',cloud(m,ln*S16),T(at)-.12,.6); e=pick(I['sst'],m,1); add('sst',tone(render(e,m,ln*S16,1.,0,.4,rng.normal(0,3)),4200),T(at)-.1,1.,-.45+.3*j)
        for m in (v[0]-12,v[2]): e=pick(I['swp'],m,1); add('swp',render(e,m,ln*S16,1.2,0,.5),T(at)-.1,1.,.3 if m==v[2] else -.3)
        low=36+(bs-36)%12; add('pad',cloud(low+12 if low<43 else low,ln*S16,.5,1.2,3),T(at)-.1,.75)
    lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo
    for q,iv,l in BASS[s][b%2]:
        iv={-1:((nr-bs+6)%12-6)-1}.get(iv,iv); m=lo+iv; m=m-12 if m>50 else m+12 if m<28 else m; e=pick(I['lat'],m,1); w=rng.uniform(.93,1.06); add('bass',tone(render(e,m,l*S16*.88,.06,0,.002),1500 if q else 2300),T(at+q)+rng.normal(0,.002),(1. if q==0 else .8)*w); add('sub',sub(m,l*S16*.9),T(at+q),(1. if q==0 else .8)*w)
    if ly>=2:
        for q,l in STAB[s][b%2]:
            for j,m in enumerate(v): e=pick(I['fmp'],m,.3); add('ep',tone(render(e,m,l*S16,.35,.0,.006,rng.normal(0,3)),3800),T(at+q)+hb()+j*.006,(.8 if q==0 else .62)*rng.uniform(.92,1.06),-.15+.1*j)
        run=[v[0]+12,v[2]+12,v[1]+12,v[3]+12,v[2]+12,v[1]+24] # a piano twinkling a long way off, never the same bar twice running
        for k,q in enumerate((1,4,7,10,13) if b%2==0 else (2,6,9,14)): m=run[(k+bi)%6]; m=m-12 if m>93 else m; g=(.75 if k%2==0 else .5)*rng.uniform(.8,1.1); pn=(-.5,.45,-.2,.6,.1)[k%5]; e=pick(I['upr'],m,.15); add('twk',tone(render(e,m,.9,.4,0,.001),5200),T(at+q)+rng.normal(0,.005),g,pn); e=pick(I['cry'],m,1); add('cry',render(e,m,.7,.5,0,.001),T(at+q),g,-pn)
    if ly>=3 and b%2==0 and s!='A':
        for m in (v[1]+12,v[3]+12) if v[3]+12<=86 else (v[1],v[3]): e=pick(I['sst'],m,1); add('str',render(e,m,30*S16,1.,0,.7,rng.normal(0,4)),T(at)-.1,.7,-.3 if m==v[1]+12 else .35)
        for k,q in enumerate((6,9,22)): m=v[(k+1)%4]; e=pick(I['emi'],m,.4); add('gtr2',tone(render(e,m,3*S16,.15,0,.002),4200),T(at+q)+rng.normal(0,.004),.7,.4)
for si,s in enumerate(FORM):
    if lay(si*8)>=3: L=tune(TUNE[s],si*8,'tune'); whisper(L,'tune',1.,.04); [add('calm',tone(render(pick(I['cal'],e['m'],1),e['m'],e['len']*S16,.5,0,.05,rng.normal(0,4)),2600),T(e['at'])+.012,e['v'],-.12) for e in L]
exec(open(HERE+'drums.py').read())
for bi in range(len(bars)):
    s=FORM[bi//8]; b=bi%8; at=bi*16; ly=lay(bi); last_=b==7
    for i in range(16): # shakers and closed hats, light as rain
        if i%2==0: hit('hat',at+i,(.3 if i%4==2 else .17)*rng.uniform(.85,1.15),.3,.12,.3,.002)
        if ly==1 and i%2==0 or ly>1: shake(at+i,(.42 if i%4==2 else .26 if i%2==0 else .2)*rng.uniform(.8,1.15),1.,-.4)
    if ly==1:
        if b%4==3: wood(at+12,.4,'claves_pp*',.6,.5)
        continue
    for i,v in ((0,.42),(10,.36))+(((7,.2),) if b%2 else ()): hit('kick',at+i,v,.7,.2,0,.002)
    for i in (4,12): hit('snare',at+i,.26,.4,.4,.05,.002); machine('msn','Snare14',at+i,.7)
    machine('mkk','Kick06',at,.8); machine('mkk','Kick06',at+10,.68)
    if last_: machine('mtm','MidTom02-01',at+13,.5,1.,.3); machine('mtm','LowTom02-01',at+14,.6,1.,-.3)
    for i,v in ((6,.1),(7,.13),(9,.12),(15,.15))+(((13,.2),(14,.26)) if last_ else ()): hit('snare',at+i,v*rng.uniform(.8,1.2),.45,.28,.05,.003)
    if b==0: machine('mcy','Cymbal01-01',at,.5,1.,-.3)
    if b%2: machine('mhh','OpenHiHat02-01',at+14,.5,1.,.3,0,.2)
exec(open(HERE+'mixdown.py').read()); hall=room(3.4,.03,.9,21); small=room(.6,.008,.9,22)
gate=room(.9,.004,1.,23); gate=gate*(np.arange(len(gate))/SR<.24)[:,None] # (the big room that shuts like a door: the sound of the decade, a long way back)
if 'msn' in Z: Z['msn']=eq(Z['msn'],('hp',170,0,0),('lp',7000,0,0)); Z['msn']=Z['msn']*.6+wet(Z['msn'],gate.astype(np.float32))*.9
Z['sst']=eq(Z['sst'],('hp',330,0,0),('pk',480,.7,-5),('hs',3000,.7,3)); Z['swp']=eq(Z['swp'],('hp',260,0,0),('pk',420,.7,-5),('lp',7500,0,0))
if 'cry' in Z: Z['cry']=echo(eq(Z['cry'],('hp',600,0,0),('lp',7000,0,0)),3,.5,.7,4500)
if 'calm' in Z: Z['calm']=echo(eq(Z['calm'],('hp',250,0,0)),6,.4,.4,3000)
Z['pad']=eq(Z['pad'],('hp',190,0,0),('pk',380,.7,-6.),('hs',2500,.7,4)); Z['bass']=eq(Z['bass'],('hp',32,0,0),('ls',90,.8,5),('lp',2600,0,0))
if 'ep' in Z: Z['ep']=echo(eq(Z['ep'],('hp',200,0,0),('pk',400,.8,-5)),6,.3,.22,3000)
if 'twk' in Z: Z['twk']=echo(eq(Z['twk'],('hp',500,0,0),('hs',4000,.8,3)),3,.5,.6,4500)
if 'tune' in Z: Z['tune']=echo(eq(Z['tune'],('hp',250,0,0),('hs',3500,.7,-3)),6,.42,.4,3200)
if 'gtr2' in Z: Z['gtr2']=echo(eq(Z['gtr2'],('hp',250,0,0)),3,.5,.6,3000)
if 'wood' in Z: Z['wood']=eq(Z['wood'],('hp',600,0,0),('lp',5000,0,0))
for k in ('snare','over','cym'):
    if k in Z: Z[k]=eq(Z[k],('hp',180,0,0),('lp',10500,0,0))
LV.update({'pad':(-24.,0,.3),'sst':(-25.5,0,.45),'swp':(-26.,0,.4),'bass':(-17.5,.02,0),'sub':(-17.5,0,0),'ep':(-26.,.06,.4),'twk':(-32.,.04,.6),'cry':(-32.5,.04,.6),'tune':(-26.5,.03,.5),'calm':(-30.,.03,.55),'gtr2':(-32.5,.04,.5),'str':(-32.,0,.55),'kick':(-28.,.05,.02),'mkk':(-19.5,.03,.01),'snare':(-31.,.14,.1),'msn':(-28.,.06,.12),'mtm':(-30.,.05,.25),'mhh':(-38.,.05,.15),'mcy':(-36.,0,.35),'over':(-35.,.1,.12),'cym':(-35.,.06,.08),'shk':(-37.5,.08,.08),'wood':(-38.,.1,.4)})
for k in Z: # (not so wide: it has to sound the same from a television)
    if k not in('bass','sub'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.7).astype(np.float32)
finish()
