"""Builds the three Dec 23/25/26 reels: voice timing, HyperFrames page, sound and export.
usage: python film.py page <key>      -> <key>/index.html + vo.wav
       python film.py finish <key>    -> ../<key>.mp4 + thumbnail (after hyperframes render to <key>/silent.mp4)"""
import json, html, os, re, subprocess, sys, wave, shutil
import numpy as np
HOOKB = os.path.abspath("../../../hook-videos/build")
OLDB = os.path.abspath("../build")
S = json.load(open("scripts.json", encoding="utf-8"))
SR = 24000
# voiced start/end of each script line in the raw take (from silencedetect)
SEG = {
 "dec-23-patar-sunset": [(0, 2.20), (3.05, 5.83), (6.43, 8.89), (9.35, 12.17), (12.86, 14.74), (15.63, 16.69), (17.29, 20.13)],
 "dec-25-weekend-guide": [(0, 3.37), (3.89, 6.93), (7.55, 11.20), (11.94, 14.42), (15.11, 18.19), (18.85, 20.69), (21.44, 25.19)],
 "dec-26-bolinao-food": [(.25, 2.12), (2.90, 4.38), (5.04, 5.68), (6.28, 7.38), (7.82, 10.78), (11.49, 13.57), (14.22, 16.89), (17.40, 21.18)],
}
# silence after each line in the edit (s); the last one is how long the end card holds
GAP = {
 "dec-23-patar-sunset": [.28, .32, .30, .34, .30, 1.0, 1.7],
 "dec-25-weekend-guide": [.30, .32, .34, .34, .34, 1.1, 1.7],
 "dec-26-bolinao-food": [.32, .20, .34, .30, .30, .34, .30, 1.8],
}


def voice(key):
    """Re-space the take; returns lines as (start, end, [(word, t)])."""
    w = wave.open(key + ".wav"); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32)
    hop = 240; env = np.array([np.sqrt((a[i:i+hop]**2).mean()) for i in range(0, len(a) - hop, hop)]); loud = env > 32768 * 10 ** (-38 / 20)
    out = [np.zeros(int(.12 * SR))]; t = .12; L = []
    for (s, e), g, line in zip(SEG[key], GAP[key], S[key]["lines"]):
        x = a[int(max(0, s - .03) * SR):int((e + .05) * SR)].copy(); f = int(.012 * SR); x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
        fr = np.arange(int(s * 100), min(int(e * 100), len(loud))); fr = fr[loud[fr]]   # voiced frames only
        words = line.split(); n = np.cumsum([0] + [len(re.sub(r"\W", "", q)) + 1.2 for q in words])
        ws = [(q, t + fr[min(len(fr) - 1, int(k / n[-1] * len(fr)))] / 100 - s) for q, k in zip(words, n)]
        L.append((t, t + e - s, ws)); d = len(x) / SR; out += [x, np.zeros(int(g * SR))]; t += d + int(g * SR) / SR
    y = np.concatenate(out).clip(-32768, 32767).astype(np.int16)
    with wave.open(key + "/vo.wav", "wb") as o: o.setnchannels(1); o.setsampwidth(2); o.setframerate(SR); o.writeframes(y.tobytes())
    return L, round(len(y) / SR, 2)


