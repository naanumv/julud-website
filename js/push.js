// Reader notifications for new articles (web push). Nothing is asked until
// the reader presses a button; the browser's own permission question only
// appears after that press. Works on the live site only.
import { app, nameOf, sectionName } from './app.js';
import { t } from './i18n.js';
import { esc, icon, toast, modal, local } from './ui.js';

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const keyBytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

// The site's public notification key, asked once per visit; empty when
// notifications are not set up.
let siteKey;
const serverKey = () => (siteKey ??= fetch('/api/push').then(r => r.json()).then(d => (d.ready && d.key) || '').catch(() => ''));

// 'hidden' | 'ios-install' | 'blocked' | 'on' | 'off'
export async function pushState() {
  if (app.store.mode !== 'live' || app.settings?.push_on === false || !(await serverKey())) return 'hidden';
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
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(await serverKey()) });
  try { await send({ action: 'subscribe', subscription: sub.toJSON() }); } catch (err) { await sub.unsubscribe(); throw err; }
  return true;
}

// The reader's choices, kept on the server with their subscription. null
// means all (so new sections and writers are included).
const ALL = { sections: null, writers: null, follows: [] };

async function mySubscription() {
  const sub = (await currentSubscription())?.toJSON();
  return sub ? { endpoint: sub.endpoint, auth: sub.keys?.auth } : null;
}

export async function getChoices() {
  const me = await mySubscription();
  if (!me) return null;
  try {
    const res = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'get', ...me }) });
    return res.ok ? { ...ALL, ...(await res.json()) } : { ...ALL };
  } catch { return { ...ALL }; }
}

async function saveChoices(choices) {
  const me = await mySubscription();
  if (me) await send({ action: 'prefs', ...me, sections: choices.sections, writers: choices.writers, follows: choices.follows || [] });
}

// Every article by this writer reaches the reader: followed from the profile,
// or every section and this writer ticked.
export const hearsAllOf = (c, id) => !!c && (c.follows.includes(id) || (c.sections === null && (c.writers === null || c.writers.includes(id))));

// One expandable list of tick boxes: "All ..." first, then each item.
function pickList(name, title, allLabel, items, chosen) {
  const isAll = chosen === null;
  return `<details class="pick-list" data-pick="${name}">
    <summary><span class="pick-title">${esc(title)}</span><span class="sr-only">, </span><span class="pick-count" data-count></span>${icon('chevron', 'pick-chev')}</summary>
    <fieldset><legend class="sr-only">${esc(title)}</legend>
      <label class="pick-row pick-all"><input type="checkbox" data-all ${isAll ? 'checked' : ''}><span>${esc(allLabel)}</span></label>
      ${items.map(i => `<label class="pick-row"><input type="checkbox" value="${esc(i.id)}" ${isAll || chosen.includes(i.id) ? 'checked' : ''}><span dir="auto">${esc(i.label)}</span></label>`).join('')}
    </fieldset></details>`;
}

// The two lists (sections and writers). Opens after notifications are turned
// on, and from "Choose what you hear about".
export async function openChoices() {
  const [current, writers] = await Promise.all([getChoices(), app.store.listWriters().catch(() => [])]);
  if (!current) return;
  const lists = {
    sections: app.sections.map(s => ({ id: s.id, label: sectionName(s) })),
    writers: writers.map(w => ({ id: w.id, label: nameOf(w) })),
  };
  const read = dlg => {
    const out = {};
    for (const name of ['sections', 'writers']) {
      const box = dlg.querySelector(`[data-pick="${name}"]`);
      const ticked = [...box.querySelectorAll('input[value]')].filter(i => i.checked).map(i => i.value);
      out[name] = ticked.length === lists[name].length ? null : ticked;
    }
    return out;
  };
  const result = await modal({
    title: t('push_choices_title'),
    body: `<p class="hint">${esc(t('push_choices_text'))}</p>
      ${pickList('sections', t('push_sections'), t('push_all_sections'), lists.sections, current.sections)}
      ${pickList('writers', t('push_writers'), t('push_all_writers'), lists.writers, current.writers)}`,
    actions: [{ label: t('cancel'), value: null }, { label: t('save'), value: dlg => read(dlg), kind: 'primary' }],
    onOpen: dlg => {
      const paint = box => {
        const boxes = [...box.querySelectorAll('input[value]')];
        const n = boxes.filter(i => i.checked).length;
        box.querySelector('[data-all]').checked = n === boxes.length;
        box.querySelector('[data-count]').textContent = n === boxes.length ? t('push_all_chosen') : t('push_n_of', { n, total: boxes.length });
      };
      dlg.querySelectorAll('[data-pick]').forEach(box => {
        paint(box);
        box.addEventListener('change', e => {
          if (e.target.matches('[data-all]')) box.querySelectorAll('input[value]').forEach(i => { i.checked = e.target.checked; });
          paint(box);
        });
      });
    },
  });
  if (!result) return;
  try {
    await saveChoices({ ...result, follows: current.follows });
    toast(t('push_choices_saved'));
  } catch { toast(t('push_failed'), 'error'); }
}

