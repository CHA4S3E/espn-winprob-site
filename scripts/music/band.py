# What the holiday recordings share: a guitar lead, an amp each side, and the bits of percussion the songbook asks for by name
def once(L):
    seen=set(); return [e for e in L if not((e['at'],e['m']) in seen or seen.add((e['at'],e['m'])))]
up=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]
VS=once([e for e in A('mel') if e['mode'] not in 'fte']); CHO=once([e for e in A('mel') if e['mode'] in 'fte']+[e for e in A('mel2') if e['mode'] in 'ft']); HK=A('hook'); CO=A('comp'); CH=chords()
top=lambda L:[max(c,key=lambda e:e['m']) for _,c in at_groups(L)] # (the tune alone, out of whatever doubles it)
def fit(L,lo,hi): # the whole line moved by octaves till it sits in an instrument's range
    ms=[e['m'] for e in L]; o=0
    while ms and np.median(ms)+o>hi: o-=12
    while ms and np.median(ms)+o<lo: o+=12
    return up(L,o)
def guitar(L,gain=1.1,pan=-.05,both=True): # the tune on a clean electric, and a second one just behind it
    L=[dict(e,len=e['len']*1.06) for e in L]; pluck(fit(L,62,76),'emi','lead',Player(.004,.006),gain,pan,1.,6500,.9)
    if both: pluck(fit(L,62,76),'egt','lead',Player(.01,.006),gain*.5,pan+.25,1.,6000,.75)
def amps(modes='ft',first=True,gain=1.): # an electric each side holding the chord down, with some dirt on it
    for at,ln,low,root,md in CH:
        big=md in modes or first and at<64
        for pan in (-.62,.62):
            for q in ((0,6,8,14) if big and ln>=16 else (0,6) if big and ln>=8 else (0,)):
                for j,m in enumerate((root,root+7,root+12)): s=pick(I['egt'],m,.7); l=(6 if q in(0,8) else 2) if big else ln*.9; add('amp',render(s,m,min(l,ln-q)*S16*.96,.06,0,.001,rng.normal(0,3)),T(at+q)+j*.006+rng.normal(0,.004),gain*(1. if q in(0,8) else .8)*LIFT[md]*(1. if big else .7),pan)
def section(L,gain=1.,low=True): # trumpets on it, trombones an octave down
    line(L,'solo',Player(.004,.007),.05,.9*gain); line(up(L,0,.85),'brass',Player(.013,.009),-.28,.62*gain,5)
    if low: line(up(L,-12),'brass',Player(.012,.009),.32,.62*gain,0,low=True)
BL=[]
def jingle(at,g):
    if not BL: BL.extend(sf.read(f,dtype='float32',always_2d=True) for f in sorted(glob.glob(R+'vsco/Percussion/Tamb1-Hit*')))
    x,sr=BL[int(rng.integers(len(BL)))]; x=x if x.shape[1]==2 else np.repeat(x,2,1); x=x/np.abs(x).max(); w=np.abs(x).max(1); on=int(np.argmax(w>.2)); x=x[max(0,on-60):on+int(.4*sr)].copy(); x[-2000:]*=np.linspace(1,0,2000)[:,None]; add('jin',x if sr==SR else signal.resample_poly(x,SR//100,sr//100,axis=0).astype(np.float32),T(at)+rng.normal(0,.003),g,.4)
def extras(): # (after drums.py)
    kit('side','snare_14/sidestick/top','snare_14/sidestick/oh'); g=[]
    for e in A('drums'):
        k,v,at=e['inst'],e['v']*LIFT[e['mode']],e['at']
        if k=='kicks': hit('kick',at,np.clip(v*.6,0,1),.8,.3)
        elif k=='sleigh': jingle(at,.5*v)
        elif k in('clap','snap'): claps(at,v*.7)
        elif k=='taiko': g.append((at,min(1,v)))
        elif k=='rim': hit('side',at,np.clip(v*.7,0,1),.6,.4,.1)
        elif k=='shaker': shake(at,v*.7)
        elif k=='brush': hit('snare',at,np.clip(v*.35,.05,.4),.5,.35,.06)
        elif k=='ride': hit('hat',at,np.clip(v*.5,0,1),.3,.25,.35)
    if g: giants(g)
def board(lv): # the usual tidying up
    if 'lead' in Z: Z['lead']=echo(squash(eq(drive(eq(Z['lead'],('hp',140,0,0)),1.25,7500),('pk',330,1.,-2),('pk',2500,.8,3)),-24,2.4,.012,.18),3,.22,.18,3500)
    if 'amp' in Z: Z['amp']=eq(drive(eq(Z['amp'],('hp',100,0,0),('pk',700,.8,2)),1.7,5200),('hp',95,0,0),('pk',320,1.,-3),('pk',2600,.9,3))
    if 'pno' in Z: Z['pno']=squash(eq(Z['pno'],('hp',80,0,0),('pk',330,1.,-3),('pk',2600,.8,2.5),('hs',6500,.8,3)),-25,2.2,.02,.2)
    for k,f in (('clp',('hp',400,0,0)),('jin',('hp',3000,0,0)),('giant',('hp',38,0,0))):
        if k in Z: Z[k]=eq(Z[k],f)
    LV.update({'lead':(-18.,.12,.14),'amp':(-23.5,.12,.04),'gtr':(-23.,.14,.05),'pno':(-23.,.12,.1),'bass':(-17.,.02,0),'solo':(-19.,.08,.22),'brass':(-20.5,.07,.26),'horn':(-25.,.05,.34),'str':(-27.5,.05,.4),'glk':(-29.,0,.38),'jin':(-28.,.1,.1),'shk':(-32.,.1,.06),'clp':(-27.,.2,.06),'giant':(-23.,.08,.26),'timp':(-22.,.05,.25),'over':(-22.,.13,.05),'snare':(-17.5,.18,.05),'kick':(-16.,.05,0),'tamb':(-31.,.1,.06)}); LV.update(lv); finish()
