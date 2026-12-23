// "Telegram writing bot" panel in My profile. A writer can link up to five
// Telegram accounts (each with a one-time code), sees every linked account
// with its name, @username and Telegram number, and can unlink any one of
// them. Every result is shown in the panel and read out.
import { app, canPublish } from '../app.js';
import { esc, icon, fmtDate, confirmDialog, copyText } from '../ui.js';
import { t } from '../i18n.js';

const MAX_ACCOUNTS = 5;

// The account's full name, or nothing when it has none.
const fullName = a => [a.first_name, a.last_name].filter(Boolean).join(' ').trim();
// A short way to name the account in buttons and messages.
const shortName = a => fullName(a) || (a.username ? '@' + a.username : t('tg_number', { id: a.telegram_user_id }));
// The name with the Telegram number, so the right account is always clear.
const nameWithNumber = a => (fullName(a) || a.username ? `${shortName(a)} (${t('tg_number', { id: a.telegram_user_id })})` : shortName(a));

export async function telegramPanel(panel) {
  const bot = await app.store.telegramBot();
  const head = `<h2>${esc(t('tg_bot'))}</h2><p class="hint">${esc(t('tg_bot_intro'))}</p>`;
  const openBot = (start = '') => `<a class="btn" href="https://t.me/${esc(bot)}${start ? '?start=' + esc(start) : ''}" target="_blank" rel="noopener">${icon('share')}<span>${esc(t('tg_open_bot'))}</span></a>`;
  const result = '<p class="inline-result" role="status" data-tg-result></p>';
  let accounts = [];

  const say = (cls, text) => {
    const box = panel.querySelector('[data-tg-result]');
    box.className = 'inline-result ' + cls;
    box.textContent = text;
  };

  const row = a => `
    <li class="tg-account">
      <dl>
        <div><dt>${esc(t('tg_name'))}</dt><dd>${fullName(a) ? `<span dir="auto">${esc(fullName(a))}</span>` : esc(t('tg_no_name'))}</dd></div>
        <div><dt>${esc(t('tg_username'))}</dt><dd>${a.username ? `<span dir="ltr">@${esc(a.username)}</span>` : esc(t('tg_no_username'))}</dd></div>
        <div><dt>${esc(t('tg_id'))}</dt><dd dir="ltr">${esc(a.telegram_user_id)}</dd></div>
        <div><dt>${esc(t('tg_linked_on'))}</dt><dd>${esc(fmtDate(a.linked_at))}</dd></div>
      </dl>
      <button type="button" class="btn small danger" data-tg="unlink" data-id="${esc(a.telegram_user_id)}">${icon('trash')}<span>${esc(t('tg_unlink_one', { who: shortName(a) }))}</span></button>
    </li>`;

  const draw = () => {
    if (!bot) { panel.innerHTML = `${head}<p>${esc(t('tg_not_ready'))}</p>`; return; }
    panel.innerHTML = `${head}
      ${accounts.length ? `
        <h3 id="tg-list-h">${esc(t('tg_linked_accounts', { n: accounts.length }))}</h3>
        <ul class="tg-accounts" aria-labelledby="tg-list-h">${accounts.map(row).join('')}</ul>
        <p>${esc(t(canPublish() ? 'tg_how_publish' : 'tg_how_review'))}</p>` : `<p>${esc(t('tg_none_linked'))}</p>`}
      <div class="row-btns">
        ${accounts.length < MAX_ACCOUNTS
          ? `<button type="button" class="btn ${accounts.length ? '' : 'primary'}" data-tg="code">${icon('plus')}<span>${esc(t(accounts.length ? 'tg_link_another' : 'tg_link'))}</span></button>`
          : `<p class="hint">${esc(t('tg_max', { n: MAX_ACCOUNTS }))}</p>`}
        ${accounts.length ? openBot() : ''}
      </div>
      ${result}`;
  };

  try { accounts = await app.store.telegramAccounts(); } catch { accounts = []; }
  draw();

  panel.addEventListener('click', async e => {
    const btn = e.target.closest('[data-tg]');
    if (!btn) return;
    const act = btn.dataset.tg;
    try {
      if (act === 'code') {
        const code = await app.store.telegramCode();
        // Tapping the code, or Copy code, copies it.
        panel.innerHTML = `${head}<p class="tg-code" tabindex="-1" data-tg="copy" data-code="${esc(code)}">${esc(t('tg_code_text', { code: code.split('').join(' '), bot }))}</p>
          <div class="row-btns"><button type="button" class="btn" data-tg="copy" data-code="${esc(code)}">${icon('copy')}<span>${esc(t('copy_code'))}</span></button>${openBot(code)}<button type="button" class="btn primary" data-tg="check">${esc(t('tg_check'))}</button></div>${result}`;
        panel.querySelector('.tg-code').focus();
      } else if (act === 'copy') {
        await copyText(btn.dataset.code, 'code');
      } else if (act === 'check') {
        const before = accounts.length;
        accounts = await app.store.telegramAccounts();
        if (accounts.length <= before) { say('error', t('tg_not_yet')); return; }
        draw();
        say('ok', t('tg_linked_done', { who: shortName(accounts[accounts.length - 1]) }));
      } else if (act === 'unlink') {
        const a = accounts.find(x => String(x.telegram_user_id) === btn.dataset.id);
        if (!a) return;
        if (!(await confirmDialog(t('tg_unlink_confirm', { who: nameWithNumber(a) }), t('tg_unlink'), true))) return;
        await app.store.telegramUnlink(a.telegram_user_id);
        accounts = await app.store.telegramAccounts();
        draw();
        say('ok', t('tg_unlinked', { who: shortName(a) }));
        const h = panel.querySelector('h2');
        h.setAttribute('tabindex', '-1');
        h.focus();
      }
    } catch { say('error', t('tg_failed')); }
  });
}
