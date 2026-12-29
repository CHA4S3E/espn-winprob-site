import json, sys, numpy as np, soundfile as sf, glob, os, re
from scipy import signal
from lib import *
rng=np.random.default_rng(11); song=json.load(open(R+'sunday-kickoff_song.json')); S16=15/song['tempo']; bars=song['bars']; LEAD=.25
LEN=int((len(bars)*16*S16+LEAD+3.2)*SR); buses={}
def bus(n): return buses.setdefault(n,np.zeros((LEN,2),np.float32))
I={k:get(k) for k in B}
for s in I['bass']: s['v']=['pp','p','f','ff'].index(re.search(r'_(pp|p|f|ff)_',s['f'])[1])
for k,L in I.items():   # evens the recordings out note to note, but keeps loud and soft apart
    for v in {s['v'] for s in L}:
        q=[s for s in L if s['v']==v]; med=np.median([s['rms'] for s in q])
        for s in q: s['g']=float((med/s['rms'])**.8)
    top=np.median([s['rms'] for s in L if s['v']==max(z['v'] for z in L)])
    for s in L: s['g']*=.12/top
# time: the band breathes together, a little; and each player leans their own way
nb=len(bars)*16+16; drift=np.cumsum(rng.normal(0,1,nb)); drift=signal.filtfilt(*signal.butter(2,.04),drift); drift=(drift-np.linspace(drift[0],drift[-1],nb)); drift*=.006/max(1e-9,np.abs(drift).max())
def T(step): return LEAD+step*S16+float(np.interp(step,np.arange(nb),drift))
class Player:
    def __init__(s,lean,jit): s.lean=lean; s.j=jit; s.w=0
    def __call__(s): s.w=.8*s.w+rng.normal(0,s.j*.6); return s.lean+s.w
used={}
def pick(L,m,v,far=9):
    lay=max(s['v'] for s in L); want=int(np.clip(round(v*lay+rng.normal(0,.12)),0,lay))
    c=sorted(L,key=lambda s:(abs(s['m']-m)+1.6*abs(s['v']-want)+(2.2 if used.get(id(L))==s['f'] else 0)+rng.random()*.5)); s=c[0]; used[id(L)]=s['f']; return s
def render(s,m,sec,rel,off=0.,atk=0.002,det=0.):
    st=(m-s['m'])-s['c']/100+det/100; k=2**(st/12)*s['sr']/SR; need=int((sec+rel+.02)*SR); a=int(off*s['sr']); x=s['x'][a:a+int(need*k)+64]
    n=min(need,int(len(x)/k)-2); p=np.arange(n)*k; i=p.astype(int); f=(p-i)[:,None].astype(np.float32); i=np.clip(i,1,len(x)-3)
    a0,a1,a2,a3=x[i-1],x[i],x[i+1],x[i+2]; y=a1+.5*f*(a2-a0+f*(2*a0-5*a1+4*a2-a3+f*(3*(a1-a2)+a3-a0)))
    e=np.ones(n,np.float32); q=max(1,int(atk*SR)); e[:q]=np.sin(np.linspace(0,np.pi/2,q))[:n]**2 if q<=n else 1
    h=min(n-1,int(sec*SR)); r=n-h; e[h:]*=np.cos(np.linspace(0,np.pi/2,r))**2; y=y*e[:,None]*s['g']; return y if y.shape[1]==2 else np.repeat(y,2,1)
def add(b,y,t,g=1.,pan=0.):
    i=int(t*SR); 
    if i<0: y=y[-i:]; i=0
    y=y[:max(0,LEN-i)]; th=(pan+1)*np.pi/4; bus(b)[i:i+len(y)]+=y*np.array([np.cos(th),np.sin(th)],np.float32)*1.414*g
def tone(y,lo): return signal.sosfilt(signal.butter(1,min(lo,20000),'lp',fs=SR,output='sos'),y,axis=0).astype(np.float32)
def shape(y,sec,a,b,c): # how a held note moves: from, through, to
    n=len(y); h=max(2,int(sec*SR)); t=np.arange(n)/h; return y*np.interp(t,[0,.3,.85,1.2],[a,b,c,c*.9])[:,None].astype(np.float32)
