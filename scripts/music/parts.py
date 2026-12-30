# ---- parts any song can call on (exec'd after p1)
def at_groups(L):
    g={}
    for e in L: g.setdefault(e['at'],[]).append(e)
    return sorted(g.items())
def chord_ends(): # the pedal comes up where the harmony moves
    ts=sorted({e['at'] for e in ev if e['role']=='pad'}|{b*16 for b in range(len(bars)+1)}); return ts
PED=chord_ends()
def pedal(at): return next((t for t in PED if t>at),at+16)
def piano(L,b,pl,gain,pan=0.,ped=True,soft=0.,lo=9000,spread=.006,key='upr',det=0.):
    prev={}
    for at,c in at_groups(L):
        c=sorted(c,key=lambda e:e['m']); roll=abs(rng.normal(0,spread)); t=T(at)+pl()
        for j,e in enumerate(c):
            v=float(np.clip(e['v']*LIFT[e['mode']]*rng.uniform(.93,1.05)-soft,.1,1.1)); end=pedal(at) if ped else at+e['len']; sec=max(.12,(max(end,at+e['len'])-at)*S16-.03)
            s=pick(I[key],e['m'],np.clip((v-.25)/.8,0,1)); y=render(s,e['m'],min(sec,4.),.14 if ped else .09,0,.0008,det); add(b,tone(y,lo*(.55+.5*v)),t+j*roll,gain*v**1.5,pan+(e['m']-64)*.007)
def bow(L,k,b,pl,gain,pan,oct_=0,det=0.):
    L=sorted(L,key=lambda e:e['at'])
    for i,e in enumerate(L):
        pv=L[i-1] if i else None; nx=L[i+1] if i+1<len(L) else None; sec=e['len']*S16; join=pv is not None and pv['at']+pv['len']>=e['at']-.01; m=e['m']+oct_; joins=nx is not None and nx['at']<=e['at']+e['len']+.01
        v=float(np.clip(e['v']*LIFT[e['mode']]*(.92+.14*np.sin(np.pi*min(1,(e['at']%64)/56)))+(e['m']-76)*.006,.3,1.15)); s=pick(I[k],m,np.clip((v-.35)/.6,0,1)); off=min(.11,s['atk']*.75)
        y=render(s,m,sec+(.05 if joins else -.02),.12 if joins else .3,off,.05 if join else .035,det+rng.normal(0,3))
        if sec>.55: y=shape(y,sec,.9,.96,1.08 if sec>1.1 else 1.)
        add(b,y,T(e['at'])+pl()-.03,gain*v**1.3,pan)
def pluck(L,k,b,pl,gain,pan,hold=1.,lo=7000,vel=.8):
    for e in sorted(L,key=lambda e:e['at']):
        v=float(np.clip(e['v']*LIFT[e['mode']]*rng.uniform(.88,1.06)*(1.08 if e['at']%4==0 else .94),.1,1.1)); s=pick(I[k],e['m'],np.clip(v*vel,0,1)); add(b,tone(render(s,e['m'],e['len']*S16*hold,.07,0,.001,rng.normal(0,2)),lo),T(e['at'])+pl(),gain*v,pan)
def grip(c):
    pc={e['m']%12 for e in c}; out=[]
    for o in (40,45,50,55,59,64):
        q=[m for m in range(o,o+5) if m%12 in pc]
        if q and (not out or q[0]>out[-1]): out.append(q[0])
    return out
