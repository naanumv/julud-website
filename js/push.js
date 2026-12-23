// Reader notifications for new articles (web push). Nothing is asked until
// the reader presses a button; the browser's own permission question only
// appears after that press. Works on the live site only.
import { app } from './app.js';
import { t } from './i18n.js';
import { esc, icon, toast, local } from './ui.js';
import { VAPID_PUBLIC_KEY } from './push-key.js';

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const keyBytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

// Whether the server has its notification key (asked once per visit).
let ready;
const serverReady = () => (ready ??= fetch('/api/push').then(r => r.json()).then(d => !!d.ready).catch(() => false));

// 'hidden' | 'ios-install' | 'blocked' | 'on' | 'off'
export async function pushState() {
  if (app.store.mode !== 'live' || app.settings?.push_on === false || !(await serverReady())) return 'hidden';
  if (!supported()) return isIos() && !installed() ? 'ios-install' : 'hidden';
  if (Notification.permission === 'denied') return 'blocked';
  return (await currentSubscription()) ? 'on' : 'off';
}

async function send(body) {
  const res = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error('push');
}

export async function turnOn() {
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  if ((await Notification.requestPermission()) !== 'granted') return false;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
  try { await send({ action: 'subscribe', subscription: sub.toJSON() }); } catch (err) { await sub.unsubscribe(); throw err; }
  return true;
}

export async function turnOff() {
  const sub = await currentSubscription();
  if (!sub) return;
  await send({ action: 'unsubscribe', endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

// The footer control: one button that turns notifications on or off, with a
// line that says where things stand.
export async function mountPushControl(box) {
  if (!box) return;
  const state = await pushState();
  if (state === 'hidden') { box.innerHTML = ''; return; }
  box.innerHTML = {
    'ios-install': `<p class="hint light">${icon('bell')} ${esc(t('push_ios_hint'))}</p>`,
    blocked: `<p class="hint light">${icon('belloff')} ${esc(t('push_blocked'))}</p>`,
    on: `<p class="hint light">${icon('bell')} ${esc(t('push_is_on'))}</p><button type="button" class="btn ghost light" data-push="off">${icon('belloff')}<span>${esc(t('push_turn_off'))}</span></button>`,
    off: `<button type="button" class="btn ghost light" data-push="on">${icon('bell')}<span>${esc(t('push_turn_on'))}</span></button>`,
  }[state];
  box.onclick = e => act(e, () => mountPushControl(box));
}

// A small invitation at the end of an article, until the reader answers it.
export async function mountPushCard(box) {
  if (!box || local.get('push-card-done') || (await pushState()) !== 'off') return;
  box.innerHTML = `<section class="push-card" aria-labelledby="push-card-h">
    <span class="push-bell" aria-hidden="true">${icon('bell')}</span>
    <div><h2 id="push-card-h">${esc(t('push_card_title'))}</h2><p>${esc(t('push_card_text'))}</p>
    <div class="row-btns"><button type="button" class="btn primary" data-push="on">${icon('bell')}<span>${esc(t('push_turn_on'))}</span></button>
    <button type="button" class="btn ghost" data-push="dismiss">${esc(t('push_no_thanks'))}</button></div></div></section>`;
  box.onclick = e => act(e, () => { local.set('push-card-done', true); box.innerHTML = ''; mountPushControl(document.querySelector('[data-push-control]')); });
}

async function act(e, after) {
  const what = e.target.closest('[data-push]')?.dataset.push;
  if (!what) return;
  try {
    if (what === 'on') {
      if (await turnOn()) toast(t('push_enabled'));
      else if (Notification.permission === 'denied') toast(t('push_blocked'), 'error');
      else return;
    } else if (what === 'off') {
      await turnOff();
      toast(t('push_disabled'));
    }
    after();
  } catch { toast(t('push_failed'), 'error'); }
}
