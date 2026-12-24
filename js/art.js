// Generated cover artwork. Any article or section without a photo gets its
// own illustrated scene in its section colour, so the site never shows an
// empty box. The same title always gives the same picture.

function hash(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function rng(seed) {
  let s = seed || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export function mix(hex, target, amount) {
  const a = parseInt(hex.slice(1), 16);
  const b = target === 'white' ? 0xffffff : 0x0b0f14;
  const ch = sh => Math.round(((a >> sh) & 255) * (1 - amount) + ((b >> sh) & 255) * amount);
  return '#' + [16, 8, 0].map(sh => ch(sh).toString(16).padStart(2, '0')).join('');
}

// The picture as a list of shapes, drawn once as SVG for the site, and drawn
// the same way into a PNG on the server for the Telegram channel, which needs
// a real photo file (netlify/shared/raster.js). Same title, same picture.
export function coverScene(seedText, color = '#0e5a70') {
  const r = rng(hash(seedText));
  const kind = Math.floor(r() * 4);
  const sky1 = mix(color, 'white', 0.78);
  const sky2 = mix(color, 'white', 0.35);
  const deep = mix(color, 'black', 0.45);
  const sunX = 250 + r() * 700;
  const sunY = 150 + r() * 160;
  const sunR = 70 + r() * 70;
  const shapes = [];
  if (kind === 0) {
    [0, 1, 2, 3].forEach(i => shapes.push({ t: 'ring', cx: sunX, cy: sunY, r: sunR + 46 + i * 44, color: '#ffffff', opacity: 0.32 - i * 0.07, width: 2 }));
  } else if (kind === 1) {
    for (let i = 0; i < 26; i++) shapes.push({ t: 'dot', cx: (r() * 1200).toFixed(0), cy: (r() * 300).toFixed(0), r: (1.5 + r() * 3.5).toFixed(1), color: '#ffffff', opacity: (0.4 + r() * 0.5).toFixed(2) });
  } else if (kind === 2) {
    const x = 120 + r() * 900;
    shapes.push({ t: 'quad', from: [x, 430], ctrl: [40, -120], to: [18, -210], color: deep, width: 10 });
    [0, 1, 2, 3, 4].forEach(i => shapes.push({ t: 'quad', from: [x + 18, 222], ctrl: [-90 + i * 45, -40 + Math.abs(i - 2) * 22], to: [-150 + i * 75, 10 + Math.abs(i - 2) * 30], color: deep, width: 12 }));
    shapes.push({ t: 'ellipse', cx: x + 10, cy: 440, rx: 160, ry: 26, color: mix(color, 'white', 0.55) });
  } else {
    [0, 1, 2].forEach(i => shapes.push({ t: 'cubic', pts: [-100 + i * 60, 120 + i * 70, 300, 20 + i * 40, 700, 260 + i * 30, 1300, 90 + i * 60], color: '#ffffff', opacity: 0.35 - i * 0.08, width: 3 - i * 0.6 }));
  }
  const p = r() * 6;
  return {
    sky1, sky2, sun: { x: sunX, y: sunY, r: sunR }, shapes,
    waves: [
      { y: 420, amp: 14, phase: p, color: mix(color, 'white', 0.2), opacity: 0.85 },
      { y: 480, amp: 18, phase: p + 1.7, color, opacity: 1 },
      { y: 560, amp: 16, phase: p + 3.1, color: mix(color, 'black', 0.25), opacity: 1 },
      { y: 620, amp: 12, phase: p + 4.4, color: deep, opacity: 1 },
    ],
  };
}

// The wave's outline, every 60 pixels across, as both drawings use it.
export const wavePoints = (y, amp, phase, w = 1200) => {
  const pts = [];
  for (let x = 0; x <= w; x += 60) pts.push([x, (y + Math.sin(x / 140 + phase) * amp).toFixed(1)]);
  return pts;
};

function shapeSvg(s) {
  if (s.t === 'ring') return `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="none" stroke="#fff" stroke-opacity="${s.opacity}" stroke-width="2"/>`;
  if (s.t === 'dot') return `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="#fff" fill-opacity="${s.opacity}"/>`;
  if (s.t === 'quad') return `<path d="M${s.from[0]} ${s.from[1]} q ${s.ctrl[0]} ${s.ctrl[1]} ${s.to[0]} ${s.to[1]}" stroke="${s.color}" stroke-width="${s.width}" fill="none" stroke-linecap="round"/>`;
  if (s.t === 'ellipse') return `<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx}" ry="${s.ry}" fill="${s.color}"/>`;
  const [a, b, c, d, e, f, g, h] = s.pts;
  return `<path d="M${a} ${b} C ${c} ${d}, ${e} ${f}, ${g} ${h}" stroke="#fff" stroke-opacity="${s.opacity}" stroke-width="${s.width}" fill="none"/>`;
}

export function coverArt(seedText, color = '#0e5a70') {
  const sc = coverScene(seedText, color);
  const { x: sunX, y: sunY, r: sunR } = sc.sun;
  const wave = w => `M0 ${w.y}` + wavePoints(w.y, w.amp, w.phase).map(([x, y]) => ` L${x} ${y}`).join('') + ' L1200 675 L0 675Z';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sc.sky1}"/><stop offset="1" stop-color="${sc.sky2}"/></linearGradient>
<radialGradient id="g" cx="${(sunX / 12).toFixed(1)}%" cy="${(sunY / 6.75).toFixed(1)}%" r="40%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
<rect width="1200" height="675" fill="url(#s)"/><rect width="1200" height="675" fill="url(#g)"/>
<circle cx="${sunX.toFixed(0)}" cy="${sunY.toFixed(0)}" r="${sunR.toFixed(0)}" fill="#fff" fill-opacity=".9"/>
${sc.shapes.map(shapeSvg).join('')}
${sc.waves.map(w => `<path d="${wave(w)}" fill="${w.color}"${w.opacity < 1 ? ' fill-opacity=".85"' : ''}/>`).join('\n')}
</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
