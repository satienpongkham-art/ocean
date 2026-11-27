# Mix: original score + material foley (crayon on paper, wet brush, water, felt) + pond ambience → mix.wav. No narration.
# Usage: LIB=<library> "$LIB/.venv/bin/python" mix.py
import sys, os, json, numpy as np, soundfile as sf
from scipy.ndimage import uniform_filter1d
HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.environ.get('LIB', os.path.expanduser('~/lemo-opuscar'))
sys.path.insert(0, os.path.join(LIB, 'core/audio'))
from sfx import *

E = json.load(open(os.path.join(HERE, 'events.json'))); DUR = E['dur']; EV = E['ev']; N = int(DUR * SR)
tt = np.arange(N) / SR
rng = np.random.default_rng(21)
def nz(d): return rng.standard_normal(int(round(d * SR)))
def T(d): return np.arange(int(round(d * SR))) / SR
def fade(x, a=.01, b=.03):
    n = len(x); ia, ib = min(n, int(a * SR)), min(n, int(b * SR))
    if ia: x[:ia] *= np.linspace(0, 1, ia)
    if ib: x[-ib:] *= np.linspace(1, 0, ib)
    return x
def envelope(d, pts): k = np.array(pts, float); return np.interp(T(d), k[:, 0] * d, k[:, 1])

