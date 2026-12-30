# What every looping piece starts with. Needs NAME, KEYS, TEMPO, FORM (sections of 8 slow bars) and CH (chords, one a slow bar); PER is 1 for
# a base and 2 for a layer, which is counted at double speed. SWAY leans every other sixteenth
import json,os,sys
PER=globals().get('PER',1); SOFT=STRICT=True
json.dump(dict(tempo=TEMPO,swing=0,bars=[dict(s=s,mode='m',b=b,n=8*PER,ev=[]) for s in FORM for b in range(8*PER)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
if globals().get('SWAY'): sway(SWAY,PER)
chs=[c for s in FORM for c in CH[s].split()]
def bars_(lo=55,hi=73): # number, section, bar of it, step it starts on, the chord voiced near the last one, its bass note
    prev=None
    for bi,c in enumerate(chs): r,bs,ns=parse(c); prev=voiced(ns,prev,lo,hi); l=28+(bs-28)%12; yield bi,FORM[bi//8],bi%8,bi*16*PER,prev,l+12 if l<31 else l
def boxes(at,h,ph,kicks,backs=(8,24),snare='Snare14',sv=.7,clap=0,hats=(.6,.42),ohat=()): # a bar of the drum machine
    for i,g in kicks: machine('mkk','Kick06',at+i,g,1.,0,1.5,.22)
    for i in backs:
        machine('msn',snare,at+i,sv,1.,.03,0)
        if clap: machine('clp','Clap01',at+i,clap,1.,-.08,0,.25)
    for i in range(0,32,4): machine('mhh','ClosedHiHat01-01',at+i,(hats[0] if i%8==4 else hats[1])*rng.uniform(.93,1.06),1.,.25,3,.06)
    for i in ohat: machine('mhh','OpenHiHat02-01',at+i,.45,1.,.2,3,.12)
    if ph==7: [machine('mtm',k,at+i,g,1.,pn,2) for k,i,g,pn in (('MidTom02-01',26,.38,.2),('LowTom02-01',29,.42,-.3))]
    if ph==0: machine('mcy','Cymbal01-01',at,.4,1.,-.3)
def mix(lv,width,narrow=('bass','sub','mkk')):
    LV.update({'mkk':(-18.5,.02,0),'msn':(-25.,.05,.12),'clp':(-28.,.06,.16),'mhh':(-32.,.03,.04),'mtm':(-27.,.05,.2),'mcy':(-33.,.02,.3),'shm':(-35.,.03,.06),'tck':(-38.,.03,.2)}); LV.update(lv)
    for k in Z:
        if k not in narrow: c=Z[k].mean(1,keepdims=True); Z[k]=(c+(Z[k]-c)*width).astype(np.float32)
    finish(); around(NAME,len(bars),NAME+'_loop.wav')
def trim(kit=True): # the usual tidying of the drums
    for k,f in (('msn',(('hp',200,0,0),('lp',7500,0,0))),('clp',(('hp',500,0,0),('lp',7000,0,0))),('mhh',(('hp',7000,0,0),)),('shm',(('hp',6000,0,0),))):
        if k in Z: Z[k]=eq(Z[k],*f)
CHORDS=lambda base: next(l for l in open(os.path.join(HERE,base+'.py')).read().split('\n') if l.startswith('CH='))
BL=[]
def jingle(at,g): # small bells, shaken (a tambourine, cut short)
    if not BL: BL.extend(sf.read(f,dtype='float32',always_2d=True) for f in sorted(glob.glob(R+'vsco/Percussion/Tamb1-Hit*')))
    x,sr=BL[int(rng.integers(len(BL)))]; x=x if x.shape[1]==2 else np.repeat(x,2,1); x=x/np.abs(x).max(); w=np.abs(x).max(1); on=int(np.argmax(w>.2)); x=x[max(0,on-60):on+int(.45*sr)].copy(); x[-2000:]*=np.linspace(1,0,2000)[:,None]; add('slg',x if sr==SR else signal.resample_poly(x,SR//100,sr//100,axis=0).astype(np.float32),T(at)+rng.normal(0,.002),g*rng.uniform(.85,1.1),.35)
