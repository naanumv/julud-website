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

function wave(y, amp, phase, w = 1200, h = 675) {
  let d = `M0 ${y}`;
  for (let x = 0; x <= w; x += 60) d += ` L${x} ${(y + Math.sin(x / 140 + phase) * amp).toFixed(1)}`;
  return d + ` L${w} ${h} L0 ${h}Z`;
}

export function coverArt(seedText, color = '#0e5a70') {
  const r = rng(hash(seedText));
  const kind = Math.floor(r() * 4);
  const sky1 = mix(color, 'white', 0.78);
  const sky2 = mix(color, 'white', 0.35);
  const deep = mix(color, 'black', 0.45);
  const sunX = 250 + r() * 700;
  const sunY = 150 + r() * 160;
  const sunR = 70 + r() * 70;
  let motif = '';
  if (kind === 0) {
    motif = [0, 1, 2, 3].map(i => `<circle cx="${sunX}" cy="${sunY}" r="${sunR + 46 + i * 44}" fill="none" stroke="#fff" stroke-opacity="${0.32 - i * 0.07}" stroke-width="2"/>`).join('');
  } else if (kind === 1) {
    for (let i = 0; i < 26; i++) motif += `<circle cx="${(r() * 1200).toFixed(0)}" cy="${(r() * 300).toFixed(0)}" r="${(1.5 + r() * 3.5).toFixed(1)}" fill="#fff" fill-opacity="${(0.4 + r() * 0.5).toFixed(2)}"/>`;
  } else if (kind === 2) {
    const x = 120 + r() * 900;
    motif = `<path d="M${x} 430 q 40 -120 18 -210" stroke="${deep}" stroke-width="10" fill="none" stroke-linecap="round"/>`
      + [0, 1, 2, 3, 4].map(i => `<path d="M${x + 18} 222 q ${-90 + i * 45} ${-40 + Math.abs(i - 2) * 22} ${-150 + i * 75} ${10 + Math.abs(i - 2) * 30}" stroke="${deep}" stroke-width="12" fill="none" stroke-linecap="round"/>`).join('')
      + `<ellipse cx="${x + 10}" cy="440" rx="160" ry="26" fill="${mix(color, 'white', 0.55)}"/>`;
  } else {
    motif = [0, 1, 2].map(i => `<path d="M${-100 + i * 60} ${120 + i * 70} C 300 ${20 + i * 40}, 700 ${260 + i * 30}, 1300 ${90 + i * 60}" stroke="#fff" stroke-opacity="${0.35 - i * 0.08}" stroke-width="${3 - i * 0.6}" fill="none"/>`).join('');
  }
  const p = r() * 6;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient>
<radialGradient id="g" cx="${(sunX / 12).toFixed(1)}%" cy="${(sunY / 6.75).toFixed(1)}%" r="40%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
<rect width="1200" height="675" fill="url(#s)"/><rect width="1200" height="675" fill="url(#g)"/>
<circle cx="${sunX.toFixed(0)}" cy="${sunY.toFixed(0)}" r="${sunR.toFixed(0)}" fill="#fff" fill-opacity=".9"/>
${motif}
<path d="${wave(420, 14, p)}" fill="${mix(color, 'white', 0.2)}" fill-opacity=".85"/>
<path d="${wave(480, 18, p + 1.7)}" fill="${color}"/>
<path d="${wave(560, 16, p + 3.1)}" fill="${mix(color, 'black', 0.25)}"/>
<path d="${wave(620, 12, p + 4.4)}" fill="${deep}"/>
</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
