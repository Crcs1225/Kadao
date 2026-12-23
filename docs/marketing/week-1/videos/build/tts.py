import json,subprocess,os,sys
K=os.path.expanduser("~/.t3/userdata/secrets/files/f9c4f6b27a3d2b9294971cdca856c179")
G=os.path.expanduser("~/.claude/skills/promo-video-director/scripts/gemini_tts.py")
S=json.load(open("scenes.json",encoding="utf-8"))
for vid,v in S.items():
  for i,s in enumerate(v["scenes"]):
    out=f"vo-{vid}-{i}.wav"
    if os.path.exists(out): continue
    open("t.txt","w",encoding="utf-8").write(s["vo"])
    subprocess.run([sys.executable,G,K,"t.txt",v["voice"],out,"Say this in natural, warm, upbeat Taglish, like a friendly Filipino travel vlogger, short and lively"],check=True)
