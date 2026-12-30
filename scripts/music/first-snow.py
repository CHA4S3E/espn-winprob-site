import os
# Christmas: the calm half (sleigh-lane.py goes over it). Glass and choir, and two old carols taken slowly (Jingle Bells, 1857; Deck the
# Halls, older than that) on chords they've never had
NAME='first-snow'; KEYS=['cry','fmp','sst','swp','upr']; TEMPO=84; FORM='ABAC'
CH={'A':'Fmaj9/G Cmaj9/G Fmaj9/G Em7/A Am9/D Dm9/G Abmaj7/Bb Fmaj7/G','B':'Cmaj9/G Am7/D Cmaj9/G Em7/A Fmaj7/G Cmaj9/G Am7/D Dm9/G','C':'Cmaj9/G Am7/D Fmaj7/G Cmaj9/G Am7/G Am7/D Dm9/G Cmaj9/D'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for s_ in I['upr']: s_['c']=0. if abs(s_['c'])>18 else s_['c']
for bi,s,b,at,v,lo in bars_(56,74):
    for m in v: add('pad',cloud(m,16*S16,.7 if bi else 1.2,1.6,6),T(at)-.12*(at>0),.8)
    e=pick(I['swp'],v[1],1); add('swp',shape(render(e,v[1],16*S16,1.4,0,.9),16*S16,.5,1.,.5),T(at)-.12*(at>0),1.,.3 if b%2 else -.3)
    for q,k,o in (((2,0,12),(5,2,12),(8,1,12),(11,3,12),(14,2,12)) if b%2==0 else ((3,1,12),(6,3,12),(10,0,12),(13,2,12))): # snow: small glass notes coming down, never quite in the same place
        if bi==0 and q<8: continue
        m=v[k]+o; g=rng.uniform(.45,.8)*min(1,(bi*16+q)/64+.25); add('snw',tone(render(pick(I['cry'],m,1),m,.8,.9,.003,.014),3600),T(at+q)+rng.normal(0,.006),g,(-.6,.5,-.25,.65)[k]); add('snw',tone(render(pick(I['upr'],m,.1),m,.9,.6,.003,.006),3000),T(at+q)+rng.normal(0,.006),g*.6,(-.6,.5,-.25,.65)[k])
    for q,l,g in ((0,11,1.),)+(((12,3.4,.5),) if b%4==3 else ()): add('bass',warm(lo,l*S16,.02 if at+q else .2,.25,360,200,.4),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    if bi>=8:
        for i in range(0,16,4): machine('slg','ShakerLong01',at+i,(.5 if i%8==0 else .34)*rng.uniform(.9,1.06),1.,.3,-3)
        machine('mkk','Kick06',at,.5,1.,0,1,.2); machine('mkk','Kick06',at+8,.3,1.,0,1,.2)
LT={1:'E5:4 E5:4 E5:8 | E5:4 E5:4 E5:8 | E5:4 G5:4 C5:6 D5:2 | E5:14 r:2 | F5:4 F5:4 F5:6 F5:2 | F5:4 E5:4 E5:4 E5:4 | E5:4 D5:4 D5:4 E5:4 | D5:8 G5:8',3:'G5:6 F5:2 E5:4 D5:4 | C5:4 D5:4 E5:4 C5:4 | D5:2 E5:2 F5:2 D5:2 E5:6 D5:2 | C5:4 B4:4 C5:8 | G5:6 F5:2 E5:4 D5:4 | C5:4 D5:4 E5:4 C5:4 | D5:2 E5:2 F5:2 D5:2 E5:6 D5:2 | C5:4 B4:4 C5:8'}
for si,x in LT.items():
    for n in tune(x,si*8,'tune'):
        m=n['m']; add('tune',tone(render(pick(I['fmp'],m,.3),m,n['len']*S16+.05,.5,.004,.012),3200),T(n['at'])+rng.normal(0,.004),n['v'],.02); add('tun2',tone(render(pick(I['cry'],m,1),m,n['len']*S16,.8,.004,.02),3600),T(n['at']),n['v'],-.15)
        if n['len']>=6: e=pick(I['sst'],m,1); add('und',tone(render(e,m,n['len']*S16,.6,0,.2,rng.normal(0,3)),2600),T(n['at']),n['v']*.8,.15)
exec(open(HERE+'mixdown.py').read()); hall=room(4.4,.04,.8,181); small=room(.8,.012,.85,182); trim()
Z['pad']=eq(Z['pad'],('hp',210,0,0),('pk',380,.8,-3),('pk',800,1.2,3)); Z['swp']=eq(Z['swp'],('hp',330,0,0)); Z['snw']=echo(eq(Z['snw'],('hp',700,0,0)),6,.42,.55,3000); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['tune']=soften(echo(eq(Z['tune'],('hp',250,0,0)),6,.3,.3,2800),.6); Z['tun2']=echo(eq(Z['tun2'],('hp',500,0,0)),6,.3,.4,3000); Z['und']=eq(Z['und'],('hp',300,0,0)); Z['slg']=eq(Z['slg'],('hp',5500,0,0))
mix({'pad':(-22.,0,.4),'swp':(-27.,0,.5),'snw':(-31.,.02,.6),'bass':(-20.5,.02,0),'sub':(-20.,0,0),'tune':(-22.,.04,.4),'tun2':(-31.,.02,.55),'und':(-30.,0,.5),'slg':(-35.,.04,.2),'mkk':(-26.,.02,0)},.75)
