import urllib.request,urllib.parse,time,os
from PIL import Image
UA={"User-Agent":"video-credits-bot/1.0 (generic client)"}
P={"church":"Facade of the church of Bolinao, Pangasinan.jpg","light2":"Bolinao beacon.JPG","falls2":"Bolinao Falls.jpg"}
for k,t in P.items():
  f=f"photos/{k}.jpg"
  if os.path.exists(f): continue
  for a in range(2):
    try:
      u="https://commons.wikimedia.org/wiki/Special:FilePath/"+urllib.parse.quote(t)+"?width=1920"
      open(f,"wb").write(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=25).read()); print(k,Image.open(f).size); break
    except Exception as e:
      print(k,e); os.path.exists(f) and os.remove(f); time.sleep(4)
  time.sleep(1)
