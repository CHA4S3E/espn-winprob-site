# The channel's groove music: light quick drums, a bass that dodges the beat, short chords with room round them, and a small tune.
# Each piece is made twice, the same length to the sample: the whole thing, and (LIGHT=1) just the bones, to go under a busy screen
from lib import *; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
QU={'maj9':(4,7,11,14),'m9':(3,7,10,14),'m7':(3,7,10,12),'maj7':(4,7,11,12),'13s':(5,10,14,21),'7':(4,7,10,12),'6':(4,7,9,12),'9s':(5,7,10,14)}
PC0={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def note(s): return PC0[s[0]]+{'#':1,'b':-1}.get(s[1:2],0)
def parse(c): # 'F#m9/E' -> root, bass, notes
    c,_,b=c.partition('/'); k=2 if c[1:2] in('#','b') else 1; r=note(c[:k]); return r,(note(b) if b else r),[r+q for q in QU[c[k:]]]
def voiced(ns,prev,lo=57,hi=75): # the nearest way to play it
    best=None
    for t in range(3,8):
        for inv in range(4):
            v=sorted((n%12)+12*t+(12 if i<inv else 0) for i,n in enumerate(ns))
            if v[0]<lo or v[-1]>hi: continue
            c=sum(abs(a-b) for a,b in zip(v,prev)) if prev else abs(sum(v)/4-66)*4
            if best is None or c<best[0]: best=(c,v)
    return best[1] if best else sorted(60+(n%12) for n in ns)
def tune(text,bar,role,v=.9):
    out=[]; at=bar*16
    for tok in text.replace('|',' ').split():
        nm,_,l=tok.partition(':'); l=int(l)
        if nm!='r': out.append(dict(i=0,inst=role,m=note(nm)+12*(int(nm[-1])+1),len=l,v=v,role=role,tag=None,at=at,mode='m',bn=0,n=8))
        at+=l
    return out
# made sounds, for what nobody plays: a soft pad, a plucked bell-like one, the bottom of the bass
def tone_(m,sec,hs,dec,atk=.004,rel=.08,det=(0,),bright=1.):
    n=int((sec+rel)*SR); t=np.arange(n)/SR; y=np.zeros((n,2),np.float32); f=440*2**((m-69)/12)
    for k,d in enumerate(det):
        g=f*2**(d/1200); x=sum(a*np.sin(2*np.pi*g*h*t+rng.random()*6.28)*np.exp(-t*(dec*(1+(h-1)*.55))) for h,a in hs if g*h<15000); p=.5 if len(det)==1 else k/(len(det)-1); y[:,0]+=x*np.cos(p*np.pi/2); y[:,1]+=x*np.sin(p*np.pi/2)
    e=np.minimum(1,t/atk)*np.clip((sec+rel-t)/rel,0,1); return (y*e[:,None]).astype(np.float32)
SAW=[(h,1/h**1.6) for h in range(1,9)]
def pad(m,sec): return tone_(m,sec,SAW[:6],.05,.18,.5,(-7,-2,3,8))*.12
def bell(m,sec): return tone_(m,sec,[(1,1),(2,.5),(3,.22),(4,.16),(6,.07)],5.5,.002,.15,(-3,3))*.3
def sub(m,sec): return tone_(m,sec,[(1,1),(2,.28),(3,.1)],1.2,.004,.04)*.5
def fmbass(m,sec,v=1.): # a round electronic bass: one tone bending another, bright only as it starts
    n=int((sec+.05)*SR); t=np.arange(n)/SR; f=440*2**((m-69)/12); i=(1.9*v)*np.exp(-t*16)+.32; x=np.sin(2*np.pi*f*t+i*np.sin(2*np.pi*f*t))+.35*np.sin(2*np.pi*f*t); e=np.minimum(1,t/.005)*np.exp(-t*1.6)*np.clip((sec+.05-t)/.05,0,1); y=(x*e).astype(np.float32)*.3; return np.stack([y,y],1)
def cloud(m,sec,atk=.45,rel=1.3,bright=6): # a warm pad: a few voices drifting against each other, opening slowly
    n=int((sec+rel)*SR); t=np.arange(n)/SR; y=np.zeros((n,2),np.float32); f=440*2**((m-69)/12)
    for k,d in enumerate((-9,-4,3,8)):
        w=1+.0012*np.sin(2*np.pi*(.17+.09*k)*t+k*1.7); ph=2*np.pi*f*2**(d/1200)*np.cumsum(w)/SR; x=sum(np.sin(h*ph+k)*(1/h**1.75)*(1-.45*np.exp(-t*1.5) if h>2 else 1) for h in range(1,bright+1) if f*h<9000); p=(.12,.4,.6,.88)[k]; y[:,0]+=x*np.cos(p*np.pi/2); y[:,1]+=x*np.sin(p*np.pi/2)
    e=np.minimum(1,t/atk)**1.3*np.clip((sec+rel-t)/rel,0,1)**1.5; return (y*e[:,None]*.1).astype(np.float32)
def whisper(L,b,gain,pan=0.): # a soft lead: near a flute, near a sine, sliding a little into each note
    L=sorted(L,key=lambda e:e['at'])
    for i,e in enumerate(L):
        pv=L[i-1] if i else None; sec=e['len']*S16; n=int((sec+.5)*SR); t=np.arange(n)/SR; f=440*2**((e['m']-69)/12); j=pv is not None and pv['at']+pv['len']>=e['at']; g=440*2**((pv['m']-69)/12) if j else f*.985
        fr=f+(g-f)*np.exp(-t/.022); fr=fr*(1+.0032*np.sin(2*np.pi*5.1*t)*np.clip((t-.3)/.5,0,1)); ph=2*np.pi*np.cumsum(fr)/SR; x=np.sin(ph)+.22*np.sin(2*ph)+.1*np.sin(3*ph)+.03*np.sin(5*ph); en=np.minimum(1,t/.045)*np.clip((sec+.5-t)/.5,0,1)**1.6*(1-.18*np.clip(t/max(sec,.01),0,1)); y=(x*en*.25).astype(np.float32); add(b,np.stack([y,y],1),T(e['at']),gain*e['v'],pan)
MC={}
def machine(b,what,at,v,gain=1.,pan=0.,det=0.,cut=None): # an old drum machine: every hit the same, which is the point
    if what not in MC: x,sr=sf.read(R+'fp/synthesizer-percussion/samples/'+what+'.flac',dtype='float32',always_2d=True) if os.path.exists(R+'fp/synthesizer-percussion/samples/'+what+'.flac') else sf.read(glob.glob(R+'fp/synthesizer-percussion/**/'+what+'.flac',recursive=True)[0],dtype='float32',always_2d=True); MC[what]=((x if x.shape[1]==2 else np.repeat(x,2,1))/np.abs(x).max(),sr)
    x,sr=MC[what]; add(b,render(dict(m=0,c=0,sr=sr,x=x,g=1.,atk=0),det,cut or 3.,.05,0,.0003),T(at),gain*v**1.3,pan)
def tick(b,at,v,f=3600,pan=0.): # a tiny digital click: a blip and a grain of noise, gone in a hundredth of a second
    n=int(.03*SR); t=np.arange(n)/SR; y=(np.sin(2*np.pi*f*t)*np.exp(-t*420)+.5*rng.normal(0,1,n)*np.exp(-t*900))*.5; y[:20]*=np.linspace(0,1,20); add(b,np.stack([y,y],1).astype(np.float32),T(at),v,pan)
def around(name,bars_n,out): # the piece as a loop: what rings on past the end comes round to the start
    x,_=sf.read(R+name+'_new.wav'); a=int(LEAD*SR); n=int(round(bars_n*16*S16*SR)); y=x[a:a+n].copy(); t=x[a+n:]; y[:len(t)]+=t; y[-a:]+=x[:a]; sf.write(R+out,y,SR,subtype='FLOAT'); print('loop',len(y)/SR)
def round_off(x,ms=14,amt=.75): # takes the point off each strike: turns down whatever jumps ahead of its own recent level
    k=np.abs(x).max(1); H=64; m=len(k)//H; p=np.sqrt((k[:m*H].reshape(m,H)**2).mean(1))+1e-6; slow=np.copy(p); c=np.exp(-H/SR/(ms/1000*4)); y=0.
    for i in range(m): y=max(p[i]*0+y*c+(1-c)*p[i],p[i]*.0); slow[i]=y
    g=np.minimum(1,(slow*1.6+1e-6)/p)**amt; g=np.convolve(g,np.ones(5)/5,'same'); return (x*np.interp(np.arange(len(x)),np.arange(m)*H,g)[:,None]).astype(np.float32)
def soften(x,g=.45): # rounds the strikes off in the brights only, so the warmth stays where it is
    lo_=signal.sosfiltfilt(signal.butter(2,1300,'lp',fs=SR,output='sos'),x,axis=0).astype(np.float32); return round_off(lo_,20,.4)+round_off(x-lo_,14,1.)*g
def warm(m,sec,atk=.03,rel=.5,c1=1800,c2=700,dec=.6): # an old analog synth: three saws a hair apart, the filter closing from c1 to c2 after each strike
    n=int((sec+rel)*SR); t=np.arange(n)/SR; y=np.zeros((n,2),np.float32); f=440*2**((m-69)/12); k=np.exp(-t/dec)
    for i,(d,p) in enumerate(((-7,.15),(0,.5),(7,.85))):
        ph=2*np.pi*f*2**(d/1200)*(t+.0009*np.sin(2*np.pi*(.6+.13*i)*t+i*2)); x=np.zeros(n)
        for h in range(1,25):
            a,b=[np.exp(-(h*f/c)**2*.7)/h for c in (c1,c2)]
            if a<.002 and b<.002: break
            x+=np.sin(h*ph+i)*(b+(a-b)*k)
        y[:,0]+=x*np.cos(p*np.pi/2); y[:,1]+=x*np.sin(p*np.pi/2)
    e=np.minimum(1,t/atk)*np.clip((sec+rel-t)/rel,0,1)**1.6; return (y*e[:,None]*.14).astype(np.float32)
def bubble(m,sec=.5): # a small round note, gone almost as it's heard
    n=int((sec+.25)*SR); t=np.arange(n)/SR; f=440*2**((m-69)/12); ph=2*np.pi*(f*t-f*.02*.012*np.exp(-t/.012)); y=(np.sin(ph)+.22*np.sin(2*ph)*np.exp(-t/.08)+.12*np.sin(3*ph)*np.exp(-t/.05))*np.minimum(1,t/.006)*np.exp(-t/.17)*np.clip((sec+.25-t)/.1,0,1)*.3; return np.stack([y,y],1).astype(np.float32)
def glide(L,b,gain,pan=0.): # a soft hollow lead that slides from note to note
    L=sorted(L,key=lambda e:e['at'])
    for i,e in enumerate(L):
        pv=L[i-1] if i else None; sec=T(e['at']+e['len'])-T(e['at']); n=int((sec+.3)*SR); t=np.arange(n)/SR; f=440*2**((e['m']-69)/12); g=440*2**((pv['m']-69)/12) if pv and pv['at']+pv['len']>=e['at'] else f*.97
        fr=(f+(g-f)*np.exp(-t/.035))*(1+.004*np.sin(2*np.pi*4.8*t)*np.clip((t-.35)/.5,0,1)); ph=2*np.pi*np.cumsum(fr)/SR; x=sum(np.sin(h*ph)/h*np.exp(-(h*f/2300)**2) for h in (1,3,5,7))+.12*np.sin(2*ph); y=(x*np.minimum(1,t/.03)*np.clip((sec+.3-t)/.3,0,1)**1.5*.25).astype(np.float32); add(b,np.stack([y,y],1),T(e['at']),gain*e['v'],pan)
def sway(amount,per=1): # a lilt: every other sixteenth comes a little late (per: steps to a sixteenth, so two pieces on different grids lean together)
    global T
    if 'T_' not in globals(): globals()['T_']=T
    def T(s): x=s/per; k=np.floor(x/2)*2; r=x-k; r=r*(1+amount) if r<1 else 1+amount+(r-1)*(1-amount); return T_((k+r)*per)
def glow(m,sec,rate=4.6,dec=1.5,top=.18): # soft round keys that waver from side to side
    n=int((sec+.6)*SR); t=np.arange(n)/SR; f=440*2**((m-69)/12); x=(np.sin(2*np.pi*f*t+.5*np.exp(-t*5)*np.sin(2*np.pi*f*t))+top*np.sin(4*np.pi*f*t)*np.exp(-t/.4)+.06*np.sin(8*np.pi*f*t)*np.exp(-t/.1))*np.minimum(1,t/.014)*np.exp(-t/dec)*np.clip((sec+.6-t)/.6,0,1)*.28; w=.22*np.sin(2*np.pi*rate*t); return np.stack([x*(1+w),x*(1-w)],1).astype(np.float32)
def reeds(m,sec,hs,atk=.3,rel=.7): # a held tone with chosen partials, two of them a hair apart, breathing slightly
    n=int((sec+rel)*SR); t=np.arange(n)/SR; f=440*2**((m-69)/12); o=[]
    for d,p in ((-4,.0),(4,1.7)): ph=2*np.pi*f*2**(d/1200)*t+p; o.append(sum(a*np.sin(h*ph+h) for h,a in hs if f*h<9000)*(1+.06*np.sin(2*np.pi*.35*t+p)))
    e=np.minimum(1,t/atk)*np.clip((sec+rel-t)/rel,0,1)**1.5*.16; return np.stack([(o[0]*.75+o[1]*.35)*e,(o[0]*.35+o[1]*.75)*e],1).astype(np.float32)
