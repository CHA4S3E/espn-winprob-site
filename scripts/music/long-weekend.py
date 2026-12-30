from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='long-weekend'; HOOK='A5:2 F#5 D5 A5:4 F#5:2 D5 E5 | A5:2 F#5 D5 B5:4 A5:2 F#5 E5 | B5:2 G5 D5 B5:4 G5:2 D5 G5 | A5:4 F#5 E5 D5'
KEYS=['egt','emi','gtr','upr','bass']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
up=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]; hk=A('hook'); co=A('comp'); CH=chords(); seen=set()
tune=[e for e in A('mel')+A('mel2') if e['mode'] in 'ft' and not((e['at'],e['m']) in seen or seen.add((e['at'],e['m'])))]; vs=[e for e in A('mel') if e['mode'] not in 'ft']
# the piano is the engine: its own riff to open and again under each chorus, driving chords, octaves in the left hand
piano(up(hk,0,1.1)+up(hk,-12,.8),'pno',Player(.0,.005),1.1,-.1)
pc=[]
for at,ln,low,root,md in CH:
    ns=sorted({e['m'] for e in co if at<=e['at']<at+ln})[-3:]; big=md in 'ft'
    if md=='e' and at>=END+16: continue
    for q in ((0,3,6,8,11,14) if big else (0,6,8,14)):
        if q<ln: pc+=[dict(m=m+(12 if big and at>=64 else 0),v=(.85 if q in(0,8) else .66),at=at+q,len=2,mode=md) for m in ns]
    pc+=[dict(m=low+o,v=.72,at=at+q,len=8,mode=md) for q in (0,8) if q<ln for o in (0,-12) if low+o>=26]
piano(pc,'pno',Player(.002,.005),.95,-.18,ped=False)
# the tune: one clean guitar in the verses; two of them an octave apart in the choruses, and a harmony over the last
pluck([dict(e,len=e['len']*1.08) for e in vs],'emi','lead',Player(.004,.006),1.2,.06,1.,6500,.85); pluck([dict(e,len=e['len']*1.08) for e in up(tune,-12,1.1)],'emi','lead',Player(.003,.006),1.1,.0,1.,7000,1.); pluck([dict(e,len=e['len']*1.06) for e in tune],'egt','lead',Player(.009,.006),.8,.18,1.,6800,.85)
har=[]
for e in tune:
    if e['mode']!='t': continue
    ps={q['m']%12 for q in co if e['at']//8*8<=q['at']<e['at']//8*8+8}; h=next((e['m']-d for d in range(3,10) if (e['m']-d)%12 in ps),None)
    if h: har.append(dict(e,m=h,v=e['v']*.75,len=e['len']*1.05))
pluck(har,'egt','lead',Player(.011,.007),.7,.38,1.,6000,.8)
# palm-muted chug in the verses that opens out into ringing chords; acoustics only when it lifts
for at,ln,low,root,md in CH:
    big=md in 'ft' or at<64
    for pan in (-.7,.7):
        pl=rng.normal(0,.003)
        if md=='e': qs=[(0,min(ln,14),1.)] if at<END+32 else []
        elif big: qs=[(0,6,1.),(6,2,.8),(8,6,.95),(14,2,.8)]
        else: qs=[(q,1.15,.9 if q%8==0 else .68) for q in range(0,int(ln),2)]
        for q,L,v in qs:
            if q>=ln: continue
            for j,m in enumerate((root,root+7,root+12)[:3 if big else 2]): s=pick(I['egt'],m,.7); y=render(s,m,L*S16*.96,.05 if big else .035,0,.001,rng.normal(0,3)); add('amp',y if big or md=='e' else tone(y,1500),T(at+q)+pl+j*.005+rng.normal(0,.003),v*LIFT[md]*(1. if big else 1.5),pan)
strum([(at,[dict(e,m=e['m']) for e in c]) for at,c in at_groups([dict(m=m,v=.9 if q%8==0 else .7,at=at+q,len=2,mode=md,role='comp') for at,ln,low,root,md in CH if md in 'ft' for q in (0,2,4,6,7,8,10,12,14,15) if q<ln for m in sorted({e['m'] for e in co if at<=e['at']<at+ln})])],gain=.9)
bassline(A('bass'),.9)
# drums: tight and closed in the verses, a tom for every beat of the first four, open cymbals in the choruses
ev=[e for e in ev if e['role']!='drums' or e['at']<64 or e['inst'] in('crash','swell')]; exec(open(HERE+'drums.py').read()); kit('ride','ride_22/rd/cl','ride_22/rd/oh')
for bi,b in enumerate(bars):
    at=bi*16; md=b['mode']; last_=b['b']==b['n']-1
    if bi<4 or md=='e': 
        if md=='e' and b['b']==0: hit('kick',at,.8,.8,.4)
        continue
    big=md in 'ft'; w=1.08 if md=='t' else 1.
    for i,v in ((0,.78),(8,.7),(10,.6))+(((3,.45),(6,.5)) if big else ()): hit('kick',at+i,min(1,v*w),.8,.35)
    if not(last_): 
        for i in (4,12): hit('rim' if md=='t' else 'snare',at+i,min(1,.8*w if big else .7),.62,.5,.06,.003,.004)
    else:
        hit('snare',at+4,.75,.62,.5,.06); [hit(k,at+i,v,.62,.48,p) for k,i,v,p in (('snare',10,.55,.06),('snare',12,.8,.06),('tomh',13,.7,.3),('tomm',14,.75,0),('toml',15,.85,-.35))]
    for i in range(0,16,2):
        if last_ and i>=10: continue
        v=(.62 if i%4==0 else .42)*rng.uniform(.9,1.08)
        if big: hit('hato' if i%4==0 else 'hatl',at+i,v*w,.3,.28,.35,.004)
        else: hit('hat',at+i,v*.9,.3,.25,.35,.004)
    if big and b['b']%4==0 and b['b']: hit('crash',at,.6,.35,.42,-.4)
    if md=='t':
        for i in (4,12): claps(at+i,.6)
exec(open(HERE+'mixdown.py').read()); hall=room(1.3,.02,1.,11)
Z['pno']=squash(eq(Z['pno'],('hp',55,0,0),('pk',320,1.,-3),('pk',2800,.8,3.5),('hs',6000,.8,4)),-24,2.6,.012,.18); Z['lead']=echo(squash(eq(drive(eq(Z['lead'],('hp',140,0,0)),1.4,7500),('pk',330,1.,-2),('pk',2500,.8,3)),-24,2.4,.012,.18),3,.22,.16,3500); Z['amp']=eq(drive(eq(Z['amp'],('hp',95,0,0),('pk',700,.8,2)),1.9,5000),('hp',90,0,0),('pk',320,1.,-3),('pk',2600,.9,3))
if 'clp' in Z: Z['clp']=eq(Z['clp'],('hp',400,0,0))
LV.update({'pno':(-18.5,.13,.07),'lead':(-18.,.12,.12),'amp':(-22.5,.12,.04),'gtr':(-26.,.14,.05),'bass':(-17.,.02,0),'clp':(-29.,.2,.06),'over':(-21.5,.13,.05),'snare':(-17.2,.18,.05),'kick':(-15.8,.05,0),'cym':(-29.,.05,.02)})
finish()
