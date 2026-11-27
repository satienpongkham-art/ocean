// Characters: Khao the kitten knight, the duckling (Ped), the mother duck, and their props.
// Every character is parametric (pose × expression) and drawn into a group {k, f, l} with part occlusion (rig.js).
// Local coordinates: origin at the feet, y down (so the head is at negative y). 1 unit ≈ 1 world px at s = 1.
import { line, fill, dab, ellipse, handCircle, xf, smooth } from './crayon.js';
import { part, tube, curve } from './rig.js';
import { PAL } from './pal.js';
import { clamp, lerp } from '/core/lib.js';
const K = PAL.crayon;
const LW = 7;
const lo = (seed, extra = {}) => ({ w: LW, seed, ...extra });

function T0(o) {
  const k = o.flip ? -1 : 1;
  return pts => xf(pts, { x: o.x || 0, y: o.y || 0, s: o.s || 1, r: o.r || 0, sx: k });
}

// ——— arm chain: shoulder → elbow → paw; a1 from straight down (outward +), a2 elbow bend ———
function armPts(side, a1, a2, sh = [36, -84]) {
  const L1 = 30, L2 = 28;
  const p0 = [sh[0] * side, sh[1]];
  const p1 = [p0[0] + Math.sin(a1) * L1 * side, p0[1] + Math.cos(a1) * L1];
  const p2 = [p1[0] + Math.sin(a1 + a2) * L2 * side, p1[1] + Math.cos(a1 + a2) * L2];
  return [p0, p1, p2];
}

// pose presets: arms {l, r} = [a1, a2]; feet: 'stand' | 'sit' | 'step' | 'tuck'
export const POSES = {
  stand: { l: [0.35, -0.2], r: [0.35, -0.2], feet: 'stand' },
  ready: { l: [0.9, -1.6], r: [0.9, -1.6], feet: 'stand' },          // paws on hips → small brave stance
  chest: { l: [0.35, -0.2], r: [-0.6, -2.05], feet: 'stand' },        // right paw on chest (the signature "brave" gesture)
  reach: { l: [0.6, 0.2], r: [1.45, 0.25], feet: 'step' },          // reaching out to the right with the twig
  recoil: { l: [1.9, 0.4], r: [1.9, 0.4], feet: 'stand' },          // arms up, startled
  sit: { l: [0.25, -0.3], r: [0.25, -0.3], feet: 'sit' },
  think: { l: [0.25, -0.3], r: [-0.6, -2.35], feet: 'sit' },          // paw to chin
  paddle: { l: [0.9, 0.9], r: [0.7, 1.1], feet: 'tuck' },
  wai: { l: [-0.6, -2.3], r: [-0.6, -2.3], feet: 'stand' },       // paws pressed together under the chin
  hold: { l: [-0.6, -1.95], r: [-0.6, -1.95], feet: 'stand' },        // holding something to the chest (the lotus)
  wave: { l: [0.35, -0.2], r: [2.5, 0.5], feet: 'stand' },
  sleep: { l: [-0.5, -1.75], r: [-0.5, -1.75], feet: 'tuck' },
};
export function blendPose(a, b, u) {
  const A = POSES[a] || a, B = POSES[b] || b;
  const m = (x, y) => [lerp(x[0], y[0], u), lerp(x[1], y[1], u)];
  return { l: m(A.l, B.l), r: m(A.r, B.r), feet: u < 0.5 ? A.feet : B.feet };
}

