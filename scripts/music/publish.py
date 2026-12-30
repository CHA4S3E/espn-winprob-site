# python3 publish.py [song ...]: the finished long versions (LONG=1 python3 song.py), as mp3s in docs/songs, and their line in docs/desk-songs.js
import subprocess,sys,re,json,os,glob
HERE=os.path.dirname(os.path.abspath(__file__)); DOCS=os.path.join(HERE,'..','..','docs'); os.makedirs(DOCS+'/songs',exist_ok=True); JS=DOCS+'/desk-songs.js'
def run(*a): return subprocess.run(['ffmpeg','-hide_banner','-nostats','-y',*a],capture_output=True,text=True).stderr
def level(f): return float(re.search(r'I:\s+(-?[\d.]+)',run('-i',f,'-af','ebur128','-f','null','-').split('Summary')[1])[1])
js=open(JS).read(); a=js.index('  const RECORDED = {\n')+len('  const RECORDED = {\n'); z=js.index('  };',a); had={m[1]:[float(m[2]),int(m[3]),int(m[4])] for m in re.finditer(r"'([\w-]+)': \[([\d.]+), (\d+), (\d+)\]",js[a:z])}
for N in sys.argv[1:] or sorted(f[:-9] for f in glob.glob('*_long.wav')):
    out=f'{DOCS}/songs/{N}.mp3'; old=open(out,'rb').read() if os.path.exists(out) else b''; g=-16-level(N+'_long.wav')
    for _ in range(3):
        run('-i',N+'_long.wav','-af',f'volume={g}dB,alimiter=limit=0.84:level=false:attack=3:release=60','-ar','44100','-b:a','160k','-map_metadata','-1',out); l=level(out)
        if abs(l+16)<.1: break
        g+=-16-l
    new=open(out,'rb').read()!=old; had[N]=[round(float(open(N+'_long_lead.txt').read()),3),len(json.load(open(N+'_long_played.json'))['bars']),had.get(N,[0,0,0])[2]+(1 if new else 0)]; print(N,had[N],'%.1f LUFS'%l,'%.1f MB'%(os.path.getsize(out)/1e6),flush=True)
open(JS,'w').write(js[:a]+''.join(f"    '{k}': [{v[0]:g}, {v[1]}, {v[2]}],\n" for k,v in sorted(had.items()))+js[z:])
