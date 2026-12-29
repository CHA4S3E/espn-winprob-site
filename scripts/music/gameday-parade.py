from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='gameday-parade'; HOOK='F4:2 F4:1 F4 Bb4:4 D5 F5 | G5:6 Eb5:2 Bb4:8 | F5:2 F5:1 F5 D5:4 F5 Bb5 | A5:4 F5:1 F5 F5:2 C5:8'
KEYS=['tsus','tvib','tstac','bsus','bstac','hsus','tub','tbs','pic','pis','cla','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
hk=A('hook'); mel=A('mel'); m2=A('mel2'); vs=[e for e in mel if e['mode'] not in 'ft']; cho=[e for e in mel if e['mode'] in 'ft']
# trumpets have the tune, two in the verses, all of them after that; trombones an octave down
line(vs+hk+cho,'solo',Player(.005,.007),.05,1.); line([dict(e,v=e['v']*.82) for e in vs],'brass',Player(.013,.009),-.25,.5,4)
line([dict(e,v=e['v']*.88) for e in cho+hk],'brass',Player(.012,.009),-.3,.7,5); line([dict(e,m=e['m']-12) for e in cho+hk],'brass',Player(.012,.009),.32,.72,0,low=True)
line([e for e in m2 if e['m'] not in {x['m'] for x in mel if x['at']==e['at']}],'brass',Player(.011,.009),.2,.55,3)
# piccolo over the top of the choruses, clarinets under the second one
def reed(L,k,b,pl,gain,pan,oc):
    L=sorted(L,key=lambda e:e['at'])
    for i,e in enumerate(L):
        pv=L[i-1] if i else None; sec=e['len']*S16; j=pv is not None and pv['at']+pv['len']>=e['at']-.01 and pv['m']!=e['m']; s=pick(I['pis' if k=='pic' and sec<.2 else k],e['m']+oc,.7); y=render(s,e['m']+oc,sec*.96,.08,.05 if j else 0,.03 if j else .004,rng.normal(0,4)); add(b,y,T(e['at'])+pl()-(0 if j else min(.03,s['atk'])),gain*e['v'],pan)
reed(cho,'pic','picc',Player(.004,.007),1.,.45,12); reed(hk[-8:],'pic','picc',Player(.004,.007),.9,.45,12)
reed(A('ctr'),'cla','clar',Player(.006,.009),1.,-.45,0); trombones(A('ctr'),.8,'brass',.3)
# horns on the off beats, tuba on the beats: the oom and the pah
for at,c in at_groups(A('comp')):
    for j,e in enumerate(sorted(c,key=lambda e:e['m'])): s=pick(I['hsus'],e['m'],.6); add('horn',render(s,e['m'],1.9*S16,.1,.02,.006,rng.normal(0,4)) if at<END else render(s,e['m'],e['len']*S16,.25,0,.02),T(at)+.006+rng.normal(0,.005)-.03,.8*e['v']*(1 if at%16==4 else .9),(-.5,-.3,-.4,-.55)[j%4])
for e in A('bass'):
    sec=min(e['len'],3.4)*S16; s=pick(I['tbs' if sec<.22 else 'tub'],e['m'],np.clip(e['v']*.7,0,1)); add('tuba',render(s,e['m'],sec*.92,.1,.01,.004,rng.normal(0,3)),T(e['at'])+rng.normal(.002,.004)-min(.035,s['atk']),e['v']*(1.08 if e['at']%16==0 else .95),.1)
hits([e for e in A('comp2')],.45,1.6); bells(A('fill'),1.)
drumline()
_=A('drums','swell'); exec(open(HERE+'mixdown.py').read())
Z['tuba']=eq(Z['tuba'],('hp',38,0,0),('pk',120,.9,2.5),('pk',800,.9,2.)); Z['picc']=eq(Z['picc'],('hp',500,0,0),('hs',8000,.8,1.5)); Z['clar']=eq(Z['clar'],('hp',140,0,0)); Z['bd']=eq(Z['bd'],('hp',38,0,0),('pk',85,1.,3),('hs',1800,.7,7)); Z['clash']=eq(Z['clash'],('hp',300,0,0)); Z['tom']=eq(Z['tom'],('hp',100,0,0))
Z['snare']=eq(Z['snare'],('hs',6000,.7,7)); Z['clash']=eq(Z['clash'],('hs',7000,.7,4))
LV.update({'solo':(-17.8,.08,.22),'brass':(-20.,.08,.25),'horn':(-23.5,.08,.25),'tuba':(-17.5,.08,.12),'picc':(-26.5,.05,.25),'clar':(-28.,.05,.3),'hits':(-23.5,.1,.22),'snare':(-20.5,.14,.12),'bd':(-17.5,.1,.1),'clash':(-26.5,.06,.12),'tom':(-20.,.14,.1),'glk':(-30.,.05,.25)})
finish()
