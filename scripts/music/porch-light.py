import json,os
# The Family League: the calm half (full-house.py goes over it). Synths with the sun on them: warm chords breathing, small round notes
# bubbling up through them, a hollow lead that slides, and a lilt none of the others have
NAME='porch-light'; KEYS=['sst']; TEMPO=80; FORM='ABAC'; SOFT=STRICT=True; SWAY=.22
CH={'A':'Gmaj7/D Cmaj9/D Gmaj7/D Cmaj9/D Am7/G Gmaj7/B Cmaj9/D D6/C','B':'Em7/G D6/G Cmaj9/G Gmaj7/D Em7/A Am7/D Cmaj9/D Cmaj9/D','C':'Fmaj7/G Cmaj9/G Fmaj7/G Cmaj9/G Ebmaj7/F Bbmaj7/C Am7/D Cmaj9/D'}
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read()); sway(SWAY)
prev=None; chs=[c for s in FORM for c in CH[s].split()]
UP=[[(0,0),(3,1),(6,2),(8,3),(11,2),(14,1)],[(2,1),(4,2),(7,3),(10,1),(12,0),(15,2)]]
for bi,c in enumerate(chs):
    b=bi%8; at=bi*16; r,bs,ns=parse(c); prev=v=voiced(ns,prev,55,73); lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo; first=bi==0
    for j,m in enumerate(v): # the chord, and a softer push of it late in the bar
        add('chd',warm(m,9.5*S16,.05 if not first else .5,.9,2300 if not first else 1300,850,.8),T(at),.85,-.2+.13*j)
        if not first: add('chd',warm(m,4*S16,.04,.6,1800,800,.45),T(at+(11 if b%2 else 10)),.55,-.2+.13*j)
    for q,k in UP[b%2]:
        if first and q<4: continue
        m=v[k]+12; add('bub',bubble(m),T(at+q),(.85 if q%8==0 else .6)*rng.uniform(.85,1.1)*min(1,(bi*16+q)/48+.4),(-.55,.35,-.2,.55)[k])
    for q,iv,l,g in ((0,0,7,1.),)+(((11,12,1.6,.5),(14,0,1.8,.6)) if b%2 else ((10,0,4,.7),)): m=lo+iv; add('bass',warm(m,l*S16*.95,.012 if at+q else .15,.12,420 if at+q else 220,220,.25),T(at+q),g); add('sub',sub(m,l*S16*.9),T(at+q),g)
    if bi>=4 and b%2==0:
        for m,pn in ((v[3],.3),(v[1]+12,-.3)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,31*S16,1.8,0,1.4,rng.normal(0,4)),31*S16,.35,1.,.5),3600),T(at)-.1,1.,pn)
    if bi>=8:
        for i in range(16): machine('shm','Shaker04',at+i,(.55 if i%8==4 else .4 if i%4==0 else .26 if i%2==0 else .2)*rng.uniform(.9,1.08),1.,-.3)
        machine('mkk','Kick06',at,.55,1.,0,2,.18); machine('mkk','Kick06',at+10,.36,1.,0,2,.18); tick('tck',at+12,.8,2200,.25)
LT={1:'r:4 B4:4 D5:8 | A4:10 B4:6 | E5:12 r:4 | D5:8 B4:8 | r:4 E5:4 G5:8 | E5:6 C5:10 | r:4 D5:4 E5:4 G5:4 | D5:14 r:2',2:'r:8 D5:4 G5:4 | E5:12 r:4 | r:8 D5:4 B5:4 | G5:12 r:4 | r:4 A5:4 G5:4 E5:4 | D5:12 r:4 | r:4 E5:4 D5:4 B4:4 | A4:14 r:2',3:'C5:6 E5:10 | G5:12 r:4 | r:4 A5:4 G5:4 E5:4 | D5:12 r:4 | r:4 D5:4 G5:8 | F5:10 D5:6 | r:4 E5:4 C5:4 A4:4 | B4:14 r:2'}
for si,x in LT.items():
    L=tune(x,si*8,'tune'); glide(L,'tune',1.,.05)
    if si==2: [add('dbl',bubble(n['m']+12,.7),T(n['at'])+.006,n['v'],-.3) for n in L] # (the second time, the small notes go along with it)
exec(open(HERE+'mixdown.py').read()); hall=room(3.,.03,.8,121); small=room(.7,.01,.85,122)
br=1-.2*np.exp(-((np.arange(len(Z['chd']))/SR-T_(0))%(8*S16))/.16)*(np.arange(len(Z['chd']))/SR>T(8*16)) # the chords give way a little on each kick, and come back
Z['chd']=(eq(Z['chd'],('hp',180,0,0),('pk',380,.8,-3))*br[:,None]).astype(np.float32); Z['bub']=echo(eq(Z['bub'],('hp',350,0,0),('hs',2500,.7,3)),6,.36,.4,4200); Z['bass']=eq(Z['bass'],('hp',36,0,0)); Z['sst']=eq(Z['sst'],('hp',450,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0)),6,.3,.32,2800); Z['dbl']=echo(eq(Z['dbl'],('hp',600,0,0)),6,.3,.4,3000); Z['shm']=eq(Z['shm'],('hp',6000,0,0)); Z['mkk']=eq(Z['mkk'],('hp',50,0,0),('lp',500,0,0))
LV.update({'chd':(-20.5,.03,.24),'bub':(-26.,.03,.35),'bass':(-20.,.02,0),'sub':(-20.,0,0),'sst':(-29.,0,.5),'tune':(-24.,.03,.32),'dbl':(-33.,.02,.45),'shm':(-34.,.03,.06),'tck':(-38.,.03,.2),'mkk':(-25.,.02,0)})
for k in Z:
    if k not in('bass','sub'): c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*.75).astype(np.float32)
finish(); around(NAME,len(bars),NAME+'_loop.wav')
