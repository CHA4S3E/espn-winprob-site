import json,os
NAME='lineup-card'; KEYS=['fmp','vib','emi','gst','bass']; TEMPO=168; FORM='AABBCA'
CH={'A':'Dmaj9 Dmaj9 Bm9 Bm9 Gmaj9 Gmaj9 Em9 A13s','B':'Gmaj7 A6/G F#m7 Bm9 Em9 A9s Dmaj9 D6','C':'Fmaj9 Fmaj9 Cmaj9 Cmaj9 Bbmaj9 Bbmaj9 Gm9 A13s'}
json.dump(dict(tempo=TEMPO,swing=.06,bars=[dict(s=s,mode='m',b=b,n=8,ev=[]) for s in FORM for b in range(8)]),open(os.path.join(os.environ.get('MUSIC_DIR','.'),NAME+'_song.json'),'w'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'menu.py')).read()); exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
TUNE={'B':['r:2 D5:4 F#5:4 A5:6 | G5:6 F#5:4 E5:6 | r:2 C#5:4 E5:4 F#5:6 | D5:12 r:4 | r:2 B4:4 D5:4 G5:6 | F#5:6 E5:4 D5:6 | E5:4 F#5:8 A4:4 | D5:10 r:6','r:2 D5:4 F#5:4 B5:6 | A5:6 G5:4 E5:6 | r:2 F#5:4 A5:4 C#6:6 | B5:10 F#5:6 | G5:6 B5:4 D6:6 | C#6:4 A5:4 E5:8 | F#5:6 E5:4 D5:6 | D5:12 r:4'],'C':['C5:6 E5:4 G5:6 | A5:12 r:4 | G5:6 E5:4 C5:6 | D5:12 r:4 | D5:6 F5:4 A5:6 | C6:8 A5:8 | Bb5:6 G5:4 D5:6 | C#5:8 E5:8']}
prev=None; seen={}; hb=Player(0,.003)
STAB={'A':[[(0,3),(6,2),(14,3)],[(4,2),(10,4)]],'B':[[(0,5),(8,2),(11,3)],[(2,2),(6,3),(12,2)]],'C':[[(0,10)],[(0,3),(6,3),(12,3)]]}
BASS={'A':[[(0,0,2),(3,0,1),(6,7,2),(10,12,2),(14,-2,2)],[(0,0,2),(5,0,1),(8,7,2),(11,12,1),(14,7,2)]],'B':[[(0,0,3),(6,0,2),(10,7,2),(12,12,2)],[(0,0,2),(3,12,1),(6,7,2),(10,0,2),(14,-1,2)]],'C':[[(0,0,6),(8,0,2),(10,7,2),(14,12,2)],[(0,0,4),(6,7,2),(8,12,2),(12,7,2)]]}
bars_ch=[c for s in FORM for c in CH[s].split()]
for bi,c in enumerate(bars_ch):
    s=FORM[bi//8]; b=bi%8; at=bi*16; r,bs,ns=parse(c); prev=v=voiced(ns,prev); nr=parse(bars_ch[(bi+1)%len(bars_ch)])[1]
    for q,l in STAB[s][b%2]: # electric piano: short, never on every beat
        for j,m in enumerate(v): e=pick(I['fmp'],m,.45 if q else .6); add('ep',render(e,m,l*S16*.9,.06,0,.001,rng.normal(0,2)),T(at+q)+hb()+j*.002,(.9 if q==0 else .72)*rng.uniform(.93,1.06),-.12+.06*j)
    lo=28+(bs-28)%12; lo=lo+12 if lo<31 else lo
    for q,iv,l in BASS[s][b%2]:
        iv={-2:((nr-bs+6)%12-6)-2,-1:((nr-bs+6)%12-6)-1}.get(iv,iv); m=lo+iv; m=m-12 if m>50 else m+12 if m<28 else m; vv=(1. if q==0 else .82)*rng.uniform(.94,1.05)
        e=pick(I['bass'],m,.55*vv); add('bass',render(e,m,l*S16*.82,.045,0,.001),T(at+q),vv); add('sub',sub(m,l*S16*.8),T(at+q),vv)
    for m in v[:3]: add('pad',pad(m,16*S16),T(at),.8)
    if s!='A' or bi>=8: # a muted guitar ticking away, off to one side
        for q in (2,5,7,10,13,15) if s!='C' else (4,7,12,15): m=v[(q*3+bi)%4]; e=pick(I['gst'],m,1); add('tick',tone(render(e,m,.07,.03,0,.001),5200),T(at+q)+rng.normal(0,.003),.8*rng.uniform(.8,1.1),.55)
    if s in 'BC' or b>=4: # and something sparkling the other way, passing the chord round
        for k,q in enumerate((0,3,6,9,12,14)): add('bell',bell(v[(k*(1 if b%2 else 3))%4]+12,.3),T(at+q),(.8 if k%2==0 else .55),-.5)
used_={}
for si,s in enumerate(FORM):
    if s not in TUNE: continue
    k=used_.get(s,0); used_[s]=k+1; L=tune(TUNE[s][k%len(TUNE[s])],si*8,'tune')
    if s=='B': pluck([dict(e,len=e['len']*1.2) for e in L],'vib','tune',Player(.003,.005),1.,.08,1.,9000,.8)
    if s=='C' or k==1: pluck([dict(e,m=e['m']-12,len=e['len']*1.05) for e in L],'emi','gtr2',Player(.006,.006),1.,.2,1.,4800,.7)
# drums: quick and light, brushes of the snare between the beats
exec(open(HERE+'drums.py').read()); kit('side','snare_14/sidestick/top','snare_14/sidestick/oh')
for bi in range(len(bars)):
    s=FORM[bi//8]; b=bi%8; at=bi*16; turn=b==7
    for i,v in ((0,.6),(10,.52))+(((15,.3),) if b%4==3 else ((7,.28),) if b%2 else ()): hit('kick',at+i,v,.8,.25,0,.002)
    for i in (4,12): hit('snare' if s!='A' or bi>=8 else 'side',at+i,.5,.6,.35,.05,.002)
    for i,v in ((7,.14),(9,.16),(15,.17)): hit('snare',at+i,v*rng.uniform(.8,1.2),.5,.25,.05,.003)
    for i in range(0,16,2): hit('hat',at+i,(.4 if i%4==2 else .28)*rng.uniform(.9,1.1),.35,.15,.3,.002)
    for i in range(1,16,2): shake(at+i,.35*rng.uniform(.8,1.1),1.,-.4)
    for i in range(0,16,4): shake(at+i+2,.6,1.,-.4)
    if turn: hit('hato',at+14,.45,.3,.25,.3); [hit('snare',at+i,v,.5,.3,.05,.002) for i,v in ((13,.3),(14,.42))]
    if b==0 and bi: hit('ride' if 'ride' in D else 'crash',at,.3,.2,.3,-.4)
exec(open(HERE+'mixdown.py').read()); hall=room(1.5,.02,1.,21); small=room(.4,.005,1.,22)
Z['ep']=eq(Z['ep'],('hp',150,0,0),('pk',350,.9,-2),('hs',5000,.8,2)); Z['bass']=squash(Z['bass'],-24,4,.006,.1); Z['tick']=echo(eq(Z['tick'],('hp',300,0,0)),3,.35,.3); Z['bell']=echo(eq(Z['bell'],('hp',400,0,0)),3,.45,.5,4500); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0)),6,.3,.22,4000)
if 'gtr2' in Z: Z['gtr2']=echo(eq(Z['gtr2'],('hp',160,0,0),('pk',2500,.8,3)),6,.3,.2)
Z['pad']=eq(Z['pad'],('hp',200,0,0),('lp',3200,0,0))
LV.update({'ep':(-20.,.12,.1),'bass':(-18.5,.02,0),'sub':(-19.5,0,0),'pad':(-28.,0,.25),'tick':(-29.,.1,.08),'bell':(-29.5,.05,.2),'tune':(-19.5,.08,.2),'gtr2':(-23.,.1,.15),'kick':(-17.,.04,0),'snare':(-20.5,.14,.02),'over':(-28.,.1,.02),'cym':(-28.5,.05,.01),'shk':(-32.,.06,.01)})
if os.environ.get('LIGHT'):
    for k in ('tune','gtr2','bell','pad','tick'): Z.pop(k,None)
    LV['ep']=(-26.,.12,.14)
finish()