// ——— Khao ———
// o: x, y, s, flip, r, pose (name or {l, r, feet}), look (-1..1 face turn), expr, helmet (0..1 colouring progress, -1 = no helmet),
//    plume (0..1 bounce), twig ('r' | null), twigA (angle), shield ('arm' | null), tail ('calm' | 'up' | 'curl'), blink, ear (0..1 twitch), seed
export function khao(C, o) {
  const T = T0(o), P = pts => T(pts), sd = o.seed ?? 500;
  const pose = typeof o.pose === 'object' ? o.pose : (POSES[o.pose] || POSES.stand);
  const look = o.look ?? 0, ex = o.expr || 'open';
  const furF = (s, extra = {}) => ({ col: K.cream, p: 0.36, gap: 13, w: 12, ang: 0.6, seed: s, over: 3, ...extra });
  const HC = [0, -158];
  // 1) tail (behind everything)
  const tailPts = o.tail === 'up' ? [[30, -34], [52, -60], [60, -112], [56, -150], [64, -170]]
    : o.tail === 'curl' ? [[30, -24], [70, -20], [92, -40], [86, -66], [68, -62]]
      : [[30, -30], [70, -40], [90, -78], [80, -112], [64, -116]];
  const tw = o.tail === 'up' ? 22 : 17;
  part(C, P(tube(curve(tailPts, 6), tw, tw * 0.62)), furF(sd + 1, { ang: 1.1 }), lo(sd + 2));
  // 2) feet (behind the body for 'stand', in front for 'sit')
  const feetPts = pose.feet === 'sit' ? [[-34, -6, -0.35], [34, -6, 0.35]] : pose.feet === 'step' ? [[-26, -4, 0], [30, -8, 0.25]]
    : pose.feet === 'tuck' ? [[-22, -10, 0], [22, -10, 0]] : [[-20, -4, 0], [20, -4, 0]];
  const foot = (fx, fy, fr, i) => part(C, P(xf(ellipse(0, 0, 19, 12, 22), { x: fx, y: fy, r: fr })), furF(sd + 5 + i), lo(sd + 7 + i));
  if (pose.feet !== 'sit') feetPts.forEach(([fx, fy, fr], i) => foot(fx, fy, fr, i));
  // 3) body: a soft pear
  const body = smooth([[-32, -100], [-44, -64], [-47, -28], [-38, -6], [0, -1], [38, -6], [47, -28], [44, -64], [32, -100], [0, -108]], 6);
  part(C, P(body), furF(sd + 10), lo(sd + 11));
  if (pose.feet === 'sit') feetPts.forEach(([fx, fy, fr], i) => foot(fx, fy, fr, i));
  // 4) shield on the left arm (behind the paw)
  const armsFront = ['wai', 'hold', 'think', 'chest', 'sleep'].includes(o.pose) || o.armsFront;
  const drawArms = () => {
    [['l', -1], ['r', 1]].forEach(([k, side], i) => {
      const [a1, a2] = pose[k];
      const pts = armPts(side, a1, a2);
      part(C, P(tube(curve(pts, 5), 22, 19)), furF(sd + 20 + i, { ang: 1.3 }), lo(sd + 22 + i, { w: 6 }));
      part(C, P(handCircle(pts[2][0], pts[2][1], 12.5, sd + 24 + i, 0, 18)), furF(sd + 26 + i), lo(sd + 28 + i, { w: 5.5 }));
      if (k === 'r' && o.twig) twig(C, P, pts[2], o.twigA ?? -0.5, sd + 40);
      if (k === 'l' && o.shield === 'arm') lidFront(C, P, [pts[2][0] - 6, pts[2][1] + 4], 50, sd + 44);
    });
  };
  if (!armsFront) drawArms();
  // 5) head
  const ears = () => {
    [-1, 1].forEach((side, i) => {
      const tw = (o.ear ?? 0) * (i ? 1 : 0);   // the right ear twitches
      const outer = smooth([[side * 60, -182], [side * (52 + 6 * tw), -240 + 8 * tw], [side * 16, -206]], 5, false);
      const ear = [...outer, [side * 30, -196]];
      part(C, P(ear), furF(sd + 50 + i), lo(sd + 52 + i));
      fill(C.f, P([[side * 50, -192], [side * (48 + 5 * tw), -226 + 7 * tw], [side * 28, -204]]), { col: K.pink, p: 0.55, gap: 6, w: 7, over: 1, seed: sd + 54 + i });
    });
  };
  const helm = o.helmet ?? 1;
  if (helm < 0 || helm < 0.02) ears();
  const face = ellipse(HC[0], HC[1], 66, 58, 44);
  part(C, P(face), furF(sd + 60, { p: 0.28 }), lo(sd + 61));
  // facial features
  const fx = look * 15;
  const eyeY = HC[1] + 2, eyeX = [-24 + fx, 24 + fx];
  eyeX.forEach((x, i) => kEye(C, P, x, eyeY, ex, sd + 70 + i, o, i));
  // cheeks
  [[-40 + fx * 0.7, HC[1] + 22], [40 + fx * 0.7, HC[1] + 22]].forEach(([x, y], i) => dab(C.f, ...P([[x, y]])[0], 10 * (o.s || 1), { col: K.pink, p: 0.7, seed: sd + 80 + i, sq: 0.7 }));
  // nose + mouth
  const nx = fx * 1.1, ny = HC[1] + 16;
  fill(C.f, P([[nx - 6, ny - 3], [nx + 6, ny - 3], [nx, ny + 4]]), { col: K.pink, p: 0.95, gap: 3, w: 5, over: 0.6, seed: sd + 84 });
  kMouth(C, P, nx, ny + 6, ex, sd + 85);
  // whiskers
  [-1, 1].forEach((side, i) => [0, 1].forEach(j => line(C.l, P([[side * 46 + fx * 0.5, HC[1] + 14 + j * 9], [side * 78 + fx * 0.3, HC[1] + 8 + j * 16]]), lo(sd + 88 + i * 2 + j, { w: 3, p: 0.55, taper: 0.5 }))));
  // eyebrows
  if (['sad', 'scared', 'determined', 'worried'].includes(ex)) eyeX.forEach((x, i) => {
    const side = i ? 1 : -1; const y0 = eyeY - 24;
    const dy = ex === 'determined' ? 5 : -5;   // determined: inner end down; sad/scared: inner end up
    line(C.l, P([[x - 9, y0 + (side < 0 ? 0 : dy)], [x + 9, y0 + (side < 0 ? dy : 0)]]), lo(sd + 94 + i, { w: 4, p: 0.85 }));
  });
  // 6) helmet: a tin cup, coloured on = put on
  if (helm >= 0.02) {
    const cup = smooth([[-66, -168], [-62, -204], [-44, -224], [0, -232], [44, -224], [62, -204], [66, -168]], 5, false);
    const cupPoly = [...cup, [70, -164], [-70, -164]];
    part(C, P(cupPoly), { col: K.tin, p: 0.86, gap: 9, w: 10, ang: 0.15, seed: sd + 100, over: 3, draw: clamp(helm) }, helm > 0.5 ? lo(sd + 101) : null);
    if (helm <= 0.5) line(C.l, P([...cupPoly, cupPoly[0]]), lo(sd + 101, { draw: clamp(helm * 2) }));
    // brim band
    if (helm > 0.6) line(C.l, P([[-72, -170], [-30, -174], [30, -174], [72, -170]]), lo(sd + 102, { w: 5, draw: clamp((helm - 0.6) / 0.4) }));
    ears();
    // plume: a red feather that bounces
    if (helm > 0.8) {
      const b = (o.plume ?? 0);
      const tip = [26 + 10 * b, -292 + 14 * b];
      const plume = smooth([[-4, -228], [-10, -256], [tip[0] - 18, tip[1] + 4], tip, [tip[0] - 2, tip[1] + 20], [14, -248], [6, -228]], 5);
      part(C, P(plume), { col: K.red, p: 0.9, gap: 6, w: 8, ang: 1.1, seed: sd + 104, over: 2 }, lo(sd + 105, { w: 5.5 }));
      line(C.l, P(curve([[0, -230], [4, -258], tip])), lo(sd + 106, { w: 3, p: 0.7 }));
    }
  }
  if (armsFront) drawArms();
}
function kEye(C, P, x, y, ex, sd, o, i) {
  if (ex === 'closed' || (o.blink && ex !== 'happy')) { line(C.l, P([[x - 11, y], [x - 4, y + 6], [x + 4, y + 6], [x + 11, y]]), lo(sd, { w: 5, taper: 0.3 })); return; }
  if (ex === 'happy') { line(C.l, P([[x - 11, y + 5], [x - 4, y - 5], [x + 4, y - 5], [x + 11, y + 5]]), lo(sd, { w: 5, taper: 0.3 })); return; }
  const r = ex === 'scared' || ex === 'surprised' ? 10.5 : 8.5;
  part(C, P(ellipse(x, y, r * 0.85, r * 1.1, 16)), { col: K.ink, p: 1, gap: 3, w: 5, over: 0.4, seed: sd, ang: 1.3 }, lo(sd + 1, { w: 3.5 }), { occ: false });
  dab(C.l, ...P([[x + 2.5, y - 4]])[0], 2.8 * (o.s || 1), { col: K.white, p: 1, seed: sd + 2 });
  if (ex === 'sad' && i === 1) { // a tear
    fill(C.f, P(smooth([[x + 4, y + 12], [x + 10, y + 24], [x + 4, y + 30], [x - 2, y + 24]], 4)), { col: K.sky, p: 0.85, gap: 3, w: 5, over: 0.5, seed: sd + 3 });
  }
}
function kMouth(C, P, x, y, ex, sd) {
  if (ex === 'happy' || ex === 'smile' || ex === 'determined') {
    line(C.l, P(curve([[x - 16, y - 2], [x - 8, y + 9], [x, y + 3], [x + 8, y + 9], [x + 16, y - 2]])), lo(sd, { w: 4.5 }));
  } else if (ex === 'scared' || ex === 'surprised') {
    line(C.l, P(handCircle(x, y + 8, 6, sd, 0.1, 16)), lo(sd, { w: 4 }));
  } else if (ex === 'sad' || ex === 'worried') {
    line(C.l, P(curve([[x - 10, y + 8], [x, y + 2], [x + 10, y + 8]])), lo(sd, { w: 4.5 }));
  } else if (ex === 'yawn') {
    part(C, P(ellipse(x, y + 10, 9, 12, 18)), { col: K.pink, p: 0.8, gap: 3, w: 5, seed: sd + 1 }, lo(sd, { w: 4 }), { occ: false });
  } else {   // a small cat "w"
    line(C.l, P([[x - 12, y + 2], [x - 6, y + 6], [x, y + 1], [x + 6, y + 6], [x + 12, y + 2]]), lo(sd, { w: 4 }));
  }
}

