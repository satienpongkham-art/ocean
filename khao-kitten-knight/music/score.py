"""Original score for "Little Khao, the Kitten Knight — The Lotus Pond".
A barcarolle (boat song): 6/8, dotted quarter = 48 → one bar = 2.5 s, 21 bars = 52.5 s. F major, melody on the pentatonic 1-2-3-5-6.
Instruments (the style's palette, no strings, no grand piano): kalimba (modal synthesis), marimba (ranat-like soft mallets, octaves),
nylon guitar, ukulele, clarinet/bassoon (humour), alto recorder (the singing voice), vibraphone (soft), glockenspiel (sparkles).
All samples CC0 (VCSL, FreePats, VSCO 2 CE). Run with the library's python:  "$LIB/.venv/bin/python" music/score.py
Writes music/stems/*.wav and music/score.wav.
"""
import sys, os, json
import numpy as np, soundfile as sf
HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.environ.get('LIB', os.path.expanduser('~/lemo-opuscar'))
sys.path.insert(0, LIB)
from core.audio import sampler as S, pluck as P
from core.audio.sfx import SR, add

S.seed(5)
DUR = 52.5
N = int(DUR * SR)
E8 = 2.5 / 6            # one eighth note
BAR = 2.5
ev = json.load(open(os.path.join(HERE, '..', 'events.json')))['ev']
stems = {k: np.zeros((N, 2), np.float32) for k in ['kalimba', 'marimba', 'guitar', 'uke', 'clarinet', 'recorder', 'vibes', 'glock']}
rng = np.random.default_rng(3)

def bt(bar, e8=0.0): return bar * BAR + e8 * E8
def hum(t): return t + rng.uniform(-0.012, 0.012)         # a human hand, not a sequencer

def kal(t, p, vel=.6, pan=.15, g=1.0):
    add(stems['kalimba'], P.pluck('kalimba', S.midi(p) if isinstance(p, str) else p, None, vel), hum(t), g, pan)
def samp(st, inst, t, p, dur, vel=.55, pan=0., g=1.0, attack=0., release=None):
    add(stems[st], S.note(inst, p, dur, vel, attack=attack, release=release), hum(t), g, pan)
def hit(st, inst, var, t, vel=.5, pan=0., g=1.0):
    add(stems[st], S.hit(inst, var, vel), t, g, pan)

# ——— harmony: one chord per bar (root, and the guitar's 6-eighth barcarolle figure) ———
CH = {
    'F':  ['F2', 'C3', 'A3', 'C4', 'A3', 'C3'],
    'Dm': ['D2', 'A2', 'F3', 'A3', 'F3', 'A2'],
    'Bb': ['A#1', 'F2', 'D3', 'F3', 'D3', 'F2'],
    'C':  ['C2', 'G2', 'E3', 'G3', 'E3', 'G2'],
    'Gm': ['G1', 'D2', 'A#2', 'D3', 'A#2', 'D2'],
    'Am': ['A1', 'E2', 'C3', 'E3', 'C3', 'E2'],
}
PROG = ['F', 'F',  'F', 'Dm',  'Dm',  'Bb', 'C',  'Gm', 'C',  None,  'F', 'Dm', 'Bb', 'C',  'F', 'Am',  'Bb', 'F',  'Bb', 'C', 'F']
def guitar_bar(bar, ch, vel=.42, every=1, g=1.0):
    for i, p in enumerate(CH[ch]):
        if i % every: continue
        samp('guitar', 'guitar_nylon', bt(bar, i), p, E8 * 3, vel * (1.08 if i == 0 else 0.9), pan=-.25, g=g)

# ——— Khao's motif (eighth-note units): phrase A (4 bars) and answer B (4 bars) ———
MOTIF_A = [('C5', 3), ('A4', 2), ('G4', 1),  ('A4', 3), ('F4', 3),  ('G4', 2), ('A4', 1), ('C5', 3),  ('D5', 2), ('C5', 1), ('A4', 3)]
MOTIF_B = [('G4', 3), ('A4', 2), ('C5', 1),  ('A4', 3), ('G4', 3),  ('F4', 2), ('G4', 1), ('A4', 2), ('G4', 1),  ('F4', 6)]
def melody(seq, bar0, fn, transpose=0, stretch=None):
    t = 0.0
    for p, d in seq:
        if p is not None:
            m = S.midi(p) + transpose
            fn(bt(bar0, t) if stretch is None else stretch(bt(bar0, t)), m, d * E8)
        t += d