class Film:
    def __init__(self, key):
        self.key = key; os.makedirs(key + "/assets", exist_ok=True); self.L, self.T = voice(key); self.S = []; self.J = []; self.z = 1; self.n = 0; self.sfx = []; self.cuts = []

    def a(self, src):
        d = f"{self.key}/assets/{os.path.basename(src)}"
        if not os.path.exists(d) or os.path.getmtime(src) > os.path.getmtime(d): shutil.copy(src, d)
        return "assets/" + os.path.basename(src)

    def id(self): self.n += 1; return f"e{self.n}"

    def w(self, line, k): return self.L[line][2][k][1]

    def shot(self, plate, t0, t1, trans="whip", blur=False):
        """Full-screen moving background from t0 to t1, with an entrance."""
        i = self.id(); self.z += 1; tail = .3; du = min(t1 - t0 + tail, self.T - t0)
        self.S.append(f'<div id="{i}" class="full" style="z-index:{self.z}"><video id="{i}v" class="clip full{" blur" if blur else ""}" src="{self.a("plates/"+plate+".mp4")}" muted playsinline data-start="{t0:.3f}" data-duration="{du:.3f}"></video><div id="{i}s" class="clip full shade" data-start="{t0:.3f}" data-duration="{du:.3f}"></div></div>')
        if t0 > 0:
            self.cuts.append(t0)
            if trans == "whip": self.J += [f'tl.fromTo("#{i}",{{x:1080,skewX:-10}},{{x:0,skewX:0,duration:.28,ease:"power4.out"}},{t0:.3f});']; self.sfx.append(("whoosh", t0 - .1, .32))
            elif trans == "punch": self.J += [f'tl.fromTo("#{i}",{{scale:1.45}},{{scale:1,duration:.3,ease:"power4.out"}},{t0:.3f});']; self.flash(t0); self.sfx.append(("hit", t0, .55))
            elif trans == "up": self.J += [f'tl.fromTo("#{i}",{{y:1920}},{{y:0,duration:.36,ease:"power4.out"}},{t0:.3f});']; self.sfx.append(("whoosh", t0 - .1, .32))
            elif trans == "fade": self.J += [f'tl.fromTo("#{i}",{{opacity:0}},{{opacity:1,duration:.4}},{t0:.3f});']
        return i

    def flash(self, t):
        i = self.id(); self.S.append(f'<div id="{i}" class="clip full" data-start="{t:.3f}" data-duration=".22" style="z-index:80;background:#FFF4E6"></div>')
        self.J.append(f'tl.fromTo("#{i}",{{opacity:.75}},{{opacity:0,duration:.2,ease:"power2.out"}},{t:.3f});')

    def el(self, inner, t0, t1, css="", cls="", anim="pop", z=None):
        i = self.id(); self.S.append(f'<div id="{i}" class="clip {cls}" data-start="{t0:.3f}" data-duration="{t1-t0:.3f}" style="z-index:{z or 60};{css}">{inner}</div>')
        fr = {"pop": '{scale:.5,opacity:0}', "up": '{y:90,opacity:0}', "left": '{x:-260,opacity:0}', "drop": '{y:-160,opacity:0}', "right": '{x:500,opacity:0,rotation:5}'}.get(anim)
        if fr:
            to = {"pop": 'scale:1,opacity:1,duration:.32,ease:"back.out(2.2)"', "up": 'y:0,opacity:1,duration:.4,ease:"power3.out"', "left": 'x:0,opacity:1,duration:.36,ease:"power3.out"', "drop": 'y:0,opacity:1,duration:.4,ease:"back.out(1.6)"', "right": 'x:0,rotation:0,opacity:1,duration:.4,ease:"back.out(1.3)"'}[anim]
            self.J.append(f'tl.fromTo("#{i}",{fr},{{{to}}},{t0:.3f});')
        return i

    def say(self, rows, line, t1, top, size=112, align="left", start=0, hot=()):
        """Kinetic caption: rows of words that pop in when they are spoken. hot = accent words."""
        i = self.id(); k = start; H = ""; t0 = self.w(line, start)
        for r, row in enumerate(rows):
            H += f'<div class="row">'
            fs = size[r] if isinstance(size, (list, tuple)) else size
            for q in row.split():
                t = max(t0, self.w(line, min(k, len(self.L[line][2]) - 1)) - .04); j = self.id(); c = ' class="wd hot"' if q in hot else ' class="wd"'
                H += f'<span id="{j}"{c} style="font-size:{fs}px">{html.escape(q)}</span> '
                self.J.append(f'tl.fromTo("#{j}",{{opacity:0,y:50,scale:.7}},{{opacity:1,y:0,scale:1,duration:.2,ease:"back.out(2)"}},{t:.3f});'); k += 1
            H += "</div>"
        self.S.append(f'<div id="{i}" class="clip say" data-start="{t0-.04:.3f}" data-duration="{t1-t0+.04:.3f}" style="z-index:60;top:{top}px;text-align:{align}">{H}</div>')
        self.J.append(f'tl.fromTo("#{i}",{{scale:1}},{{scale:1.035,duration:{t1-t0:.2f},ease:"none"}},{t0:.3f});')

    def phone(self, img, t0, t1, y0, y1, scroll_at, scroll_d, top=430, tap=None):
        i = self.el(f'<div class="scr"><img id="pi{self.n+1}" src="{self.a("screens/"+img+".png")}"/></div>' + (f'<div id="tap{self.n+1}" class="tap" style="left:{tap[0]}px;top:{tap[1]}px"></div>' if tap else ""), t0, t1, f"top:{top}px", "phone", None)
        k = i[1:]
        self.J += [f'tl.fromTo("#{i}",{{y:1500,rotation:-9}},{{y:0,rotation:-2,duration:.55,ease:"back.out(1.2)"}},{t0:.3f});', f'tl.to("#{i}",{{rotation:1.5,duration:{t1-t0-.55:.2f},ease:"none"}},{t0+.55:.3f});',
                   f'tl.fromTo("#pi{k}",{{y:{-y0}}},{{y:{-y1},duration:{scroll_d},ease:"power2.inOut"}},{t0+scroll_at:.3f});']
        self.sfx.append(("whoosh", t0, .3))
        if tap: self.J += [f'tl.fromTo("#tap{k}",{{scale:0,opacity:.9}},{{scale:1.6,opacity:0,duration:.6,ease:"power2.out"}},{t0+tap[2]:.3f});']; self.sfx.append(("pop", t0 + tap[2], .7))
        return i

    def chip(self, text, t0, t1, top, css="", anim="left"): self.sfx.append(("pop", t0, .4)); return self.el(html.escape(text), t0, t1, f"top:{top}px;{css}", "chip", anim)

    def brand(self, t1):
        self.el(f'<img src="{self.a(OLDB+"/logo.png")}"/><b>Kadao</b>', 0, t1, "", "brand", None, 70)

    def end(self, t0, big, url):
        i = self.id(); t1 = self.T
        self.S.append(f'<div id="{i}" class="clip full endc" data-start="{t0:.3f}" data-duration="{t1-t0:.3f}" style="z-index:75"><img id="{i}l" src="{self.a(OLDB+"/logo.png")}"/><div id="{i}k" class="ek">Kadao</div><div id="{i}b" class="eb">{big}</div><div id="{i}u" class="eu">{url}</div></div>')
        self.J += [f'tl.fromTo("#{i}",{{clipPath:"circle(0% at 50% 40%)"}},{{clipPath:"circle(120% at 50% 40%)",duration:.5,ease:"power2.inOut"}},{t0:.3f});',
                   f'tl.fromTo("#{i}l",{{scale:0,rotation:-25}},{{scale:1,rotation:0,duration:.5,ease:"back.out(1.8)"}},{t0+.2:.3f});',
                   f'tl.fromTo("#{i}k",{{y:50,opacity:0}},{{y:0,opacity:1,duration:.35}},{t0+.35:.3f});', f'tl.fromTo("#{i}b",{{y:50,opacity:0}},{{y:0,opacity:1,duration:.35}},{t0+.5:.3f});',
                   f'tl.fromTo("#{i}u",{{scale:.4,opacity:0}},{{scale:1,opacity:1,duration:.4,ease:"back.out(2)"}},{t0+.7:.3f});', f'tl.to("#{i}u",{{scale:1.06,duration:.4,yoyo:true,repeat:{max(1,int((t1-t0-1.2)/.4))},ease:"sine.inOut"}},{t0+1.15:.3f});']
        self.sfx += [("whoosh", t0, .35), ("ding", t0 + .7, .5)]

    def write(self, mood, amb):
        for f in ("PlusJakartaSans_800ExtraBold.ttf", "PlusJakartaSans_700Bold.ttf"): self.a(OLDB + "/" + f)
        nl = "\n"
        open(self.key + "/index.html", "w", encoding="utf-8").write(f'''<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:J;font-weight:800;src:url(assets/PlusJakartaSans_800ExtraBold.ttf)}} @font-face{{font-family:J;font-weight:700;src:url(assets/PlusJakartaSans_700Bold.ttf)}}
*{{margin:0;padding:0;box-sizing:border-box}} body{{width:1080px;height:1920px;overflow:hidden;background:#111827;font-family:J;font-weight:800;color:#fff}}
#root{{position:relative;width:1080px;height:1920px;overflow:hidden}} .full{{position:absolute;inset:0;width:1080px;height:1920px;object-fit:cover}} .blur{{filter:blur(18px) brightness(.72);transform:scale(1.08)}}
.shade{{background:linear-gradient(rgba(17,24,39,.42),rgba(17,24,39,0) 24%,rgba(17,24,39,0) 48%,rgba(17,24,39,.62) 84%)}}
.say{{position:absolute;left:70px;width:900px;letter-spacing:-.03em;line-height:1.04;transform-origin:0 50%}} .row{{display:block;white-space:nowrap}}
.wd{{display:inline-block;margin-right:.17em;text-shadow:0 4px 10px rgba(0,0,0,.5),0 10px 44px rgba(0,0,0,.6)}} .hot{{color:#FFD84D}}
.brand{{position:absolute;left:70px;top:210px;display:flex;align-items:center;gap:18px;font-size:44px;text-shadow:0 2px 14px rgba(0,0,0,.55)}} .brand img{{width:72px;height:72px;border-radius:18px}}
.chip{{position:absolute;left:70px;padding:18px 34px;border-radius:60px;background:#FFD6E0;color:#111827;font-size:46px;white-space:nowrap;box-shadow:0 12px 36px rgba(0,0,0,.28)}}
.phone{{position:absolute;left:215px;width:650px;height:1240px;border-radius:84px;background:#0f0f14;padding:20px;box-shadow:0 60px 120px rgba(0,0,0,.55)}} .scr{{width:100%;height:100%;border-radius:66px;overflow:hidden;background:#fff}} .scr img{{width:100%;display:block}}
.tap{{position:absolute;width:150px;height:150px;margin:-75px;border-radius:50%;background:#FFD84D;opacity:0}}
.endc{{background:linear-gradient(160deg,#3A86FF,#1D4FB8 55%,#111827);text-align:center}} .endc img{{position:absolute;left:400px;top:520px;width:280px;border-radius:64px;box-shadow:0 30px 70px rgba(0,0,0,.35)}}
.ek{{position:absolute;top:840px;width:100%;font-size:112px;letter-spacing:-.03em}} .eb{{position:absolute;top:1010px;width:100%;font-size:62px;line-height:1.2}} .eu{{position:absolute;top:1200px;left:50%;margin-left:-420px;width:840px;background:#FFD6E0;color:#111827;font-size:54px;white-space:nowrap;padding:30px 0;border-radius:80px}}
.clock{{position:absolute;left:70px;font-size:210px;letter-spacing:-.05em;line-height:1;font-variant-numeric:tabular-nums;text-shadow:0 10px 50px rgba(0,0,0,.5)}} .clock small{{font-size:80px;letter-spacing:0;margin-left:16px}}
.tog{{position:absolute;left:70px;width:860px;height:190px;border-radius:48px;background:rgba(255,255,255,.94);color:#111827;font-size:72px;line-height:190px;padding-left:50px;box-shadow:0 24px 60px rgba(0,0,0,.35)}} .sw{{position:absolute;right:46px;top:45px;width:180px;height:100px;border-radius:60px;background:#3A86FF}} .kn{{position:absolute;left:88px;top:8px;width:84px;height:84px;border-radius:50%;background:#fff;box-shadow:0 4px 12px rgba(0,0,0,.3)}}
.msg{{position:absolute;left:330px;width:620px;border-radius:52px 52px 14px 52px;background:#3A86FF;padding:18px;box-shadow:0 30px 70px rgba(0,0,0,.45)}} .msg img{{width:584px;height:620px;object-fit:cover;object-position:50% 78%;border-radius:38px;display:block}} .msg p{{font-size:58px;padding:20px 20px 10px}}
.route{{position:absolute;left:70px;top:1440px;width:860px;height:120px}} .rl{{position:absolute;left:20px;top:26px;width:820px;height:10px;border-radius:5px;background:rgba(255,255,255,.4)}} .rf{{position:absolute;left:20px;top:26px;width:820px;height:10px;border-radius:5px;background:#FFD84D;transform-origin:0 50%}}
.dot{{position:absolute;top:8px;width:46px;height:46px;margin-left:-3px;border-radius:50%;background:#fff;border:10px solid #3A86FF}} .dt{{position:absolute;top:66px;width:240px;margin-left:-100px;text-align:center;font-size:34px;text-shadow:0 2px 12px rgba(0,0,0,.8)}}
.note{{position:absolute;left:70px;top:1500px;font-weight:700;font-size:30px;opacity:.9;text-shadow:0 2px 8px rgba(0,0,0,.8)}}
.star{{position:absolute;border-radius:50%;background:#fff}}
</style></head><body><div id="root" data-composition-id="main" data-start="0" data-duration="{self.T}" data-width="1080" data-height="1920">
{nl.join(self.S)}
</div><script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script><script>const tl=gsap.timeline({{paused:true}});
{nl.join(self.J)}
window.__timelines=window.__timelines||{{}};window.__timelines["main"]=tl;</script></body></html>''')
        json.dump(dict(T=self.T, mood=mood, amb=amb, sfx=self.sfx), open(self.key + "/film.json", "w"))
        print(self.key, self.T, "s", [round(c, 2) for c in self.cuts])


