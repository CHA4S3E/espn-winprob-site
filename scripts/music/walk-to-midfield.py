from lib import *; import sys; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
NAME='walk-to-midfield'; GENTLE=True; HOOK='E5:8 C5:4 D5 | A4:12 C5:4 | G4:8 C5:4 E5 | D5:12 B4:4'
KEYS=['emi','egt','upr','hsus','tsus','tvib','tstac','bsus','bstac','tub','vsp','csp','vln','vla','vc','ubs','glk']
exec(open(HERE+'setup.py').read()); exec(open(HERE+'parts.py').read())
for s in I['upr']: s['c']=0. if abs(s['c'])>18 else s['c']
low=lambda L,o,v=1.:[dict(e,m=e['m']+o,v=e['v']*v) for e in L]; hk=A('hook'); cm=A('mel','choir'); vs=[e for e in cm if e['mode']!='t']; end=[e for e in cm if e['mode']=='t']; cho=A('mel','horn'); hn2=A('mel2','horn'); co=A('comp')
# an electric guitar with a long soft echo has the opening and the verse, each note left to ring; its octave joins for the second half, and
# it stays under the choruses
def ring(L,b,gain,pan,lo,soft): pluck([dict(e,len=e['len']*1.25+2) for e in L],'emi',b,Player(.012,.008),gain,pan,1.,lo,soft)
half=[e for e in vs if e['bn']>=4]; ring(hk+vs,'gtune',1.,-.08,5200,.7); ring(low(half,-12,.75),'gtune',.8,.12,4200,.6); ring(low([e for e in cho+end],0,.7),'gtune',.7,-.1,5200,.7)
bow(low(half,-12,.6),'vc','cel',Player(.007,.01),1.,.35)
# french horns answer with the choruses, cellos and violas with them; then everybody has the last one
for i,(pan,d) in enumerate(((-.4,0),(-.15,5),(-.5,-5))): bow(cho+hn2,'hsus','horn',Player(.004+.005*i,.008),.9,pan,0,d)
bow(cho,'vla','lead',Player(.008,.01),.8,.2); bow(low(cho,12),'vln','lead',Player(.006,.009),.7,-.35)
bow(end,'vln','lead',Player(.005,.008),1.,-.3); bow(end,'vln','lead',Player(.011,.009),.7,-.45,0,5); bow(low(end,-12),'vla','lead',Player(.008,.01),.85,.2); line(end,'solo',Player(.006,.008),.08,.85); line(low(end,-12),'brass',Player(.011,.009),.33,.7,0,low=True)
# a piano walks underneath all the way, soft and close, with a second guitar catching every other note
PV={'m':1.3,'f':1.,'t':.66,'e':1.}
piano([dict(e,v=e['v']*(.72 if e['at']%8==0 else .55)*PV[e['mode']]) for e in co]+[dict(e,m=e['m']-(12 if e['m']>=48 else 0),v=.5*PV[e['mode']]) for e in A('bass')],'pno',Player(.004,.007),1.,-.1,ped=True,soft=.05,lo=6200,spread=.008)
pluck([dict(e,len=5,v=e['v']*.6) for e in co if e['at']%4==2],'egt','arp',Player(.006,.007),1.,.4,1.,4200,.4)
spic([e for e in A('comp2')],'csp','spic',Player(.004,.005),.9,.3); spic([e for e in A('comp2') if e['mode']=='t'],'vsp','spic',Player(.004,.005),.7,-.35,12)
pads=[e for e in ev if e['role']=='pad']; pad_strings(top=True,high=True,gain=1.)
# (the site leaves the chords out of its verses: here the strings stay under the violin)
for at,ln,low_,root,md in chords():
    if md!='m' or at<64: continue
    ns=sorted({e['m'] for e in co if at<=e['at']<at+ln and e['m']<72})[:3]
    for k,m,pan in [('vc',low_+12 if low_<43 else low_,.45)]+[('vla',m,.2) for m in ns[:2]]: s=pick(I[k],m,.3); sec=ln*S16; add('str',shape(render(s,m,sec+.06,.45,.05,.16,rng.normal(0,3)),sec,.8,1.,.92),T(at)-.09,2.4,pan)
