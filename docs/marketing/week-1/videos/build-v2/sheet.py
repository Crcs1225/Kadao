from PIL import Image,ImageDraw
import glob,os,sys
fs=sorted(glob.glob("photos/*.jpg"))+sorted(glob.glob("screens/*.png")); s=Image.new("RGB",(7*250,2*620),"white"); d=ImageDraw.Draw(s)
for k,f in enumerate(fs):
  i=Image.open(f).convert("RGB"); z=i.size
  if i.height>3*i.width: i=i.crop((0,0,i.width,int(2.4*i.width)))
  i.thumbnail((244,595)); s.paste(i,(k%7*250,k//7*620+18)); d.text((k%7*250,k//7*620+3),f"{os.path.basename(f)}{z}",fill="black")
s.save(sys.argv[1])