TRI = '<svg id="tri" viewBox="0 0 190 120" style="position:absolute;left:-48px;top:-84px;width:170px"><path d="M12,30 Q50,6 104,14 L112,30Z" fill="#FFD84D"/><rect x="16" y="28" width="84" height="56" rx="14" fill="#3A86FF" stroke="#fff" stroke-width="5"/><rect x="30" y="38" width="42" height="24" rx="6" fill="#DCEBFF"/><path d="M104,72 L150,66 L160,40 L172,38" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round"/><rect x="108" y="52" width="40" height="16" rx="8" fill="#111827"/><circle cx="128" cy="22" r="13" fill="#B9784A"/><path d="M114,20 a14,14 0 0 1 28,0z" fill="#FFD6E0"/><rect x="117" y="34" width="22" height="26" rx="9" fill="#BDB2FF"/><g fill="#111827" stroke="#fff" stroke-width="5"><circle cx="44" cy="92" r="17"/><circle cx="114" cy="92" r="17"/><circle cx="164" cy="92" r="17"/></g></svg>'


def sunset():
    f = Film("dec-23-patar-sunset"); L = f.L; c = [0] + [L[i][0] - .1 for i in range(1, 7)]; end = c[6]
    f.shot("sunset_hook", 0, c[1]); f.brand(end)
    f.say(["Huwag kang", "ma-late", "sa sunset", "ng Patar!"], 0, c[1], 1010, [104, 190, 130, 130], hot=("ma-late",))
    f.shot("sunset_clock", c[1], c[2], "fade")          # the clock runs to sunset while the clouds move
    i = f.id(); t0 = c[1] + .05; hit = f.w(1, 3); vals = [(16, 0), (16, 20), (16, 40), (17, 0), (17, 10), (17, 20), (17, 30)]
    for k, (h, m) in enumerate(vals):
        a = t0 + (hit - t0) * (k / (len(vals) - 1)) ** 1.0; b = c[2] if k == len(vals) - 1 else t0 + (hit - t0) * ((k + 1) / (len(vals) - 1))
        last = k == len(vals) - 1; f.el(f'{h-12}:{m:02d}<small>PM</small>', a, b, "top:400px;" + ("color:#FFD84D" if last else ""), "clock", "pop" if last else None)
        if not last: f.sfx.append(("tick", a, .5))
    f.sfx.append(("ding", hit, .35)); f.chip("Sunset sa Patar, mga", t0, c[2], 310)
    f.say(["Ngayong Disyembre,", "mga five-thirty", "lumulubog", "ang araw."], 1, c[2], 1090, [84, 100, 130, 130], hot=("five-thirty",))
    f.shot("patar_day", c[2], c[3], "whip"); f.chip("4:30 PM", f.w(2, 1), c[3], 330)
    f.say(["Kaya four-thirty", "pa lang,", "nasa buhangin", "ka na."], 2, c[3], 1060, [100, 100, 128, 128], hot=("buhangin",))
    f.shot("clip_feet", c[3], c[4], "up")
    for k, (txt, wd, top) in enumerate((("Tsinelas", 0, 760), ("Phone", 2, 990))):
        t = f.w(3, wd); i = f.el(f'{txt}<div id="sw{k}" class="sw"><div id="kn{k}" class="kn"></div></div>', t - .05, c[4], f"top:{top}px", "tog", "up"); o = f.w(3, wd + 1)
        f.J += [f'tl.to("#kn{k}",{{x:-80,duration:.18,ease:"power2.out"}},{o:.3f});', f'tl.to("#sw{k}",{{backgroundColor:"#B8BEC9",duration:.18}},{o:.3f});']; f.sfx.append(("pop", o, .8))
    f.el('Tsinelas, <span class="hot">off.</span>', f.w(3, 0), f.w(3, 2) - .02, "top:1240px;font-size:112px", "say", "up"); f.el('Phone, <span class="hot">mamaya na.</span>', f.w(3, 2), c[4], "top:1240px;font-size:88px;white-space:nowrap", "say", "up")
    f.shot("clip_couple", c[4], c[5], "fade")
    f.say(["’Yung katabi mo...", "ikaw na", "ang bahala."], 4, c[5], 1190, [92, 124, 124], hot=("ikaw", "na"))
    f.shot("sunset_dusk", c[5], end + .4, "fade")
    import random; r = random.Random(4)
    f.el("".join(f'<i class="star" style="left:{r.randint(20,1060)}px;top:{r.randint(60,820)}px;width:{(q:=r.choice((3,4,6)))}px;height:{q}px;opacity:{r.uniform(.4,1):.2f}"></i>' for _ in range(46)), c[5] + .5, end + .4, "width:1080px;height:900px;position:absolute;left:0;top:0", "", "pop", 40)
    f.say(["Kanino mo ’to", "ise-send?"], 5, end + .3, 360, [104, 150], hot=("ise-send?",))
    f.el(f'<img src="{f.a("photos/sunset.jpg")}"/><p>Tara, Patar?</p>', L[5][0] + .45, end + .4, "top:680px", "msg", "right"); f.sfx.append(("pop", L[5][0] + .5, .8))
    f.end(end, "Planuhin ang<br/>Bolinao trip mo", "kadao.app"); f.write([["romance", 0]], "waves")


