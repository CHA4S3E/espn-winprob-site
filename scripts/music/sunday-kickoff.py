from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='sunday-kickoff'; HOOK='A4:2 A4 D5:6 E5:2 F#5:4 | E5:6 C#5:2 A4:8 | D5:2 D5 F#5:6 G5:2 A5:4 | B5:8 A5:4 G5'; KEYS=['tsus','tvib','tstac','bsus','bstac','hsus','gtr','bass','vln','vla','vc','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
tr=A('mel','trumpet'); br=A('mel','brass'); m2=A('mel2'); hk=A('hook'); last=[e for e in tr if e['mode'] in 'te']; cho=br+last+hk
# one trumpet has the verses; the opening and the choruses are the whole section, trombones an octave down
line(tr,'solo',Player(.006,.007),.04,1.); line(br+hk,'solo',Player(.004,.007),.05,.95)
line([dict(e,v=e['v']*.85) for e in cho],'brass',Player(.013,.009),-.28,.66,5); line([dict(e,m=e['m']-12) for e in cho],'brass',Player(.012,.009),.32,.62,0,low=True)
line([e for e in m2 if e['m'] not in {x['m'] for x in tr if x['at']==e['at']}],'brass',Player(.011,.009),.2,.6,3)
co=A('comp'); hits(A('comp2')+[dict(e,len=3,v=1.05) for e in co if e['at'] in (0,32)]); horns(A('ctr')); pad_strings(high=True); strum(at_groups(co)); bassline(A('bass')); bells(A('fill'))
exec(open(HERE+'drums.py').read()); exec(open(HERE+'mixdown.py').read()); finish()
