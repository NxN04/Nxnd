// Every texture is painted in code at load time.
import * as THREE from '../../vendor/three.module.min.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function finish(c, { repeat = true, aniso = 8, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

export function clothTexture() { // grey weave, tinted by the material colour
  const n = 256, [c, g] = canvas(n, n), r = rnd(11), img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const weave = ((x + y) % 4 < 2 ? 5 : -5) + ((x - y + n) % 6 < 3 ? 3 : -3), v = 236 + weave + (r() - 0.5) * 26, i = (y * n + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return finish(c);
}

export function woodTexture(base, dark, seed = 5, { w = 1024, h = 256, streaks = 700, knots = 2 } = {}) {
  const [c, g] = canvas(w, h), r = rnd(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  g.strokeStyle = dark;
  for (let i = 0; i < streaks; i++) {
    const y = r() * h, a = 2 + r() * 5, f = 0.002 + r() * 0.004, p = r() * 6.3, x0 = r() * w * 0.6 - w * 0.2, len = w * (0.3 + r());
    g.globalAlpha = 0.03 + r() * 0.13; g.lineWidth = 0.5 + r() * 2;
    g.beginPath();
    for (let x = x0; x < x0 + len; x += 24) g.lineTo(x, y + Math.sin(x * f + p) * a);
    g.stroke();
  }
  for (let i = 0; i < knots; i++) {
    const x = r() * w, y = r() * h;
    for (let k = 1; k < 9; k++) { g.globalAlpha = 0.1; g.beginPath(); g.ellipse(x, y, k * 9, k * 2.2, 0, 0, 7); g.stroke(); }
  }
  g.globalAlpha = 1;
  return finish(c);
}

export function floorTexture() {
  const [c, g] = canvas(1024, 1024), r = rnd(23), rows = 8, bh = 1024 / rows;
  for (let i = 0; i < rows; i++) {
    let x = -r() * 400;
    while (x < 1024) {
      const len = 380 + r() * 380, l = 20 + r() * 9;
      g.fillStyle = `hsl(${24 + r() * 6} 38% ${l}%)`; g.fillRect(x, i * bh, len, bh);
      g.strokeStyle = '#120a06';
      for (let k = 0; k < 26; k++) { g.globalAlpha = 0.05 + r() * 0.12; const y = i * bh + r() * bh; g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + (r() - 0.5) * 6); g.stroke(); }
      g.globalAlpha = 0.8; g.fillStyle = '#0d0705'; g.fillRect(x + len - 1.5, i * bh, 2, bh); g.fillRect(x, i * bh, len, 1.5); g.globalAlpha = 1;
      x += len;
    }
  }
  return finish(c);
}

export function plasterTexture() {
  const [c, g] = canvas(256, 256), r = rnd(31);
  g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) { g.fillStyle = r() > 0.5 ? '#fff' : '#bbb'; g.globalAlpha = 0.07; g.beginPath(); g.arc(r() * 256, r() * 256, 2 + r() * 12, 0, 7); g.fill(); }
  return finish(c);
}

export function rugTexture() {
  const [c, g] = canvas(1024, 768), r = rnd(41);
  g.fillStyle = '#1d2a3d'; g.fillRect(0, 0, 1024, 768);
  const band = (i, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.strokeRect(i, i, 1024 - 2 * i, 768 - 2 * i); };
  band(18, 14, '#c9b48c'); band(52, 34, '#6e2a26'); band(88, 6, '#c9b48c');
  g.fillStyle = '#c9b48c';
  for (let x = 40; x < 1000; x += 40) for (const y of [52, 716]) { g.save(); g.translate(x, y); g.rotate(0.785); g.fillRect(-6, -6, 12, 12); g.restore(); }
  for (let y = 92; y < 700; y += 40) for (const x of [52, 972]) { g.save(); g.translate(x, y); g.rotate(0.785); g.fillRect(-6, -6, 12, 12); g.restore(); }
  for (let i = 0; i < 26000; i++) { g.globalAlpha = 0.09; g.fillStyle = r() > 0.5 ? '#fff' : '#000'; g.fillRect(r() * 1024, r() * 768, 2, 3); }
  return finish(c, { repeat: false });
}

export function paintingTexture(k) { // abstract compositions for the walls
  const [c, g] = canvas(384, 512), r = rnd(71 + k * 13), pal = [['#e9dcc0', '#b5442e', '#1f3a5a', '#d9a441'], ['#16263a', '#d8c9a4', '#a8362b', '#4d7a86'], ['#d8cfbb', '#23302c', '#c06a34', '#6d8a96']][k % 3];
  g.fillStyle = pal[0]; g.fillRect(0, 0, 384, 512);
  for (let i = 0; i < 9; i++) {
    g.fillStyle = pal[1 + Math.floor(r() * 3)]; g.globalAlpha = 0.85; g.beginPath();
    if (r() > 0.45) g.arc(r() * 384, r() * 512, 24 + r() * 90, 0, r() > 0.5 ? 6.3 : 3.14);
    else g.rect(r() * 300, r() * 420, 20 + r() * 150, 12 + r() * 120);
    g.fill();
  }
  g.globalAlpha = 1; g.strokeStyle = pal[2]; g.lineWidth = 3;
  for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(r() * 384, r() * 512); g.lineTo(r() * 384, r() * 512); g.stroke(); }
  return finish(c, { repeat: false });
}

export function blobTexture() { // soft contact shadow
  const [c, g] = canvas(128, 128), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(0.35, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return finish(c, { repeat: false });
}

export const BALL_COLORS = ['#f4ecd8', '#f2b705', '#1c4fb0', '#d32a22', '#5b2a86', '#ef6c1a', '#0f7a45', '#7d1a22', '#15151a'];
export const ballColor = (id) => BALL_COLORS[id === 0 ? 0 : id > 8 ? id - 8 : id];

export function ballTexture(id, size = 768) {
  const w = size, h = size / 2, [c, g] = canvas(w, h), ivory = '#f4ecd8', col = ballColor(id);
  g.fillStyle = id > 8 || id === 0 ? ivory : col; g.fillRect(0, 0, w, h);
  if (id === 0) { // six dots make the spin visible
    g.fillStyle = '#c4231d';
    const d = w * 0.021;
    for (const u of [0, 0.25, 0.5, 0.75, 1]) { g.beginPath(); g.arc(u * w, h / 2, d, 0, 7); g.fill(); }
    g.fillRect(0, 0, w, h * 0.042); g.fillRect(0, h * 0.958, w, h * 0.042);
    return finish(c, { repeat: false });
  }
  if (id > 8) { g.fillStyle = col; g.fillRect(0, h * 0.27, w, h * 0.46); }
  for (const u of [0.25, 0.75]) {
    g.fillStyle = ivory; g.beginPath(); g.arc(u * w, h / 2, w * 0.062, 0, 7); g.fill();
    g.fillStyle = '#16120f'; g.font = `700 ${w * 0.078}px "Saira Semi Condensed", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(id), u * w, h / 2 + w * 0.005);
    if (id === 6 || id === 9) g.fillRect(u * w - w * 0.02, h / 2 + w * 0.036, w * 0.04, w * 0.005);
  }
  return finish(c, { repeat: false });
}
