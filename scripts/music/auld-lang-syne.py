from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='auld-lang-syne'; GENTLE=True; HOOK='C6:6 A5:2 A5:4 F5 | G5:6 F5:2 G5:4 A5 | A5:4 C6 A5 C6 | D6:6 C6:2 Bb5:4 C5' # (the end of the tune, the way a pianist brings a room in; its last note is the "should" of the first line)
KEYS=['upr','emi','gtr','bass','hsus','tsus','tvib','tstac','bsus','bstac','vln','vla','vc','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
up=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]; hk=A('hook'); vs=[e for e in A('mel','horn') if e['mode']=='m']; lh=[e for e in A('mel','horn') if e['mode'] not in 'm']; seen=set()
cho=[e for e in A('mel','trumpet')+A('mel2','trumpet') if not((e['at'],e['m']) in seen or seen.add((e['at'],e['m'])))]; end=[e for e in cho if e['mode']=='t']; co=A('comp')
# a piano has the opening and the verse, tune in octaves over its own chords; an electric guitar hums along from the second half
piano(up(hk+[dict(e,m=e['m']+12) for e in vs],0,1.05)+up(hk+[dict(e,m=e['m']+12) for e in vs],-12,.7),'pno',Player(.0,.007),1.1,.1)
lo=[]
for at,c in at_groups(co):
    c=sorted(c,key=lambda e:e['m']); q=c[0]['mode'] in 'ft'
    if q: lo+=[dict(e,v=e['v']*.75) for e in c]
    elif at%4==0: lo+=[dict(e,v=e['v']*(.55 if at%8 else .62)) for e in c]
for e in A('bass'):
    if e['mode'] not in 'ft' and e['at']%8==0: lo.append(dict(e,v=.6))
piano(lo,'pno',Player(.002,.007),.85,-.08,soft=.03,spread=.01)
pluck([dict(e,len=e['len']*1.1) for e in vs if e['bn']>=4]+up([dict(e,len=e['len']*1.05) for e in cho],-12,.8),'emi','ldg',Player(.008,.007),.9,-.15,1.,5000,.75)
# the choruses: everyone who can blow a horn; violins only for the last one
line(cho,'solo',Player(.006,.008),.06,.95); line(up(cho,0,.85),'brass',Player(.013,.01),-.28,.6,5); line(up(cho,-12),'brass',Player(.012,.01),.33,.75,0,low=True); horns(up(end,-12),0,.8); horns(lh,0,1.)
bow(end,'vln','lead',Player(.006,.009),1.,-.35); bow(up(end,-12),'vla','lead',Player(.008,.01),.8,.25)
# two acoustic guitars, a bass, strings a long way back
st=[x for x in at_groups(co) if x[1][0]['mode'] in 'ft' or x[1][0]['mode']=='m' and x[1][0]['bn']>=4 and x[0]%4==0 or x[0]>=END]; strum(st); bassline(A('bass'),.95); pad_strings(top=False,modes='iumdfte',gain=.8); horns([e for e in A('ctr') if e['mode']=='f'],0,.5)
bells(A('fill'),1.); bells(up([e for e in end if e['len']>=4],0,.8),.9)
timpani([dict(e,m=e['m']+(12 if e['m']<41 else 0),v=min(1.,e['v']*.85)) for e in A('timp') if e['mode']=='t']+roll(next(i for i,b in enumerate(bars) if b['mode']=='t')*16-4,4,48,.3,.85)+[dict(m=41+12,v=.8,at=END)])
exec(open(HERE+'drums.py').read())
kit('side','snare_14/sidestick/top','snare_14/sidestick/oh')
exec(open(HERE+'mixdown.py').read())
Z['pno']=squash(eq(Z['pno'],('hp',60,0,0),('pk',320,1.,-3),('pk',2600,.8,2.5),('hs',6000,.8,3)),-25,2.2,.02,.22); Z['ldg']=echo(squash(eq(Z['ldg'],('hp',130,0,0),('pk',2500,.8,3)),-26,2.4,.015,.2),3,.3,.25); Z['lead']=eq(Z['lead'],('hp',170,0,0),('hs',5500,.8,3)); Z['timp']=eq(Z['timp'],('hp',50,0,0),('hs',1500,.7,4))
LV.update({'pno':(-18.,.12,.12),'ldg':(-23.,.1,.18),'solo':(-18.5,.08,.24),'brass':(-20.5,.07,.28),'lead':(-22.5,.05,.34),'horn':(-24.,.05,.34),'gtr':(-24.5,.14,.06),'str':(-28.,.05,.42),'bass':(-17.,.02,0),'glk':(-29.,0,.38),'timp':(-22.,.05,.25),'tamb':(-30.,.1,.1),'over':(-22.,.13,.07)})
finish()