def strum(st,b='gtr',k='gtr',gain=1.,pans=(-.78,.78),ring=2.6):
    st=dict(st); ks=sorted(st)
    for side,pan in enumerate(pans):
        pl=Player(.002 if side else -.002,.006)
        for i,at in enumerate(ks):
            c=st[at]; g=grip(c); down=at%4==0 or at>=END; acc=c[0]['v']*(1. if down else .8)*LIFT[c[0]['mode']]*(1.12 if at%8==4 else 1)*rng.uniform(.93,1.06); nxt=ks[i+1] if i+1<len(ks) else at+14; sec=min((nxt-at)*S16*.98,ring) if at<END else 3.4
            order=g if down else g[::-1][:4]; t=T(at)+pl()-.008; sp=.02 if at>=END else rng.uniform(.006,.010) if down else rng.uniform(.004,.007)
            for j,m in enumerate(order): s=pick(I[k],m,np.clip(acc*.75,0,1)); add(b,render(s,m,sec,.05,0,.001,rng.normal(0,2)),t+j*sp,gain*acc*(.95 if j else .85)*(1-.06*j),pan)
def bassline(L,short=.82):
    bp=Player(.003,.004)
    for e in sorted(L,key=lambda e:e['at']):
        sec=e['len']*S16*(.95 if e['at']%4==0 else short); s=pick(I['bass'],e['m'],np.clip(.55*e['v']+(.12 if e['at']%16==0 else 0)+rng.normal(0,.05),0,1)); add('bass',render(s,e['m'],min(sec,3.),.06,0,.001),T(e['at'])+bp(),e['v']*rng.uniform(.94,1.04)*(1.05 if e['at']%16==0 else 1))
