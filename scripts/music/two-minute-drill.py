from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='two-minute-drill'; HOOK='C#5:2 F#5 A5 F#5 C#5 F#5 A5:4 | D5:2 F#5 A5 F#5 D5 F#5 B5:4 | C#5:2 E5 A5 E5 C#5 E5 C#6:4 | B5:6 G#5:2 E5:8'
KEYS=['egt','gst','bass','vsp','csp','vln','vla','vc','hsus','tsus','tvib','tstac','bsus','bstac']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
CH=chords(); hk=A('hook'); mel=A('mel')+[]; m2=A('mel2'); vs=[e for e in mel if e['mode'] not in 'ft']; cho=[e for e in mel if e['mode'] in 'ft']
# the clock ticking: short bows, violins with the pattern and cellos an octave under it
co=A('comp'); spic(co,'vsp','spic',Player(.003,.005),1.,-.35); spic([e for e in co if e['at']%4 in (0,2)],'csp','spic',Player(.004,.006),.8,.35,-12)
# two rhythm guitars through an amp: held in the verses, driving eighths in the choruses
for side,pan in ((0,-.8),(1,.8)):
    pl=Player(.003,.005)
    for at,ln,_,r,md in CH:
        big=md in 'ft' or at<64
        for q in range(0,int(ln),2 if big else int(ln)):
            v=(1. if q%8==0 else .82)*LIFT[md]*rng.uniform(.93,1.05)
            for j,m in enumerate((r,r+7,r+12)): short=big and q%8 not in (0,6); s=pick(I['gst' if short else 'egt'],m,.8); add('amp',render(s,m,(1.7 if big else ln*.97)*S16,.05,0,.001,rng.normal(0,2)),T(at+q)+pl()+j*.003,v*(1 if j else 1.1),pan)
# the tune: a lead guitar in the verses; trumpets and french horns take it in the choruses, violins on top
pluck([dict(e,len=e['len']*1.05,v=e['v']*1.1) for e in vs+hk],'egt','ldg',Player(.004,.006),1.,.08,1.,9000,1.); pluck([dict(e,m=e['m']-12) for e in vs+hk],'egt','ldg',Player(.009,.007),.6,-.1)
line(cho,'solo',Player(.005,.007),.05,.95); line([dict(e,v=e['v']*.85) for e in cho],'brass',Player(.012,.008),-.28,.6,5); horns(cho+hk,-12,1.); bow(cho,'vln','lead',Player(.007,.009),.8,-.3)
horns(A('ctr'),0,.7); pad_strings(top=True,gain=.9)
# bass: straight eighths, all the way
bassline([dict(i=0,inst='bass',m=r if q%16!=14 else r+(12 if r<38 else 0),len=1.8,v=(1. if q%8==0 else .84),role='bass',tag=None,at=at+q,bar=int(at+q)//16,mode=md,bn=0,n=8) for at,ln,r,_,md in CH if at<END for q in range(0,int(ln),2)]+[e for e in A('bass') if e['at']>=END],.8)
# drums: a rock beat (the site's is a dance one: a kick on every beat and claps)
dr=[e for e in ev if e['role']=='drums']; ev=[e for e in ev if e['role']!='drums' or e['inst'] in ('crash','swell','tomh','tomm','toml','tamb') or e['at']>=END or (e['inst']=='snare' and (e['at']%16>=12 or e['at']<0) and bars[max(0,int(e['at'])//16)]['b']==bars[max(0,int(e['at'])//16)]['n']-1)]
have={(e['at'],e['inst']) for e in ev}
for bi,b in enumerate(bars[:-3]):
    big=b['mode']=='f' or b['mode']=='t' or bi<4; fill=b['b']==b['n']-1 or bi==3
    for i,k,v in [(0,'kick',1.),(6,'kick',.7),(8,'kick',.95)]+([(10,'kick',.8)] if big else [])+[(4,'snare',.95),(12,'snare',.98)]+([(15,'snare',.3)] if bi%2 else [])+[(i,'hat' if i%4 or not big else 'hat',.85 if i%4==0 else .55) for i in range(0,16,2)]+([(14,'hato',.6)] if big and bi%4==1 else []):
        if fill and i>=12 and k!='kick' or (bi*16+i,k) in have: continue
        ev.append(dict(i=i,inst=k,m=None,len=1,v=v,role='drums',tag='ghost' if v<.4 else None,at=bi*16+i,bar=bi,mode=b['mode'],bn=b['b'],n=b['n']))
exec(open(HERE+'drums.py').read()); exec(open(HERE+'mixdown.py').read())
Z['amp']=eq(drive(eq(Z['amp'],('hp',95,0,0),('pk',700,.8,3)),2.6),('hp',90,0,0),('pk',320,1.,-3),('pk',2500,.9,3)); Z['ldg']=eq(drive(eq(Z['ldg'],('hp',180,0,0)),1.7,6000),('pk',2200,.8,2.5))
Z['spic']=eq(Z['spic'],('hp',120,0,0),('hs',5000,.8,3)); Z['lead']=eq(Z['lead'],('hp',170,0,0),('hs',5500,.8,3))
LV.update({'amp':(-23.,.12,.03),'ldg':(-19.,.14,.16),'spic':(-23.5,.08,.25),'lead':(-24.5,.05,.32),'horn':(-22.5,.05,.32),'solo':(-18.2,.08,.2),'str':(-27.,.05,.4),'bass':(-17.2,.02,0),'over':(-21.5,.13,.05),'snare':(-16.8,.2,.06)})
finish()
