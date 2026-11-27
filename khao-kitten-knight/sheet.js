// Model sheet (portrait): ?test=model
import { layer, clear, line, text, CAM } from './crayon.js';
import { group, clearGroup } from './rig.js';
import { khao, duck, mama, lidBoat } from './chars.js';
import { PAL } from './pal.js';
const C = group(), BG = layer(), TX = layer();
const INK = PAL.crayon.ink;
const label = (s, x, y, size = 30, o = {}) => text(TX, s, x, y, { size, col: INK, p: 0.9, font: 'Gaegu', weight: 700, ...o });
const rule = (x0, y0, x1, y1, seed) => line(BG, [[x0, y0], [x1, y1]], { w: 3, col: PAL.crayon.sky, p: 0.5, seed, wob: 1.5 });

export function sheet(comp, t, Q) {
  clearGroup(C); [BG, TX].forEach(clear);
  CAM.x = 540; CAM.y = 960; CAM.s = 1;
  label('KHAO — model sheet', 40, 70, 56, { align: 'left' });
  label('a white kitten playing knight: tin-cup helmet, twig sword, pot-lid shield', 40, 112, 26, { align: 'left', p: 0.6, font: 'Itim', weight: 400 });
  // row 1: hero pose big + turn
  khao(C, { x: 270, y: 640, s: 1.55, pose: 'ready', expr: 'determined', twig: 'r', twigA: -1.2, shield: 'arm', helmet: 1, plume: 0.3, seed: 501 });
  label('hero', 270, 690, 30);
  khao(C, { x: 700, y: 640, s: 1.2, pose: 'stand', expr: 'open', look: 0.7, helmet: 1, seed: 531 });
  label('3/4 look', 700, 690, 30);
  khao(C, { x: 950, y: 640, s: 1.0, pose: 'stand', expr: 'open', look: -0.8, helmet: -1, flip: true, seed: 561 });
  label('no helmet', 950, 690, 30);
  rule(30, 720, 1050, 720, 3);
  // row 2: expressions (heads only via close crops)
  const ex = [['open', 'curious'], ['scared', 'scared'], ['sad', 'sad'], ['determined', 'brave'], ['happy', 'happy']];
  ex.forEach(([e, lab], i) => {
    const x = 110 + i * 215;
    khao(C, { x, y: 1060, s: 0.95, pose: 'stand', expr: e, helmet: 1, seed: 600 + i * 31 });
    label(lab, x, 1100, 28);
  });
  rule(30, 1130, 1050, 1130, 4);
  // row 3: key poses
  const ps = [['chest', 'brave gesture', 'determined'], ['reach', 'reach', 'scared'], ['wai', 'wai (thank you)', 'happy'], ['sleep', 'asleep', 'closed']];
  ps.forEach(([p, lab, e], i) => {
    const x = 140 + i * 265;
    khao(C, { x, y: 1460, s: 0.95, pose: p, expr: e, helmet: p === 'sleep' ? -1 : 1, twig: p === 'reach' ? 'r' : null, twigA: -0.15, tail: p === 'reach' ? 'up' : 'calm', seed: 700 + i * 29 });
    label(lab, x, 1505, 28);
  });
  rule(30, 1535, 1050, 1535, 5);
  // row 4: duckling, mother, boat
  duck(C, { x: 120, y: 1800, s: 1.1, expr: 'sad', seed: 901 });
  duck(C, { x: 300, y: 1800, s: 1.1, expr: 'happy', pose: 'offer', seed: 921 });
  label('Ped (duckling)', 210, 1850, 28);
  mama(C, { x: 560, y: 1820, s: 0.95, expr: 'happy', seed: 951 });
  label('mother duck', 560, 1860, 28);
  khao(C, { x: 880, y: 1752, s: 0.62, pose: 'paddle', expr: 'determined', twig: 'r', twigA: 1.9, helmet: 1, seed: 761 });
  lidBoat(C, { x: 880, y: 1760, s: 0.9, seed: 701 });
  label('pot-lid boat', 880, 1860, 28);
  comp.paperCam(0, 0, 1);
  comp.begin();
  comp.crayon(BG.c);
  comp.group(C);
  comp.crayon(TX.c);
  comp.finish({ vig: 0.16 });
}
