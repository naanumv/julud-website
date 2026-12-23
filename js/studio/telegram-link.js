// "Telegram writing bot" panel in My profile: link this writer's Telegram
// account with a one-time code, see that it is linked, or unlink it.
import { app, profile, canPublish } from '../app.js';
import { esc, icon, toast } from '../ui.js';
import { t } from '../i18n.js';

export async function telegramPanel(panel) {
  const bot = await app.store.telegramBot();
  const head = `<h2>${esc(t('tg_bot'))}</h2><p class="hint">${esc(t('tg_bot_intro'))}</p>`;
  const openBot = (start = '') => `<a class="btn" href="https://t.me/${esc(bot)}${start ? '?start=' + esc(start) : ''}" target="_blank" rel="noopener">${icon('share')}<span>${esc(t('tg_open_bot'))}</span></a>`;
  const draw = () => {
    if (!bot) { panel.innerHTML = `${head}<p>${esc(t('tg_not_ready'))}</p>`; return; }
    panel.innerHTML = profile()?.telegram_user_id
      ? `${head}<p class="tg-state">${icon('check')}<strong>${esc(t('tg_linked'))}</strong></p>
         <p>${esc(t(canPublish() ? 'tg_how_publish' : 'tg_how_review'))}</p>
         <div class="row-btns">${openBot()}<button type="button" class="btn ghost" data-tg="unlink">${esc(t('tg_unlink'))}</button></div>`
      : `${head}<div class="row-btns"><button type="button" class="btn primary" data-tg="code">${esc(t('tg_link'))}</button></div>`;
  };
  draw();
  panel.addEventListener('click', async e => {
    const act = e.target.closest('[data-tg]')?.dataset.tg;
    if (!act) return;
    try {
      if (act === 'code') {
        const code = await app.store.telegramCode();
        panel.innerHTML = `${head}<p class="tg-code" tabindex="-1">${esc(t('tg_code_text', { code: code.split('').join(' '), bot }))}</p>
          <div class="row-btns">${openBot(code)}<button type="button" class="btn primary" data-tg="check">${esc(t('tg_check'))}</button></div>`;
        panel.querySelector('.tg-code').focus();
      } else if (act === 'check') {
        await app.store.refreshMe();
        if (!profile()?.telegram_user_id) { toast(t('tg_not_yet'), 'error'); return; }
        draw();
        toast(t('tg_linked_done'));
      } else if (act === 'unlink') {
        await app.store.telegramUnlink();
        await app.store.refreshMe();
        draw();
        toast(t('tg_unlinked'));
      }
    } catch { toast(t('something_wrong'), 'error'); }
  });
}
