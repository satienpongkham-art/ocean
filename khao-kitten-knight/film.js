// "Little Khao, the Kitten Knight — The Lotus Pond": timeline, camera, characters, events. Vertical 1080×1920.
// Music grid: 6/8 at 48 dotted-quarter beats per minute → 1 bar = 2.5 s = 2 big beats (1.25 s); 21 bars = 52.5 s.
import { layer, clear, text, CAM, BOIL, W, H, sx, sy, xf } from './crayon.js';
import { group, clearGroup } from './rig.js';
import { khao, duck, mama, lidBoat, lidFront, lotus, blendPose, POSES } from './chars.js';
import { drawWorld, drawWash, heartAt, BANDS, STEP_PAD, pr } from './world.js';
import { PAL } from './pal.js';
import { clamp, lerp, hash, track, ss, eio, eo, spring } from '/core/lib.js';
const K = PAL.crayon;
export const DUR = 52.5;
const BAR = 2.5, BEAT = 1.25;

// ——— places ———
const KH0 = [700, 2110];          // Khao's spot on the near bank
const TIP = [800, 2010];          // heart tip = where the pot-lid boat is launched and lands
const DIP = heartAt(0.5);         // where the duckling's pad drifts to
const MAMA_AT = [1080, 2118];
const KS = [330, 2110];           // where Khao stands in the opening (the title is written in the grass under him)
// boat travel: left lobe 26.6–31.6 (u 0 → 0.5), pick-up, right lobe 32.4–36.2 (u 0.5 → 1)
const boatU = t => t < 26.6 ? 0 : t < 31.6 ? 0.5 * eio(pr(t, 26.6, 31.6)) : t < 32.4 ? 0.5 : t < 36.2 ? 0.5 + 0.5 * eio(pr(t, 32.4, 36.2)) : 1;
const bobY = (t, a = 4) => Math.sin(t * Math.PI * 2 / BEAT) * a;

// ——— camera: world centre + zoom ———
const camT = track([
  [0, [330, 2060, 3.0]], [4.9, [332, 2058, 3.12]],
  [6.7, [600, 1720, 1.35]], [8.3, [800, 1460, 0.69]], [9.75, [800, 1462, 0.70]],
  [10.25, [700, 2010, 2.3]], [12.25, [702, 2010, 2.34]],
  [12.7, [880, 1890, 1.3]], [17.3, [882, 1892, 1.32]],
  [17.75, [740, 1990, 1.9]], [22.3, [738, 1995, 1.9]],
  [22.7, [712, 2045, 2.7]], [24.9, [714, 2044, 2.78]],
  [25.4, [790, 1960, 1.6]], [26.5, [795, 1930, 1.5]],
]);
function camAt(t) {
  if (t >= 26.5 && t < 35.0) {     // shot 7: tight follow of the boat (the signature shot)
    const [bx, by] = heartAt(boatU(t));
    const u0 = pr(t, 26.5, 27.3), u1 = pr(t, 34.2, 35.0);
    const f = [bx, by - 150, 1.45];
    const a = [795, 1930, 1.5], b = [900, 2030, 2.0];
    const mix = (p, q, k) => p.map((v, i) => lerp(v, q[i], ss(k)));
    return t < 27.3 ? mix(a, f, u0) : t > 34.2 ? mix(f, b, u1) : f;
  }
  if (t >= 35.0 && t < 45.0) return track([[35.0, [900, 2030, 2.0]], [39.8, [902, 2032, 2.05]], [40.3, [800, 2008, 2.6]], [44.9, [802, 2006, 2.82]]])(t);
  if (t >= 45.0) return track([[45.0, [802, 2006, 2.82]], [46.4, [800, 1430, 0.69]], [48.5, [800, 1428, 0.7]], [51.8, [800, 1940, 2.7]], [52.5, [800, 1940, 2.74]]])(t);
  return camT(t);
}

