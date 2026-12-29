# ---- drums: one drummer, every hit its own recording, two microphones
D={}
def kit(k,close,over,rx=r'_vl(\d+)_rr(\d+)'):
    p=R+'karoryfer_big-rusty-drums/Samples/'; out=[]
    for f in sorted(glob.glob(p+close+'/*')):
        m=re.search(rx,f)
        try: a,sr=sf.read(f,dtype='float32',always_2d=True); b,_=sf.read(p+over+'/'+os.path.basename(f),dtype='float32',always_2d=True)
        except Exception as x: print('skipped',os.path.basename(f)); continue
        out.append((int(m[1]),int(m[2]),a,b,sr))
    top=max(o[0] for o in out); pk=max(np.abs(o[2]).max() for o in out if o[0]==top); po=max(np.abs(o[3]).max() for o in out if o[0]==top); D[k]=(out,top,pk,po)
S_='snare_14/'; kit('kick','kick_24/kick/kick','kick_24/kick/oh'); kit('snare',S_+'center/top',S_+'center/oh'); kit('rim',S_+'rimshot/top',S_+'rimshot/oh')
for k,d in (('hat','hihat_14/tc'),('hatl','hihat_14/cl'),('hato','hihat_14/ho'),('tomh','tom_14/center'),('tomm','tom_15/center'),('toml','tom_18/center'),('crash','crash_17/cr')): kit(k,d+'/cl',d+'/oh')
last={}
def hit(k,at,v,close,over,pan=0.,jit=.0035,lean=0.):
    out,top,pk,po=D[k]; want=int(np.clip(round(1+(top-1)*v+rng.normal(0,.25)),1,top)); c=[o for o in out if o[0]==want] or out; c2=[o for o in c if (o[0],o[1])!=last.get(k)] or c; o=c2[rng.integers(len(c2))]; last[k]=(o[0],o[1]); t=T(at)+lean+rng.normal(0,jit)
    for x,p,g,b in ((o[2],pk,close,'close'),(o[3],po,over,'over')):
        y=x if x.shape[1]==2 else np.repeat(x,2,1); 
        if o[4]!=SR: y=signal.resample_poly(y,SR//100,o[4]//100,axis=0).astype(np.float32)
        w=np.abs(o[2]).max(1); on=int(np.argmax(w>w.max()*.15))*SR/o[4]/SR; add(b if b=='over' else k0(k),y/p,t-on,g*(.55+.45*v),pan if b=='close' else pan*.5)
def k0(k): return {'kick':'kick','snare':'snare','rim':'snare','brush':'snare','side':'snare','ride':'cym'}.get(k,'cym' if k[:3]=='hat' or k=='crash' else 'tom')
cr=[e['at'] for e in A('drums','crash')]
for e in A('drums'):
    k,v,at=e['inst'],e['v'],e['at']; lf=LIFT[e['mode']]
    if k=='kick': hit('kick',at,np.clip(v*.72*lf,0,1),.8,.35)
    elif k=='snare':
        if v<.4: hit('snare',at,v*.55,.55,.4,.06,.005,.004)
        else: hit('rim' if e['mode'] in 'ft' and at%8==4 else 'snare',at,np.clip(v*.86*lf,0,1),.62,.5,.06,.003,.005)
    elif k=='hat': hit('hat' if e['mode']=='m' or at%4 else 'hatl',at,np.clip(v*.72*lf*(1. if at%4==0 else .74),.05,1),.3,.25,.35,.004,-.001)
    elif k=='hato': hit('hato',at,.6,.3,.28,.35)
    elif k in('tomh','tomm','toml'): hit(k,at,np.clip(v*.8,0,1),.6,.45,{'tomh':.3,'tomm':0,'toml':-.35}[k])
    elif k=='crash': hit('crash',at,np.clip(v*.8,0,1),.42,.5,-.4)
TB=[(int(re.search(r'Hit_v(\d)',f)[1]),sf.read(f,dtype='float32',always_2d=True)) for f in sorted(glob.glob(R+'vsco/Percussion/Tamb1-Hit*'))]
tp=Player(.004,.005)
for e in A('drums','tamb'):
    v,(x,sr)=TB[rng.integers(2) if e['tag']=='extra' else rng.integers(len(TB))]; x=x if x.shape[1]==2 else np.repeat(x,2,1); x=x/np.abs(x).max(); w=np.abs(x).max(1); on=int(np.argmax(w>.2))/sr; add('tamb',x if sr==SR else signal.resample_poly(x,SR//100,sr//100,axis=0).astype(np.float32),T(e['at'])+tp()-on,.22*e['v']*rng.uniform(.75,1),.55)
x,sr=sf.read(R+'vsco/Percussion/susCymb1-cresc-Short_v1.wav',dtype='float32',always_2d=True); x=np.repeat(x,2,1) if x.shape[1]==1 else x; x=x/np.abs(x).max(); en=signal.fftconvolve((x**2).mean(1),np.ones(2205)/2205,'same'); pk=int(np.argmax(en))
for e in A('drums','swell'):
    to=int(np.ceil((e['at']+1)/16)*16); y=x.copy(); y[pk:]*=np.exp(-np.arange(len(y)-pk)/(.5*sr))[:,None]; y=signal.resample_poly(y,SR//100,sr//100,axis=0).astype(np.float32) if sr!=SR else y; add('swell',y,T(to)-pk/sr,.3)