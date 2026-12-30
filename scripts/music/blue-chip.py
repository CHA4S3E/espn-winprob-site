from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='blue-chip'; HOOK='E5:2 r:4 D5:1 E5 r:2 G4:2 A4 B4 | E5:2 r:4 D5:1 E5 r:2 C#5:2 A4 G4 | E5:2 r:4 D5:1 E5 r:2 G4:2 A4 B4 | A4:2 r C#5 r E5 r G5:4'; KEYS=['tsus','tvib','tstac','bsus','bstac','upr','egt','gst','bass','vln','vla','vc','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
tr=A('mel','trumpet'); br=A('mel','brass'); m2=A('mel2'); last=[e for e in tr if e['mode'] in 'te']; cho=br+last
# one trumpet has the verses; the choruses are the whole section, trombones an octave down
line(tr,'solo',Player(.008,.007),.04,1.); line(br,'solo',Player(.005,.007),.05,.95)
line([dict(e,v=e['v']*.85) for e in cho],'brass',Player(.012,.008),-.28,.66,5); line([dict(e,m=e['m']-12) for e in cho],'brass',Player(.011,.008),.32,.66,0,low=True)
line([e for e in m2 if e['m'] not in {x['m'] for x in tr if x['at']==e['at']}],'brass',Player(.010,.008),.2,.6,3)
# the hook: horns, guitar and bass all on the same line
hk=A('hook'); hits([dict(e,v=1.) for e in hk],.4,1.8); pluck([dict(e,m=e['m']-12) for e in hk],'egt','egt',Player(.003,.005),1.2,-.1,.9,8000)
hits(A('comp2'),.55,1.4); trombones([dict(e,m=e['m']) for e in A('ctr')],.75)
# the clav's part: a rhythm guitar each side, the second one lighter and only when it's big
co=A('comp'); chop(co,'egt',gain=1.,pan=-.55); chop([e for e in co if e['mode'] in 'fte'],'egt',gain=.7,pan=.6,up=0)
pluck([dict(e,len=2.2) for e in A('fill')],'egt','egt',Player(.004,.005),1.,.2,1.,8000)
# the organ's: a piano holding the chords, low, with strings only for the choruses
pd=A('pad'); piano([dict(e,m=e['m']-(12 if e['m']>60 else 0),v=e['v']*.55) for e in pd],'pno',Player(.003,.006),.9,.1); pad_strings(top=True,modes='fte',gain=.9)
bassline([e for e in A('bass') if e['at']>=64]+[dict(e,m=e['m']-24,v=1.) for e in hk],.68)
exec(open(HERE+'drums.py').read())
exec(open(HERE+'mixdown.py').read())
if 'pno' in Z: Z['pno']=squash(eq(Z['pno'],('hp',90,0,0),('pk',330,1.,-3),('hs',5000,.8,3)),-26,2.2,.02,.2)
Z['egt']=squash(eq(Z['egt'],('hp',220,0,0),('pk',450,1.,-3),('pk',2400,.8,4),('hs',6000,.8,3)),-26,3.,.006,.1)
LV.update({'egt':(-23.5,.12,.06),'pno':(-28.,.1,.12),'str':(-28.,.05,.4),'bass':(-16.3,.02,0),'hits':(-19.5,.1,.2),'solo':(-17.2,.1,.18),'brass':(-21.,.08,.22),'over':(-23.,.12,.04),'snare':(-17.5,.18,.05),'tamb':(-33,.1,.08)})
finish()