// ——— props ———
export function twig(C, P, at, a, sd) {
  const L = 118, ex = [at[0] + Math.cos(a) * L, at[1] + Math.sin(a) * L];
  const mid = [at[0] + Math.cos(a) * L * 0.62, at[1] + Math.sin(a) * L * 0.62];
  line(C.l, P([[at[0] - Math.cos(a) * 14, at[1] - Math.sin(a) * 14], mid, ex]), lo(sd, { w: 8, col: K.brown, p: 0.95 }));
  line(C.l, P([mid, [mid[0] + Math.cos(a - 0.8) * 26, mid[1] + Math.sin(a - 0.8) * 26]]), lo(sd + 1, { w: 5, col: K.brown, p: 0.9 }));
  const lf = xf(smooth([[0, 0], [14, -9], [30, 0], [14, 9]], 4), { x: ex[0], y: ex[1], r: a + 0.4 });
  part(C, P(lf), { col: K.green, p: 0.85, gap: 4, w: 6, over: 1, seed: sd + 2 }, lo(sd + 3, { w: 3.5 }));
}
// pot lid seen from the front (carried as a shield)
export function lidFront(C, P, c, r, sd) {
  part(C, P(handCircle(c[0], c[1], r, sd, 0, 40)), { col: K.mustard, p: 0.82, gap: 8, w: 10, ang: -0.5, seed: sd, over: 3 }, lo(sd + 1));
  line(C.l, P(handCircle(c[0], c[1], r * 0.72, sd + 2, 0.05, 36)), lo(sd + 3, { w: 3.5, p: 0.6 }));
  part(C, P(handCircle(c[0], c[1], r * 0.2, sd + 4, 0, 18)), { col: K.brown, p: 0.85, gap: 4, w: 6, seed: sd + 5 }, lo(sd + 6, { w: 4.5 }));
}
// pot lid upside down on the water = a little boat (side view). Origin = water line centre. Returns the seat point.
export function lidBoat(C, o) {
  const T = T0(o), P = pts => T(pts), sd = o.seed ?? 700;
  const bowl = smooth([[-96, -26], [-84, 2], [-50, 18], [0, 24], [50, 18], [84, 2], [96, -26]], 5, false);
  const poly = [...bowl, [0, -30]];
  part(C, P(poly), { col: K.mustard, p: 0.86, gap: 8, w: 10, ang: -0.4, seed: sd, over: 3 }, lo(sd + 1));
  line(C.l, P([[-100, -27], [0, -33], [100, -27]]), lo(sd + 2, { w: 6 }));
  // the knob, now underneath: a little keel
  part(C, P(ellipse(0, 28, 14, 7, 14)), { col: K.brown, p: 0.85, gap: 4, w: 6, seed: sd + 3 }, lo(sd + 4, { w: 4.5 }));
}

