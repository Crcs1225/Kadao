"""Turn still photos into moving 9:16 background clips (water, clouds, falls, smoke, sparks).
usage: python plates.py [name ...]   -> plates/<name>.mp4      python plates.py --still  -> plates/sheet.jpg"""
import cv2, numpy as np, subprocess, sys, os
from concurrent.futures import ProcessPoolExecutor
W, H, FPS = 1080, 1920, 30

# name: photo, seconds, start crop (cx, cy, height as share of the photo), end crop, effects
P = {
 "sunset_hook":  ("sunset", 3.1, (.50, .72, .52), (.50, .60, .74), dict(water=(.700, .80, 1.0), sky=.690, sun=(.45, .665), warm=.35)),
 "sunset_clock": ("sunset", 3.7, (.50, .50, .98), (.50, .56, .80), dict(water=(.700, .80, 1.0), sky=.690, sun=(.45, .665), warm=.45, fast=3)),
 "sunset_two":   ("sunset", 2.6, (.44, .66, .42), (.46, .68, .36), dict(water=(.700, .80, 1.0), sky=.690, sun=(.45, .665), warm=.75)),
 "sunset_dusk":  ("sunset", 7.6, (.50, .60, .72), (.50, .52, .92), dict(water=(.700, .80, 1.0), sky=.690, dusk=1)),
 "patar_day":    ("patar", 3.2, (.62, .50, .96), (.50, .52, .84), dict(shore=1, warm=.12)),
 "patar_gold":   ("patar", 3.6, (.70, .52, .94), (.40, .50, .90), dict(shore=1, warm=.40)),
 "patar_wide":   ("patar", 3.4, (.36, .56, .86), (.58, .52, .94), dict(shore=1, warm=.05)),
 "light_hook":   ("light", 1.2, (.50, .52, .62), (.50, .46, .52), dict()),
 "light_day":    ("lh", 3.9, (.36, .70, .62), (.38, .45, .90), dict(warm=.05)),
 "rock":         ("rock", 2.0, (.62, .55, .80), (.58, .50, .98), dict(rock=1, warm=.12)),
 "falls_day":    ("falls", 3.4, (.46, .52, .98), (.48, .50, .84), dict(falls=1)),
 "falls_hook":   ("falls", 1.2, (.44, .50, .72), (.44, .48, .62), dict(falls=1)),
 "church_day":   ("church", 3.9, (.36, .50, .92), (.62, .50, .92), dict(warm=.10)),
 "silaki":       ("silaki", 1.2, (.40, .56, .70), (.36, .58, .58), dict(caustic=1)),
 "bangus":       ("bangus1", 1.4, (.62, .52, .60), (.56, .50, .84), dict(smoke=1, spark=.8, warm=.15)),
 "bangus2":      ("bangus2", 1.4, (.50, .52, .62), (.50, .54, .86), dict(smoke=1, spark=.8, warm=.10)),
 "pusit":        ("pusit-o", 1.5, (.56, .56, .74), (.52, .54, .94), dict(smoke=.8, spark=.5)),
 "bbq":          ("bbq-o", 1.7, (.42, .44, .70), (.46, .48, .92), dict(smoke=.9, spark=.8, warm=.1)),
 "rice":         ("rice", 1.6, (.50, .50, .80), (.52, .46, .96), dict(smoke=1.1, warm=.12)),
 "inasal":       ("inasal", 2.5, (.60, .34, .66), (.62, .44, .86), dict(smoke=.8, warm=.05)),
 "halo":         ("halo", 2.9, (.66, .52, .50), (.58, .50, .68), dict()),
}