ev=[]
for bi,b in enumerate(bars):
    for e in b['ev']: ev.append(dict(e,at=bi*16+e['i'],bar=bi,mode=b['mode'],bn=b['b'],n=b['n']))
END=(len(bars)-3)*16
LIFT={'i':.86,'m':.9,'f':1.,'t':1.1,'e':1.05}
# ---- a tune, played in one breath: joined notes slur, long ones swell, the high ones lean in
def line(notes,b,pl,pan,gain,det=0.,second=False,low=False):
    notes=sorted(notes,key=lambda e:e['at']); 
    for i,e in enumerate(notes):
        nx=notes[i+1] if i+1<len(notes) else None; pv=notes[i-1] if i else None; sec=e['len']*S16; joined=pv is not None and pv['at']+pv['len']>=e['at']-.01 and pv['m']!=e['m']; joins=nx is not None and nx['at']<=e['at']+e['len']+.01
        phrase=(e['at']%64)/64; arch=.9+.16*np.sin(np.pi*min(1,phrase*1.15)); v=float(np.clip(e['v']*LIFT[e['mode']]*arch*(1.05 if e['at']%8==0 else .97)+(e['m']-74)*.008,.35,1.2))
        breath=not joins or (nx and nx['at']%64==0); hold=sec*(1.02 if joins and not breath else .9) - (.05 if breath and sec>.5 else 0)
        L=I['bsus'] if e['m']<(66 if low else 55) else (I['tstac'] if sec<.2 and not joined and not joins else I['tvib'] if sec>=.7 else I['tsus'])
        s=pick(L,e['m'],np.clip((v-.45)/.55,0,1)); slur=joined and pv['at']%64//16==e['at']%64//16
        off=.055 if slur else 0; y=render(s,e['m'],hold,.09 if joins else .16,off,.045 if slur else .003,det+rng.normal(0,2.5))
        if sec>=.7: y=shape(y,hold,.98,.84,1.08)
        y=tone(y,3800+7500*np.clip(v-.3,0,1)); add(b,y,T(e['at'])+pl()-(0 if slur else min(s['atk'],.03)),gain*v**1.4,pan)
A=lambda role,inst=None:[e for e in ev if e['role']==role and (inst is None or e['inst']==inst)]
mt=A('mel','trumpet'); mb=A('mel','brass'); m2=A('mel2')
line(mt,'solo',Player(.006,.007),.04,1.)
t=[e for e in mt if e['mode'] in 'te']; line([dict(e,v=e['v']*.8) for e in t],'brass',Player(.014,.009),-.3,.62,-5)
line(mb,'solo',Player(.004,.007),.05,.95); line([dict(e,v=e['v']*.85) for e in mb],'brass',Player(.013,.009),-.28,.66,5); 
line([dict(e,m=e['m']-12) for e in mb+t],'brass',Player(.012,.009),.32,.62,0,low=True)
line([e for e in m2 if e['m'] not in {x['m'] for x in mt if x['at']==e['at']}],'brass',Player(.011,.009),.2,.6,3)
# ---- brass hits: trumpets over trombones, short and tight
P=[Player(.004,.006) for _ in range(4)]; hits={}
for e in A('comp2'): hits.setdefault(e['at'],[]).append(e)
for at,c in sorted(hits.items()):
    c=sorted(c,key=lambda e:e['m']); v=c[0]['v']; sec=min(c[0]['len'],2.2)*S16; notes=[c[0]['m']-12]+[e['m'] for e in c]+[c[-1]['m']+12 if c[-1]['m']<66 else c[0]['m']+12]
    for j,m in enumerate(notes):
        lo=m<61; s=pick(I['bstac'] if lo else I['tstac'],m,.72 if v<1 else .95); y=render(s,m,max(.15,sec*.95),.12,0,.002,rng.normal(0,4)); add('hits',tone(y,7000 if v<1 else 11000),T(at)+P[j%4]()-min(.022,s['atk']),.5*v,[-.35,.4,.15,-.15,-.45][j%5])
