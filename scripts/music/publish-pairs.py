# python3 publish-pairs.py [id ...]: the looping pieces (id_loop.wav, from the scripts that call around()) as mp3s in docs/songs.
# Each file is the loop with half a second of its own end before it and of its own start after it. The site loops inside that, so it
# doesn't matter how much silence an mp3 decoder leaves at the front: a base and its layer are late by the same amount, and the join is exact.
# The version numbers are in PAIRS, in docs/desk-songs.js: raise one when its file changes.
import subprocess,sys,re,os,numpy as np,soundfile as sf
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'..','..','docs','songs'); R=os.path.join(os.environ.get('MUSIC_DIR','.'),'')
LEVEL={'stand-by':-23,'lineup-card':-22.5,'early-window':-23,'whip-around':-22.5,'floodlights':-23,'final-drive':-22.5,'night-shift':-26,'porch-light':-23,'full-house':-22.5,'backyard':-23,'block-party':-22.5,'string-lights':-23,'past-bedtime':-22.5,'first-snow':-23,'sleigh-lane':-22.5,'candlelight':-23,'carolers':-22.5,'midnight-hall':-23,'trick-or-treat':-22.5,'golden-hour':-23,'second-helping':-22.5,'last-light':-23,'midnight-toast':-22.5,'one-night':-23,'hoist':-22.5,'neutral-site':-23,'road-win':-22.5,'red-carpet':-23,'standing-ovation':-22.5,'small-hours':-26,'green-room':-21,'front-row':-23,'victory-lap':-22.5} # (a layer sits level with the piece it goes over)
def ff(*a): return subprocess.run(['ffmpeg','-hide_banner','-nostats','-y',*a],capture_output=True,text=True).stderr
for N in sys.argv[1:] or LEVEL:
    x,sr=sf.read(R+N+'_loop.wav'); p=sr//2; w=R+N+'_site.wav'; l=float(re.search(r'I:\s+(-?[\d.]+)',ff('-i',R+N+'_loop.wav','-af','ebur128','-f','null','-').split('Summary')[1])[1])
    sf.write(w,np.vstack([x[-p:],x,x[:p]])*10**((LEVEL[N]-l)/20),sr); out=f'{OUT}/{N}.mp3'; ff('-i',w,'-b:a','160k','-map_metadata','-1',out); os.remove(w); print(N,'%.3f s'%(len(x)/sr),'%.1f MB'%(os.path.getsize(out)/1e6))
