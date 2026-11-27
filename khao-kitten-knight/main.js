// Entry: ?test=model opens the model sheet; ?board=1 renders storyboard frames; otherwise the film
import { makeComp, W, H } from './gl.js';
import { BOIL } from './crayon.js';
const Q = new URLSearchParams(location.search);
const cv = document.getElementById('gl'); cv.width = W; cv.height = H;
const comp = makeComp(cv);
window.DUR = 1;
await Promise.all(['700 40px Gaegu', '400 40px Itim'].map(f => document.fonts.load(f)));
const test = Q.get('test');
if (test) {
  const T = await import('./sheet.js');
  window.render = t => { BOIL.step = Math.floor(t * 12); T.sheet(comp, t, Q); };
} else {
  const M = await import('./film.js');
  window.DUR = M.DUR; window.EV = M.EV; window.TEXTS = M.TEXTS;
  window.render = t => { BOIL.step = Math.floor(t * 12 + 1e-6); M.frame(comp, t); };
}
window.READY = true;
