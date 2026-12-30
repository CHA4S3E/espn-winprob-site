import os
# Christmas, the other one: the calm half (carolers.py goes over it). God Rest Ye Merry, Gentlemen, by one breathy voice in a dark, warm room
NAME='candlelight'; KEYS=['swp']; TEMPO=80; FORM='ABCD'
CH={'A': 'Am9/D Fmaj7/G Am9/D Em7/A Dm9/G Fmaj7/G Am9/D Em7/A', 'B': 'Am9/D Fmaj9/G Fmaj7/G Cmaj9/D Am9/D Fmaj9/G Dm9/G Em7/A', 'C': 'Dm9/G Cmaj9/D Am9/D Bbmaj9/C Fmaj7/G Em7/A Am9/D Bbmaj9/C', 'D': 'Fmaj9/G Em7/A Am9/D Fmaj7/G Am9/D Fmaj7/G Dm9/G Em7/A'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(53,71):
    for m in v: add('pad',cloud(m,16*S16,.7 if bi else 1.2,1.6,4),T(at)-.12*(at>0),.8)
    e=pick(I['swp'],v[0],1); add('swp',shape(render(e,v[0],16*S16,1.4,0,.9),16*S16,.5,1.,.5),T(at)-.12*(at>0),1.,.3 if b%2 else -.3)
    for q,k in (((0,0),(4,2),(8,1),(12,3)) if b%2==0 else ((2,3),(6,1),(10,2))): # broken chords, like a lute's
        if bi==0 and q<8: continue
        for d,g,pn in ((0,.85,-.35),(2,.4,.4)): add('lut',warm(v[k]+(12 if d else 0),2.2*S16,.006,.35,1900,450,.12),T(at+q+d),g*min(1,(bi*16+q)/48+.3)*rng.uniform(.9,1.06),pn)
    for q,l,g in ((0,10,1.),)+(((12,3.4,.5),) if b%2 else ()): add('bass',warm(lo,l*S16,.02 if at+q else .2,.25,380,210,.4),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    if bi>=8:
        machine('mkk','Kick06',at,.5,1.,0,1,.2); tick('tck',at+8,.7,1700,.2)
        if b%2: machine('slg','ShakerLong01',at+12,.4,1.,.3,-3)
LT={1: 'A4:4 E5:4 E5:4 D5:4 | C5:4 B4:4 A4:4 G4:4 | A4:4 B4:4 C5:4 D5:4 | E5:12 A4:4 | A4:4 E5:4 E5:4 D5:4 | C5:4 B4:4 A4:4 G4:4 | A4:4 B4:4 C5:4 D5:4 | E5:12 E5:4', 2: 'F5:4 D5:4 E5:4 F5:4 | G5:4 A5:4 E5:4 D5:4 | C5:4 A4:4 B4:4 C5:4 | D5:8 C5:4 D5:4 | E5:8 F5:4 E5:4 | E5:4 D5:4 C5:4 B4:4 | A4:8 C5:2 B4:2 A4:4 | D5:8 C5:4 D5:4', 3: 'E5:4 F5:4 G5:4 A5:4 | E5:4 D5:4 C5:4 B4:4 | A4:12 r:4 | r:16 | r:16 | r:16 | r:16 | r:16'}
for si,x in LT.items(): L=tune(x,si*8,'tune'); whisper(L,'tune',1.,0); [add('dbl',glow(n['m']-12,n['len']*S16,3.,1.6),T(n['at'])+.01,n['v'],.12) for n in L]
exec(open(HERE+'mixdown.py').read()); hall=room(4.6,.045,.75,201); small=room(.9,.014,.85,202); trim()
Z['pad']=eq(Z['pad'],('hp',190,0,0),('pk',380,.8,-3)); Z['swp']=eq(Z['swp'],('hp',300,0,0),('lp',4500,0,0)); Z['lut']=echo(eq(Z['lut'],('hp',220,0,0)),6,.32,.3,2600); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0)),6,.3,.32,2800); Z['dbl']=eq(Z['dbl'],('hp',150,0,0)); Z['slg']=eq(Z['slg'],('hp',5500,0,0))
mix({'pad':(-22.5,0,.45),'swp':(-27.,0,.5),'lut':(-25.,.04,.35),'bass':(-20.,.02,0),'sub':(-20.,0,0),'tune':(-22.5,.03,.42),'dbl':(-30.,.02,.3),'slg':(-38.,.04,.3),'mkk':(-26.,.02,0)},.75)