# ---- horn answers, low and warm
hp=Player(.008,.01)
for e in A('ctr'):
    s=pick(I['hsus'],e['m'],.55); sec=e['len']*S16; y=shape(render(s,e['m'],sec*.97,.25,0,.03,rng.normal(0,3)),sec,.8,1.,.9); add('horn',y,T(e['at'])+hp()-.04,.85*e['v'],-.42)
# ---- strings: violins, violas and cellos each take their own line; the chord changes under one long bow
pads={}
for e in A('pad'): pads.setdefault(e['at'],[]).append(e)
for at,c in sorted(pads.items()):
    c=sorted(c,key=lambda e:e['m']); sec=c[0]['len']*S16; big=c[0]['mode'] in 'fte'; top=c[-1]['m']
    parts=[('vc',c[0]['m']-12,.45,.95),('vla',c[0]['m'],.2,.75),('vla',c[1]['m'],.28,.7),('vln',top,-.4,.8)]+([('vln',top+12,-.5,.62),('vln',c[1]['m']+12,-.32,.55)] if big else [])
    for k,m,pan,g in parts:
        s=pick(I[k],m,.75 if big else .35); y=shape(render(s,m,sec+.06,.42,.05,.13,rng.normal(0,3)),sec,.86,1.,1.08 if (at//16)%4==3 else .94); add('str',y,T(at)-.09+rng.normal(0,.008),g*(1. if big else .8),pan)
# ---- two guitars, strummed: down on the beat, up between, one each side
st={}
for e in A('comp'): st.setdefault(e['at'],[]).append(e)
ks=sorted(st)
def shapeof(c): # a guitarist's grip: the chord's notes, one a string, from the bottom up
    pc={e['m']%12 for e in c}; root=min(c,key=lambda e:e['m'])['m']; out=[]
    for o in (40,45,50,55,59,64): 
        q=[m for m in range(o,o+5) if m%12 in pc]
        if q and (not out or q[0]>out[-1]): out.append(q[0])
    return out
for side,pan in ((0,-.78),(1,.78)):
    pl=Player(.002 if side else -.002,.006); capo=0
    for i,at in enumerate(ks):
        c=st[at]; g=shapeof(c); down=at%4 in (0,) or at>=END; acc=c[0]['v']*(1. if down else .8)*LIFT[c[0]['mode']]*(1.12 if at%8==4 else 1)*rng.uniform(.93,1.06); nxt=ks[i+1] if i+1<len(ks) else at+14; sec=min((nxt-at)*S16*.98,2.6) if at<END else 3.4
        order=g if down else g[::-1][:4]; t=T(at)+pl()-.008; sp=rng.uniform(.006,.010) if down else rng.uniform(.004,.007)
        if at>=END: sp=.02
        for j,m in enumerate(order):
            s=pick(I['gtr'],m,np.clip(acc*.75,0,1)); y=render(s,m,sec,.05,0,.001,rng.normal(0,2)); add('gtr',y,t+j*sp,acc*(.95 if j else .85)*(1-.06*j),pan)
# ---- bass guitar: a finger ahead of the kick on the push, short where the drummer leaves room
bp=Player(.003,.004); bn=sorted(A('bass'),key=lambda e:e['at'])
for i,e in enumerate(bn):
    sec=e['len']*S16*(.93 if e['at']%4==0 else .82); s=pick(I['bass'],e['m'],np.clip(.55*e['v']+(.12 if e['at']%16==0 else 0)+rng.normal(0,.05),0,1)); y=render(s,e['m'],min(sec,3.),.06,0,.001); add('bass',y,T(e['at'])+bp(),e['v']*rng.uniform(.94,1.04)*(1.05 if e['at']%16==0 else 1))
gp=Player(.004,.006)
for e in A('fill'): 
    s=pick(I['glk'],e['m']+12,1); add('glk',render(s,e['m']+12,1.6,.5,0,.001),T(e['at'])+gp(),e['v']*rng.uniform(.8,1),.45)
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
def k0(k): return {'kick':'kick','snare':'snare','rim':'snare'}.get(k,'cym' if k[:3]=='hat' or k=='crash' else 'tom')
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
Z['kick']=eq(Z['kick'],('hp',42,0,0),('pk',48,1.2,-5),('pk',92,1.,4),('pk',320,1.,-6),('hs',1800,.7,17)); Z['snare']=eq(Z['snare'],('hp',90,0,0),('pk',200,1.,2.5),('pk',480,1.4,-3),('hs',5000,.8,3)); Z['over']=eq(Z['over'],('hp',160,0,0),('hs',8000,.8,2)); Z['cym']=eq(Z['cym'],('hp',350,0,0)); 
Z['bass']=squash(eq(Z['bass'],('hp',35,0,0),('ls',95,.8,3),('pk',260,1.,-2.5),('pk',900,.9,3),('lp',5200,0,0)),-26,4,.012,.14)
Z['gtr']=squash(eq(Z['gtr'],('hp',130,0,0),('pk',280,1.,-4),('pk',2600,.8,2.5),('hs',7000,.8,5)),-24,2.5,.01,.12)
Z['str']=eq(Z['str'],('hp',90,0,0),('pk',420,.9,-2.),('hs',6500,.8,3)); Z['solo']=squash(eq(Z['solo'],('hp',170,0,0),('pk',500,.9,-1.5),('pk',1500,.9,1.),('hs',7000,.8,2.5)),-22,2.2,.015,.18)
for k in('brass','hits'): Z[k]=eq(Z[k],('hp',90,0,0),('pk',380,.9,-2.5),('hs',6000,.8,2.5))
Z['glk']=eq(Z['glk'],('hp',600,0,0),('lp',9000,0,0))
#        level(dB)  room  hall
LV={'kick':(-15.5,.05,0),'snare':(-17.5,.16,.07),'over':(-21.5,.12,.05),'cym':(-28.5,.04,.02),'tom':(-17,.15,.08),'tamb':(-31.5,.1,.1),'swell':(-28,0,.2),'bass':(-17.5,.02,0),'gtr':(-23.5,.14,.05),'str':(-24.5,.05,.42),'horn':(-24.5,.05,.42),'solo':(-17.0,.08,.24),'brass':(-21.8,.08,.28),'hits':(-20.5,.1,.26),'glk':(-32,0,.35)}
if __name__=='__main__':
    dry=np.zeros((LEN,2),np.float32); a=dry.copy(); h=dry.copy(); stems={}
    for k,x in Z.items():
        l,r1,r2=LV[k]; x=x*(10**(l/20)/rms(x)); stems[k]=x; print('%-6s'%k,'peak %.2f'%np.abs(x).max())
        dry+=x; a+=x*r1*2.2; h+=x*r2*1.5
    np.savez(R+'stems.npz',**{k:v[::1].astype(np.float16) for k,v in stems.items()})
    drums=sum(stems[k] for k in('kick','snare','over','cym','tom','tamb')); dry+=squash(drums,-30,6,.004,.1)*.55  # a squeezed copy tucked under
    m=dry+eq(wet(a,small),('hp',160,0,0))+eq(wet(h,hall),('hp',220,0,0),('lp',9500,0,0))
    m=eq(m,('hp',28,0,0),('pk',300,.7,-1.),('hs',7000,.7,3.5)); m=squash(m,-15,1.8,.025,.16); m=np.tanh(m*1.15)/1.05
    n=int(3*SR); m[-n:]*=np.linspace(1,0,n)[:,None]**1.5; sf.write(R+'new.wav',m/np.abs(m).max()*.9,SR,subtype='FLOAT'); np.save(R+'solo.npy',(stems['solo']*(1+0)).astype(np.float32)[:,0]); json.dump({k:float(20*np.log10(rms(v))) for k,v in stems.items()},open(R+'lv.json','w'))
