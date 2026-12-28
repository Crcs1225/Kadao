import json,subprocess,sys,os
from concurrent.futures import ThreadPoolExecutor
S=json.load(open("scripts.json",encoding="utf-8")); G=os.path.expanduser("~/.claude/skills/promo-video-director/scripts/gemini_tts.py")
def go(k):
  if os.path.exists(k+".wav"): return k+" exists"
  v=S[k]; open(k+".txt","w",encoding="utf-8").write("\n\n".join(v["lines"]))
  r=subprocess.run([sys.executable,G,sys.argv[1],k+".txt",v["voice"],k+".wav",v["tone"]],capture_output=True,text=True); return r.stdout+r.stderr[-400:]
with ThreadPoolExecutor(3) as ex: print(*ex.map(go,S),sep="\n")