def guide():
    f = Film("dec-25-weekend-guide"); L = f.L; c = [0] + [L[i][0] - .1 for i in range(1, 7)]; end = f.w(6, 5) - .05
    h2 = f.w(0, 6); f.brand(end)          # "Kasya"
    st = h2 / 3; f.shot("silaki", 0, st); f.shot("light_hook", st, 2 * st, "punch"); f.shot("falls_hook", 2 * st, h2, "punch"); f.shot("rock", h2, c[1], "punch")
    f.say(["Dalawang", "araw lang ang", "pahinga mo?"], 0, h2 - .02, 1030, [160, 116, 128], hot=("Dalawang",)); f.say(["Kasya ang", "Bolinao!"], 0, c[1], 1060, [130, 200], start=6, hot=("Bolinao!",))
    stops = ["Lighthouse", "Patar", "Falls", "Simbahan"]
    i = f.el('<div class="rl"></div><div id="rf" class="rf"></div>' + TRI + "".join(f'<div id="d{k}" class="dot" style="left:{20+k*258}px"></div><div class="dt" style="left:{20+k*258}px">{s}</div>' for k, s in enumerate(stops)), c[1] + .15, c[5], "", "route", "up", 62)
    for k, t in enumerate((c[1], c[2], c[3], c[4])): f.J += [f'tl.fromTo("#rf",{{scaleX:{max(0,k-1)/3:.3f}}},{{scaleX:{k/3:.3f},duration:.7,ease:"power2.inOut",immediateRender:false}},{t+.1:.3f});', f'tl.to("#d{k}",{{backgroundColor:"#FFD84D",scale:1.35,duration:.3,ease:"back.out(3)"}},{t+(.5 if k else .3):.3f});']
    for k, t in enumerate((c[2], c[3], c[4]), 1): f.J += [f'tl.to("#tri",{{x:{k*258},duration:.75,ease:"power2.inOut"}},{t+.1:.3f});', f'tl.to("#tri",{{y:-9,duration:.09,yoyo:true,repeat:7}},{t+.1:.3f});']
    f.shot("light_day", c[1], c[2], "up"); f.chip("Sabado, umaga", L[1][0], c[2] , 330)
    f.say(["Cape Bolinao", "Lighthouse"], 1, c[2], 1020, [104, 154], start=3, hot=("Lighthouse",))
    su = f.w(2, 4) - .05
    f.shot("patar_gold", c[2], su); f.chip("Sabado, hapon", L[2][0], c[3], 330); f.say(["Patar", "Beach"], 2, su, 980, [170, 170], start=2, hot=("Patar",))
    f.shot("sunset_two", su, c[3], "fade"); f.say(["Hanggang", "sunset na ’yan."], 2, c[3], 1050, [130, 110], start=4, hot=("sunset",))
    f.shot("falls_day", c[3], c[4], "up"); f.chip("Linggo, umaga", L[3][0], c[4], 330); f.say(["Bolinao", "Falls"], 3, c[4], 960, [170, 190], start=3, hot=("Falls",))
    f.shot("church_day", c[4], c[5]); f.chip("Bago umuwi", L[4][0], c[5], 330); f.say(["Lumang simbahan", "sa bayan"], 4, c[5], 1050, [98, 140], start=4, hot=("simbahan",))
    f.shot("patar_wide", c[5], c[6] + .3, "fade", True)       # guide page scrolls to the real sample budget
    f.phone("read", c[5] + .05, c[6] + .1, 2300, 2300, .1, .1, 520); f.J[-1] = f'tl.fromTo("#{f.J[-1].split(chr(34))[1][1:]}",{{y:-900}},{{y:-{BUD},duration:.9,ease:"power3.inOut"}},{c[5]+.35:.3f});'
    f.say(["May sample budget", "pa para sa dalawa"], 5, c[6], 310, [86, 86], hot=("sample", "budget"))
    f.el("₱4,300 para sa 2<br/><small style='font-size:36px'>sample lang, bago ang pamasahe pa-Bolinao</small>", c[5] + 1.35, c[6] + .1, "top:1370px;left:80px;border-radius:44px;font-size:76px;line-height:1.15;background:#FFD84D;padding:26px 44px", "chip", "pop", 66); f.sfx.append(("ding", c[5] + 1.35, .4))
    f.shot("sunset_two", c[6], end + .4, "fade", True); f.phone("guide", c[6] + .05, end + .4, 0, 60, .6, .6, 560, (325, 860, 1.25))
    f.say(["Libre ang Bolinao", "Weekend Guide"], 6, end, 320, [92, 106], hot=("Libre",))
    f.end(end, "Libreng Bolinao<br/>Weekend Guide", "kadao.app/weekend-guide"); f.write([["chill", 0]], "waves")


