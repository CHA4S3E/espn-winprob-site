import json,sys,os,numpy as np,soundfile as sf
from scipy import signal
N=sys.argv[1]; S=json.load(open(N+('_played.json' if os.path.exists(N+'_played.json') else '_song.json'))); st=15/S['tempo']; z=np.load(N+'_stems.npz'); R=json.loads(sys.argv[2]); LEAD=float(open(N+'_lead.txt').read()); SW=S.get("swing",0)
for k,ro in R.items():
    if k not in z: print(k,'MISSING'); continue
    x=z[k].astype(np.float32).mean(1); bad=[]; n=0; off=[]; at={}
    for b,B in enumerate(S['bars']):
        for e in B['ev']:
            if any(r==e['role'] or r==e['role']+':'+e['inst'] for r in ro) and e['m'] is not None: at.setdefault(b*16+e['i'],[]).append(e)
    for a,es in sorted(at.items()):
        L=max(e['len'] for e in es)
        if L<float(os.environ.get('MINLEN','1.5')): continue
        i=int((LEAD+(a+(2*SW if a%2 else 0))*st+.07)*44100); y=x[i:i+int(max(.17,min(L,8)*st*.8)*44100)]
        if len(y)<4000 or np.abs(y).max()<2e-3: bad.append((a//16,'silent')); continue
        P=np.abs(np.fft.rfft(y*np.hanning(len(y)),1<<17)); f=np.arange(len(P))*44100/(1<<17); lo,hi=(35,250) if k=='bass' else (900,5000) if k=='glk' else (130,1300); m=(f>lo)&(f<hi); mid=69+12*np.log2(f[m][np.argmax(P[m])]/440); act={q['m']%12 for q in sum([v for t,v in at.items() if t<=a and t>a-12],[])}; d=min(min(abs((mid-p+h+6)%12-6) for p in act) for h in (0,-7.02,-3.86)); n+=1; off.append(d)
        if d>.45: bad.append((a//16,a%16,round(float(mid),1),sorted(act)))
    print('%-5s notes %3d tuning error %3.0f cents  flagged %d'%(k,n,100*np.median(off) if off else -1,len(bad)),bad[:3])
B=[(20,60),(60,120),(120,250),(250,500),(500,1000),(1000,2000),(2000,4000),(4000,8000),(8000,16000)]
for f in (N+'_old.wav',N+'_new.wav'):
    x,_=sf.read(f); fr,p=signal.welch(x.mean(1),44100,nperseg=8192); t=p.sum(); print('%-20s'%f,' '.join('%5.1f'%(10*np.log10(p[(fr>=a)&(fr<b)].sum()/t+1e-9)) for a,b in B)); n=int(16*2*st*44100); print('   every 2 bars',' '.join('%.0f'%(20*np.log10(np.sqrt((x[i:i+n]**2).mean())+1e-9)) for i in range(0,len(x)-n,n)))
print('each part, by section (dB):'); se=[]; 
for b,B_ in enumerate(S['bars']):
    if B_['b']==0: se.append([B_['s']+B_['mode'],b,b])
    se[-1][2]=b+1
print('       '+' '.join('%5s'%s[0] for s in se))
for k in z: x=z[k].astype(np.float32); print('%-6s '%k+' '.join('%5.0f'%(20*np.log10(np.sqrt((x[int((LEAD+a*16*st)*44100):int((LEAD+b*16*st)*44100)]**2).mean())+1e-5)) for _,a,b in se))
