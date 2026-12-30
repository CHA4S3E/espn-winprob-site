import os
# Halloween: the calm half (trick-or-treat.py goes over it). A clock, a low synth creeping, a thin voice far off, and a few bars of Grieg's Mountain King (1875) on tiptoe
NAME='midnight-hall'; KEYS=['sbl', 'swp']; TEMPO=84; FORM='ABAC'
CH={'A': 'Am9/D Fmaj7/B Am9/D Bbmaj7/E Am9/D Fmaj7/B Bbmaj7/E Em7/A', 'B': 'Am9/D Ebmaj7/A Am9/D Cmaj9/A Fmaj7/B Bbmaj7/E Fmaj7/B Em7/A', 'C': 'Am9/D Ebmaj7/A Am9/D Cmaj9/A Dm9/G Bbmaj7/E Fmaj7/B Am9/D'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(52,70):
    for m in v: add('pad',cloud(m,16*S16,1. if bi else 1.5,1.8,4),T(at)-.15*(at>0),.8)
    e=pick(I['swp'],v[3],1); add('swp',shape(render(e,v[3],16*S16,1.4,0,1.,-14 if b%2 else 10),16*S16,.5,1.,.5),T(at)-.12*(at>0),1.,.45 if b%2 else -.45)
    if bi:
        for i,k in enumerate((0,1,0,2,0,1,3,2)): z=(b*8+i)/64; m=v[k]-12; e=pick(I['sbl'],m,1); add('crp',tone(render(e,m,.9*S16,.08,.004,.008),420+500*np.sin(np.pi*z)**2),T(at+i*2),(.8 if i%4==0 else .5)*min(1,bi/3),(-.3,.3)[i%2])
    for i in range(0,16,4): tick('clk',at+i,(.8 if i%8==0 else .55)*min(1,(bi+1)/4),2300 if i%8==0 else 1750,-.45 if i%8==0 else .45)
    if s=='A' and b in(1,5) or s=='B' and b==6: whisper([dict(at=at,len=22,m=v[3]+12,v=.8)],'far',1.,.4 if b==1 else -.4)
    for q,l,g in ((0,10,1.),)+(((12,3.4,.5),) if b%2 else ()): add('bass',warm(lo,l*S16,.02 if at+q else .2,.25,380,210,.4),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    if bi>=8: machine('mkk','Kick06',at,.5,1.,0,0,.22); machine('mkk','Kick06',at+3,.28,1.,0,0,.22)
LT={1: 'A4:2 B4:2 C5:2 D5:2 E5:2 C5:2 E5:4 | D#5:2 B4:2 D#5:4 D5:2 Bb4:2 D5:4 | A4:2 B4:2 C5:2 D5:2 E5:2 C5:2 E5:2 A5:2 | G5:2 E5:2 C5:2 E5:2 G5:8 | r:16 | r:8 E5:8 | r:16 | r:8 B4:8', 3: 'A4:2 B4:2 C5:2 D5:2 E5:2 C5:2 E5:4 | D#5:2 B4:2 D#5:4 D5:2 Bb4:2 D5:4 | A4:2 B4:2 C5:2 D5:2 E5:2 C5:2 E5:2 A5:2 | G5:2 E5:2 C5:2 E5:2 G5:8 | F5:6 E5:2 D5:8 | r:8 D5:4 Bb4:4 | A4:8 C5:8 | A4:14 r:2'}
for si,x in LT.items(): L=tune(x,si*8,'tune'); [add('tune',glow(n['m'],max(3,n['len'])*S16,6.,.9,.3),T(n['at']),n['v'],.05) for n in L]; [add('dbl',warm(n['m']-12,n['len']*S16*.6,.005,.08,900,350,.1),T(n['at']),n['v'],-.15) for n in L]
exec(open(HERE+'mixdown.py').read()); hall=room(5.,.05,.72,221); small=room(1.,.016,.85,222); trim()
Z['pad']=eq(Z['pad'],('hp',170,0,0),('pk',360,.8,-3)); Z['swp']=eq(Z['swp'],('hp',300,0,0),('lp',4000,0,0)); Z['crp']=eq(Z['crp'],('hp',90,0,0)); Z['clk']=eq(Z['clk'],('hp',900,0,0)); Z['far']=echo(eq(Z['far'],('hp',400,0,0)),6,.45,.6,2600); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0)),6,.32,.32,2600); Z['dbl']=eq(Z['dbl'],('hp',120,0,0))
mix({'pad':(-23.,0,.5),'swp':(-27.,0,.55),'crp':(-25.,.03,.15),'clk':(-33.,.05,.45),'far':(-31.,0,.8),'bass':(-20.,.02,0),'sub':(-19.5,0,0),'tune':(-22.5,.04,.38),'dbl':(-28.5,.04,.2),'mkk':(-24.5,.02,0)},.8)