# A · bars 0–1 (0–5 s): kalimba alone, the motif's first phrase (two bars)
melody(MOTIF_A[:5], 0, lambda t, m, d: kal(t + 0.25, m, .62))
kal(bt(0, 0) + 0.25, 'F3', .4, -.2); kal(bt(1, 0) + 0.25, 'C4', .35, -.2)

# B · bars 2–3 (5–10 s): the pond is drawn — guitar barcarolle + marimba in soft octaves (a ranat colour, Western tuning)
guitar_bar(2, 'F'); guitar_bar(3, 'Dm')
def mar(t, m, d, vel=.45, g=1.0):
    samp('marimba', 'marimba', t, m, d, vel, pan=.2, g=g); samp('marimba', 'marimba', t + 0.01, m - 12, d, vel * .7, pan=.25, g=g)
melody(MOTIF_A[5:], 2, mar)

# C · bar 4 (10–12.5 s): worry — Dm, a low clarinet holding, guitar thinned
guitar_bar(4, 'Dm', .34, every=2)
samp('clarinet', 'clarinet', bt(4, 0), 'A3', BAR * 0.9, .38, pan=.1, attack=.15, release=.6)
samp('clarinet', 'clarinet', bt(4, 3), 'G3', BAR * 0.45, .32, pan=.1, attack=.1, release=.6)

# D · bars 5–6 (12.5–17.5 s): try 1 — clarinet staccato comedy, bassoon walking, a woodblock "bonk" on the fall (15.6)
for i, (p, k) in enumerate([('F4', 0), ('A4', 1), ('C5', 2), ('D5', 3), ('C5', 4), ('A4', 5)]):
    samp('clarinet', 'clarinet_stac', bt(5, k), p, E8 * .8, .34, pan=.15)
for i, (p, k) in enumerate([('D5', 0), ('E5', 1), ('F5', 2)]):     # reaching... reaching...
    samp('clarinet', 'clarinet_stac', bt(6, k), p, E8 * .8, .36, pan=.15)
samp('clarinet', 'clarinet', bt(6, 3) + 0.15, 'C4', E8 * 2.2, .36, pan=.15, release=.3)   # the slide down after the fall
for k, p in enumerate(['A#1', 'F2', 'C2', 'G2']):
    samp('clarinet', 'bassoon_stac', bt(5, k * 3), p, E8, .4, pan=-.1)
hit('clarinet', 'woodblock', 'a', 15.6, .35, .1)

# E · bars 7–8 (17.5–22.5 s): try 2 — a wobbling Gm → C, guitar repeated eighths, a shaker that trembles with the pad
guitar_bar(7, 'Gm', .3); guitar_bar(8, 'C', .28, every=2)
for k in range(12): hit('uke', 'shaker', 'down' if k % 2 == 0 else 'up', 18.6 + k * 0.115, .22 + .1 * np.sin(k), .3)
samp('clarinet', 'clarinet', bt(7, 0), 'D4', BAR * 0.8, .3, pan=.1, attack=.2, release=.5)

# F · bar 9 (22.5–25 s): silence. Then one glockenspiel note when the idea comes (24.1).
samp('glock', 'glockenspiel', 24.1, 'C7', 2.5, .5, pan=.3)

# G · bars 10–13 (25–35 s): the boat (peak) — the recorder sings the whole motif, an octave up; guitar, marimba, vibraphone shimmer
for b in range(10, 14): guitar_bar(b, PROG[b], .44)
def rec(t, m, d, vel=.5):
    samp('recorder', 'recorder', t, m, d * 0.96, vel, pan=-.05, attack=.04, release=.25)