// ——— events (foley / music cues) for mix.py ———
export const EV = [];
const ev = (t, type, o = {}) => EV.push({ t: +t.toFixed(3), type, ...o });
ev(0, 'room'); ev(0.3, 'scribble', { dur: 1.3, pan: 0 }); ev(1.0, 'write', { dur: 2.0, pan: -0.2 }); ev(1.7, 'ting', { pan: 0.1 });
ev(4.2, 'peep', { pan: 0.5 }); ev(5.0, 'draw', { dur: 3.0, pan: 0.2 }); ev(5.2, 'water', { dur: 47 });
ev(9.2, 'drip', { pan: 0.3 }); ev(10.2, 'splish', { pan: 0 }); ev(10.6, 'startle'); ev(11.3, 'pat'); ev(11.9, 'nod');
ev(13.0, 'swish', { pan: 0.4 }); ev(15.6, 'bump', { pan: 0 }); ev(16.4, 'shake');
ev(18.2, 'step'); ev(18.6, 'wobble', { dur: 1.4 }); ev(20.4, 'hop'); ev(20.9, 'land');
ev(22.5, 'silence', { dur: 1.1 }); ev(22.6, 'cricket', { pan: -0.5 }); ev(24.1, 'idea');
ev(25.0, 'lid', { pan: 0.2 }); ev(26.2, 'board');
for (let t = 26.9; t < 36.0; t += BEAT) if (t < 31.4 || t > 32.6) ev(t, 'paddle', { pan: Math.sin(t) * 0.4 });
ev(31.8, 'duckhop'); ev(32.1, 'pop'); ev(36.2, 'landing'); ev(36.6, 'duckhop'); ev(36.8, 'quack', { pan: 0.4 }); ev(38.8, 'flutter');
ev(40.6, 'draw', { dur: 0.6, pan: 0.2 }); ev(41.8, 'swish', { pan: 0 }); ev(42.8, 'wai');
BANDS.forEach(b => ev(b.t0, 'brush', { dur: b.t1 - b.t0, dir: b.dir }));
for (let i = 0; i < 9; i++) ev(46.4 + i * 0.25, 'glint', { i, pan: Math.sin(i * 0.9) * 0.6 });   // the white heart appearing under the brush
ev(46.9, 'board'); ev(49.0, 'cup'); ev(49.6, 'yawn'); ev(50.5, 'frog', { pan: -0.6 });
[['A', 0], ['B', 5], ['C', 10], ['D', 12.5], ['E', 17.5], ['F', 22.5], ['G', 25], ['H', 35], ['I', 40], ['J', 45]].forEach(([id, t]) => ev(t, 'cue', { id }));

// ——— title (the book's printed words) ———
const TITLE = [
  { id: 't1', text: 'Little Khao', y: 2150, size: 44, font: 'Gaegu', weight: 700, t0: 0.9, t1: 2.0, seed: 3 },
  { id: 't2', text: 'the Kitten Knight', y: 2196, size: 36, font: 'Gaegu', weight: 700, t0: 1.7, t1: 3.0, seed: 4 },
  { id: 't3', text: 'น้องขาว อัศวินแมว', y: 2232, size: 26, font: 'Itim', weight: 400, t0: 2.5, t1: 3.3, seed: 5 },
];
const TX0 = 300;
function titleBox(T) {
  const g = TXT.g; g.save(); g.font = `${T.weight} ${T.size * CAM.s}px "${T.font}"`; const w = g.measureText(T.text).width; g.restore();
  return { x0: sx(TX0) - w / 2, x1: sx(TX0) + w / 2, y0: sy(T.y) - T.size * CAM.s, y1: sy(T.y) + T.size * CAM.s * 0.3 };
}
export function TEXTS(t) {
  const c = camAt(t); CAM.x = c[0]; CAM.y = c[1]; CAM.s = c[2];
  return TITLE.filter(T => t >= T.t0).map(T => ({ id: T.id, text: T.text, ...titleBox(T) }));
}

// ——— layers ———
const BG = { f: layer(), l: layer() }, WAX = layer(), KH = group(), DK = group(), MA = group(), BT = group(), FX = layer(), WASH = layer(), TXT = layer();

