import json,urllib.request,urllib.parse,sys
UA={"User-Agent":"video-credits-bot/1.0 (generic client)"}
def q(p):
  u="https://commons.wikimedia.org/w/api.php?"+urllib.parse.urlencode(p)
  return json.load(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60))
for term in sys.argv[1:]:
  r=q({"action":"query","format":"json","generator":"search","gsrsearch":term,"gsrnamespace":6,"gsrlimit":8,"prop":"imageinfo","iiprop":"url|size|extmetadata","iiurlwidth":1600})
  print("==",term)
  for p in (r.get("query",{}).get("pages",{}) or {}).values():
    ii=p["imageinfo"][0];m=ii["extmetadata"]
    print(p["title"][5:60],ii["width"],ii["height"],m.get("LicenseShortName",{}).get("value"),"|",ii["thumburl"][:0])
