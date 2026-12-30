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