// ——— Khao's state ———
function khaoState(t) {
  const S = { x: KH0[0], y: KH0[1], s: 1, pose: 'stand', expr: 'open', look: 0, helmet: 1, twig: 'r', twigA: -1.25, shield: 'arm', tail: 'calm', seed: 500, r: 0, flip: false };
  const step12 = Math.floor(t * 12);
  if (t < 10) {
    const run = eio(pr(t, 8.2, 9.6)); S.x = lerp(KS[0], KH0[0], run); S.y = KS[1] - 12 * Math.abs(Math.sin(run * Math.PI * 4)) * (run > 0 && run < 1 ? 1 : 0);
    S.helmet = pr(t, 0.3, 1.6);
    S.plume = t > 1.7 ? Math.exp(-(t - 1.7) * 3) * Math.sin((t - 1.7) * 18) : 0;
    S.pose = t < 2.0 ? 'stand' : 'ready'; S.expr = t < 2.0 ? 'open' : 'determined';
    if (t > 4.2) { S.expr = 'surprised'; S.ear = t < 4.9 ? Math.abs(Math.sin((t - 4.2) * 14)) : 0; S.look = Math.min(0.8, (t - 4.4) * 3); S.pose = 'stand'; }
    if (t > 7.5) S.expr = 'worried';
    return S;
  }
  if (t < 12.5) {   // shot 3: touches the water, recoils, then the brave gesture
    S.look = 0.5;
    if (t < 10.6) { S.pose = { l: [0.35, -0.2], r: [0.95, 0.25], feet: 'step' }; S.expr = 'open'; S.r = 0.08; }
    else if (t < 11.3) { S.pose = 'recoil'; S.expr = 'scared'; S.tail = 'up'; S.y -= 10 * Math.sin(pr(t, 10.6, 11.0) * Math.PI); S.look = 0; }
    else { S.pose = 'chest'; S.expr = 'determined'; S.look = 0.2; S.r = t > 11.9 && t < 12.25 ? 0.07 : 0; }
    return S;
  }
  if (t < 17.5) {   // shot 4: try 1, the twig is too short
    S.look = 0.6;
    if (t < 13.0) { S.pose = 'ready'; S.expr = 'determined'; }
    else if (t < 15.4) { S.pose = 'reach'; S.expr = t < 14.8 ? 'determined' : 'scared'; S.twigA = -0.55; S.r = 0.12 * pr(t, 13.0, 14.0); S.tail = 'up'; S.x += 10 * pr(t, 13.0, 14.0); }
    else if (t < 16.3) { S.pose = 'sit'; S.expr = 'surprised'; S.y += 4; S.twigA = 0.4; S.look = 0; }
    else { S.pose = 'sit'; S.expr = 'sad'; S.y += 4; S.twigA = 0.4; S.look = t < 17.2 ? (step12 % 4 < 2 ? -0.6 : 0.6) : 0; }
    return S;
  }
  if (t < 22.5) {   // shot 5: try 2, the wobbly pad
    S.twig = null; S.look = 0.4;
    const onPad = [STEP_PAD[0] - 10, STEP_PAD[1] + 4];
    if (t < 18.2) { const u = pr(t, 17.6, 18.2); S.x = lerp(KH0[0], onPad[0] - 30, u); S.y = lerp(KH0[1], onPad[1] + 40, u) - 14 * Math.sin(u * Math.PI); S.pose = 'stand'; S.expr = 'determined'; }
    else if (t < 20.3) {
      const w = pr(t, 18.6, 20.0) > 0 && t < 20.0 ? Math.sin((t - 18.6) * 10) * 0.16 : 0;
      S.x = onPad[0]; S.y = onPad[1] + bobY(t, 5); S.r = w; S.pose = 'recoil'; S.expr = 'scared'; S.tail = 'up';
    } else if (t < 20.9) { const u = pr(t, 20.3, 20.9); S.x = lerp(onPad[0], KH0[0], u); S.y = lerp(onPad[1], KH0[1], u) - 70 * Math.sin(u * Math.PI); S.pose = 'recoil'; S.expr = 'scared'; S.tail = 'up'; }
    else { S.pose = 'stand'; S.expr = 'sad'; S.look = 0.2; }
    return S;
  }
  if (t < 25.0) {   // shot 6: silence; sits; looks at the pot lid; idea
    S.twig = null; S.shield = null; S.pose = 'sit'; S.y += 4; S.expr = 'sad'; S.look = -0.1;
    if (t > 23.6) { S.look = 0.7; S.expr = 'open'; }
    if (t > 24.1) { S.expr = 'surprised'; }
    if (t > 24.5) { S.expr = 'happy'; S.pose = 'ready'; S.y = KH0[1]; }
    return S;
  }
  if (t < 36.2) {   // shot 7: the boat
    S.shield = null;
    if (t < 26.2) { S.pose = 'ready'; S.expr = 'happy'; S.twig = 'r'; S.twigA = -1.2; S.look = 0.6; if (t > 25.7) { const u = pr(t, 25.7, 26.2); S.x = lerp(KH0[0], TIP[0], u); S.y = lerp(KH0[1], TIP[1] - 8, u) - 40 * Math.sin(u * Math.PI); } return S; }
    const [bx, by] = heartAt(boatU(t)); const [bx2] = heartAt(Math.min(1, boatU(t) + 0.01));
    S.x = bx; S.y = by - 8 + bobY(t, 3); S.pose = 'paddle'; S.expr = 'determined'; S.twig = 'r';
    const ph = ((t - 26.9) / BEAT) % 1; S.twigA = 1.25 + 0.6 * Math.sin(ph * Math.PI * 2); S.look = bx2 >= bx ? 0.5 : -0.5; S.inBoat = true; S.boatX = bx; S.boatY = by + bobY(t, 3);
    if (t > 31.4 && t < 32.4) { S.twig = 'r'; S.twigA = 1.2; S.pose = 'wave'; S.expr = 'happy'; }
    return S;
  }
  if (t < 40.0) {   // shot 8: landing, the duckling reunites with its mother
    S.shield = null; S.twig = null;
    if (t < 37.4) { S.x = TIP[0]; S.y = TIP[1] - 8 + bobY(t, 2); S.inBoat = true; S.boatX = TIP[0]; S.boatY = TIP[1] + bobY(t, 2); S.pose = 'stand'; S.expr = 'happy'; S.look = 0.6; }
    else { const u = pr(t, 37.4, 37.9); S.x = lerp(TIP[0], 740, u); S.y = lerp(TIP[1] - 8, 2108, u) - 30 * Math.sin(u * Math.PI); S.pose = 'stand'; S.expr = 'happy'; S.look = 0.6; S.boatX = TIP[0]; S.boatY = TIP[1] + bobY(t, 2); }
    return S;
  }
  if (t < 45.0) {   // shot 9: the lotus and the wai
    S.shield = null; S.twig = null; S.x = 720; S.y = 2108; S.boatX = TIP[0]; S.boatY = TIP[1] + bobY(t, 2); S.look = 0.5;
    if (t < 41.8) { S.pose = 'stand'; S.expr = t > 40.6 ? 'surprised' : 'happy'; }
    else if (t < 42.8) { S.pose = 'hold'; S.expr = 'happy'; S.lotus = true; }
    else { S.pose = 'wai'; S.expr = 'happy'; S.lotus = true; S.r = t > 43.0 && t < 44.4 ? 0.12 * ss(pr(t, 43.0, 43.4)) * (1 - ss(pr(t, 44.0, 44.4))) : 0; }
    return S;
  }
  // shot 10: dusk; into the boat, helmet off, asleep
  S.shield = null; S.twig = null; S.boatX = TIP[0]; S.boatY = TIP[1] + bobY(t, 1.5); S.lotus = true;
  if (t < 46.6) { const u = pr(t, 45.6, 46.6); S.x = lerp(720, TIP[0], u); S.y = lerp(2108, TIP[1] - 8, u) - 40 * Math.sin(u * Math.PI); S.pose = 'hold'; S.expr = 'happy'; }
  else { S.x = TIP[0]; S.y = TIP[1] - 8 + bobY(t, 1.5); S.inBoat = true; S.pose = t < 49.4 ? 'hold' : 'sleep'; S.expr = t < 49.4 ? 'happy' : t < 50.3 ? 'yawn' : 'closed'; S.helmet = t < 49.0 ? 1 : -1; S.cupBeside = t >= 49.0; S.look = 0; }
  return S;
}

