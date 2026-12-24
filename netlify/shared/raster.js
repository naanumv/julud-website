// Draws an article's generated cover picture (js/art.js) into a PNG, for the
// Telegram channel, which needs a real photo file. It draws the same shapes
// as the SVG the site shows, with smooth edges. No outside libraries.
import { Buffer } from 'node:buffer';
import { deflateSync } from 'node:zlib';
import { coverScene, wavePoints } from '../../js/art.js';

const W = 1200, H = 675;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const clamp = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// A canvas of red, green and blue values, painted shape over shape.
function canvas() {
  const px = new Float32Array(W * H * 3);
  const paint = (i, color, a) => {
    if (a <= 0) return;
    const o = i * 3;
    px[o] += (color[0] - px[o]) * a;
    px[o + 1] += (color[1] - px[o + 1]) * a;
    px[o + 2] += (color[2] - px[o + 2]) * a;
  };
  return { px, paint };
}

// Visits the pixels of a box around a shape, clipped to the picture.
function box(x0, y0, x1, y1, fn) {
  const xa = Math.max(0, Math.floor(x0)), xb = Math.min(W - 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0)), yb = Math.min(H - 1, Math.ceil(y1));
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) fn(x, y, x + 0.5, y + 0.5);
}

// Points along a curve, close enough together to look smooth.
function curve(kind, from, ctrl, to, ctrl2, end) {
  const pts = [];
  for (let k = 0; k <= 48; k++) {
    const t = k / 48, u = 1 - t;
    if (kind === 'quad') pts.push([u * u * from[0] + 2 * u * t * ctrl[0] + t * t * to[0], u * u * from[1] + 2 * u * t * ctrl[1] + t * t * to[1]]);
    else pts.push([
      u * u * u * from[0] + 3 * u * u * t * ctrl[0] + 3 * u * t * t * ctrl2[0] + t * t * t * end[0],
      u * u * u * from[1] + 3 * u * u * t * ctrl[1] + 3 * u * t * t * ctrl2[1] + t * t * t * end[1],
    ]);
  }
  return pts;
}

// A line along the points, `width` wide with round ends.
function stroke(c, pts, color, width, opacity) {
  const cover = new Float32Array(W * H);
  const half = width / 2;
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    box(Math.min(ax, bx) - half - 1, Math.min(ay, by) - half - 1, Math.max(ax, bx) + half + 1, Math.max(ay, by) + half + 1, (x, y, cx, cy) => {
      const t = clamp(((cx - ax) * dx + (cy - ay) * dy) / len2);
      const d = Math.hypot(cx - ax - t * dx, cy - ay - t * dy) - half;
      const a = clamp(0.5 - d);
      const i = y * W + x;
      if (a > cover[i]) cover[i] = a;
    });
  }
  for (let i = 0; i < cover.length; i++) if (cover[i]) c.paint(i, color, cover[i] * opacity);
}

export function coverPng(seedText, color) {
  const sc = coverScene(seedText, color || undefined);
  const c = canvas();
  const sky1 = rgb(sc.sky1), sky2 = rgb(sc.sky2), white = [255, 255, 255];
  // Sky: top to bottom, then the soft glow around the sun.
  const gx = +(sc.sun.x / 12).toFixed(1) / 100 * W, gy = +(sc.sun.y / 6.75).toFixed(1) / 100 * H;
  for (let y = 0; y < H; y++) {
    const t = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      c.px[o] = sky1[0] + (sky2[0] - sky1[0]) * t;
      c.px[o + 1] = sky1[1] + (sky2[1] - sky1[1]) * t;
      c.px[o + 2] = sky1[2] + (sky2[2] - sky1[2]) * t;
      const g = Math.hypot((x + 0.5 - gx) / (0.4 * W), (y + 0.5 - gy) / (0.4 * H));
      if (g < 1) c.paint(y * W + x, white, 0.55 * (1 - g));
    }
  }
  // The sun.
  const sx = Math.round(sc.sun.x), sy = Math.round(sc.sun.y), sr = Math.round(sc.sun.r);
  box(sx - sr - 1, sy - sr - 1, sx + sr + 1, sy + sr + 1, (x, y, cx, cy) => c.paint(y * W + x, white, 0.9 * clamp(0.5 - (Math.hypot(cx - sx, cy - sy) - sr))));
  // The picture's own shapes: rings, stars, a palm or streaks.
  for (const s of sc.shapes) {
    const col = rgb(s.color);
    if (s.t === 'ring' || s.t === 'dot') {
      const cx0 = +s.cx, cy0 = +s.cy, r = +s.r, op = +s.opacity;
      const reach = r + (s.width || 0) + 1;
      box(cx0 - reach, cy0 - reach, cx0 + reach, cy0 + reach, (x, y, cx, cy) => {
        const d = Math.hypot(cx - cx0, cy - cy0);
        c.paint(y * W + x, col, op * clamp(0.5 - (s.t === 'ring' ? Math.abs(d - r) - s.width / 2 : d - r)));
      });
    } else if (s.t === 'ellipse') {
      box(s.cx - s.rx - 1, s.cy - s.ry - 1, s.cx + s.rx + 1, s.cy + s.ry + 1, (x, y, cx, cy) => {
        const d = (Math.hypot((cx - s.cx) / s.rx, (cy - s.cy) / s.ry) - 1) * s.ry;
        c.paint(y * W + x, col, clamp(0.5 - d));
      });
    } else if (s.t === 'quad') {
      const [fx, fy] = s.from;
      stroke(c, curve('quad', s.from, [fx + s.ctrl[0], fy + s.ctrl[1]], [fx + s.to[0], fy + s.to[1]]), col, s.width, 1);
    } else {
      const p = s.pts;
      stroke(c, curve('cubic', [p[0], p[1]], [p[2], p[3]], null, [p[4], p[5]], [p[6], p[7]]), col, s.width, s.opacity);
    }
  }
  // The four waves, back to front.
  for (const w of sc.waves) {
    const pts = wavePoints(w.y, w.amp, w.phase).map(([x, y]) => [x, +y]);
    const col = rgb(w.color);
    for (let x = 0; x < W; x++) {
      const cx = x + 0.5, k = Math.min(pts.length - 2, Math.floor(cx / 60));
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1];
      const top = ay + (by - ay) * (cx - ax) / (bx - ax);
      for (let y = Math.max(0, Math.floor(top)); y < H; y++) c.paint(y * W + x, col, w.opacity * clamp(y + 1 - top));
    }
  }
  return png(c.px);
}

// ----- PNG file -----
const CRC = new Uint32Array(256).map((_, n) => { let v = n; for (let k = 0; k < 8; k++) v = v & 1 ? 0xedb88320 ^ (v >>> 1) : v >>> 1; return v; });
function crc32(buf) { let v = 0xffffffff; for (const b of buf) v = CRC[(v ^ b) & 255] ^ (v >>> 8); return (v ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function png(px) {
  // Each row stored as the change from the row above, which keeps smooth
  // pictures small.
  const row = W * 3, raw = Buffer.alloc((row + 1) * H);
  const byte = v => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
  let prev = null;
  for (let y = 0; y < H; y++) {
    const cur = Buffer.alloc(row);
    for (let i = 0; i < row; i++) cur[i] = byte(px[y * row + i]);
    const o = y * (row + 1);
    raw[o] = prev ? 2 : 0;
    for (let i = 0; i < row; i++) raw[o + 1 + i] = prev ? (cur[i] - prev[i]) & 255 : cur[i];
    prev = cur;
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4);
  head[8] = 8; head[9] = 2; // 8 bits, red green blue
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