horns(A('ctr'),0,.55)
bp=Player(.004,.005)
for e in A('bass'): s=pick(I['ubs'],e['m'],np.clip(e['v']*.6,0,1)); add('upb',render(s,e['m'],min(e['len']*S16*.97,4.),.2,0,.001),T(e['at'])+bp(),e['v'])
tubas([e for e in A('bass') if e['mode'] in 'fte']); bells([dict(e,m=e['m']) for e in A('fill')],.8)
gi=[]; tp=[]; hits_=[]
for bi,b in enumerate(bars):
    at=bi*16; md=b['mode']
    if bi<4: continue
    if md=='m': gi+=[(at,.32+.03*b['b'])]+([(at+8,.25)] if b['b']>=4 else []); 
    if md=='m' and b['b']==b['n']-1: tp+=roll(at+4,12,45,.12,.62)
    if md=='f': gi+=[(at,.7),(at+8,.45)]+([(at+12,.5),(at+14,.6)] if b['b']%4==3 else [])
    if md=='t': gi+=[(at,.92),(at+6,.5),(at+8,.7),(at+14,.55)]+([(at+12,.75),(at+13,.55),(at+15,.8)] if b['b']%4==3 else [])
    if md=='e' and b['b']==0: gi+=[(at,.8)]; tp+=[dict(m=45,v=.7,at=at)]
    if md=='e' and b['b']==1: tp+=roll(at,14,45,.35,.1)
timpani([dict(e,m=e['m']+(12 if e['m']<41 else 0),v=min(1.,e['v']*(.8 if e['mode']=='f' else 1.))) for e in A('timp') if e['mode']!='e']+tp); giants(gi)
ev=[e for e in ev if e['role']!='drums' or e['at']>=64 and (e['mode']=='t' or e['inst'] in('swell','crash'))]
exec(open(HERE+'drums.py').read()); exec(open(HERE+'mixdown.py').read()); hall=room(3.2,.04,.95,3)
# it starts small and grows the whole way
steps=[]; WAY=0
for bi,b in enumerate(bars):
    if b['b']: continue
    n=b['n']*16; at=bi*16; steps+={'m':[(at,.62 if bi==0 else .66),(at+n-1,.62 if bi==0 else .8)],'f':[(at,.95),(at+n-1,1.)],'t':[(at+4,1.14),(at+n-1,1.14)],'e':[(at,1.1),(at+16,.95)]}[b['mode']]
grow=np.interp((np.arange(LEN)/SR-LEAD)/S16,[a for a,_ in steps],[b for _,b in steps]).astype(np.float32)[:,None]
for k in Z: Z[k]=Z[k]*grow
Z['gtune']=echo(squash(eq(Z['gtune'],('hp',120,0,0),('pk',330,1.,-2),('pk',2600,.8,4),('hs',5000,.8,3)),-26,2.5,.02,.25),6,.5,.5,3200); Z['arp']=echo(eq(Z['arp'],('hp',220,0,0)),3,.45,.6,2600); Z['pno']=squash(eq(Z['pno'],('hp',60,0,0),('pk',300,1.,-3),('hs',4500,.8,4)),-28,2.6,.02,.25); Z['cel']=eq(Z['cel'],('hp',75,0,0),('pk',300,.9,-1.)); Z['horn']=eq(Z['horn'],('hp',110,0,0),('pk',350,.9,-1.5),('hs',2500,.7,5)); Z['lead']=eq(Z['lead'],('hp',150,0,0),('hs',5500,.8,3)); Z['spic']=eq(Z['spic'],('hp',110,0,0),('hs',5000,.8,3)); Z['tuba']=eq(Z['tuba'],('hp',35,0,0)); Z['upb']=eq(Z['upb'],('hp',36,0,0),('pk',800,.9,2)); Z['timp']=eq(Z['timp'],('hp',50,0,0),('hs',1500,.7,4)); Z['giant']=eq(Z['giant'],('hp',38,0,0),('pk',75,1.,2),('hs',1800,.7,5))
LV.update({'gtune':(-18.3,.08,.34),'arp':(-27.,.06,.34),'pno':(-20.5,.1,.2),'cel':(-21.,.05,.4),'horn':(-18.5,.05,.38),'lead':(-19.5,.05,.38),'solo':(-20.,.06,.3),'brass':(-21.5,.05,.32),'spic':(-25.,.08,.24),'str':(-24.,.05,.42),'upb':(-19.5,.05,.05),'tuba':(-24.,.05,.2),'timp':(-22.,.05,.3),'giant':(-21.,.08,.26),'kick':(-21.,.06,.05),'snare':(-22.,.16,.2),'over':(-24.,.12,.12),'cym':(-30.,.06,.08),'glk':(-32.,0,.45)})
finish()