// ——— the duckling (Ped) ———
// o: x, y, s, flip, expr ('sad' | 'open' | 'happy' | 'surprised'), pose ('sit' | 'wing' | 'wai' | 'hop' | 'offer'), hold ('lotus'), seed
export function duck(C, o) {
  const T = T0(o), P = pts => T(pts), sd = o.seed ?? 900;
  const ex = o.expr || 'open', pose = o.pose || 'sit';
  const yF = { col: K.lemon, p: 0.86, gap: 8, w: 10, ang: 0.7, seed: sd, over: 3 };
  // feet
  if (pose !== 'sit') [-10, 12].forEach((fx, i) => part(C, P(smooth([[fx - 10, -2], [fx + 10, -2], [fx + 4, -8], [fx - 4, -8]], 3)), { col: K.orange, p: 0.9, gap: 4, w: 6, seed: sd + 1 + i }, lo(sd + 3 + i, { w: 4.5 })));
  // body
  const body = smooth([[-40, -30], [-30, -56], [0, -64], [30, -56], [42, -32], [30, -8], [0, -2], [-30, -8], [-46, -26], [-50, -40]], 6);
  part(C, P(body), yF, lo(sd + 6));
  // head
  const hc = [16, -88];
  part(C, P(handCircle(hc[0], hc[1], 26, sd + 7, 0, 30)), { ...yF, seed: sd + 8 }, lo(sd + 9));
  // hair tuft
  line(C.l, P(curve([[10, -112], [6, -126], [16, -122]])), lo(sd + 10, { w: 4.5 }));
  line(C.l, P(curve([[18, -113], [22, -127], [28, -120]])), lo(sd + 11, { w: 4.5 }));
  // beak
  part(C, P(smooth([[36, -92], [58, -88], [60, -80], [38, -78]], 3)), { col: K.orange, p: 0.95, gap: 4, w: 6, seed: sd + 12, over: 1 }, lo(sd + 13, { w: 4.5 }));
  // eye
  const ey = [26, -94];
  if (ex === 'happy') line(C.l, P([[ey[0] - 7, ey[1] + 3], [ey[0], ey[1] - 4], [ey[0] + 7, ey[1] + 3]]), lo(sd + 14, { w: 4.5 }));
  else if (ex === 'closed') line(C.l, P([[ey[0] - 7, ey[1]], [ey[0], ey[1] + 4], [ey[0] + 7, ey[1]]]), lo(sd + 14, { w: 4.5 }));
  else {
    const r = ex === 'surprised' ? 7 : 5.5;
    part(C, P(ellipse(ey[0], ey[1], r, r * 1.2, 12)), { col: K.ink, p: 1, gap: 3, w: 4, seed: sd + 14 }, null, { occ: false });
    dab(C.l, ...P([[ey[0] + 1.5, ey[1] - 2.5]])[0], 2 * (o.s || 1), { col: K.white, p: 1, seed: sd + 15 });
  }
  if (ex === 'sad') {
    line(C.l, P([[ey[0] - 8, ey[1] - 14], [ey[0] + 6, ey[1] - 10]]), lo(sd + 16, { w: 3.5 }));
    fill(C.f, P(smooth([[ey[0] + 2, ey[1] + 10], [ey[0] + 8, ey[1] + 22], [ey[0] + 2, ey[1] + 28], [ey[0] - 4, ey[1] + 22]], 4)), { col: K.sky, p: 0.9, gap: 3, w: 5, over: 0.5, seed: sd + 17 });
  }
  dab(C.f, ...P([[18, -78]])[0], 6.5 * (o.s || 1), { col: K.pink, p: 0.7, seed: sd + 18, sq: 0.7 });
  // wing
  if (pose === 'wai' || pose === 'offer') {
    const w1 = smooth([[8, -44], [30, -58], [40, -74], [30, -70], [10, -54]], 3);
    part(C, P(w1), { ...yF, seed: sd + 19, p: 0.95 }, lo(sd + 20, { w: 5 }));
    if (pose === 'offer' || o.hold === 'lotus') lotus(C, P, [44, -80], 0.55, sd + 30);
  } else {
    const lift = pose === 'wing' || pose === 'hop' ? -0.6 : 0;
    const w = xf(smooth([[-22, -46], [6, -50], [14, -36], [-4, -26], [-26, -32]], 4), { x: -4, y: -38, r: lift, ox: 10, oy: 0 });
    part(C, P(w), { ...yF, seed: sd + 19, p: 0.95 }, lo(sd + 20, { w: 5 }));
  }
}

