# ================================================= the mix
def eq(x,*bands):
    for typ,f,q,db in bands:
        if typ in('hp','lp'): x=signal.sosfilt(signal.butter(2,f,typ,fs=SR,output='sos'),x,axis=0); continue
        w=2*np.pi*f/SR; A_=10**(db/40); c,s=np.cos(w),np.sin(w); al=s/(2*q)
        if typ=='pk': b=[1+al*A_,-2*c,1-al*A_]; a=[1+al/A_,-2*c,1-al/A_]
        else:
            r=2*np.sqrt(A_)*al; k=1 if typ=='ls' else -1; b=[A_*((A_+1)-k*(A_-1)*c+r),k*2*A_*((A_-1)-k*(A_+1)*c),A_*((A_+1)-k*(A_-1)*c-r)]; a=[(A_+1)+k*(A_-1)*c+r,-k*2*((A_-1)+k*(A_+1)*c),(A_+1)+k*(A_-1)*c-r]
        x=signal.lfilter(np.array(b)/a[0],np.array(a)/a[0],x,axis=0)
    return x.astype(np.float32)
def squash(x,thr,ratio,at,rl,key=None,knee=6.):
    k=np.abs(x if key is None else key).max(1); H=32; m=len(k)//H; p=np.sqrt((k[:m*H].reshape(m,H)**2).mean(1))+1e-7; d=20*np.log10(p); o=d-thr; r=np.where(o<-knee/2,0,np.where(o>knee/2,o,(o+knee/2)**2/(2*knee)))*(1-1/ratio); ca,cr_=np.exp(-H/SR/at),np.exp(-H/SR/rl); g=np.zeros(m); y=0.
    for i in range(m): c=ca if r[i]>y else cr_; y=c*y+(1-c)*r[i]; g[i]=y
    return (x*(10**(-np.interp(np.arange(len(x)),np.arange(m)*H,g)/20))[:,None]).astype(np.float32)
def room(sec,pre,bright,seed):
    q=np.random.default_rng(seed); n=int(sec*1.5*SR); t=np.arange(n)/SR; out=np.zeros((n,2))
    for lo,hi,k in ((120,500,1.1),(500,2000,1.),(2000,6000,.62),(6000,13000,.34*bright)): out+=signal.sosfiltfilt(signal.butter(2,[lo,hi],'bp',fs=SR,output='sos'),q.normal(0,1,(n,2)),axis=0)*(10**(-3*t/(sec*k)))[:,None]
    out*=np.minimum(1,t/.02)[:,None]; out/=np.sqrt((out**2).sum(0)); er=np.zeros((n,2))
    for _ in range(14): i=int(q.uniform(.006,.06)*SR); er[i,q.integers(2)]+=q.choice([-1,1])*.16*np.exp(-i/SR/.03)
    y=np.vstack([np.zeros((int(pre*SR),2)),out*.75+er]); return y.astype(np.float32)
def wet(x,ir): return np.stack([signal.fftconvolve(x[:,c],ir[:,c])[:LEN] for c in (0,1)],1).astype(np.float32)
def rms(x): f=np.abs(x).max(1)>1e-3; return np.sqrt((x[f]**2).mean())+1e-9
hall=room(2.0,.028,1.,1); small=room(.55,.006,1.2,2)
Z=buses
if 'kick' in Z: Z['kick']=eq(Z['kick'],('hp',42,0,0),('pk',48,1.2,-5),('pk',92,1.,4),('pk',320,1.,-6),('hs',1800,.7,17))
if 'snare' in Z: Z['snare']=eq(Z['snare'],('hp',90,0,0),('pk',200,1.,2.5),('pk',480,1.4,-3),('hs',5000,.8,3))
if 'over' in Z: Z['over']=eq(Z['over'],('hp',160,0,0),('hs',8000,.8,2))
if 'cym' in Z: Z['cym']=eq(Z['cym'],('hp',350,0,0))
if 'bass' in Z: Z['bass']=squash(eq(Z['bass'],('hp',35,0,0),('ls',95,.8,3),('pk',260,1.,-2.5),('pk',900,.9,3),('lp',5200,0,0)),-26,4,.012,.14)
if 'gtr' in Z: Z['gtr']=squash(eq(Z['gtr'],('hp',130,0,0),('pk',280,1.,-4),('pk',2600,.8,2.5),('hs',7000,.8,5)),-24,2.5,.01,.12)
if 'str' in Z: Z['str']=eq(Z['str'],('hp',90,0,0),('pk',420,.9,-2.),('hs',6500,.8,3))
if 'solo' in Z: Z['solo']=squash(eq(Z['solo'],('hp',170,0,0),('pk',500,.9,-1.5),('pk',1500,.9,1.),('hs',7000,.8,2.5)),-22,2.2,.015,.18)
for k in ('brass','hits'):
    if k in Z: Z[k]=eq(Z[k],('hp',90,0,0),('pk',380,.9,-2.5),('hs',6000,.8,2.5))
if 'glk' in Z: Z['glk']=eq(Z['glk'],('hp',600,0,0),('lp',9000,0,0))
#        level(dB)  room  hall
LV={'kick':(-15.5,.05,0),'snare':(-17.5,.16,.07),'over':(-21.5,.12,.05),'cym':(-28.5,.04,.02),'tom':(-17,.15,.08),'tamb':(-31.5,.1,.1),'swell':(-28,0,.2),'bass':(-17.5,.02,0),'gtr':(-23.5,.14,.05),'str':(-24.5,.05,.42),'horn':(-24.5,.05,.42),'solo':(-17.0,.08,.24),'brass':(-21.8,.08,.28),'hits':(-20.5,.1,.26),'glk':(-32,0,.35)}
def finish():
    open(R+NAME+('_long' if os.environ.get('LONG') else '')+'_lead.txt','w').write(str(LEAD))
    dry=np.zeros((LEN,2),np.float32); a=dry.copy(); h=dry.copy(); stems={}
    for k,x in Z.items():
        l,r1,r2=LV[k]; x=x*(10**(l/20)/rms(x)); stems[k]=x; print('%-6s'%k,'peak %.2f'%np.abs(x).max())
        dry+=x; a+=x*r1*2.2; h+=x*r2*1.5
    if not os.environ.get('LONG'): np.savez(R+NAME+'_stems.npz',**{k:v[::1].astype(np.float16) for k,v in stems.items()})
    drums=sum(stems[k] for k in('kick','snare','over','cym','tom','tamb') if k in stems); dry+=0 if globals().get('SOFT') else squash(drums,-30,6,.004,.1)*(0. if globals().get('SOFT') else .55)  # a squeezed copy tucked under
    m=dry+eq(wet(a,small),('hp',160,0,0))+eq(wet(h,hall),('hp',220,0,0),('lp',9500,0,0))
    m=eq(m,('hp',28,0,0),('pk',300,.7,-1.),('hs',7000,.7,3.5)); m=m if globals().get('SOFT') else squash(m,-15,1.8,.025,.16); m=np.tanh(m*1.15)/1.05 # LOUD unless SOFT
    n=int(3*SR); m[-n:]*=np.linspace(1,0,n)[:,None]**1.5; sf.write(R+NAME+('_long.wav' if os.environ.get('LONG') else '_new.wav'),m/np.abs(m).max()*.9,SR,subtype='FLOAT')
