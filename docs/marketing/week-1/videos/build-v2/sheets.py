import glob,sys
from PIL import Image
for k in glob.glob("dec-*/snaps"):
  f=sorted(glob.glob(k+"/frame*.png")); s=Image.new("RGB",(7*290,2*512))
  for i,x in enumerate(f): s.paste(Image.open(x).convert("RGB").resize((286,508)),(i%7*290,i//7*512))
  s.save(sys.argv[1]+"/"+k[:6]+".jpg",quality=88)
