# python3 ship.py song: old and new as mp3s, both at the same measured loudness (-16 LUFS, peaks under -1 dB)
import subprocess,sys,re,json,os
N=sys.argv[1]; os.makedirs('out',exist_ok=True)
def run(*a): return subprocess.run(['ffmpeg','-hide_banner','-nostats','-y',*a],capture_output=True,text=True).stderr
def level(f): s=run('-i',f,'-af','ebur128=peak=true','-f','null','-').split('Summary')[1]; return float(re.search(r'I:\s+(-?[\d.]+)',s)[1]),float(re.search(r'Peak:\s+(-?[\d.]+)',s)[1])
if os.path.exists(N+'_old0.f32'): run(*sum((['-f','f32le','-ar','44100','-ac','1','-i',f'{N}_old{i}.f32'] for i in (0,1)),[]),'-filter_complex','[0][1]amerge=inputs=2','-ac','2',N+'_old.wav')
for v in ('old','new'):
    f=f'{N}_{v}.wav'; o=f'out/{N}-{v}.mp3'; g=-16-level(f)[0]
    for _ in range(3):
        run('-i',f,'-af',f'volume={g}dB,alimiter=limit=0.84:level=false:attack=3:release=60','-ar','44100','-b:a','256k',o); l,p=level(o)
        if abs(l+16)<.1: break
        g+=-16-l
    print(o,'%.1f LUFS'%l,'peak %.1f dB'%p)
