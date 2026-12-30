import json,os
# The livelier half of the game-day pair, over early-window.py: same length, same chords, same easy pace (counted at double, for a finer
# grid). A band in a room: a drummer playing lightly, a bass guitar, an acoustic strummed, and the vibraphone skipping between them
NAME='whip-around'; KEYS=['bass','gtr','emi','vib']; TEMPO=184; FORM='ABAC'; SOFT=STRICT=True
exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'early-window.py')).read().split('\n') if l.startswith('CH=')))
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=16,ev=[]) for s in FORM for b in range(16)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
prev=None; chs=[c for s in FORM for c in CH[s].split()]
BASS=[[(6,12,2.6),(12,0,4),(20,0,3),(26,12,3)],[(6,0,4),(14,12,3),(20,7,3),(28,12,3)]]
for ci,c in enumerate(chs):
    s=FORM[ci//8]; r,bs,ns=parse(c); prev=v=voiced(ns,prev,59,77); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo; at=ci*32; h=ci%2; ph=ci%8
    for q,iv,l in BASS[h]: m=lo+iv; e=pick(I['bass'],m,.45); add('bass',tone(render(e,m,l*S16,.07,0,.003),2400),T(at+q)+rng.normal(0,.003),(.8 if iv else 1.)*rng.uniform(.92,1.05))
    for q,k in (((4,1),(10,3),(16,2),(22,1),(28,3)) if h==0 else ((4,2),(10,1),(18,3),(26,2))): e=pick(I['emi'],v[k],.35); add('gtr2',tone(render(e,v[k],3.4*S16,.12,.002,.006),3000),T(at+q)+rng.normal(0,.003),(.85 if q%8==4 else .65)*rng.uniform(.9,1.08),.45)
    for q,l,g in (((4,3,.6),(12,5,.9),(22,3,.6)) if h==0 else ((4,3,.6),(10,5,.85),(20,3,.7),(26,5,.8))): # strummed, up and down
        for j,m in enumerate(v if q%8==4 else v[::-1][:3]): e=pick(I['gtr'],m,.4*g+.1); add('gtr',tone(render(e,m,l*S16,.09,.001,.003),5200),T(at+q)+j*.009+rng.normal(0,.003),g*rng.uniform(.9,1.05),-.45)
    for q,k in (((6,0),(14,2),(16,3),(24,1)) if h==0 else ((8,3),(14,1),(22,2))): # the vibraphone skips about on top
        m=v[k]+12; m=m-12 if m>86 else m; e=pick(I['vib'],m,1); add('vibs',render(e,m,3.5*S16,.3,.001,.004),T(at+q)+rng.normal(0,.004),(.8 if q%8==0 else .62)*rng.uniform(.9,1.08),.15)
    last_=ph==7
    for i,g in ((0,.5),(12,.34),(20,.42)): hit('kick',at+i,g,.8,.25,0,0)
    for i in (8,24): hit('snare',at+i,.36,.55,.45,.05,.002)
    for i,g in (((18,.12),(30,.14)) if h else ((14,.11),)): hit('snare',at+i,g*rng.uniform(.85,1.15),.45,.3,.05,.002)
    for i in range(0,32,4): hit('hat',at+i,(.32 if i%8==4 else .22)*rng.uniform(.88,1.1),.3,.15,.3,.002)
    for i in range(0,32,2): shake(at+i,(.36 if i%8==4 else .26 if i%4==0 else .16)*rng.uniform(.85,1.12),1.,-.35)
    if last_: [hit(k,at+i,g,.6,.45,pn,.002) for k,i,g,pn in (('tomh',25,.24,.3),('tomm',27,.28,0),('toml',29,.32,-.35))]
    if ph==0 and ci: hit('crash',at,.2,.2,.35,-.4)
exec(open(HERE+'mixdown.py').read()); hall=room(2.2,.025,.8,61); small=room(.5,.008,.9,62); gate=room(.9,.004,1.,23); gate=(gate*(np.arange(len(gate))/SR<.2)[:,None]).astype(np.float32)
Z['over']=eq(Z['over'],('hp',220,0,0),('lp',10000,0,0)); Z['snare']=eq(Z['snare'],('hp',180,0,0)); Z['shk']=eq(Z['shk'],('hp',5000,0,0)); Z['kick']=eq(Z['kick'],('hp',42,0,0),('pk',350,.9,-4))
Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',800,.9,2)),-24,3,.005,.09); Z['gtr']=eq(Z['gtr'],('hp',240,0,0),('pk',350,.8,-3),('hs',5000,.7,1)); Z['gtr2']=soften(echo(eq(Z['gtr2'],('hp',220,0,0)),6,.34,.3,3000),.6); Z['vibs']=echo(eq(Z['vibs'],('hp',300,0,0)),6,.25,.2,3200)
LV.update({'bass':(-19.5,.04,0),'gtr':(-25.,.08,.08),'gtr2':(-26.5,.05,.2),'vibs':(-25.5,.05,.25),'kick':(-19.5,.05,.01),'snare':(-26.,.12,.05),'over':(-29.,.06,.05),'cym':(-33.,.06,.04),'shk':(-33.,.04,.04),'tom':(-29.,.08,.08)})
for k in Z:
    if k not in('bass','kick'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.7).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