// ——— duckling + mother ———
function duckState(t) {
  const D = { x: 0, y: 0, s: 1, flip: false, expr: 'sad', pose: 'sit', seed: 900, pad: true };
  if (t < 31.8) {
    const u = eio(pr(t, 4.0, 11.0));
    const p = [lerp(600, DIP[0], u), lerp(1720, DIP[1], u)];
    const side = 120 * ss(pr(t, 27.5, 29.5));   // the duckling paddles its pad aside as the boat comes close
    D.x = p[0] + 6 * Math.sin(t * 0.9) + side; D.y = p[1] + bobY(t, 4) - 0.25 * side; D.padX = D.x; D.padY = D.y + 2;
    D.flip = true;   // faces left, toward Khao
    if (t > 31.2) { D.expr = 'surprised'; }
    return D;
  }
  D.padX = DIP[0] + 120 + 6 * Math.sin(t * 0.9); D.padY = DIP[1] - 30 + bobY(t, 4) + 2;
  if (t < 32.4) { // hop into the boat
    const u = pr(t, 31.8, 32.3); const [bx, by] = heartAt(0.5);
    D.x = lerp(DIP[0] + 120, bx + 40, u); D.y = lerp(DIP[1] - 30, by - 12, u) - 60 * Math.sin(u * Math.PI); D.pose = 'hop'; D.expr = 'open'; D.flip = true; return D;
  }
  if (t < 36.6) { const [bx, by] = heartAt(boatU(t)); D.x = bx + 42; D.y = by - 12 + bobY(t, 3); D.expr = 'open'; D.inBoat = true; D.flip = true; return D; }
  if (t < 40.0) {
    const u = pr(t, 36.6, 37.1); D.x = lerp(TIP[0] + 42, MAMA_AT[0] - 100, u); D.y = lerp(TIP[1] - 12, 2112, u) - 50 * Math.sin(u * Math.PI); D.pose = u < 1 ? 'hop' : 'sit';
    D.flip = false; D.expr = t < 36.8 ? 'sad' : 'happy';
    if (t > 38.8) { D.x += 18 * ss(pr(t, 38.8, 39.1)); D.pose = 'wing'; }
    return D;
  }
  if (t < 45.0) {
    const u = pr(t, 40.0, 40.6); D.x = lerp(MAMA_AT[0] - 72, 880, u); D.y = 2112 - 10 * Math.abs(Math.sin(u * Math.PI * 3)); D.flip = true; D.expr = 'happy';
    D.pose = t < 40.6 ? 'sit' : t < 41.8 ? 'offer' : t < 42.8 ? 'sit' : 'wai'; D.hold = t > 40.6 && t < 41.8 ? 'lotus' : null; D.lotusDraw = pr(t, 40.6, 41.1);
    return D;
  }
  D.x = MAMA_AT[0] - 70; D.y = 2112; D.flip = false; D.expr = t > 49.5 ? 'closed' : 'happy'; D.pose = 'sit';
  if (t < 45.6) { const u = pr(t, 45.0, 45.6); D.x = lerp(880, MAMA_AT[0] - 70, u); }
  return D;
}
function mamaState(t) {
  if (t < 27.0) return null;
  const M = { x: MAMA_AT[0], y: MAMA_AT[1], s: 1, flip: true, expr: 'worried', seed: 950 };
  if (t < 33.0) { const u = pr(t, 27.0, 33.0); M.x = lerp(1720, MAMA_AT[0], u); M.y = MAMA_AT[1] - 6 * Math.abs(Math.sin(t * 5)); }
  if (t > 36.7) M.expr = 'happy';
  if (t > 49.5) M.expr = 'happy';
  return M;
}

