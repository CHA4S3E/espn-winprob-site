from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='city-grid'; HOOK='A4:2 C5 E5 A5 G5:4 E5 | A4:2 C5 F5 A5 G5:4 F5 | G4:2 C5 E5 G5 E5:4 D5 | G4:2 B4 D5 G5 D5:8'
KEYS=['egt','emi','bass','vln','vla','vc','hsus','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
hk=A('hook'); mel=A('mel')+A('mel2'); vs=[e for e in A('mel') if e['mode'] not in 'ft']; cho=[e for e in mel if e['mode'] in 'ft']; seen=set(); cho=[e for e in cho if not((e['at'],e['m']) in seen or seen.add((e['at'],e['m'])))]
up=lambda L,o,v=1.: [dict(e,m=e['m']+o,v=e['v']*v) for e in L]
# the tune: an electric guitar with its echo in the verses, the octave under it in the choruses, where violins and violas carry it
pluck([dict(e,len=e['len']*1.05) for e in vs+hk],'emi','ldg',Player(.003,.006),1.,-.12,1.,6500,.85); pluck([dict(e,len=e['len']*1.05) for e in up(hk,-12,.7)+up(cho,-12,.95)],'emi','ldg',Player(.008,.006),.8,.12,1.,5200,.8)
bow(cho,'vln','lead',Player(.004,.008),1.,-.3); bow(cho,'vln','lead',Player(.010,.009),.7,-.45,0,6); bow(cho,'vla','lead',Player(.007,.009),.9,.2,-12)
horns([e for e in cho if e['mode']=='t'],-12,.8)
# streetlights going by: the picked pattern, muted and echoing, one guitar each side
co=A('comp'); pluck([dict(e,len=1.7) for e in co],'egt','arp',Player(.002,.005),1.,-.45,1.,5200,.6)
pluck([dict(e,len=1.5,m=e['m']+12 if e['m']<64 else e['m']) for e in co if e['mode'] in 'ft' and e['at']%4==2],'emi','arp',Player(.004,.005),.55,.5,1.,6000,.5)
for at,c in at_groups(A('comp2')):
    for j,e in enumerate(sorted(c,key=lambda e:e['m'])): s=pick(I['egt'],e['m'],.5); add('chd',render(s,e['m'],max(4,e['len'])*S16,.3,0,.001),T(at)+j*.012,e['v'],.4)
pad_strings(top=True,modes='iumd',gain=.9); pad_strings(top=False,modes='fte',gain=.9); bow(A('ctr'),'vc','cel',Player(.006,.01),.9,.42)
bassline(A('bass'),.74); bells(A('fill'),.6)
# drums: the site's beat, with the claps as rimshots and hats that breathe
ev=[e for e in ev if not(e['role']=='drums' and e['inst']=='clap')]
for e in ev:
    if e['role']=='drums' and e['inst']=='hat': e['v']*=1.12 if e['at']%4==2 else .85
exec(open(HERE+'drums.py').read()); exec(open(HERE+'mixdown.py').read())
Z['ldg']=echo(squash(eq(Z['ldg'],('hp',130,0,0),('pk',320,1.,-2),('pk',2600,.8,3.5)),-24,2.5,.01,.16),3,.4,.42); Z['arp']=echo(eq(Z['arp'],('hp',200,0,0),('pk',400,1.,-3),('pk',3000,.8,4)),3,.45,.55); Z['chd']=echo(eq(Z['chd'],('hp',180,0,0),('pk',3000,.8,3)),4,.35,.4)
Z['lead']=eq(Z['lead'],('hp',170,0,0),('hs',5500,.8,3)); Z['cel']=eq(Z['cel'],('hp',80,0,0))
LV.update({'ldg':(-19.,.1,.2),'arp':(-23.5,.08,.16),'chd':(-26.,.1,.25),'lead':(-19.5,.05,.34),'horn':(-25.,.05,.35),'cel':(-26.5,.05,.4),'str':(-26.5,.05,.42),'bass':(-16.6,.02,0),'over':(-22.5,.13,.06),'snare':(-17.5,.18,.1),'glk':(-34.,0,.4)})
finish()