melody(MOTIF_A, 10, rec, transpose=12)
for b in range(10, 14):    # marimba roots, one per big beat, like oars
    root = CH[PROG[b]][0]
    samp('marimba', 'marimba', bt(b, 0), S.midi(root) + 24, E8 * 3, .4, pan=.25); samp('marimba', 'marimba', bt(b, 3), S.midi(root) + 31, E8 * 3, .32, pan=.25)
for k, p in enumerate(['A5', 'C6', 'D6', 'F6', 'G6', 'A6']):    # the boat reaches the duckling: a soft rising shimmer
    samp('vibes', 'vibraphone', 31.4 + k * 0.13, p, 1.6, .3, pan=.35 - k * .1)

# H · bars 14–15 (35–40 s): reunion — ukulele strums + kalimba answer phrase (first half)
for b, ch in [(14, 'F'), (15, 'Am')]:
    for k in (0, 3):
        notes = [CH[ch][j] for j in (1, 2, 3)]
        for j, p in enumerate(notes): samp('uke', 'ukulele', bt(b, k) + j * 0.03, S.midi(p) + 12, E8 * 2.6, .36 if k == 0 else .28, pan=-.35)
melody(MOTIF_B[:5], 14, lambda t, m, d: kal(t, m + 12, .6, .2))

# I · bars 16–17 (40–45 s): thank you — vibraphone + guitar, IV → I
guitar_bar(16, 'Bb', .36); guitar_bar(17, 'F', .34)
for b, ch in [(16, ['D4', 'F4', 'A#4']), (17, ['C4', 'F4', 'A4'])]:
    for j, p in enumerate(ch): samp('vibes', 'vibraphone', bt(b, 0) + j * 0.05, p, BAR * 0.95, .28, pan=.2)
kal(bt(17, 3), 'C5', .45, .2); kal(bt(17, 4), 'A4', .4, .2); kal(bt(17, 5), 'F4', .4, .2)

# J · bars 18–20 (45–52.5 s): dusk — the recorder plays the answer phrase, slowing; the kalimba closes on F and rings
def rit(t):   # gentle ritardando across the last bars (still ends inside the film)
    u = max(0.0, t - 45.0); return 45.0 + u * (1 + 0.035 * u)
melody(MOTIF_B[:8], 18, lambda t, m, d: rec(t, m + 12, d * 1.15, .42), stretch=rit)
guitar_bar(18, 'Bb', .3, every=2); guitar_bar(19, 'C', .28, every=2)
for j, p in enumerate(['F3', 'C4', 'F4', 'A4', 'C5']): kal(50.6 + j * 0.09, p, .36 - j * .03, -.2 + j * .1)
samp('guitar', 'guitar_nylon', 50.6, 'F2', 2.0, .32, pan=-.25)
# glints: the white heart appearing under the brush (from the film's events)
GL = ['A6', 'C7', 'D7', 'F7', 'G7', 'F7', 'D7', 'C7', 'A6']
for e in ev:
    if e['type'] == 'glint': samp('glock', 'glockenspiel', e['t'], GL[e['i'] % len(GL)], 2.0, .26, pan=e.get('pan', 0) * .7)

os.makedirs(os.path.join(HERE, 'stems'), exist_ok=True)
mix = np.zeros((N, 2), np.float32)
GAIN = {'kalimba': 1.0, 'marimba': .9, 'guitar': .8, 'uke': .75, 'clarinet': .8, 'recorder': .85, 'vibes': .7, 'glock': .6}
for k, x in stems.items():
    sf.write(os.path.join(HERE, 'stems', k + '.wav'), x, SR)
    mix += x * GAIN[k]
mix = S.room(mix, size=.42, mix=.2)
mix /= (np.abs(mix).max() + 1e-9) / 0.8
sf.write(os.path.join(HERE, 'score.wav'), mix.astype(np.float32), SR)
print('score.wav', mix.shape, 'credits:')
print(S.credits(['kalimba', 'marimba', 'guitar_nylon', 'ukulele', 'clarinet', 'clarinet_stac', 'bassoon_stac', 'recorder', 'vibraphone', 'glockenspiel', 'woodblock', 'shaker']))
