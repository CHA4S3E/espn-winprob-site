import numpy as np,json,sys
N,stem,role=sys.argv[1:4]; z=np.load(N+'_stems.npz')[stem].astype(np.float32).mean(1); S=json.load(open(N+'_song.json')); st=15/S['tempo']; L=float(open(N+'_lead.txt').read()); o=[]
for b,B in enumerate(S['bars']):
    for e in B['ev']:
        if e['role']!=role: continue
        t=L+(b*16+e['i'])*st; f0=440*2**((e['m']-69)/12); c=[]
        for a in np.arange(.15,e['len']*st-.2,.1):
            y=z[int((t+a)*44100):int((t+a+.16)*44100)]; n=1<<17; P=np.abs(np.fft.rfft(y*np.hanning(len(y)),n)); f=np.arange(len(P))*44100/n; m=(f>2*f0*.955)&(f<2*f0*1.047); c.append(1200*np.log2((f[m]*P[m]**4).sum()/(P[m]**4).sum()/(2*f0)))
        if c: o.append(round(float(np.mean(c))))
print(N,stem,'average cents off, note by note:',o)