# ——— crayon on paper: stick-slip friction (band-passed noise × irregular grain) ———
def crayon(d, speed=1.0, v=1.0):
    n = nz(d); rate = int(SR / (70 + 90 * speed))
    grain = uniform_filter1d((rng.random(len(n) // rate + 2) ** 3).repeat(rate)[:len(n)], rate // 3 + 1)
    x = bp(n, 1400 + 600 * speed, 6500, 2) * (0.35 + grain * 1.6) + bp(n, 300, 900, 1) * 0.15
    return fade(x * envelope(d, [(0, 0), (.08, 1), (.85, .9), (1, 0)]) * v * 0.22, .01, .04)
def scribble(d, rate=6.5, v=1.0):
    out = np.zeros(int(d * SR)); t = 0.0
    while t < d - 0.08:
        L = 1 / rate * (0.8 + 0.4 * rng.random()); s = crayon(min(L, d - t), 1.3, v * (0.7 + 0.3 * rng.random()))
        i = int(t * SR); out[i:i + len(s)] += s[:len(out) - i]; t += L
    return out
def write(d, v=1.0):
    out = np.zeros(int(d * SR)); t = 0.0
    while t < d - 0.1:
        L = 0.07 + 0.1 * rng.random(); s = crayon(L, 0.8, v); i = int(t * SR); out[i:i + len(s)] += s[:len(out) - i]; t += L + 0.03 * rng.random()
    return out
def ting(v=1.0, f=2100):   # the plume springing up: a tiny bright ping
    t = T(0.5); return fade((np.sin(2 * np.pi * f * t) + 0.4 * np.sin(2 * np.pi * f * 2.76 * t)) * np.exp(-t / 0.09) * 0.12 * v, .001, .05)
def peep(v=1.0, f0=2600):   # duckling "peep": a short downward chirp, twice
    out = np.zeros(int(0.5 * SR))
    for k, at in enumerate([0.0, 0.22]):
        d = 0.13; t = T(d); f = f0 * (1.12 - 0.25 * t / d) * (1 - 0.06 * k)
        x = np.sin(2 * np.pi * np.cumsum(f) / SR) * envelope(d, [(0, 0), (.15, 1), (.6, .7), (1, 0)])
        i = int(at * SR); out[i:i + len(x)] += x
    return lp(out, 6000) * 0.09 * v
def quack(v=1.0, f0=520):   # a soft, happy mother-duck "quack"
    d = 0.32; t = T(d); f = f0 * (1 - 0.12 * t / d)
    ph = 2 * np.pi * np.cumsum(f) / SR; saw = 2 * ((ph / (2 * np.pi)) % 1) - 1
    x = bp(saw, 700, 1500) + bp(saw, 2000, 3200) * 0.4
    return fade(x * envelope(d, [(0, 0), (.08, 1), (.5, .8), (1, 0)]) * 0.07 * v, .01, .06)
def drip(v=1.0):   # a tear drop / a paw touching water: pitched "plip"
    t = T(0.22); x = np.sin(2 * np.pi * np.cumsum(700 + 1500 * np.exp(-t / 0.025)) / SR) * np.exp(-t / 0.045)
    return fade(x * 0.16 * v + bp(nz(0.22), 2000, 7000) * np.exp(-t / 0.015) * 0.05 * v)
def splish(d=0.5, v=1.0):   # small water movement
    n = nz(d); bub = sum(np.sin(2 * np.pi * (500 + 900 * rng.random()) * T(d)) * np.exp(-((T(d) - rng.random() * d * .7) ** 2) / 0.0006) for _ in range(5))
    return fade((lp(bp(n, 300, 3000), 2500) * envelope(d, [(0, 0), (.1, 1), (1, 0)]) * 0.12 + bub * 0.05) * v)
def paddle(v=1.0):   # an oar stroke: swirl + drip
    d = 0.7; n = nz(d); sw = bp(n, 200, 1600) * np.sin(np.linspace(0, np.pi, len(n))) ** 2 * 0.16
    out = sw; dr = drip(0.5); i = int(0.45 * SR); out[i:i + len(dr)] += dr[:len(out) - i]
    return fade(out * v)
def swish(d=0.4, v=1.0):
    n = nz(d); e = np.sin(np.linspace(0, np.pi, len(n))) ** 2
    return lp(bp(n, 250, 2500), 2200) * e * 0.3 * v
def felt(v=1.0, f=105):   # soft landing on grass
    t = T(0.22); return fade((np.sin(2 * np.pi * f * t) * np.exp(-t / 0.05) * 0.7 + lp(nz(0.22), 600) * np.exp(-t / 0.03) * 0.5) * v * 0.4)
def pat(v=1.0):
    t = T(0.12); return fade(lp(nz(0.12), 500) * np.exp(-t / 0.025) * 0.45 * v + np.sin(2 * np.pi * 140 * t) * np.exp(-t / 0.03) * 0.18 * v)
def tink(v=1.0, f=1250):   # the tin-cup lid / cup touching something: a small metallic "tok"
    t = T(0.35); x = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / tau) for r, a, tau in [(1, 1, .07), (2.4, .5, .04), (4.1, .3, .02)])
    return fade(x * 0.09 * v + bp(nz(0.35), 1500, 6000) * np.exp(-t / 0.006) * 0.05 * v, .001, .05)
def plop(v=1.0):   # the pot lid set on the water
    t = T(0.4); x = np.sin(2 * np.pi * np.cumsum(180 + 260 * np.exp(-t / 0.04)) / SR) * np.exp(-t / 0.08)
    return fade(x * 0.25 * v) + splish(0.4, 0.6 * v)[:len(t)]
def brush(d, v=1.0):
    n = nz(d); wet = lp(n, 1800) * 0.5 + bp(n, 1800, 5000) * 0.18
    grain = uniform_filter1d(np.abs(rng.standard_normal(len(n))), 400) * 0.6 + 0.7
    return fade(wet * grain * envelope(d, [(0, 0), (.06, .9), (.3, 1), (.8, .85), (1, 0)]) * 0.2 * v, .03, .1)
def cricket(d=1.2, v=1.0):
    out = np.zeros(int(d * SR)); t = 0
    while t < d - 0.1:
        for k in range(3):
            tc = T(0.018); c = np.sin(2 * np.pi * 4700 * tc) * np.sin(np.pi * tc / 0.018)
            i = int((t + k * 0.026) * SR); out[i:i + len(c)] += c[:len(out) - i]
        t += 0.32 + 0.1 * rng.random()
    return out * 0.05 * v
def frog(v=1.0):   # one far, low croak
    d = 0.28; t = T(d); f = 150 * (1 + 0.1 * np.sin(2 * np.pi * 30 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR; x = bp(np.sign(np.sin(ph)) * 0.5, 200, 900)
    return fade(x * envelope(d, [(0, 0), (.1, 1), (.8, .6), (1, 0)]) * 0.05 * v)
def bird(v=1.0):   # distant small bird: two quick whistles
    out = np.zeros(int(0.4 * SR))
    for at, f0 in [(0, 3300), (0.16, 3900)]:
        d = 0.1; t = T(d); x = np.sin(2 * np.pi * np.cumsum(f0 + 600 * np.sin(np.pi * t / d)) / SR) * np.sin(np.pi * t / d)
        i = int(at * SR); out[i:i + len(x)] += x
    return out * 0.03 * v

buf = np.zeros((N, 2)); amb = np.zeros((N, 2))
def put(x, at, g=1.0, pan=0.0, b=None): add(buf if b is None else b, np.asarray(x, np.float64), at, g, pan)

for e in EV:
    t, ty, pan = e['t'], e['type'], e.get('pan', 0.0)
    if ty == 'scribble': put(scribble(e['dur']), t, 0.35, pan)
    elif ty == 'write': put(write(e['dur']), t, 0.28, pan)
    elif ty == 'draw': put(scribble(e['dur'], 5.0, 0.6), t, 0.55, pan)
    elif ty == 'ting': put(ting(), t, 1.0, pan)
    elif ty == 'peep': put(peep(), t, 1.0, pan); put(peep(0.8, 2700), t + 0.9, 0.8, pan)
    elif ty == 'drip': put(drip(), t, 0.9, pan)
    elif ty == 'splish': put(drip(0.8), t, 1.0, pan); put(splish(0.4, 0.7), t + 0.03, 1.0, pan)
    elif ty == 'startle': put(swish(0.25, 0.8), t, 1.0, 0)
    elif ty == 'pat': put(pat(), t, 1.0, 0)
    elif ty == 'nod': put(swish(0.2, 0.4), t, 1.0, 0)
    elif ty == 'swish': put(swish(0.35, 0.7), t, 1.0, pan)
    elif ty == 'bump': put(felt(0.9), t, 1.0, 0)
    elif ty == 'shake': put(swish(0.18, 0.4), t, 1.0, -0.3); put(swish(0.18, 0.4), t + 0.17, 1.0, 0.3)
    elif ty == 'step': put(splish(0.35, 0.6), t, 1.0, 0.1)
    elif ty == 'wobble': [put(splish(0.3, 0.5), t + k * 0.32, 1.0, 0.2 * (-1) ** k) for k in range(4)]
    elif ty == 'hop': put(swish(0.3, 0.6), t, 1.0, 0)
    elif ty == 'land': put(felt(0.8), t, 1.0, 0)
    elif ty == 'idea': pass   # the glockenspiel in the score carries it
    elif ty == 'lid': put(swish(0.35, 0.6), t, 1.0, 0.2); put(plop(0.9), t + 0.5, 1.0, 0.2)
    elif ty == 'board': put(swish(0.3, 0.5), t, 1.0, 0); put(splish(0.4, 0.5), t + 0.3, 1.0, 0)
    elif ty == 'paddle': put(paddle(0.8), t, 1.0, pan)
    elif ty == 'duckhop': put(swish(0.2, 0.4), t, 1.0, 0.2); put(peep(0.6, 2900)[:int(0.15 * SR)], t + 0.05, 1.0, 0.2)
    elif ty == 'pop': put(felt(0.5, 160), t, 1.0, 0.2)
    elif ty == 'landing': put(felt(0.7, 90), t, 1.0, 0); put(splish(0.4, 0.5), t, 1.0, 0)
    elif ty == 'quack': put(quack(), t, 1.0, pan); put(quack(0.7, 560), t + 0.42, 1.0, pan)
    elif ty == 'flutter': [put(swish(0.08, 0.5), t + k * 0.07, 1.0, 0.3) for k in range(6)]
    elif ty == 'wai': put(swish(0.4, 0.35), t, 1.0, 0)
    elif ty == 'brush':
        d = e['dur'] + 0.25; x = brush(d)
        p0, p1 = (-0.85, 0.85) if e['dir'] > 0 else (0.85, -0.85)
        L = len(x); s = int(t * SR); pn = np.linspace(p0, p1, L)
        l, r = np.cos((pn + 1) * np.pi / 4) * 1.414, np.sin((pn + 1) * np.pi / 4) * 1.414
        e2 = min(N, s + L); buf[s:e2, 0] += (x * l)[:e2 - s]; buf[s:e2, 1] += (x * r)[:e2 - s]
    elif ty == 'cup': put(tink(0.8), t, 1.0, -0.2)
    elif ty == 'yawn': put(swish(0.6, 0.25), t, 1.0, 0)
    elif ty == 'frog': put(frog(), t, 1.0, pan, amb); put(frog(0.7), t + 0.5, 1.0, pan, amb)

# ——— ambience: room/paper air at the start, birds and soft water by day, crickets at dusk (and after the music ends: L-cut) ———
air = hp(nz(DUR), 3000) * 0.002
amb[:, 0] += air; amb[:, 1] += np.roll(air, 1800)
water = lp(bp(nz(DUR), 200, 1500), 900) * 0.006 * (1 + 0.5 * np.sin(2 * np.pi * 0.21 * tt))
wenv = np.interp(tt, [0, 5, 6.5, 52.5], [0, 0, 1, 1])
amb[:, 0] += water * wenv; amb[:, 1] += np.roll(water, 3000) * wenv
for t0 in [1.2, 7.8, 13.9, 19.6, 27.4, 33.1, 38.7, 41.9]: add(amb, bird(0.9), t0, 1.0, rng.uniform(-0.7, 0.7))
nb = np.zeros(N)
for t0 in np.arange(22.4, 52.5, 1.6): x = cricket(1.2, 0.4); i = int(t0 * SR); nb[i:i + len(x)] += x[:N - i]
nb *= np.interp(tt, [22.4, 22.8, 24.6, 25.2, 44.0, 46.0, 52.5], [0, 1, 1, 0, 0, 1, 1.2])
amb[:, 0] += nb; amb[:, 1] += np.roll(nb, 900)

# ——— score ———
m, msr = sf.read(os.path.join(HERE, 'music', 'score.wav'))
if m.ndim == 1: m = np.stack([m, m], 1)
mus = np.zeros((N, 2)); L = min(N, len(m)); mus[:L] = m[:L]
for c in range(2): mus[:, c] += bp(mus[:, c], 2500, 6500, 2) * 0.3   # a gentle sheen so the mallets speak on phone speakers
# the boat is the peak: +3 dB on top of the score's own swell; the dusk song lifts a little too (no narration anywhere)
mus *= (10 ** (np.interp(tt, [24.8, 25.4, 35.0, 36.0, 45.0, 46.0], [0, -2, -2, 0, 0, 1]) / 20))[:, None]   # the score already swells +5 dB at the boat: keep the peak gentle (≈ +4 dB)
# a real silence before the idea: duck everything but crickets
sil = np.interp(tt, [22.3, 22.6, 23.9, 24.1], [1, 0.05, 0.05, 1])
mus *= sil[:, None]

fb = np.abs(buf).max(1); w = int(0.25 * SR)
for k in range(0, N - w, w):
    if fb[k:k + w].max() > 0.25: print(f'  foley peak {fb[k:k+w].max():.2f} at {k/SR:5.2f}s')
mix = mus * 0.9 + buf * 1.9 + amb * 1.4
for c in range(2): mix[:, c] = limit(mix[:, c], .95)
sf.write(os.path.join(HERE, 'mix.wav'), mix.astype(np.float32), SR)
def db(x): return 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
for name, x in [('music', mus), ('foley', buf), ('amb', amb), ('mix', mix)]: print(f'{name:6s} RMS {db(x):6.1f} dB  peak {20*np.log10(np.abs(x).max()+1e-9):6.1f}')
for a, b in [(0, 5), (5, 10), (10, 17.5), (17.5, 22.5), (22.5, 25), (25, 35), (35, 45), (45, 52.5)]:
    s, e = int(a * SR), int(b * SR); print(f'{a:5.1f}-{b:5.1f}  mus {db(mus[s:e]):6.1f}  fol {db(buf[s:e]):6.1f}  amb {db(amb[s:e]):6.1f}  mix {db(mix[s:e]):6.1f}')