def pad_strings(top=True,high=False,gain=1.,modes='imfudte'):
    for at,c in at_groups([e for e in A('pad') if e['mode'] in modes]):
        c=sorted(c,key=lambda e:e['m']); sec=c[0]['len']*S16; big=c[0]['mode'] in 'fte'; parts=[('vc',c[0]['m']-12,.45,.95),('vla',c[0]['m'],.2,.75),('vla',c[1]['m'],.28,.7)]+([('vln',c[-1]['m'],-.4,.8)] if top else [])+([('vln',c[-1]['m']+12,-.5,.6)] if high and big else [])
        for k,m,pan,g in parts:
            s=pick(I[k],m,.75 if big else .35); add('str',shape(render(s,m,sec+.06,.42,.05,.13,rng.normal(0,3)),sec,.86,1.,1.08 if (at//16)%4==3 else .94),T(at)-.09+rng.normal(0,.008),g*gain*(1. if big else .8),pan)
def bells(L,gain=1.):
    gp=Player(.004,.006)
    for e in L: s=pick(I['glk'],e['m']+12,1); add('glk',render(s,e['m']+12,1.6,.5,0,.001),T(e['at'])+gp(),gain*e['v']*rng.uniform(.8,1),.45)
def horns(L,oct_=0,gain=.85,b='horn'):
    hp=Player(.008,.01)
    for e in L:
        m=e['m']+oct_; s=pick(I['hsus'],m,.55); sec=e['len']*S16; y=render(s,m,sec*.97,.2,0,.02,rng.normal(0,3)); add(b,shape(y,sec,.85,1.,.94),T(e['at'])+hp()-.035,gain*e['v'],-.42)
def hits(L,gain=.5,cap=2.2,b='hits'): # brass, short and tight: trumpets over trombones
    P=[Player(.004,.006) for _ in range(4)]
    for at,c in at_groups(L):
        c=sorted(c,key=lambda e:e['m']); v=c[0]['v']; sec=min(c[0]['len'],cap)*S16; notes=[c[0]['m']-12]+[e['m'] for e in c]+[c[-1]['m']+12 if c[-1]['m']<66 else c[0]['m']+12]
        for j,m in enumerate(notes):
            lo=m<61; s=pick(I['bstac'] if lo else I['tstac'],m,.72 if v<1 else .95); add(b,tone(render(s,m,max(.15,sec*.95),.12,0,.002,rng.normal(0,4)),7000 if v<1 else 11000),T(at)+P[j%4]()-min(.022,s['atk']),gain*v,[-.35,.4,.15,-.15,-.45][j%5])
def chop(L,b='egt',k='gst',gain=1.,pan=0.,up=0): # short guitar chords on the top strings, the hand never stopping: down on the beat, up between
    pl=Player(.002,.005)
    for at,c in at_groups(L):
        ns=sorted({e['m']+up for e in c}); down=at%2==0; acc=c[0]['v']*LIFT[c[0]['mode']]*rng.uniform(.9,1.08)*(1.15 if at%8==4 else 1.); t=T(at)+pl()
        for j,m in enumerate(ns if down else ns[::-1]): s=pick(I[k],m,1); add(b,tone(render(s,m,min(.24,c[0]['len']*S16*.9),.05,0,.001,rng.normal(0,2)),4500+4500*min(1,acc)),t+j*rng.uniform(.003,.006),gain*acc*(1-.08*j),pan)
def trombones(L,gain=.8,b='brass',pan=.3):
    pl=Player(.01,.009)
    for e in L: s=pick(I['bsus'],e['m'],.5); sec=e['len']*S16; add(b,tone(shape(render(s,e['m'],sec*.95,.16,0,.012,rng.normal(0,3)),sec,.9,.95,1.),5200),T(e['at'])+pl()-.03,gain*e['v'],pan)
def spic(L,k,b,pl,gain,pan,oct_=0): # short bows, bouncing
    for e in L:
        v=float(np.clip(e['v']*LIFT[e['mode']]*rng.uniform(.86,1.05)*(1.2 if e['at']%4==0 else .88),.1,1.15)); s=pick(I[k],e['m']+oct_,np.clip(v,0,1)); add(b,render(s,e['m']+oct_,.34,.12,0,.001,rng.normal(0,4)),T(e['at'])+pl()-min(.03,s['atk']),gain*v,pan)
def chords(): # what the harmony is and for how long: (at, length, the bass note, the root for a power chord, section)
    out=[]; bs=A('bass'); ps=dict(at_groups(A('pad'))); cs=A('comp')+A('comp2')
    for bi,b in enumerate(bars):
        here=[(a,c[0]['len'],c) for a,c in sorted(ps.items()) if bi*16<=a<bi*16+16] or ([] if any(a<bi*16<a+c[0]['len'] for a,c in ps.items()) else [(bi*16,16,[e for e in cs if bi*16<=e['at']<bi*16+16])]) # (not every section has its chords written out: from what's played, then)
        for at,ln,c in here:
            r=[e for e in bs if at<=e['at']<at+ln]
            if not r and not c: continue
            low=min(r,key=lambda e:e['at'])['m'] if r else min(e['m'] for e in c)-12; pc={e['m']%12 for e in c}
            root=next((q for q in sorted(pc,key=lambda q:q!=low%12) if (q+7)%12 in pc and ((q+3)%12 in pc or (q+4)%12 in pc)),low%12); out.append((at,ln,low,40+(root-40)%12,b['mode']))
    return out
def drive(x,k,cab=4600): y=np.tanh(x/(rms(x)*3)*k)*rms(x); return signal.sosfilt(signal.butter(3,cab,'lp',fs=SR,output='sos'),y,axis=0).astype(np.float32) # an amp being pushed, and its speaker
def drumline(clash=True): # snares, tenors, a bass drum and hand cymbals: a line on the move, not a kit
    P=R+'vsco/VSCO 1 Percussion/'; DY=['ppp','pp','p','mp','mf','f','ff','fff']
    def grab(pat,rx):
        out={}
        for f in sorted(glob.glob(P+pat)):
            q=re.search(rx,os.path.basename(f))
            if not q: continue
            x,sr=sf.read(f,dtype='float32',always_2d=True); x=x if x.shape[1]==2 else np.repeat(x,2,1); x=x if sr==SR else signal.resample_poly(x,SR//100,sr//100,axis=0).astype(np.float32); w=np.abs(x).max(1); on=int(np.argmax(w>w.max()*.12)); out.setdefault(DY.index(q[1]),[]).append(x[max(0,on-60):]/w.max())
        return out
    SN=grab('drums/snare/drum3_marching/*',r'snare3_(p+|mp|f+)_'); SN.setdefault(6,[]).extend(grab('drums/snare/drum3_marching/*',r'rimshot_(f+)_').get(6,[])); BD=grab('drums/bass/*',r'^bdrum_(p+|mp|f+)_\d'); TN=grab('drums/tenor/tenor_higher/*',r'tenorH_(p+|m[pf]|f+)_'); CL={k:v for k,v in grab('varMetal/Cymbals/clash/*',r'hit_(p+|mp|f+)_loose').items()}; CT=grab('varMetal/Cymbals/clash/*',r'hit_(f+)_(?:very)?tight'); prev={}
    def hit(b,S,at,v,g,pan=0.,det=0.,cut=None,jit=.004,t=0.):
        ks=sorted(S); k=min(ks,key=lambda q:abs(q-(v*7))); near=[(q,i) for q in ks if abs(q-k)<=1 for i in range(len(S[q]))]; c=[z for z in near if z!=prev.get(b)] or near; z=c[rng.integers(len(c))]; prev[b]=z; y=S[z[0]][z[1]]; r=2**(det/12); n=int(min(len(y),(cut or 6.)*SR*r)/r)-2; i=np.arange(n)*r; j=i.astype(int); y=y[j]+(y[j+1]-y[j])*(i-j)[:,None].astype(np.float32)
        if cut: y=y*np.minimum(1,np.linspace(6,0,len(y)))[:,None].astype(np.float32)
        add(b,y.astype(np.float32),T(at)+rng.normal(0,jit)+t,g*v**1.6,pan)
    for e in A('drums'):
        k,v,at=e['inst'],e['v']*LIFT[e['mode']],e['at']
        if k=='snare':
            for s in range(3): # three of them, never quite together
                hit('snare',SN,at,np.clip(v*rng.uniform(.92,1.06),.08,1),.6,(-.35,.05,.4)[s],rng.normal((-.5,0,.6)[s],.12),.5,.005)
            if v>.8 and at%8==4: hit('snare',SN,at,.3,.6,.1,0,.3,.002,-.028) # (a flam)
        elif k=='kick': hit('bd',BD,at,np.clip(v*.85,.1,1),1.,0,rng.normal(0,.05),1.6)
        elif k in('tomh','tomm','toml'): hit('tom',TN,at,np.clip(v,0,1),.8,{'tomh':.35,'tomm':.1,'toml':-.25}[k],{'tomh':1.5,'tomm':-1,'toml':-4}[k],.8)
        elif k=='crash': hit('clash',CL,at,min(1,v),1.,-.1)
    if clash:
        for bi,b in enumerate(bars[:-3]):
            if b['mode'] in 'ft':
                for i in (4,12): hit('clash',CT,bi*16+i,.62 if b['mode']=='f' else .74,.5,-.1,0,.45)
def timpani(L,gain=1.): # five drums, each retuned as little as it can be
    global TM
    if 'TM' not in globals():
        TM=[]
        for f in sorted(glob.glob(R+'vsco/Percussion/Timpani/*Hit*.wav')):
            x,sr=sf.read(f,dtype='float32',always_2d=True); x=x if x.shape[1]==2 else np.repeat(x,2,1); y=x.mean(1)[int(.08*sr):int(1.2*sr)]; n=1<<18; P=np.abs(np.fft.rfft(y*np.hanning(len(y)),n)); fr=np.arange(len(P))*sr/n; w=np.abs(x).max(1); on=int(np.argmax(w>w.max()*.1)); q=re.search(r'Timpani(\d)_Hit_v(\d)',f); at=440*2**(((0,41.5,46.6,49.5,52.4,54.6)[int(q[1])]-69)/12); k=(fr>at*.9)&(fr<at*1.11); # (near where each drum's own note is: its overtone is as loud)
            TM.append(dict(d=int(q[1]),v=int(q[2]),m=69+12*np.log2(fr[k][np.argmax(P[k])]/440),x=x[max(0,on-60):]/w.max(),sr=sr))
        for d in {t['d'] for t in TM}:
            med=np.median([t['m'] for t in TM if t['d']==d]); print('timpani',d,'%.1f'%med,end='; ')
            for t in TM:
                if t['d']==d and abs(t['m']-med)>1: t['m']=med
    for e in L:
        m=e['m']; c=sorted(TM,key=lambda t:abs(t['m']-m)+.8*abs(t['v']-1-3*e['v'])+rng.random()*.4)[0]; add('timp',render(dict(m=c['m'],c=0,sr=c['sr'],x=c['x'],g=1.,atk=0),m,1.8,.6,0,.0005),T(e['at'])+rng.normal(0,.004),gain*e['v']**1.5,.18)
def giants(L,gain=1.): # drums the size of a person: L is (step, how hard)
    fs=sorted(glob.glob(R+'vsco/VSCO 1 Percussion/drums/other/ethnic/giant/**/*hit*.wav',recursive=True)); S=[]
    for f in fs: x,sr=sf.read(f,dtype='float32',always_2d=True); x=x if x.shape[1]==2 else np.repeat(x,2,1); w=np.abs(x).max(1); on=int(np.argmax(w>w.max()*.12)); S.append((2 if '_ff_' in f else 1 if '_f_' in f else 0,x[max(0,on-60):]/w.max(),sr))
    for at,v in L:
        for pan in (-.45,.4): z=[s for s in S if s[0]==(2 if v>.85 else 1 if v>.5 else 0)] or S; s=z[rng.integers(len(z))]; add('giant',render(dict(m=0,c=0,sr=s[2],x=s[1],g=1.,atk=0),rng.normal(-3 if pan<0 else -1,.15),2.2,.5,0,.0005),T(at)+rng.normal(0,.006),gain*v**1.4,pan)
def reed(L,k,b,pl,gain,pan,oc=0,short=None,cut=9000,late=0.): # one wind player: joined notes slurred, held ones shaped, quick ones tongued (short: the set for those)
    L=sorted(L,key=lambda e:e['at'])
    for i,e in enumerate(L):
        pv=L[i-1] if i else None; nx=L[i+1] if i+1<len(L) else None; sec=e['len']*S16; j=pv is not None and pv['at']+pv['len']>=e['at']-.01 and pv['m']!=e['m']; jn=nx is not None and nx['at']<=e['at']+e['len']+.01; q=short and sec<.32 and not j
        s=pick(I[short if q else k],e['m']+oc,np.clip(e['v']*LIFT[e['mode']]*.75,0,1)); y=render(s,e['m']+oc,sec*(1.01 if jn else .88),.09 if jn else .2,.05 if j else 0,.04 if j else .005,rng.normal(0,3))
        if sec>.6: y=shape(y,sec,.88,1.,.9)
        add(b,tone(y,cut),T(e['at'])+late+pl()-(0 if j else min(.035,s['atk'])),gain*e['v']*LIFT[e['mode']],pan)
WD={}
def wood(at,v,pat='claves_mf*',gain=1.,pan=0.): # a click of real wood
    if pat not in WD:
        WD[pat]=[]
        for f in sorted(glob.glob(R+'vsco/VSCO 1 Percussion/varWood/'+pat)): x,sr=sf.read(f,dtype='float32',always_2d=True); x=x if x.shape[1]==2 else np.repeat(x,2,1); w=np.abs(x).max(1); on=int(np.argmax(w>w.max()*.15)); WD[pat].append((x[max(0,on-40):]/w.max(),sr))
    x,sr=WD[pat][rng.integers(len(WD[pat]))]; add('wood',render(dict(m=0,c=0,sr=sr,x=x,g=1.,atk=0),rng.normal(0,.08),.5,.1,0,.0003),T(at)+rng.normal(0,.002),gain*v,pan)
def echo(x,steps=3,fb=.42,mix=.5,cut=3200): # repeats that cross from one side to the other, duller each time; in time with the song
    n=int(steps*S16*SR); out=x.copy(); w=x[:,::-1]*mix
    for k in range(6):
        w=np.vstack([np.zeros((n,2),np.float32),w[:-n]])*(1. if k==0 else fb); w=signal.sosfilt(signal.butter(1,[180,cut],'bp',fs=SR,output='sos'),w,axis=0).astype(np.float32); out+=w; w=w[:,::-1]
    return out
def swells(L,gain=.7,b='chord'): # long brass chords that lean into the next one: trombones, trumpets where it's high for them
    for at,c in at_groups(L):
        for j,e in enumerate(sorted(c,key=lambda e:e['m'])): m=e['m']-12*(j==0); s=pick(I['bsus' if m<=65 else 'tsus'],m,.6); sec=e['len']*S16; add(b,tone(shape(render(s,m,sec*.98,.25,0,.03,rng.normal(0,3)),sec,.7,.9,1.15),6500),T(at)-.03+rng.normal(0,.006),gain*e['v'],(-.3,.1,.4,-.1)[j%4])
def tubas(L):
    for e in L: sec=e['len']*S16; s=pick(I['tub'],e['m'],.5); add('tuba',render(s,e['m'],min(sec,4)*.95,.15,0,.01),T(e['at'])-.03,e['v'],0)
def roll(at,ln,m,v0,v1,step=.5): return [dict(m=m,v=v0+(v1-v0)*i*step/ln,at=at+i*step) for i in range(int(ln/step))] # for timpani()
TP={}
def tap(b,at,v,pat,gain=1.,pan=0.,det=0.,layers=None,jit=.004,late=0.,cut=None): # anything hit, shaken or clapped: pat under Struck Idiophones; layers: the words in the names, soft to loud
    k=(pat,tuple(layers or ()))
    if k not in TP:
        TP[k]=[]
        for f in sorted(glob.glob(R+'vcsl/Idiophones/Struck Idiophones/'+pat)):
            x,sr=sf.read(f,dtype='float32',always_2d=True); x=x if x.shape[1]==2 else np.repeat(x,2,1); w=np.abs(x).max(1); on=int(np.argmax(w>w.max()*.12)); TP[k].append((next((i for i,q in enumerate(layers) if q in f),0) if layers else 0,x[max(0,on-60):]/w.max(),sr,f))
        assert TP[k],pat
    n=len(layers) if layers else 1; want=int(np.clip(round(v*n-.5),0,n-1)); c=[z for z in TP[k] if z[0]==want] or TP[k]; c=[z for z in c if z[3]!=last_tap.get(b)] or c; z=c[rng.integers(len(c))]; last_tap[b]=z[3]
    add(b,render(dict(m=0,c=0,sr=z[2],x=z[1],g=1.,atk=0),det+rng.normal(0,.1),cut or 1.6,.12,0,.0004),T(at)+late+rng.normal(0,jit),gain*v**1.3,pan)
last_tap={}
def shake(at,v,gain=1.,pan=.35): tap('shk',at,v,'Shaker, Small/Mid_ShakerHighFaster_'+('Down' if at%2==0 else 'Up')+'*',gain,pan,0,None,.003,-.018)
def claps(at,v,gain=1.): # a few pairs of hands
    for pan,d in ((-.5,-.4),(.1,.2),(.55,.5)): tap('clp',at,v*rng.uniform(.85,1.05),'Claps/Clap_rr*',gain*.6,pan,d+rng.normal(0,.3),None,.009,-.004)
CJ=dict(low=('Cajon/Cajon_hit3_*',('_p_','_mp_','_f_')),slap=('Cajon/Cajon_hit1_*',('_mp_','_f_','_fff_')),mid=('Cajon/Cajon_hit2_*',('_pp_','_mp_','_f_')))
def box(what,at,v,gain=1.): tap('caj',at,v,CJ[what][0],gain,{'low':0,'slap':.08,'mid':-.06}[what],0,CJ[what][1])
