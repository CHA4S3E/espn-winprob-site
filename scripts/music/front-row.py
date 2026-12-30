import os
# The Family League's championship: the calm half (victory-lap.py goes over it). Everybody in the good seats: warm chords, a happy choir
# a long way back, small notes twinkling, and a sliding lead with its chin up
NAME='front-row'; KEYS=['sst']; TEMPO=84; FORM='ABAC'; SWAY=.16
CH={'A':'Bbmaj9/C Fmaj7/C Bbmaj9/C Dm7/G Ebmaj9/F Bbmaj7/C Gm9/C Bbmaj7/C','B':'Dm7/G Bbmaj9/C Am7/D Gm9/C Dm7/G Bbmaj9/C Ebmaj7/F Bbmaj7/C','C':'Gbmaj7/Ab Dbmaj7/Ab Ebmaj7/F Bbmaj7/F Dm7/G Am7/D Gm9/C Bbmaj7/C'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(54,73):
    for j,m in enumerate(v): add('chd',warm(m,10*S16,.05 if bi else .5,1.,1900,750,.8),T(at)+.01*j,.85,-.25+.17*j); add('cho',cloud(m,16*S16,.8 if bi else 1.3,1.6,7),T(at)-.12*(at>0),.8)
    if bi:
        for q,k in (((4,1),(7,3),(12,2)) if b%2==0 else ((3,2),(6,3),(10,1),(14,2))): add('key',glow(v[k]+12,3.5*S16,5.,.8),T(at+q),rng.uniform(.55,.8)*min(1,(bi+1)/4),(-.45,.45)[q%2]); add('bub',bubble(v[k]+24 if v[k]<64 else v[k]+12,.3),T(at+q+1),.5*min(1,bi/4),(.5,-.5)[q%2])
    for q,iv,l,g in ((0,0,6,1.),)+(((8,0,2.4,.7),(14,7,1.8,.55)) if b%2 else ((10,0,4,.7),)): m=lo+iv; add('bass',warm(m,l*S16,.012 if at+q else .18,.12,480 if at+q else 220,230,.25),T(at+q),g); add('sub',sub(m,l*S16),T(at+q),g)
    if bi>=4:
        for q,g in ((0,.5),)+(((10,.3),(12,.38),(14,.46)) if b%4==3 else ()): machine('drm','LowTom02-01',at+q,g*min(1,(bi-2)/6),1.,.1,-3,.4)
    if bi>=8:
        for i in range(0,16,2): machine('shm','Shaker04',at+i,(.5 if i%8==4 else .28)*rng.uniform(.9,1.08),1.,-.3)
        machine('mkk','Kick06',at,.55,1.,0,1,.2); machine('mkk','Kick06',at+10,.36,1.,0,1,.2)
    if bi>=16 and b%2==0:
        for m,pn in ((v[3],.35),(v[1]+12,-.35)): e=pick(I['sst'],m,1); add('sst',tone(shape(render(e,m,31*S16,1.6,0,1.2,rng.normal(0,4)),31*S16,.35,1.,.5),3800),T(at)-.1,1.,pn)
LT={1:'D5:4 F5:4 A5:8 | A5:4 F5:4 D5:8 | E5:4 G5:4 C5:8 | D5:12 r:4 | F5:4 A5:4 C6:8 | A5:6 F5:10 | G5:4 F5:4 D5:8 | F5:12 r:4',3:'F5:6 Db5:10 | Ab5:6 F5:10 | r:4 G5:4 Bb5:8 | A5:12 r:4 | A5:4 F5:4 D5:8 | G5:4 E5:4 C5:8 | r:4 D5:4 F5:4 A5:4 | F5:12 r:4'}
for si,x in LT.items(): L=tune(x,si*8,'tune'); glide(L,'tune',1.,.04); [add('dbl',warm(n['m']-12,n['len']*S16*.95,.02,.25,1500,650,.4),T(n['at']),n['v'],-.12) for n in L]
exec(open(HERE+'mixdown.py').read()); hall=room(3.8,.036,.8,501); small=room(.8,.012,.85,502); trim()
Z['chd']=eq(Z['chd'],('hp',190,0,0),('pk',380,.8,-3)); Z['cho']=eq(Z['cho'],('hp',260,0,0),('pk',800,1.2,4)); Z['key']=echo(eq(Z['key'],('hp',300,0,0)),6,.32,.35,2800); Z['bub']=echo(eq(Z['bub'],('hp',600,0,0)),6,.34,.45,3200); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0)),6,.28,.3,2800); Z['dbl']=eq(Z['dbl'],('hp',200,0,0)); Z['drm']=eq(Z['drm'],('hp',50,0,0),('lp',1200,0,0)); Z['sst']=eq(Z['sst'],('hp',450,0,0))
mix({'chd':(-22.,.03,.26),'cho':(-27.,0,.55),'key':(-26.5,.03,.32),'bub':(-31.,.02,.45),'bass':(-20.,.02,0),'sub':(-20.,0,0),'sst':(-29.,0,.5),'drm':(-29.,.05,.35),'tune':(-23.,.03,.36),'dbl':(-29.5,.03,.25),'mkk':(-25.5,.02,0)},.8)
