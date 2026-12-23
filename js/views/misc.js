// Free pages (About, Contact...), the sign-in page and "page not found".
import { app, setMeta, session } from '../app.js';
import { sanitizeHtml, markBlockLanguage } from '../sanitize.js';
import { esc, icon, fmtDate, toast, langOf, htmlToText } from '../ui.js';
import { t, lang } from '../i18n.js';
import { url, go } from '../router.js';
import { coverArt } from '../art.js';
import { linkifyContacts } from '../contact.js';

export function notFoundView(main) {
  setMeta(t('not_found'));
  main.innerHTML = `
  <div class="band center-page">
    <img class="nf-art" src="${esc(coverArt('not-found', '#0b4a5e'))}" alt="">
    <h1 tabindex="-1">${esc(t('not_found'))}</h1>
    <p>${esc(t('not_found_text'))}</p>
    <div class="row-btns">
      <a class="btn primary" href="${url('/')}">${icon('home')}<span>${esc(t('go_home'))}</span></a>
      <a class="btn" href="${url('/search')}">${icon('search')}<span>${esc(t('search'))}</span></a>
    </div>
  </div>`;
}

export async function pageView(main, { slug }) {
  const page = await app.store.getPage(slug);
  if (!page) return notFoundView(main);
  // Show the Dhivehi version when the visitor reads in Dhivehi and one exists.
  const dv = lang() === 'dv' && (page.title_dv || htmlToText(page.body_dv || ''));
  const title = dv ? page.title_dv || page.title : page.title;
  const body = dv ? page.body_dv || page.body : page.body;
  const l = langOf(title + ' ' + htmlToText(body));
  setMeta(title);
  main.innerHTML = `
  <article class="page-view" lang="${l}" dir="${l === 'dv' ? 'rtl' : 'ltr'}">
    <header class="page-hero">
      <img src="${esc(page.cover_url || coverArt('page-' + page.slug, '#0b4a5e'))}" alt="${esc(page.cover_url ? page.cover_alt : '')}">
      <div class="page-hero-in"><h1 tabindex="-1">${esc(title)}</h1></div>
    </header>
    <div class="prose page-prose">${markBlockLanguage(sanitizeHtml(body))}</div>
    <p class="hint page-updated">${esc(t('updated_on', { date: fmtDate(page.updated_at) }))}</p>
  </article>`;
  linkifyContacts(main.querySelector('.page-prose'));
}

export function loginView(main, _params, query) {
  const next = query.get('next') || '/studio';
  if (session()) { go(next, true); return; }
  setMeta(t('sign_in'));
  const demo = app.store.mode === 'demo';
  main.innerHTML = `
  <div class="band auth-page">
    <div class="auth-card">
      <img class="auth-art" src="${esc(coverArt('sign-in', '#0b4a5e'))}" alt="">
      <div class="auth-in">
        <h1 tabindex="-1">${esc(t('sign_in'))}</h1>
        <p class="hint">${esc(t('sign_in_intro'))}</p>
        ${demo ? `
        <div class="demo-box">
          <p><strong>${esc(t('preview_mode'))}</strong> ${esc(t('preview_sign_in_hint'))}</p>
          <div class="row-btns">
            <button type="button" class="btn" data-demo="juloodh@example.com">${esc(t('role_owner'))}</button>
            <button type="button" class="btn" data-demo="aisha@example.com">${esc(t('role_editor'))}</button>
            <button type="button" class="btn" data-demo="hassan@example.com">${esc(t('role_writer'))}</button>
          </div>
        </div>` : ''}
        <form class="stack-form" novalidate>
          <label class="field"><span>${esc(t('email'))}</span><input id="li-email" name="email" type="email" autocomplete="username" required dir="ltr"></label>
          <label class="field"><span>${esc(t('password'))}</span>
            <span class="pw"><input id="li-pass" name="password" type="password" autocomplete="current-password" required dir="ltr">
            <button type="button" class="icon-btn" data-show aria-pressed="false" aria-label="${esc(t('show_password'))}">${icon('eye')}</button></span>
          </label>
          <p class="form-error" role="alert"></p>
          <button class="btn primary wide">${icon('arrow', 'flip')}<span>${esc(t('sign_in'))}</span></button>
          <p class="hint">${icon('check')} ${esc(t('stay_signed_in_hint'))}</p>
        </form>
      </div>
    </div>
  </div>`;
  const form = main.querySelector('form');
  const err = main.querySelector('.form-error');
  async function signIn(email, password) {
    err.textContent = '';
    const btn = form.querySelector('.btn.primary');
    btn.disabled = true;
    try {
      await app.store.signIn(email, password);
      toast(t('welcome_back'));
      go(next, true);
    } catch {
      err.textContent = t('bad_login');
      form.elements.email.focus();
    } finally { btn.disabled = false; }
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!form.elements.email.value.trim() || !form.elements.password.value) { err.textContent = t('fill_email_password'); return; }
    signIn(form.elements.email.value.trim(), form.elements.password.value);
  });
  main.querySelector('[data-show]').addEventListener('click', e => {
    const btn = e.currentTarget;
    const show = form.elements.password.type === 'password';
    form.elements.password.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', show);
    btn.innerHTML = icon(show ? 'eyeoff' : 'eye');
  });
  main.querySelectorAll('[data-demo]').forEach(b => b.addEventListener('click', () => signIn(b.dataset.demo, 'preview')));
}
