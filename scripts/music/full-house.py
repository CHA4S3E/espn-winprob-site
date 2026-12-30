import json,os
# The livelier half of the Family League pair, over porch-light.py: same length, same chords, same easy pace (counted at double, for a
# finer grid). Everybody's here: an electric strummed clean, an old upright piano, a tambourine, soft claps and a loose drummer
NAME='full-house'; KEYS=['bass','egt','gst','kpn']; TEMPO=160; FORM='ABAC'; SOFT=STRICT=True
exec(next(l for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'porch-light.py')).read().split('\n') if l.startswith('CH=')))
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=16,ev=[]) for s in FORM for b in range(16)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); exec(open(HERE+'drums.py').read())
def ting(at,g): v,(x,sr)=TB[rng.integers(len(TB))]; x=x if x.shape[1]==2 else np.repeat(x,2,1); x=x/np.abs(x).max(); w=np.abs(x).max(1); on=int(np.argmax(w>.2))/sr; add('tamb',x if sr==SR else signal.resample_poly(x,SR//100,sr//100,axis=0).astype(np.float32),T(at)-on+rng.normal(0,.002),g,.4)
prev=None; chs=[c for s in FORM for c in CH[s].split()]
BASS=[[(6,0,3),(12,7,4),(20,0,4),(28,12,3)],[(6,0,3),(12,0,4),(20,7,3),(26,12,4)]]
for ci,c in enumerate(chs):
    r,bs,ns=parse(c); prev=v=voiced(ns,prev,55,73); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo; at=ci*32; h=ci%2; ph=ci%8
    for q,iv,l in BASS[h]: m=lo+iv; e=pick(I['bass'],m,.5); add('bass',tone(render(e,m,l*S16,.07,0,.003),2200),T(at+q)+rng.normal(0,.003),(.8 if iv else 1.)*rng.uniform(.92,1.05))
    for q,l,g in (((4,7,.8),(14,3,.5),(18,6,.75)) if h==0 else ((4,7,.8),(14,3,.5),(20,4,.7),(26,5,.75))): # the electric, clean, brushed across
        for j,m in enumerate(v if q%4==0 else v[::-1]): e=pick(I['egt'],m,.35); add('egt',tone(render(e,m,l*S16,.12,.002,.004),3600),T(at+q)+j*.011+rng.normal(0,.002),g*rng.uniform(.9,1.05),.5)
    for q,l,g in (((0,6,.7),(12,5,.8),(22,6,.7)) if h==0 else ((0,6,.7),(10,4,.65),(16,8,.8))): # the upright, two hands
        for j,m in enumerate(v): e=pick(I['kpn'],m,.35); add('kpn',tone(render(e,m,l*S16,.15,.002,.008),3400),T(at+q)+j*.006,g*rng.uniform(.9,1.06),-.4+.12*j)
    for i,g in ((0,.5),(14,.32),(20,.42)): hit('kick',at+i,g,.8,.25,0,0)
    for i in (8,24): hit('snare',at+i,.36,.5,.4,.05,.002); claps(at+i,.4)
    for i in range(0,32,4): hit('hatl' if i%16==12 else 'hat',at+i,(.3 if i%8==4 else .2)*rng.uniform(.88,1.1),.3,.15,-.3,.002)
    for i in (4,12,20,28): ting(at+i,.5*rng.uniform(.85,1.1))
    for i in (10,26): ting(at+i,.22)
    if ph==7: [hit(k,at+i,g,.6,.45,pn,.002) for k,i,g,pn in (('tomh',26,.24,.3),('toml',29,.3,-.3))]
    if ph==0 and ci: hit('crash',at,.2,.2,.35,-.4)
exec(open(HERE+'mixdown.py').read()); hall=room(1.8,.02,.8,111); small=room(.6,.01,.85,112)
Z['over']=eq(Z['over'],('hp',220,0,0),('lp',9500,0,0)); Z['snare']=eq(Z['snare'],('hp',180,0,0)); Z['kick']=eq(Z['kick'],('hp',42,0,0),('pk',350,.9,-4)); Z['tamb']=eq(Z['tamb'],('hp',3000,0,0),('hs',7000,.7,-3)); Z['bass']=squash(eq(Z['bass'],('hp',38,0,0),('pk',800,.9,2)),-24,3,.005,.09); Z['egt']=soften(eq(Z['egt'],('hp',230,0,0),('pk',400,.8,-2)),.75); Z['kpn']=soften(eq(Z['kpn'],('hp',240,0,0),('pk',420,.8,-3)),.7)
LV.update({'bass':(-19.5,.04,0),'egt':(-24.,.07,.12),'kpn':(-25.5,.08,.14),'kick':(-19.5,.05,.01),'snare':(-27.,.12,.05),'over':(-30.,.06,.05),'cym':(-34.,.06,.04),'tamb':(-35.,.08,.08),'clp':(-31.,.12,.12),'tom':(-29.,.08,.08)})
for k in Z:
    if k not in('bass','kick'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.75).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
