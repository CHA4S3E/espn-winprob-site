from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='good-company'; HOOK='A4:2 C#5 E5 A5:4 E5:2 C#5 E5 | G#4:2 B4 E5 G#5:4 E5:2 B4 E5 | F#4:2 A4 C#5 F#5:4 C#5:2 A4 C#5 | D5:4 F#5:2 A5 B5:4 A5'
KEYS=['egt','emi','gst','gtr','upr','bass']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
up=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]; hk=A('hook'); co=A('comp'); CH=chords(); seen=set()
tune=[e for e in A('mel')+A('mel2') if e['mode'] in 'ft' and not((e['at'],e['m']) in seen or seen.add((e['at'],e['m'])))]; vs=[e for e in A('mel') if e['mode'] not in 'ft']
# the lead: a clean electric for the verses, the same one pushed a little harder in the choruses, an octave down with it, and a harmony for the last
pluck([dict(e,len=e['len']*1.08) for e in vs+hk],'emi','lead',Player(.004,.006),1.15,-.05,1.,6500,.85); pluck([dict(e,len=e['len']*1.08) for e in up(tune,-12,1.1)],'emi','lead',Player(.003,.006),1.1,-.05,1.,7000,1.); pluck([dict(e,len=e['len']*1.05) for e in tune],'egt','lead',Player(.009,.006),.7,.15,1.,6500,.8)
har=[]
for e in tune:
    if e['mode']!='t': continue
    pc={q['m']%12 for q in co if e['at']//8*8<=q['at']<e['at']//8*8+8}; h=next((e['m']-12-d for d in range(3,10) if (e['m']-d)%12 in pc),None)
    if h: har.append(dict(e,m=h,v=e['v']*.8,len=e['len']*1.05))
pluck(har,'emi','lead',Player(.01,.007),.75,.35,1.,6000,.85)
# two acoustics strumming wide, all the way; a picked electric ringing in the gaps; piano chords once it opens up
strum(at_groups(co),gain=1.); pluck([dict(e,len=4) for e in A('comp2')],'egt','jng',Player(.003,.005),1.,.45,1.,7500,.6); pluck([dict(e,len=2.6,v=.8) for e in A('fill')],'egt','jng',Player(.004,.005),1.1,.2)
rt=[]
for at,ln,low,root,md in CH: # and an electric each side holding the chord down, with a bit of dirt on it
    big=md in 'ft' or at<64
    for pan in (-.62,.62):
        for q in ((0,6,8,14) if big and ln>=16 else (0,6) if big else (0,)):
            for j,m in enumerate((root,root+7,root+12)): s=pick(I['egt'],m,.7); L=(6 if q in(0,8) else 2) if big else ln*.9; add('amp',render(s,m,min(L,ln-q)*S16*.96,.06,0,.001,rng.normal(0,3)),T(at+q)+j*.006+rng.normal(0,.004),(1. if q in(0,8) else .8)*LIFT[md],pan)
    if md in 'fte': rt+=[dict(m=m,v=.62 if q%8 else .75,at=at+q,len=4,mode=md) for q in range(0,int(ln),4) for m in sorted({e['m'] for e in co if at<=e['at']<at+ln and e['m']<=69})[-3:]]+[dict(m=root-12,v=.7,at=at,len=ln,mode=md)]
piano(rt,'pno',Player(.002,.006),1.,-.2,ped=True)
bassline(A('bass'),.88)
# real drums, real claps on the back beat of the choruses
exec(open(HERE+'drums.py').read())
for bi,b in enumerate(bars):
    if b['mode']=='t' or b['mode']=='f' and b['b']>=4:
        for i in (4,12): claps(bi*16+i,.7)
exec(open(HERE+'mixdown.py').read()); hall=room(1.4,.02,1.,11)
Z['lead']=echo(squash(eq(drive(eq(Z['lead'],('hp',140,0,0)),1.25,7500),('pk',330,1.,-2),('pk',2500,.8,3)),-24,2.4,.012,.18),3,.25,.2,3500); Z['amp']=eq(drive(eq(Z['amp'],('hp',100,0,0),('pk',700,.8,2)),1.7,5200),('hp',95,0,0),('pk',320,1.,-3),('pk',2600,.9,3)); Z['jng']=eq(Z['jng'],('hp',250,0,0),('pk',3200,.8,4),('hs',7000,.8,3)); Z['pno']=squash(eq(Z['pno'],('hp',90,0,0),('pk',330,1.,-3),('pk',2600,.8,2.5),('hs',6500,.8,3)),-25,2.2,.02,.2); Z['clp']=eq(Z['clp'],('hp',400,0,0))
LV.update({'lead':(-17.8,.12,.14),'gtr':(-22.5,.14,.05),'amp':(-23.,.12,.04),'jng':(-25.5,.12,.12),'pno':(-25.,.12,.1),'bass':(-17.,.02,0),'clp':(-27.,.2,.06),'over':(-21.5,.13,.05),'snare':(-17.,.18,.05),'kick':(-15.8,.05,0),'tamb':(-31.,.1,.06)})
finish()
