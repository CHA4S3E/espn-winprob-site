import numpy as np, soundfile as sf, glob, os, re, pickle
from scipy import signal
SR=44100; R=os.path.join(os.environ.get('MUSIC_DIR','.'),'')  # the folder the recordings and song files are in
NN={'cb':-1,'c':0,'c#':1,'db':1,'d':2,'d#':3,'eb':3,'e':4,'f':5,'f#':6,'gb':6,'g':7,'g#':8,'ab':8,'a':9,'a#':10,'bb':10,'b':11}
def midi(n,o): return NN[n.lower()]+12*(int(o)+1)
def f0fine(x,sr,exp):
    a=int(.12*sr); y=x[a:a+int(1.1*sr)]
    if len(y)<int(.12*sr): y=x[:int(.4*sr)]
    n=1<<18; S=np.abs(np.fft.rfft(y*np.hanning(len(y)),n))+1e-9; best=[]
    for oc in (-1,0,1,2):
        c=np.arange(-70,71,2); f=440*2**((exp+12*oc-69+c/100)/12)
        s=np.zeros(len(f)); H=[h for h in range(1,7) if f.max()*h<sr*.4]
        for h in H:
            s+=np.sqrt(np.interp(f*h*n/sr,np.arange(len(S)),S))
        s/=len(H); 
        # what lies between the partials counts against it
        b=np.zeros(len(f))
        for h in H: b+=np.sqrt(np.interp(f*(h-.5)*n/sr,np.arange(len(S)),S))
        s=s-b/len(H); i=int(np.argmax(s)); best.append((s[i],oc,c[i]))
    return best
