from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='chess-match'; GENTLE=True; HOOK='C4:2 r Eb4 r G4 F#4 G4:4 | Bb3:2 r Eb4 r G4 F4 Eb4:4 | Ab3:2 r C4 r Eb4 D4 C4:4 | B3:2 r D4 r F4 G4 B4:4'
KEYS=['cla','bst','bsv','mar','vpz','cpz','ubs','csp','vln','vla','vc','hsus','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
hk=A('hook'); vs=A('mel','clar'); st=A('mel','strings')+A('mel2','strings'); co=A('comp')
# the opening's question: bassoon and plucked cellos, low and dry. The clarinet answers with the verses
reed(hk,'bsv','bsn',Player(.004,.006),1.,.28,0,'bst'); pluck([dict(e,len=2.5) for e in hk],'cpz','pzl',Player(.003,.005),1.,.35)
reed(vs,'cla','clar',Player(.004,.008),1.,-.08,0,None,8000,.008)
# violins take the choruses, violas an octave down; bassoon under them in the last one
bow(st,'vln','lead',Player(.005,.008),1.,-.3); bow(st,'vla','lead',Player(.008,.009),.85,.2,-12); reed([e for e in st if e['mode']=='t'],'bsv','bsn',Player(.006,.008),.9,.28,-12)
# the pieces moving: plucked violins and a marimba share the pattern, cellos bounce underneath when it's big
pluck([dict(e,len=2.4) for e in co],'vpz','pz',Player(.002,.005),1.,-.35); pluck([dict(e,len=3,v=e['v']*(1. if e['at']%4==0 else .7)) for e in co],'mar','mar',Player(.003,.004),1.,.4,1.,7000)
spic([e for e in A('comp2') if e['m']<=min(q['m'] for q in A('comp2') if q['at']==e['at'])+5],'csp','spic',Player(.004,.005),.9,.32)
pad_strings(top=True,gain=.9)
for e in A('ctr'): sec=e['len']*S16; s=pick(I['hsus'],e['m'],.45); add('horn',shape(render(s,e['m'],sec*.97,.22,0,.03,rng.normal(0,3)),sec,.8,1.,.9),T(e['at'])-.03,.85*e['v'],-.42)
bp=Player(.003,.004)
for e in A('bass'): s=pick(I['ubs'],e['m'],np.clip(e['v']*.8,0,1)); add('upb',render(s,e['m'],min(e['len']*S16*.95,3.),.07,0,.001,rng.normal(0,3)),T(e['at'])+bp(),e['v']*rng.uniform(.94,1.05))
bells(A('fill'),.8)
# a chess clock, one side then the other; soft drums that only open up for the choruses
ev=[e for e in ev if e['role']!='drums' or e['inst'] in('swell','crash') and e['at']>=64]; exec(open(HERE+'drums.py').read()); kit('side','snare_14/sidestick/top','snare_14/sidestick/oh'); kit('brush','snare_14/brush/top','snare_14/brush/oh')
gi=[]
for bi,b in enumerate(bars):
    at=bi*16; md=b['mode']; big=md in 'ft'; last_=b['b']==b['n']-1
    if md=='e':
        if b['b']==0: gi.append((at,.8)); hit('kick',at,.7,.7,.4)
        for i in (0,4,8,12) if b['b']<2 else (): wood(at+i,.6-.12*(b['b']*4+i/4)/2,gain=1.,pan=-.5 if (i//4)%2 else .5)
        continue
    for i in (0,4,8,12): wood(at+i,(.8 if i%8==0 else .6)*rng.uniform(.92,1.05),pan=-.5 if (i//4)%2 else .5)
    hit('kick',at,.5 if not big else .75,.8,.35); hit('kick',at+8,.4 if not big else .68,.8,.35)
    if big: hit('kick',at+6,.42,.7,.3)
    for i in (4,12): hit('side' if not big else 'snare',at+i,.55 if not big else .6,.7,.45,.06,.003,.003)
    for i in range(0,16,2): hit('hat',at+i,(.42 if i%4==0 else .26)*(1.25 if big else .9)*rng.uniform(.9,1.1),.3,.25,.35,.004)
    if big: gi+=[(at,.62 if b['b']%2 else .8)]+([(at+12,.5),(at+14,.62)] if last_ else [])
    if last_ and not big or bi==3: gi+=[(at+8,.35),(at+12,.45),(at+14,.55)]
giants(gi)
exec(open(HERE+'mixdown.py').read())
Z['clar']=eq(Z['clar'],('hp',140,0,0),('pk',900,.8,1.5)); Z['bsn']=eq(Z['bsn'],('hp',70,0,0),('pk',500,.9,1.5)); Z['lead']=eq(Z['lead'],('hp',170,0,0),('hs',5500,.8,3)); Z['pz']=eq(Z['pz'],('hp',150,0,0),('hs',4000,.8,4)); Z['pzl']=eq(Z['pzl'],('hp',55,0,0),('hs',3000,.8,4)); Z['mar']=eq(Z['mar'],('hp',150,0,0),('hs',3000,.8,4)); Z['spic']=eq(Z['spic'],('hp',110,0,0),('hs',5000,.8,3)); Z['upb']=squash(eq(Z['upb'],('hp',38,0,0),('pk',95,.8,2),('pk',900,.9,4)),-26,3.,.012,.16); Z['wood']=eq(Z['wood'],('hp',500,0,0),('lp',7500,0,0)); Z['giant']=eq(Z['giant'],('hp',38,0,0),('hs',1800,.7,4))
LV.update({'clar':(-18.,.1,.25),'bsn':(-20.,.12,.2),'lead':(-18.5,.05,.34),'pz':(-20.5,.14,.18),'pzl':(-21.5,.12,.16),'mar':(-22.5,.14,.16),'spic':(-25.5,.08,.24),'str':(-28.,.05,.42),'horn':(-26.5,.05,.4),'upb':(-17.,.05,.02),'wood':(-31.,.12,.18),'giant':(-23.,.08,.26),'kick':(-19.5,.06,.02),'snare':(-22.5,.18,.12),'over':(-27.,.14,.08),'cym':(-32.,.08,.04),'glk':(-32.,0,.4),'swell':(-30.,0,.25)})
finish()