def food():
    f = Film("dec-26-bolinao-food"); L = f.L; c = [0] + [L[i][0] - .1 for i in range(1, 8)]; end = f.w(7, 6) - .02
    f.shot("clip_fire", 0, .8); f.shot("clip_coals", .8, c[1], "punch"); f.brand(end); f.say(["Huwag mong", "panoorin ’to", "nang gutom."], 0, c[1], 1040, [124, 124, 142], hot=("gutom.",))
    f.el("Sample dishes", 0, c[6], "", "note", None, 61)
    for k, (p, rows, sz) in enumerate((("bangus", ["Inihaw na", "bangus!"], [130, 210]), ("pusit", ["Pusit!"], [280]), ("bbq", ["Barbecue!"], [186])), 1):
        f.shot(p, c[k], c[k + 1], "punch"); (f.shot("bangus2", c[1] + .82, c[2], "punch") if k == 1 else None); f.say(rows, k, c[k + 1], 1090 if k == 1 else 1180, sz, hot=("bangus!", "Pusit!", "Barbecue!"))
    s2 = f.w(4, 2) - .1; f.shot("rice", c[4], s2, "whip"); f.say(["Mainit", "na kanin,"], 4, s2 + .0, 1080, [180, 170], hot=("Mainit",))
    f.shot("inasal", s2, c[5], "whip"); f.say(["at sawsawang", "may kalamansi."], 4, c[5], 1140, [124, 116], start=3, hot=("kalamansi.",))
    f.shot("halo", c[5], c[6], "up"); f.say(["Tapos,", "halo-halo."], 5, c[6], 1120, [120, 162], hot=("halo-halo.",))
    f.shot("patar_wide", c[6], c[7], "fade"); f.say(["Pag-ahon mo", "sa dagat,"], 6, f.w(6, 4) - .02, 1100, [136, 170], hot=("dagat,",)); f.say(["saan ka", "kakain?"], 6, c[7], 1070, [170, 210], start=4, hot=("kakain?",))
    f.shot("patar_gold", c[7], end + .4, "fade", True); f.phone("restaurants", c[7] + .05, end + .4, 1540, 2230, .5, 1.5, 560)
    f.say(["Hanapin ang mga", "kainan sa Bolinao"], 7, end, 330, [100, 100], hot=("kainan",))
    f.end(end, "Mga kainan<br/>sa Bolinao", "kadao.app/restaurants"); f.write([["comedy", 0]], "sizzle")


