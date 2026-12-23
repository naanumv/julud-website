// "Install Juloodh": puts the site on the phone's home screen as an app.
// One button in the main menu, always there until it is installed, and a
// small bar at the bottom from a reader's second visit on (Not now hides it
// for good). Uses the browser's own install question where it has one;
// otherwise says how to add it from the browser's menu.
import { app, siteName } from './app.js';
import { t } from './i18n.js';
import { esc, icon, modal, toast, local } from './ui.js';

let deferred = null;
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const installed = () => local.get('app-installed', false) || window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const live = () => app.store?.mode === 'live';

// Counted once per visit (a visit = until the tab is closed).
function countVisit() {
  try {
    if (sessionStorage.getItem('visit-counted')) return;
    sessionStorage.setItem('visit-counted', '1');
  } catch { return; }
  local.set('visits', local.get('visits', 0) + 1);
}

// Listening starts before the page is drawn, because the browser may offer
// installing at any moment.
export function startInstall() {
  if (!('serviceWorker' in navigator)) return;
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
    refresh();
  });
  addEventListener('appinstalled', () => {
    deferred = null;
    local.set('app-installed', true);
    refresh();
    toast(t('install_done', { name: siteName() }));
  });
}

// After the settings load: register the (small) worker so browsers can
// install the site, count the visit and show what fits.
export function setupInstall() {
  if (!live()) return;
  navigator.serviceWorker?.register('/sw.js', { scope: '/' }).catch(() => {});
  countVisit();
  refresh();
}

export async function install() {
  if (deferred) {
    const prompt = deferred;
    deferred = null;
    prompt.prompt();
    const { outcome } = await prompt.userChoice.catch(() => ({}));
    if (outcome === 'accepted') local.set('app-installed', true);
    refresh();
    return;
  }
  const name = siteName();
  modal({
    title: t('install_title', { name }),
    body: `<ol class="install-steps">${(isIos() ? ['install_ios_1', 'install_ios_2', 'install_ios_3'] : ['install_android_1', 'install_android_2', 'install_android_3'])
      .map(k => `<li>${esc(t(k, { name }))}</li>`).join('')}</ol>`,
  });
}

// The menu button and the bottom bar follow the current state.
export function refresh() {
  const show = live() && !installed();
  document.querySelectorAll('[data-install-item]').forEach(li => { li.hidden = !show; });
  const bar = document.getElementById('install-bar');
  const wantBar = show && (deferred || isIos()) && local.get('visits', 0) >= 2 && !local.get('install-bar-done')
    && !/^\/(studio|login)/.test(location.pathname);
  if (!wantBar) { bar?.remove(); return; }
  if (bar) return;
  const el = document.createElement('section');
  el.id = 'install-bar';
  el.className = 'install-bar';
  el.setAttribute('aria-labelledby', 'install-bar-h');
  el.innerHTML = `<span class="install-ico" aria-hidden="true">${icon('download')}</span>
    <div class="install-text"><h2 id="install-bar-h">${esc(t('install_app', { name: siteName() }))}</h2><p>${esc(t('install_bar_text'))}</p></div>
    <div class="row-btns"><button type="button" class="btn primary" data-act="install">${esc(t('install'))}</button>
    <button type="button" class="btn ghost" data-act="not-now">${esc(t('not_now'))}</button></div>`;
  el.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'install') await install();
    if (act === 'not-now') {
      local.set('install-bar-done', true);
      el.remove();
      document.getElementById('main')?.focus?.();
      toast(t('install_later'));
    }
  });
  document.body.append(el);
}
