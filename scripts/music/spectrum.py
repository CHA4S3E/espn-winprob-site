# python3 spectrum.py song: how much each part puts in each band, in dB on one scale, so it's clear who's making it bright or boomy
import numpy as np,sys
from scipy import signal
z=np.load(sys.argv[1]+'_stems.npz'); B=[(20,60),(60,120),(120,250),(250,500),(500,1000),(1000,2000),(2000,4000),(4000,8000),(8000,16000)]
print('%-7s'%'',' '.join('%5d'%a for a,_ in B))
for k in z:
    f,p=signal.welch(z[k].astype(np.float32).mean(1),44100,nperseg=8192); print('%-7s'%k,' '.join('%5.0f'%(10*np.log10(p[(f>=a)&(f<b)].sum()*(f[1]-f[0])+1e-12)) for a,b in B))