def noise(h, w, scale, rng):
    n = rng.random((max(2, h // scale), max(2, w // scale))).astype(np.float32)
    return cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC)


def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def poly(pts, h, w, blur):
    m = np.zeros((h, w), np.float32)
    cv2.fillPoly(m, [np.int32([[x * w, y * h] for x, y in pts])], 1)
    return cv2.GaussianBlur(m, (0, 0), blur)


class Plate:
    def __init__(self, name):
        f, self.dur, self.a, self.b, self.fx = P[name]
        im = cv2.imread(f"photos/{f}.jpg")
        r = 2400 / im.shape[0]
        if r < 1: im = cv2.resize(im, None, fx=r, fy=r, interpolation=cv2.INTER_AREA)
        self.im = im; self.h, self.w = im.shape[:2]; self.rng = np.random.default_rng(5)
        self.X, self.Y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
        self.qX, self.qY = np.meshgrid(np.arange(W // 4, dtype=np.float32) * 4 + 1.5, np.arange(H // 4, dtype=np.float32) * 4 + 1.5)
        self.cloud = [cv2.GaussianBlur(noise(H // 2, W // 4, s, self.rng), (0, 0), 2) for s in (105, 48, 24)]
        self.sp = self.rng.random((46, 5)); fx = self.fx; h, w = self.h, self.w
        # masks live in photo space so they stay glued to the picture while the camera moves
        self.mask = {}
        if "water" in fx:
            t, _, _ = fx["water"]; yy = np.arange(h, dtype=np.float32)[:, None] / h
            hsv = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
            soft = cv2.GaussianBlur(hsv, (0, 0), h / 150)
            self.mask["water"] = (ss(t, t + .012, yy) * (1 - ss(.80, .86, yy)) * np.ones((1, w), np.float32) * ss(.16, .30, soft)).astype(np.float32)
        if "shore" in fx:
            self.mask["water"] = poly([(0, .295), (.42, .285), (.60, .33), (.52, .42), (.44, .55), (.50, .70), (.50, 1), (0, 1)], h, w, h / 45)
        if "falls" in fx:
            self.mask["falls"] = poly([(.29, .28), (.35, .27), (.50, .52), (.535, .77), (.31, .78)], h, w, h / 110) + poly([(.51, .47), (.60, .49), (.715, .74), (.56, .76)], h, w, h / 110)
            self.mask["water"] = poly([(.24, .80), (1, .74), (1, 1), (.05, 1)], h, w, h / 45)
        if "rock" in fx: self.mask["water"] = poly([(0, .43), (.60, .43), (.52, .56), (.78, .66), (.60, .74), (0, .84)], h, w, h / 40)
        if "caustic" in fx: self.mask["water"] = np.ones((h, w), np.float32)

    def frame(self, t):
        # slow-changing fields (displacement, glow, smoke) are computed at 1/4 size, then enlarged
        u = t / self.dur; e = 1 - (1 - u) ** 2.2; fx = self.fx; Q = 4; qw, qh = W // Q, H // Q
        up = lambda m: cv2.resize(m.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
        cx, cy, ch = [p + (q - p) * e for p, q in zip(self.a, self.b)]
        hh = min(ch * self.h, self.h, self.w * H / W); s = hh / H; ww = W * s
        ox = float(np.clip(cx * self.w - ww / 2 + 3 * s * np.sin(t * 1.7), 0, max(0, self.w - ww)))
        oy = float(np.clip(cy * self.h - hh / 2 + 3 * s * np.sin(t * 1.3 + 1), 0, max(0, self.h - hh)))
        X, Y = self.qX, self.qY; h = self.h; mx, my = X * s + ox, Y * s + oy; ny = my / h
        A = np.float32([[1 / (s * Q), 0, -ox / (s * Q)], [0, 1 / (s * Q), -oy / (s * Q)]])
        M = {k: cv2.warpAffine(m, A, (qw, qh), borderMode=cv2.BORDER_REPLICATE) for k, m in self.mask.items()}
        dx = np.zeros((qh, qw), np.float32); dy = dx.copy(); rim = dx; bx, by = mx, my
        if "water" in M:
            top = fx["water"][0] if "water" in fx else (.29 if "shore" in fx else (.74 if "falls" in fx else (.42 if "rock" in fx else -.6)))
            d = np.clip(ny - top, 0.004, 1); k = 5.5 / (d + .03); ph = k * 14 * d
            w1 = np.sin(ph * 6 + mx / h * 22 - t * 3.2) + .6 * np.sin(ph * 9 - mx / h * 37 + t * 4.1)
            amp = h * (.0012 + .006 * np.minimum(d, .5)); dx = dx + M["water"] * amp * w1; dy = dy + M["water"] * amp * .55 * np.sin(ph * 7 + mx / h * 15 + t * 2.7); rim = M["water"] * w1
        if "sky" in fx:
            d = np.clip(fx["sky"] - ny, 0, 1); sp = .010 * fx.get("fast", 1); m = ss(0, .10, d)
            dx = dx + m * (mx / self.w - .5) * -h * sp * t * d * 4; dy = dy + m * h * sp * t * d * 1.6
        FX, FY = self.X * s + ox, self.Y * s + oy
        if np.any(dx) or np.any(dy): FX = FX + up(dx); FY = FY + up(dy)
        rm = lambda y: cv2.remap(self.im, FX.astype(np.float32), y.astype(np.float32), cv2.INTER_LINEAR if s > .9 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT).astype(np.float32) / 255
        if "falls" in M:     # two overlapping phases of the same downward slide
            fm = up(M["falls"]); o = 0
            for q in (0, .5): f = (t * 1.5 + q) % 1; o = o + (1 - abs(2 * f - 1)) * rm(FY - fm * h * .05 * (f - .5))
        else: o = rm(FY)
        if s < .8: o = cv2.addWeighted(o, 1.45, cv2.GaussianBlur(o, (0, 0), 2.2), -.45, 0)
        # colour: contrast curve, saturation, warmth, vignette (gain and light are small maps)
        o = np.clip(o, 0, 1); o = o + .20 * (o * o * (3 - 2 * o) - o); g = cv2.cvtColor(o, cv2.COLOR_BGR2GRAY)[..., None]; o = g + (o - g) * 1.16
        wm = fx.get("warm", 0); gain = np.ones((qh, qw, 3), np.float32) * np.float32([1 - .42 * wm, 1 - .10 * wm, 1 + .20 * wm]); add = np.zeros((qh, qw, 3), np.float32)
        if "sun" in fx:
            r = np.hypot(X - (fx["sun"][0] * self.w - ox) / s, (Y - (fx["sun"][1] * h - oy) / s) * 1.25) / W
            add += (np.exp(-r * 3.1) * .42 * (1 + .06 * np.sin(t * 2.3)))[..., None] * np.float32([.22, .55, 1]) * (.4 + wm)
        if "dusk" in fx:
            q = .35 + .65 * float(ss(0, .6, u)); k = (Y / H)[..., None]
            gain *= (1 - q) + q * np.float32([1.05, .52, .66]) * (.62 + .30 * k); add = add * gain + q * .05 * np.float32([1, .3, .5])
        if "smoke" in fx:
            y0 = int(t * 52); idx = np.arange(qh); n = sum(c[(idx + int(y0 * v)) % len(c)] * a for c, v, a in zip(self.cloud, (.6, 1, 1.5), (.5, .3, .2)))
            sm = np.clip((n - .50) * 2.6, 0, 1) * (.55 + .3 * np.cos((X / W - .5) * 4)) * fx["smoke"] * .42; sm = sm[..., None].astype(np.float32); gain *= 1 - sm; add = add * (1 - sm) + sm * np.float32([.93, .95, .98])
        if "spark" in fx:
            L = np.zeros((H // 2, W // 2, 3), np.float32)
            for a, bb, c, d2, z in self.sp[:int(46 * fx["spark"])]:
                life = (t * (.35 + .5 * c) + bb) % 1; x = a * W + 70 * np.sin(6 * life + 9 * d2); y = H * (1.05 - 1.1 * life)
                if life < .85: cv2.circle(L, (int(x / 2), int(y / 2)), int(1 + 2.4 * z), (.12, .5, 1.), -1, cv2.LINE_AA)
            o = o + cv2.resize(cv2.GaussianBlur(L, (0, 0), 5) * 2 + L * .9, (W, H))
        if "water" in M: o = o + (up(np.clip(rim, 0, 2) ** 2) * g[..., 0] ** 2 * .16)[..., None]
        v = (1 - .34 * np.clip(np.hypot((X - W / 2) / W, (Y - H / 2) / H) * 1.5 - .35, 0, 1))[..., None].astype(np.float32)
        o = o * up(gain * v) + up(add * v)
        return (np.clip(o, 0, 1) * 255).astype(np.uint8)


def render(name):
    if os.path.exists(f"plates/{name}.mp4") and "--force" not in sys.argv: return name, "kept"
    cv2.setNumThreads(1); p = Plate(name); n = int(p.dur * FPS)
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-threads", "1",
                           "-c:v", "libx264", "-crf", "15", "-preset", "veryfast", "-g", "15", "-pix_fmt", "yuv420p", f"plates/{name}.part.mp4"], stdin=subprocess.PIPE)
    for i in range(n): ff.stdin.write(p.frame(i / FPS).tobytes())
    ff.stdin.close(); ok = ff.wait() == 0; os.replace(f"plates/{name}.part.mp4", f"plates/{name}.mp4") if ok else None; return name, n, ok


def still(name):
    cv2.setNumThreads(1); p = Plate(name)
    a, b = [cv2.resize(p.frame(p.dur * q), (180, 320), interpolation=cv2.INTER_AREA) for q in (.05, .95)]
    o = np.hstack([a, b]); cv2.putText(o, name, (6, 20), 0, .5, (0, 255, 255), 1); return o


if __name__ == "__main__":
    os.makedirs("plates", exist_ok=True); st = "--still" in sys.argv; names = [a for a in sys.argv[1:] if a[0] != "-"] or list(P)
    with ProcessPoolExecutor(3) as ex:
        if st:
            r = list(ex.map(still, names)); r += [np.zeros_like(r[0])] * (-len(r) % 6)
            cv2.imwrite("plates/sheet.jpg", np.vstack([np.hstack(r[i:i + 6]) for i in range(0, len(r), 6)]))
        else:
            for x in ex.map(render, names): print(*x, flush=True)
