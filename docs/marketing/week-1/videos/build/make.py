import json,subprocess,wave,os
from PIL import Image,ImageDraw,ImageFont,ImageFilter
S=json.load(open("scenes.json",encoding="utf-8"))
W,H=1080,1920; NAVY=(17,24,39); BLUE=(58,134,255); LILAC=(189,178,255); PINK=(255,214,224)
F=lambda n,s:ImageFont.truetype(n,s)
FB="PlusJakartaSans_800ExtraBold.ttf"; FM="PlusJakartaSans_700Bold.ttf"
art=Image.open("../../art.png").convert("RGB"); P=art.width//3
logo=Image.open("logo.png").convert("RGBA")
def cover(im,w,h):
  r=max(w/im.width,h/im.height); im=im.resize((round(im.width*r),round(im.height*r)),Image.LANCZOS)
  x=(im.width-w)//2;y=(im.height-h)//2;return im.crop((x,y,x+w,y+h))
def base(s):
  if "photo" in s: return cover(Image.open(s["photo"]).convert("RGB"),2*W,2*H)
  a=art.crop((s["art"]%3*P,s["art"]//3*P,s["art"]%3*P+P,s["art"]//3*P+P))
  bg=cover(a,2*W,2*H).filter(ImageFilter.GaussianBlur(40)); bg=Image.blend(bg,Image.new("RGB",bg.size,NAVY),0.35)
  fg=a.resize((1900,1900),Image.LANCZOS); bg.paste(fg,((2*W-1900)//2,560)); return bg
def wav_len(f):
  with wave.open(f) as w: return w.getnframes()/w.getframerate()
def text_block(d,txt,y,size,fill,font=FB,stroke=0):
  f=F(font,size)
  for line in txt.split("\n"):
    w=d.textlength(line,font=f); d.text(((W-w)/2,y),line,font=f,fill=fill,stroke_width=stroke,stroke_fill=(0,0,0,160)); y+=int(size*1.18)
  return y
def overlay(s,end):
  o=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(o)
  if end:
    for y in range(H): d.line([(0,y),(W,y)],fill=tuple(int(BLUE[i]+(NAVY[i]-BLUE[i])*y/H) for i in range(3))+(255,))
    L=logo.resize((260,260),Image.LANCZOS); o.alpha_composite(L,((W-260)//2,430))
    text_block(d,"Kadao",720,96,(255,255,255))
    y=text_block(d,s["text"],950,84,(255,255,255))
    f=F(FM,58); u=s["url"]; tw=d.textlength(u,font=f)
    d.rounded_rectangle([(W-tw)/2-50,y+60,(W+tw)/2+50,y+60+120],60,fill=PINK)
    d.text(((W-tw)/2,y+88),u,font=f,fill=NAVY)
    return o
  g=Image.new("L",(1,H)); [g.putpixel((0,y),int(max(0,(y-H*0.45)/(H*0.55))*220)) for y in range(H)]
  o.paste(Image.new("RGBA",(W,H),(17,24,39,255)),mask=g.resize((W,H)))
  L=logo.resize((84,84),Image.LANCZOS); o.alpha_composite(L,(70,170)); d.text((170,182),"Kadao",font=F(FB,56),fill=(255,255,255),stroke_width=2,stroke_fill=(0,0,0,120))
  n=s["text"].count("\n")+1; text_block(d,s["text"],1330-(n-1)*50,92,(255,255,255),stroke=3)
  d.rounded_rectangle([W/2-60,1270-(n-1)*50,W/2+60,1282-(n-1)*50],6,fill=LILAC)
  return o
os.makedirs("../",exist_ok=True)
for vid,v in S.items():
  segs=[];t=0;cuts=[]
  for i,s in enumerate(v["scenes"]):
    end=s.get("end",False); vl=wav_len(f"vo-{vid}-{i}.wav"); dur=round(max(vl+0.5,3.2 if end else 1.6),2)
    if not end: base(s).save(f"b{i}.jpg",quality=92)
    overlay(s,end).save(f"o{i}.png")
    fr=int(dur*30)
    if end:
      vf=f"[0:v]loop=-1:1,trim=duration={dur},fps=30,format=yuv420p,fade=in:d=0.2[v]"
      inp=["-loop","1","-i",f"o{i}.png"]
    else:
      z=f"1+0.12*on/{fr}" if i%2==0 else f"1.12-0.12*on/{fr}"
      vf=f"[0:v]zoompan=z='{z}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={fr}:s={W}x{H}:fps=30[z];[z][1:v]overlay,format=yuv420p,fade=in:d=0.15[v]"
      inp=["-loop","1","-i",f"b{i}.jpg","-loop","1","-i",f"o{i}.png"]
    subprocess.run(["ffmpeg","-v","error","-y",*inp,"-filter_complex",vf,"-map","[v]","-frames:v",str(fr),"-c:v","libx264","-crf","18","-preset","fast",f"seg{i}.mp4"],check=True)
    segs.append((f"seg{i}.mp4",dur,vl)); cuts.append(t); t+=dur
  open("list.txt","w").write("".join(f"file '{f}'\n" for f,_,_ in segs))
  subprocess.run(["ffmpeg","-v","error","-y","-f","concat","-i","list.txt","-c","copy","silent.mp4"],check=True)
  T=t; ins=["-i","silent.mp4","-i","music.wav"]; parts=[]; lab=[]; k=2
  for i,(c,(f,d,vl)) in enumerate(zip(cuts,segs)):
    ms=int((c+0.15)*1000); ins+=["-i",f"vo-{vid}-{i}.wav"]
    parts.append(f"[{k}:a]aresample=48000,aformat=channel_layouts=stereo,adelay={ms}|{ms}[v{i}]"); lab.append(f"[v{i}]"); k+=1
  parts.append(f"{''.join(lab)}amix=inputs={len(lab)}:normalize=0,apad=whole_dur={T},asplit=2[vo][key]")
  parts.append(f"[1:a]aresample=48000,volume=0.35,atrim=0:{T},afade=out:st={T-1.2}:d=1.2[mus]")
  parts.append("[mus][key]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=400[duck]")
  sl=[]
  for j,c in enumerate(cuts[1:]):
    ms=int(max(c-0.2,0)*1000); ins+=["-i","whoosh.wav"]; parts.append(f"[{k}:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.4,adelay={ms}|{ms}[s{j}]"); sl.append(f"[s{j}]"); k+=1
  ms=int((cuts[-1]+0.3)*1000); ins+=["-i","ding.wav"]; parts.append(f"[{k}:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.6,adelay={ms}|{ms}[dg]"); sl.append("[dg]")
  parts.append(f"[vo][duck]{''.join(sl)}amix=inputs={2+len(sl)}:normalize=0:duration=first,atrim=0:{T}[mix]")
  subprocess.run(["ffmpeg","-v","error","-y",*ins,"-filter_complex",";".join(parts),"-map","[mix]","-ar","48000","pre.wav"],check=True)
  out=f"../{vid}.mp4"
  subprocess.run(["ffmpeg","-v","error","-y","-i","silent.mp4","-i","pre.wav","-map","0:v","-map","1:a","-af","loudnorm=I=-14:TP=-1:LRA=11","-ar","48000","-c:v","copy","-c:a","aac","-b:a","192k","-movflags","+faststart","-shortest",out],check=True)
  subprocess.run(["ffmpeg","-v","error","-y","-ss","1.0","-i",out,"-frames:v","1",f"../{vid}-thumb.jpg"],check=True)
  print(vid,round(T,1),"s")
