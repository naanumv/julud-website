// Tiny router. On the live site, addresses are clean paths such as
// /article/my-story (good for Google and for sharing). In preview mode,
// where there is no server, the same routes live after the # sign.

const routes = [];
let mode = 'path';
let onRoute = () => {};

export function setRouting(newMode, handler) {
  mode = newMode;
  onRoute = handler;
  window.addEventListener(mode === 'hash' ? 'hashchange' : 'popstate', () => onRoute(current()));
}

export function route(pattern, view) {
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ rx, keys, view });
}

// Build a link for a path, e.g. url('/article/abc').
export function url(path) {
  if (mode === 'path') return path;
  const [p, q] = path.split('?');
  const name = p.replace(/^\//, '').split('/').filter(Boolean).join('--');
  const query = q ? '--q--' + encodeURIComponent(new URLSearchParams(q).get('q') || '') : '';
  return '#' + (name || 'home') + query;
}

// Addresses are matched without regard to capital letters or a stray dot or
// space at the end, so a typed "/Login" or "/login." still opens the page.
function tidy(path) {
  try { path = decodeURI(path); } catch { /* keep it as it is */ }
  return path.replace(/[\s.]+$/, '').toLowerCase() || '/';
}

export function current() {
  let path = tidy(location.pathname);
  let query = new URLSearchParams(location.search);
  if (mode === 'hash') {
    const raw = decodeURIComponent(location.hash.slice(1) || 'home');
    const [name, q] = raw.split('--q--');
    path = name === 'home' ? '/' : tidy('/' + name.split('--').join('/'));
    query = new URLSearchParams(q !== undefined ? { q } : {});
  }
  for (const r of routes) {
    const m = path.match(r.rx);
    if (m) return { view: r.view, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])), query, path };
  }
  return { view: null, params: {}, query, path };
}

export function go(path, replace = false) {
  if (mode === 'hash') {
    const target = url(path);
    if (location.hash === target || (!location.hash && target === '#home')) onRoute(current());
    else if (replace) { history.replaceState(null, '', target); onRoute(current()); }
    else location.hash = target;
    return;
  }
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  onRoute(current());
}

// Follow internal links without reloading the page.
export function interceptLinks() {
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const href = a.getAttribute('href');
    if (mode === 'path' && href.startsWith('/') && !href.startsWith('//') && !/\.(xml|txt)$/.test(href)) {
      e.preventDefault();
      go(href);
    }
  });
}
