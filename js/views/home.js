// Home page: the main story, the latest headlines, every section in its own
// automatic layout, most-read, and "continue reading".
import { app, avatar, session, sectionName, pageTitle, setMeta, pick, sectionById, coverOf } from '../app.js';
import { card, autoLayout, meta, emptyState } from './cards.js';
import { esc, icon } from '../ui.js';
import { t } from '../i18n.js';
import { url } from '../router.js';
import { continueReading } from '../reader.js';
import { linkifyContacts } from '../contact.js';

export async function homeView(main) {
  setMeta('');
  const [{ items }, popular] = await Promise.all([
    app.store.listPosts({ limit: 60 }),
    app.store.listPosts({ limit: 5, order: 'views' }),
  ]);
  if (!items.length) {
    main.innerHTML = `<h1 class="sr-only" tabindex="-1">${esc(app.settings.site_name)}</h1>`
      + emptyState(t('no_articles_yet'), t('no_articles_yet_text'), session() ? `<a class="btn primary" href="${url('/studio/write')}">${icon('edit')}<span>${esc(t('write_first'))}</span></a>` : '');
    return;
  }
  const lead = items.find(p => p.is_featured) || items[0];
  const latest = items.filter(p => p.id !== lead.id).slice(0, 5);
  const resume = continueReading();

  const sectionBlocks = app.sections.filter(s => s.in_menu).map(s => {
    const posts = items.filter(p => p.section_id === s.id).slice(0, 7);
    if (!posts.length) return '';
    return `
    <section class="sec-block band" style="--c:${esc(s.color)}" aria-labelledby="sec-${esc(s.slug)}">
      <header class="sec-head">
        <h2 id="sec-${esc(s.slug)}"><a href="${url('/section/' + s.slug)}">${esc(sectionName(s))}</a></h2>
        <p>${esc(pick(s, 'description'))}</p>
        <a class="more" href="${url('/section/' + s.slug)}">${esc(t('see_all'))}<span class="sr-only"> ${esc(sectionName(s))}</span>${icon('arrow', 'flip')}</a>
      </header>
      ${autoLayout(posts, 3)}
    </section>`;
  }).join('');

  const leadSection = sectionById(lead.section_id);
  main.innerHTML = `
  <h1 class="sr-only" tabindex="-1">${esc(app.settings.site_name)}: ${esc(pick(app.settings, 'tagline'))}</h1>
  <section class="hero band" aria-label="${esc(t('top_stories'))}" style="--c:${esc(leadSection?.color || 'var(--brand)')}">
    <div class="hero-main">
      ${card(lead, 'hero', { headingLevel: 2 })}
    </div>
    <aside class="hero-side" aria-labelledby="latest-h">
      <h2 id="latest-h" class="side-title">${icon('clock')}<span>${esc(t('latest'))}</span></h2>
      <ol class="latest">
        ${latest.map(p => `<li>${card(p, 'mini', { headingLevel: 3, showExcerpt: false })}</li>`).join('')}
      </ol>
    </aside>
  </section>
  ${resume ? `
  <section class="resume band" aria-labelledby="resume-h">
    <div class="resume-card">
      <div>
        <h2 id="resume-h">${esc(t('continue_reading'))}</h2>
        <p lang="${resume.lang}" dir="${resume.lang === 'dv' ? 'rtl' : 'ltr'}">${esc(resume.title)}</p>
        <div class="bar" aria-hidden="true"><span style="width:${resume.pct}%"></span></div>
        <p class="hint">${esc(t('percent_read', { n: resume.pct }))}</p>
      </div>
      <a class="btn primary" href="${url('/article/' + resume.slug)}">${esc(t('continue'))}<span class="sr-only">: ${esc(resume.title)}</span>${icon('arrow', 'flip')}</a>
    </div>
  </section>` : ''}
  ${sectionBlocks}
  <section class="band duo">
    <div class="popular" aria-labelledby="pop-h">
      <h2 id="pop-h" class="side-title">${icon('star')}<span>${esc(t('most_read'))}</span></h2>
      <ol class="ranked">
        ${popular.items.map(p => `
          <li style="--c:${esc(sectionById(p.section_id)?.color || 'var(--brand)')}">
            <img src="${esc(coverOf(p))}" alt="" loading="lazy">
            <div>
              <h3 lang="${p.lang}" dir="${p.lang === 'dv' ? 'rtl' : 'ltr'}"><a class="stretch" href="${url('/article/' + p.slug)}">${esc(p.title)}</a></h3>
              ${meta(p, { author: false })}
            </div>
          </li>`).join('')}
      </ol>
    </div>
    <div class="about-card">
      ${app.owner ? `<div class="about-owner">${avatar(app.owner, 'hero-photo', app.owner.avatar_url ? t('photo_of', { name: app.owner.display_name }) : '')}<p><strong>${esc(app.owner.display_name)}</strong>${app.owner.bio ? `<span data-contacts>${esc(app.owner.bio)}</span>` : ''}</p></div>` : ''}
      <h2>${esc(t('about_this_site'))}</h2>
      ${pick(app.settings, 'about') ? `<p>${esc(pick(app.settings, 'about'))}</p>` : ''}
      <div class="about-links">
        ${app.pages.filter(p => p.in_menu || p.in_footer).slice(0, 3).map(p => `<a class="btn ghost" href="${url('/page/' + p.slug)}">${esc(pageTitle(p))}</a>`).join('')}
        <a class="btn ghost" href="${url('/saved')}">${icon('bookmark')}<span>${esc(t('saved_articles'))}</span></a>
      </div>
    </div>
  </section>`;
  main.querySelectorAll('[data-contacts]').forEach(linkifyContacts);
}
