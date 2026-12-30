import json, sys, numpy as np, soundfile as sf, glob, os, re
from scipy import signal
from lib import *
# LONG=1: the whole song, for the site: the verse and the chorus twice before the last one (played again, not copied)
def longer(bars):
    if not os.environ.get('LONG'): return bars
    import copy; at=[i for i,b in enumerate(bars) if b['b']==0]; sec=[bars[a:z] for a,z in zip(at,at[1:]+[len(bars)])]; k=[x[0]['mode'] for x in sec]; assert k==['i','m','f','t','e'],k
    first=copy.deepcopy(sec[2])
    for b in first: b['ev']=[e for e in b['ev'] if e['inst']!='swell']
    return sec[0]+copy.deepcopy(sec[1])+first+sec[1]+sec[2]+sec[3]+sec[4]
rng=np.random.default_rng(11); song=json.load(open(R+NAME+'_song.json')); S16=15/song['tempo']; bars=longer(song['bars']); LEAD=.25+(4*S16 if 'HOOK' in globals() and not globals().get('GENTLE') else 0)
LEN=int((len(bars)*16*S16+LEAD+3.2)*SR); buses={}
def bus(n): return buses.setdefault(n,np.zeros((LEN,2),np.float32))
I={k:get(k) for k in KEYS}
for k,L in I.items():   # evens the recordings out note to note, but keeps loud and soft apart
    for v in {s['v'] for s in L}:
        q=[s for s in L if s['v']==v]; med=np.median([s['rms'] for s in q])
        for s in q: s['g']=float((med/s['rms'])**.8)
    top=np.median([s['rms'] for s in L if s['v']==max(z['v'] for z in L)])
    for s in L: s['g']*=.12/top
# time: the band breathes together, a little; and each player leans their own way
nb=len(bars)*16+16; drift=np.cumsum(rng.normal(0,1,nb)); drift=signal.filtfilt(*signal.butter(2,.04),drift); drift=(drift-np.linspace(drift[0],drift[-1],nb)); drift*=.006/max(1e-9,np.abs(drift).max())*(0 if globals().get('STRICT') else 1) # (STRICT: two pieces that play together keep exact time)
SWING=song.get('swing',0) # (every other sixteenth a touch late, the way the site plays it)
def T(step): return LEAD+(step+(2*SWING if round(step)%2 else 0))*S16+float(np.interp(step,np.arange(nb),drift))
class Player:
    def __init__(s,lean,jit): s.lean=lean; s.j=jit; s.w=0
    def __call__(s): s.w=.8*s.w+rng.normal(0,s.j*.6); return s.lean+s.w
used={}
def pick(L,m,v,far=9):
    lay=max(s['v'] for s in L); want=int(np.clip(round(v*lay+rng.normal(0,.12)),0,lay))
    c=sorted(L,key=lambda s:(abs(s['m']-m)+1.6*abs(s['v']-want)+(2.2 if used.get(id(L))==s['f'] else 0)+rng.random()*.5)); s=c[0]; used[id(L)]=s['f']; return s
def render(s,m,sec,rel,off=0.,atk=0.002,det=0.):
    st=(m-s['m'])-s['c']/100+det/100; k=2**(st/12)*s['sr']/SR; left=len(s['x'])/k/SR-off*s['sr']/SR/k; sec=max(.05,min(sec,left-rel-.02)) if left<sec+rel else sec; need=int((sec+rel+.02)*SR); a=int(off*s['sr']); x=s['x'][a:a+int(need*k)+64]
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
# ---- the opening: a drum fill, then the whole band from the first beat, with a hook of its own (HOOK: four bars, written like the
# tunes in desk-songs.js). The site's own opening is one instrument by itself, which on real ones sounds like nobody else turned up
PCS={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def written(text,role='hook',v=.95):
    out=[]
    for b,bar in enumerate(text.split('|')):
        at=0; ln=4
        for tok in bar.split():
            nm,_,l=tok.partition(':'); ln=int(l) if l else ln
            if nm!='r': out.append((b,dict(i=at,inst='hook',m=PCS[nm[0]]+{'#':1,'b':-1}.get(nm[1],0)+12*(int(nm[-1])+1),len=ln,v=v,role=role,tag=None)))
            at+=ln
        assert at==16,(b,at)
    return out
def opening():
    v0=next(i for i,b in enumerate(bars) if b['mode']=='m'); D=lambda i,k,v:dict(i=i,inst=k,m=None,len=1,v=v,role='drums',tag=None)
    for b in range(4):
        keep=[e for e in bars[b]['ev'] if e['role'] in('pad',)]; bars[b]['ev']=keep+[dict(e) for e in bars[v0+b]['ev'] if e['role'] in('bass','comp') or e['role']=='drums' and not(b==3 and e['i']>=12 and e['inst']!='kick') and e['inst']!='crash']; bars[b]['mode']='m'
    for b,e in written(HOOK): bars[b]['ev'].append(e)
    if globals().get('GENTLE'): return # (a quiet song just starts)
    bars[0]['ev']+=[D(-4,'snare',.8),D(-3,'snare',.45),D(-2,'tomh',.8),D(-1,'toml',.85),D(0,'crash',.85)]; bars[3]['ev']+=[D(12,'snare',.75),D(13,'snare',.5),D(14,'tomh',.8),D(15,'toml',.9)]; bars[4]['ev']+=[D(0,'crash',.65)]
if 'HOOK' in globals(): opening(); json.dump(dict(song,bars=bars),open(R+NAME+('_long' if os.environ.get('LONG') else '')+'_played.json','w')) # (what's really played, for check.py)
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