// ——— the mother duck ———
export function mama(C, o) {
  const T = T0(o), P = pts => T(pts), sd = o.seed ?? 950;
  const ex = o.expr || 'open';
  const cF = { col: K.cream, p: 0.6, gap: 10, w: 11, ang: 0.7, seed: sd, over: 3 };
  [-16, 18].forEach((fx, i) => part(C, P(smooth([[fx - 14, -2], [fx + 14, -2], [fx + 6, -10], [fx - 6, -10]], 3)), { col: K.orange, p: 0.9, gap: 4, w: 6, seed: sd + 1 + i }, lo(sd + 3 + i, { w: 5 })));
  const body = smooth([[-62, -58], [-40, -88], [0, -96], [40, -86], [60, -56], [46, -20], [0, -10], [-46, -18], [-70, -40], [-92, -76], [-74, -64]], 6);
  part(C, P(body), cF, lo(sd + 6));
  // short neck + round head
  part(C, P(tube(curve([[28, -80], [34, -104], [34, -122]], 5), 36, 34)), { ...cF, seed: sd + 7 }, lo(sd + 8));
  const hc = [40, -140];
  part(C, P(handCircle(hc[0], hc[1], 33, sd + 9, 0, 30)), { ...cF, seed: sd + 10 }, lo(sd + 11));
  part(C, P(smooth([[66, -146], [98, -140], [100, -130], [68, -128]], 3)), { col: K.orange, p: 0.95, gap: 4, w: 6, seed: sd + 12, over: 1 }, lo(sd + 13, { w: 5 }));
  const ey = [52, -148];
  if (ex === 'happy') line(C.l, P([[ey[0] - 8, ey[1] + 3], [ey[0], ey[1] - 5], [ey[0] + 8, ey[1] + 3]]), lo(sd + 14, { w: 5 }));
  else { part(C, P(ellipse(ey[0], ey[1], 6, 7.5, 12)), { col: K.ink, p: 1, gap: 3, w: 4, seed: sd + 14 }, null, { occ: false }); dab(C.l, ...P([[ey[0] + 2, ey[1] - 3]])[0], 2.2 * (o.s || 1), { col: K.white, p: 1, seed: sd + 15 }); }
  if (ex === 'worried') line(C.l, P([[ey[0] - 10, ey[1] - 16], [ey[0] + 8, ey[1] - 12]]), lo(sd + 16, { w: 4 }));
  dab(C.f, ...P([[42, -126]])[0], 8 * (o.s || 1), { col: K.pink, p: 0.6, seed: sd + 18, sq: 0.7 });
  line(C.l, P(curve([[-34, -66], [-4, -70], [16, -54], [-8, -40]])), lo(sd + 20, { w: 5 }));   // wing: one curved stroke
}

// ——— lotus flower (pink), usable in a character group or a background group ———
export function lotus(C, P, c, s, sd, open = 1) {
  const pet = (a, len, wid) => xf(smooth([[0, 0], [wid, -len * 0.5], [0, -len], [-wid, -len * 0.5]], 4), { x: c[0], y: c[1], r: a, s });
  const angles = open > 0.5 ? [-0.9, -0.45, 0, 0.45, 0.9] : [-0.25, 0, 0.25];
  angles.forEach((a, i) => part(C, P(pet(a, i === 2 ? 60 : 50, 17)), { col: K.pink, p: 0.82, gap: 5, w: 7, ang: 1.3 + a, seed: sd + i, over: 1.5 }, { w: 5, seed: sd + 10 + i }));
  if (open > 0.5) dab(C.f, ...P([[c[0], c[1] - 10 * s]])[0], 8 * s, { col: K.lemon, p: 0.9, seed: sd + 20 });
}