// The bell on a writer's profile: hear about every article they publish.
export async function mountFollow(box, author) {
  if (!box) return;
  const state = await pushState();
  if (!['on', 'off'].includes(state)) { box.innerHTML = ''; return; }
  const name = nameOf(author);
  let choices = state === 'on' ? await getChoices() : null;
  const paint = () => {
    const on = hearsAllOf(choices, author.id);
    box.innerHTML = `<button type="button" class="btn bell-btn ${on ? 'on' : ''}" aria-pressed="${on}">${icon(on ? 'bell' : 'belloff')}<span>${esc(t('follow_writer', { name }))}</span></button>`;
  };
  paint();
  box.onclick = async e => {
    if (!e.target.closest('.bell-btn')) return;
    try {
      if (!choices) {
        if (!(await turnOn())) { if (Notification.permission === 'denied') toast(t('push_blocked'), 'error'); return; }
        choices = { ...ALL };
        mountPushControl(document.querySelector('[data-push-control]'));
      }
      const on = !hearsAllOf(choices, author.id);
      if (on) {
        choices.follows = [...new Set([...choices.follows, author.id])];
        if (choices.writers) choices.writers = [...new Set([...choices.writers, author.id])];
      } else {
        choices.follows = choices.follows.filter(x => x !== author.id);
        const everyone = choices.writers || (await app.store.listWriters()).map(w => w.id);
        choices.writers = everyone.filter(x => x !== author.id);
      }
      await saveChoices(choices);
      paint();
      box.querySelector('.bell-btn').focus();
      toast(t(on ? 'follow_on' : 'follow_off', { name }));
    } catch { toast(t('push_failed'), 'error'); }
  };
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
    'ios-install': `<p class="hint">${icon('bell')} ${esc(t('push_ios_hint'))}</p>`,
    blocked: `<p class="hint">${icon('belloff')} ${esc(t('push_blocked'))}</p>`,
    on: `<p class="hint">${icon('bell')} ${esc(t('push_is_on'))}</p><div class="row-btns"><button type="button" class="btn ghost" data-push="choose">${icon('list')}<span>${esc(t('push_choose'))}</span></button><button type="button" class="btn ghost" data-push="off">${icon('belloff')}<span>${esc(t('push_turn_off'))}</span></button></div>`,
    off: `<button type="button" class="btn ghost" data-push="on">${icon('bell')}<span>${esc(t('push_turn_on'))}</span></button>`,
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
    if (what === 'choose') { await openChoices(); return; }
    if (what === 'on') {
      if (await turnOn()) toast(t('push_enabled'));
      else if (Notification.permission === 'denied') { toast(t('push_blocked'), 'error'); return; } else return;
      after();
      // Straight away, let them choose sections and writers (all to start).
      await openChoices();
      return;
    } else if (what === 'off') {
      await turnOff();
      toast(t('push_disabled'));
    }
    after();
  } catch { toast(t('push_failed'), 'error'); }
}