export function frame(comp, t) {
  const c = camAt(t); CAM.x = c[0]; CAM.y = c[1]; CAM.s = c[2];
  BOIL.amp = t > 49.0 ? 0.5 : 1;
  clear(BG.f); clear(BG.l); clear(WAX); clear(FX); clear(WASH); clear(TXT);
  [KH, DK, MA, BT].forEach(clearGroup);
  // world (+ the white-wax wake, laid down behind the boat)
  const heartDraw = t < 26.6 ? 0 : boatU(t);
  drawWorld(BG, WAX, t, heartDraw);
  // the duckling's pad (drawn with the duck so it knocks out the water lines)
  const D = duckState(t), S = khaoState(t), M = mamaState(t);
  // characters
  if (D.padX !== undefined) padIn(DK, D.padX, D.padY);   // the duckling's pad, in the duck group so it knocks out the water lines
  if (S.boatX !== undefined && !S.inBoat) lidBoat(BT, { x: S.boatX, y: S.boatY, s: 0.95, seed: 701 });
  // the lid lying on the bank (shot 6) and flipping onto the water (25.0)
  if (t >= 22.5 && t < 25.0) lidFront(BT, p => xf(p, { x: 790, y: 2128, sy: 0.42 }), [0, 0], 48, 744);
  if (t >= 25.0 && t < 26.2) { const u = pr(t, 25.0, 25.5); const x = lerp(790, TIP[0], u), y = lerp(2128, TIP[1], u) - 50 * Math.sin(u * Math.PI); if (u < 1) lidFront(BT, p => xf(p, { x, y, sy: lerp(0.42, 1, Math.sin(u * Math.PI)) }), [0, 0], 48, 744); else lidBoat(BT, { x: TIP[0], y: TIP[1] + bobY(t, 3), s: 0.95, seed: 701 }); }
  if (M) mama(MA, M);
  if (S.inBoat) {
    khao(KH, S);
    if (D.inBoat) duck(KH, { ...D });
    lidBoat(KH, { x: S.boatX, y: S.boatY, s: 0.95, seed: 701 });
    if (S.cupBeside) cupProp(KH, S.boatX - 60, S.boatY - 26);
  } else {
    khao(KH, S);
    if (S.lotus) lotus(KH, p => p, [S.x, S.y - (S.pose === 'wai' ? 104 : 92)], 0.6, 990, 1);
  }
  if (S.inBoat && S.lotus) lotus(KH, p => p, [S.x, S.y - 100], 0.6, 990, 1);
  if (!D.inBoat) duck(DK, { ...D, hold: D.hold && D.lotusDraw > 0.5 ? 'lotus' : null });
  // the idea sparkle (24.1)
  if (t > 24.1 && t < 25.0) sparkle(FX, S.x + 40, S.y - 330, t - 24.1);
  // title
  TITLE.forEach(T => { if (t < T.t0) return; text(TXT, T.text, sx(TX0), sy(T.y), { size: T.size * CAM.s, font: T.font, weight: T.weight, col: K.ink, reveal: pr(t, T.t0, T.t1), seed: T.seed, p: 1, stroke: 1.2 }); });
  // wash
  if (t > BANDS[0].t0) drawWash(WASH, t);
  // composite: paper tooth anchored to the page
  comp.paperCam(CAM.x * 0.7, CAM.y * 0.7, CAM.s / 0.7);
  comp.begin();
  comp.crayon(WAX.c);
  comp.crayon(BG.f.c); comp.crayon(BG.l.c);
  comp.crayon(TXT.c);
  const go = [hash(BOIL.step) * 300, hash(BOIL.step + 7) * 300];
  if (t > BANDS[0].t0) comp.wash(WASH.c, { color: PAL.wash, resist: 0.93, edge: 1.4, gran: 0.5 });
  comp.group(BT, { goff: go }); comp.group(MA, { goff: go }); comp.group(DK, { goff: go }); comp.group(KH, { goff: go });   // characters after the wash
  comp.crayon(FX.c, { goff: go });
  comp.finish({ vig: 0.22 });
}

