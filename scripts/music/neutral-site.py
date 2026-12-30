import os
# Bowl season: the calm half (road-win.py goes over it). Cold bright air: a pattern of small clear plucks that never quite repeats, glass over it, and a clean high lead
NAME='neutral-site'; KEYS=['cry', 'swp']; TEMPO=94; FORM='ABAC'
CH={'A': 'Amaj7/B Emaj7/B Amaj9/B G#m7/C# F#m9/B Amaj7/B C#m7/F# Amaj7/B', 'B': 'Emaj7/A G#m7/C# F#m9/B Emaj7/A C#m7/F# G#m7/C# Amaj7/B Amaj7/B', 'C': 'Cmaj7/D Gmaj7/D Cmaj7/D Bm7/E Amaj7/B G#m7/C# F#m9/B Amaj7/B'}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'loop.py')).read())
for bi,s,b,at,v,lo in bars_(56,75):
    for m in v: add('pad',cloud(m,16*S16,.5 if bi else 1.2,1.3,5),T(at)-.1*(at>0),.8)
    e=pick(I['swp'],v[2],1); add('swp',shape(render(e,v[2],16*S16,1.2,0,.8),16*S16,.5,1.,.5),T(at)-.12*(at>0),1.,.35 if b%2 else -.35)
    for i in range(16): # five against sixteen: it comes round differently every bar
        n=bi*16+i
        if n<8 or i%4==3 and b%2: continue
        k=(0,2,1,3,2)[n%5]; g=(.8 if n%5==0 else .5)*min(1,n/64+.25)*rng.uniform(.9,1.08); add('plk',bubble(v[k]+(12 if n%10>=5 else 0),.22),T(at+i),g,(-.55,.3,0,.55,-.3)[n%5])
        if n%5==0 and bi>=4: m=v[k]+12; add('gls',tone(render(pick(I['cry'],m,1),m,.6,.7,.003,.012),4000),T(at+i),.6*g,.4 if n%10 else -.4)
    for q,l,g in ((0,9,1.),)+(((12,3.4,0.5),) if b%2==2-1 else ()): add('bass',warm(lo,l*S16,.02 if at+q else .2,.25,380,210,.4),T(at+q),g); add('sub',sub(lo,l*S16),T(at+q),g)
    if bi>=8:
        for i in range(0,16,2): machine('shm','Shaker04',at+i,(.5 if i%8==4 else .28)*rng.uniform(.9,1.08),1.,-.3)
        machine('mkk','Kick06',at,.55,1.,0,2,.18); machine('mkk','Kick06',at+10,.36,1.,0,2,.18); tick('tck',at+4,.7,3000,.3); tick('tck',at+12,.7,2500,-.25)
LT={1: 'B4:6 E5:10 | D#5:6 F#5:10 | r:4 E5:4 C#5:8 | B4:12 r:4 | E5:6 G#5:10 | F#5:6 D#5:10 | r:4 C#5:4 E5:4 G#5:4 | E5:12 r:4', 3: 'G5:6 E5:10 | F#5:6 D5:10 | r:4 E5:4 G5:4 B5:4 | A5:12 r:4 | G#5:6 E5:10 | D#5:6 B4:10 | r:4 C#5:4 E5:8 | C#5:12 r:4'}
for si,x in LT.items():
    L=tune(x,si*8,'tune'); whisper(L,'tune',1.,.05); [add('und',warm(n['m'],n['len']*S16*.9,.02,.3,1500,600,.4),T(n['at']),n['v'],-.1) for n in L]
exec(open(HERE+'mixdown.py').read()); hall=room(3.4,.03,.85,321); small=room(.6,.009,.9,322); trim()
Z['pad']=eq(Z['pad'],('hp',210,0,0),('pk',400,.8,-4),('hs',2500,.7,3)); Z['swp']=eq(Z['swp'],('hp',330,0,0),('hs',3500,.7,2)); Z['plk']=echo(eq(Z['plk'],('hp',320,0,0),('hs',2000,.7,3)),6,.3,.28,4200); Z['gls']=echo(eq(Z['gls'],('hp',900,0,0)),6,.4,.6,4200); Z['bass']=eq(Z['bass'],('hp',34,0,0)); Z['tune']=echo(eq(Z['tune'],('hp',250,0,0)),6,.32,.34,3400); Z['und']=eq(Z['und'],('hp',260,0,0))
mix({'pad':(-24.,0,.4),'swp':(-26.5,0,.5),'plk':(-23.5,.04,.26),'gls':(-34.,.01,.65),'bass':(-20.,.02,0),'sub':(-20.,0,0),'tune':(-23.5,.03,.4),'und':(-28.,.03,.3),'mkk':(-25.5,.02,0)},.8)