BUD = 1480   # scroll position (phone px) of the budget table on the guide page
FILMS = {"dec-23-patar-sunset": sunset, "dec-25-weekend-guide": guide, "dec-26-bolinao-food": food}


def finish(key):
    m = json.load(open(key + "/film.json")); T = m["T"]; sr = 48000; N = int(T * sr); t = np.arange(N) / sr; rng = np.random.default_rng(2)
    subprocess.run([sys.executable, HOOKB + "/music2.py", key + "/music.wav", str(T)] + [f"{p}:{s}" for p, s in m["mood"]], check=True, stdout=subprocess.DEVNULL)

    def load(p):
        r = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-f", "f32le", "-ac", "2", "-ar", str(sr), "-"], capture_output=True, check=True).stdout; return np.frombuffer(r, np.float32).reshape(-1, 2)

    def fit(x): o = np.zeros((N, 2), np.float32); n = min(N, len(x)); o[:n] = x[:n]; return o
    vo = fit(load(key + "/vo.wav")); vo *= .8 / np.abs(vo).max(); mus = fit(load(key + "/music.wav"))
    q = np.arange(int(.35 * sr)) / sr; hit = np.exp(-q * 14) * np.sin(2 * np.pi * (45 + 80 * np.exp(-q * 28)) * q); q2 = q[:int(.04 * sr)]; tick = np.sin(2 * np.pi * 2100 * q2) * np.exp(-q2 * 160)
    bank = {n: load(f"{OLDB}/{n}.wav") for n in ("whoosh", "pop", "ding")}; bank |= {"hit": np.stack([hit] * 2, 1), "tick": np.stack([tick] * 2, 1)}
    fx = np.zeros((N, 2), np.float32)
    for n, s, g in m["sfx"]:
        x = bank[n]; a = max(0, int(s * sr)); k = min(len(x), N - a)
        if k > 0: fx[a:a + k] += x[:k] * g * .7
    from numpy.fft import rfft, irfft, rfftfreq
    F = rfft(rng.normal(size=(N, 2)), axis=0); fr = rfftfreq(N, 1 / sr)[:, None]
    if m["amb"] == "waves": am = irfft(F * (fr > 120) / (1 + (fr / 700) ** 1.6), N, axis=0); am /= np.abs(am).max(); am *= ((.35 + .65 * (.5 + .5 * np.sin(2 * np.pi * t / 4.3 - 1)) ** 2) * .16)[:, None]
    else:
        am = irfft(F * np.exp(-((fr - 5200) / 2600) ** 2), N, axis=0); am /= np.abs(am).max(); cr = np.zeros(N); cr[rng.integers(0, N, int(T * 26))] = rng.uniform(.3, 1, int(T * 26)); cr = np.convolve(cr, np.exp(-np.arange(400) / 60) * rng.normal(size=400), "same")
        am = am * .10 + (cr * .10)[:, None]; stop = json.load(open(key + "/film.json"))["T"] * .62; am *= np.clip((stop - t) / 1.2, .0, 1)[:, None]
    e = np.sqrt(np.convolve(vo.mean(1) ** 2, np.ones(4800) / 4800, "same")); duck = 1 - .62 * np.clip(e / .05, 0, 1); duck = np.convolve(duck, np.ones(7200) / 7200, "same")
    fade = np.clip((T - t) / .6, 0, 1); mix = (vo + (mus * .34 + am) * duck[:, None] + fx) * fade[:, None]; mix *= .9 / max(.9, np.abs(mix).max())
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", str(sr), "-i", "-", key + "/mix.wav"], input=mix.astype(np.float32).tobytes(), check=True)
    out = f"../{key}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", key + "/silent.mp4", "-i", key + "/mix.wav", "-map", "0:v", "-map", "1:a", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", str(T), out], check=True)
    print("done", out)


if __name__ == "__main__": FILMS[sys.argv[2]]() if sys.argv[1] == "page" else finish(sys.argv[2])