import { lilyPad } from './world.js';
function padIn(C, x, y) {
  // a pad in a character group: knock out the paper behind it, then fill + outline
  const r = 70, ry = 32, pts = [];
  for (let i = 0; i <= 30; i++) { const a = 0.6 + i / 30 * (Math.PI * 2 - 0.5); pts.push([x + Math.cos(a) * r, y + Math.sin(a) * ry]); }
  pts.push([x, y]);
  const g = C.k.g; g.save(); g.fillStyle = '#000'; g.beginPath(); pts.forEach(([px, py], i) => i ? g.lineTo(sx(px), sy(py)) : g.moveTo(sx(px), sy(py))); g.closePath(); g.fill(); g.restore();
  lilyPad(C.l, x, y, 1.12, 777, 1, { F: C.f, boil: 0, lboil: 1 });
}
function cupProp(C, x, y) {
  const pts = [[x - 30, y], [x - 24, y - 34], [x + 24, y - 34], [x + 30, y]];   // the tin-cup helmet, set down beside him
  CR.fill(C.f, pts, { col: K.tin, p: 0.86, gap: 7, w: 8, seed: 881 });
  CR.line(C.l, [...pts, pts[0]], { w: 5.5, seed: 882 });
}
import * as CR from './crayon.js';
function sparkle(L, x, y, u) {
  const k = Math.min(1, u * 4), r = 26 + 10 * Math.sin(u * 20);
  const pts = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? r * 0.42 : r; pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
  CR.fill(L, pts, { col: K.lemon, p: k, gap: 4, w: 6, over: 1, seed: 44 });
  CR.line(L, pts, { w: 5, p: k, seed: 45 });
}