class Inst: pass
def load(name,pat,rx,octv=None):
    cf=R+'cache_'+name+'.pkl'
    if os.path.exists(cf): return pickle.load(open(cf,'rb'))
    out=[]; votes=[]
    for f in sorted(glob.glob(R+pat)):
        m=re.search(rx,os.path.basename(f))
        if not m: continue
        x,sr=sf.read(f,dtype='float32',always_2d=True); g=m.groupdict(); e=21+2*int(g['i']) if 'i' in g else midi(g['n'],g['o'])
        mono=x.mean(1); pk=np.abs(mono).max(); on=int(np.argmax(np.abs(mono)>pk*.04)); on=max(0,on-int(.004*sr)); x=x[on:on+int(4.5*sr)]; mono=x.mean(1)
        en=np.sqrt(signal.fftconvolve(mono**2,np.ones(441)/441,'same').clip(0)); w=en[int(.08*sr):int(.9*sr)]; atk=float(np.argmax(en>en[:int(.5*sr)].max()*.5))/sr
        b=f0fine(mono,sr,e); votes.append(max(b)[1]); out.append(dict(e=e,b=b,x=x,sr=sr,v=int(g.get('v') or 1),rr=int(g.get('r') or 1),rms=float(np.sqrt((w**2).mean()) if len(w) else en.max()),atk=atk,f=os.path.basename(f)))
    assert out,'no recordings matched for '+name
    oc=octv if octv is not None else max(set(votes),key=votes.count); vals=sorted({s['v'] for s in out})
    for s in out: s['m']=s['e']+12*oc; s['c']=float([b for b in s['b'] if b[1]==oc][0][2]); s['v']=vals.index(s['v']); del s['b']
    pickle.dump(out,open(cf,'wb')); print(name,len(out),'octave',oc,'votes',{v:votes.count(v) for v in set(votes)},'midi',min(s['m'] for s in out),max(s['m'] for s in out),'layers',len(vals),'cents',sorted(int(s['c']) for s in out)[::max(1,len(out)//8)],'atk %.3f'%np.median([s['atk'] for s in out]),flush=True); return out
N=r'(?P<n>[A-G]#?)(?P<o>\d)'; n=r'(?P<n>[a-g]b?)(?P<o>\d)'
B={'tsus':('vsco/Brass/Trumpet/sus/*',N+r'_v(?P<v>\d)_rr(?P<r>\d)'),'tvib':('vsco/Brass/Trumpet/susvib/*',N+r'_v(?P<v>\d)_rr(?P<r>\d)'),'tstac':('vsco/Brass/Trumpet/stac/*',N+r'_v(?P<v>\d)_rr(?P<r>\d)'),
 'hsus':('vsco/Brass/F Horn/sus/*',N+r'_v(?P<v>\d)'),'bsus':('vsco/Brass/Tenor Trombone/sus/*',N+r'_v(?P<v>\d)'),'bstac':('vsco/Brass/Tenor Trombone/stac/*',N+r'_v(?P<v>\d)_rr?(?P<r>\d)'),
 'vln':('vsco/Strings/Violin Section/susVib/*',N+r'_v(?P<v>\d)'),'vla':('vsco/Strings/Viola Section/susvib/*',N+r'_v(?P<v>\d)'),'vc':('vsco/Strings/Cello Section/susvib/*',N+r'_v(?P<v>\d)'),'glk':('vsco/Percussion/Glock/*',N),
 'gtr':('karoryfer_shinyguitar/Samples/acoustic/*',r'^'+n+r'_vl(?P<v>\d)_rr(?P<r>\d)'),'bass':('karoryfer_growlybass/sustain/*',r'^'+n+r'_(?P<vn>pp|p|f|ff)_rr(?P<r>\d)')}
B['egt']=('karoryfer_black-and-green-guitars/Samples/green/ord/*',r'twang_'+n+r'_(?P<vn>p|mf|f)_rr(?P<r>\d)')
B['pno']=('vsco/Keys/Upright Nr1/*',r'UR1_'+N+r'_(?P<vn>pp|mf|f)_RR(?P<r>\d)')
B['vpz']=('vsco/Strings/Violin Section/Pizz/*',N+r'_v(?P<v>\d)_rr(?P<r>\d)')
B['upr']=('vsco/Keys/Upright Piano/*',r'dyn(?P<v>\d)_rr(?P<r>\d)_(?P<i>\d+)')
B['gst']=('karoryfer_black-and-green-guitars/Samples/green/stac/*',r'staccato_'+n+r'_rr(?P<r>\d)')
B['vsp']=('vsco/Strings/Violin Section/Spic/*',N+r'_v(?P<v>\d)_rr(?P<r>\d)')
B['csp']=('vsco/Strings/Cello Section/spic/*',N+r'_v(?P<v>\d)(?:_rr?(?P<r>\d))?')
B['tub']=('vsco/Brass/Tuba/sus/*',N+r'_v(?P<v>\d)_rr(?P<r>\d)')
B['tbs']=('vsco/Brass/Tuba/stac/*',N+r'_v(?P<v>\d)_rr?(?P<r>\d)')
B['pic']=('vsco/Woodwinds/Piccolo/Sus/*',r'_'+N+r'(?:_|\.|s)')
B['pis']=('vsco/Woodwinds/Piccolo/Stac/*',r'_'+N+r'(?:_|\.|s)')
B['cla']=('vsco/Woodwinds/Clarinet/susLong/*',N+r'_v(?P<v>\d)')
B['ubs']=('dsmolken_double-bass/pizz/*',r'^pizz_'+n+r'_(?P<vn>p|m|f)[a-d]\.')
B['har']=('vsco/Brass/Trumpet/harmonM-sus/*',N+r'_v(?P<v>\d)')
B['flu']=('vsco/Woodwinds/Flute/susvib/*',N+r'_v(?P<v>\d)')
B['mar']=('vsco/Percussion/Marimba/*',r'Outrigger_'+N)
B['cpz']=('vsco/Strings/Cello Section/pizzT/*',N+r'_v(?P<v>\d)_(?:rr|RR)?(?P<r>\d)')
B['bst']=('vsco/Woodwinds/Bassoon/stac/*',N+r'_v(?P<v>\d)_rr(?P<r>\d)')
B['bsv']=('vsco/Woodwinds/Bassoon/vib/*',N+r'_v(?P<v>\d)')
B['emi']=('karoryfer_emilyguitar/notes/*',r'^'+n+r'_(?P<vn>pp|p|mp|mf|f|ff)_rr(?P<r>\d)')
B['hrp']=('vsco/Strings/Harp/*',N+r'(?:_|\.)')
B['svn']=('vsco/Strings/Solo Violin/Arco Vib/*',N+r'_(?P<vn>p|f)\.')
V='vcsl/Aerophones/Edge-blown Aerophones/'; W='vcsl/Aerophones/Free Aerophones/Harmonica-Hohner-Super64/Sustains/'; ID='vcsl/Idiophones/Struck Idiophones/'
B['hmc']=(W+'Normal/*',r'_'+N+r'\.'); B['hmv']=(W+'Vib/*',r'_'+N+r'\.')
B['oca']=(V+'Ocarina, Small/Sustain/*',r'ocarina_'+N+r'_'); B['ocs']=(V+'Ocarina, Small/Staccato/*',r'ocarina_'+N+r'_'); B['ocv']=(V+'Ocarina, Typical/Sustains/SusVib/*',r'SusVib_'+N+r'\.')
B['mr3']=(ID+'Marimba/*',r'Outrigger_'+N+r'_(?P<vn>soft|med|loud)_'); B['vib']=(ID+'Vibraphone/Soft Mallets/*',r'soft_'+N+r'_v(?P<v>\d)')
B['stk']=('vcsl/Chordophones/Composite Chordophones/Strumstick/Finger/*',r'Main_'+N+r'_vl(?P<v>\d)')
B['kpn']=('vcsl/Chordophones/Zithers/Upright Piano, Knight/Sustains/*',r'_vl(?P<v>\d)_rr\d_'+N+r'\.'); B['xyl']=(ID+'Xylophone/Hard Mallets/*',r'Hard_'+N+r'_(?P<vn>pp|ff)_')
B['fmp']=('vcsl/Electrophones/TX81Z/FM Piano/*',N+r'_vl(?P<v>\d)')
for k,q in dict(lat='lately-bass',swp='sweep-pad',cry='synth-crystal',sst='synth-strings-1',sbr='synth-brass-2',cal='synth-calliope',sbl='synth-bass-lead').items(): B[k]=('fp/'+q+'/samples/*',r'^(?P<n>[A-G][#b]?)(?P<o>\d)\.')
VN={'xyl':['pp','ff'],'mr3':['soft','med','loud'],'svn':['p','f'],'emi':['p','mp','mf','f'],'ubs':['p','m','f'],'bass':['pp','p','f','ff'],'egt':['p','mf','f']}
def steady(s): # a section with vibrato: its average pitch over the whole note, not wherever one moment caught it
    x=s['x'].mean(1); sr=s['sr']; f0=440*2**((s['m']-69)/12); n=1<<17; c=[]
    for a in np.arange(.25,min(len(x)/sr-.2,3.),.1):
        y=x[int(a*sr):int((a+.16)*sr)]; P=np.abs(np.fft.rfft(y*np.hanning(len(y)),n)); f=np.arange(len(P))*sr/n; h=2 if f0<700 else 1; m=(f>h*f0*2**(-.8/12))&(f<h*f0*2**(.8/12)); c.append(1200*np.log2((f[m]*P[m]**4).sum()/(P[m]**4).sum()/(h*f0)))
    return float(np.mean(c)) if len(c)>3 else s['c']
def brief(s): # short notes: tuned by the moment just after they speak, their partials weighed together
    x=s['x'].mean(1); sr=s['sr']; a=int((s['atk']+.02)*sr); y=x[a:a+int(.22*sr)]; n=1<<18; P=np.abs(np.fft.rfft(y*np.hanning(len(y)),n)); f=np.arange(len(P))*sr/n; w=[]; d=[]
    for h in (1,2,3,4):
        c=440*2**((s['m']-69)/12)*h
        if c>5000: continue
        m=(f>c*2**(-.9/12))&(f<c*2**(.9/12)); w.append(P[m].max()); d.append(1200*np.log2((f[m]*P[m]**6).sum()/(P[m]**6).sum()/c))
    return float(np.dot(w,d)/sum(w))
def get(k):
    L=load(k,*B[k])
    if k in ('csp','vsp','cpz','vpz','gst') and 'st' not in L[0]:
        for s in L: s['c'],s['st']=brief(s),1
        pickle.dump(L,open(R+'cache_'+k+'.pkl','wb')); print(k,'settled')
    if k in ('vln','vla','vc','svn') and 'st' not in L[0]:
        for s in L: s['c'],s['st']=steady(s),1
        pickle.dump(L,open(R+'cache_'+k+'.pkl','wb')); print(k,'steadied',sorted(round(s['c']) for s in L))
    if k in VN:
        for s in L: s['v']=VN[k].index(re.search('_('+'|'.join(sorted(VN[k],key=len,reverse=True))+')(?:_|[a-d]?\\.)',s['f'])[1])
    return L
if __name__=='__main__':
    import sys; [get(k) for k in sys.argv[1:]]
