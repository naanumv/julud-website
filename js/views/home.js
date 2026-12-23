// Home page, kept simple for readers: the main story with the latest
// headlines, "continue reading", more articles, the topics to browse,
// most-read, and a short "about" card.
import { app, avatar, session, sectionName, pageTitle, setMeta, pick, sectionById, coverOf, nameOf } from '../app.js';
import { card, grid, meta, emptyState } from './cards.js';
import { esc, icon } from '../ui.js';
import { t } from '../i18n.js';
import { url } from '../router.js';
import { continueReading } from '../reader.js';
import { greetingHtml } from '../greeting.js';
import { linkifyContacts } from '../contact.js';

export async function homeView(main) {
  setMeta('');
  const [{ items }, week] = await Promise.all([
    app.store.listPosts({ limit: 60 }),
    app.store.topWeek(8).catch(() => []),
  ]);
  if (!items.length) {
    main.innerHTML = `<h1 class="sr-only" tabindex="-1">${esc(app.settings.site_name)}</h1>`
      + emptyState(t('no_articles_yet'), t('no_articles_yet_text'), session() ? `<a class="btn primary" href="${url('/studio/write')}">${icon('edit')}<span>${esc(t('write_first'))}</span></a>` : '');
    return;
  }
  // On the home page each article shows once, in this order of priority:
  // the main story, most read this week, latest, then more. (Section, writer,
  // search and saved pages still list every article.)
  const lead = items.find(p => p.is_featured) || items[0];
  const used = new Set([lead.id]);
  const take = (list, n) => list.filter(p => !used.has(p.id)).slice(0, n).map(p => (used.add(p.id), p));
  const popular = take(week, 4);
  const latest = take(items, 5);
  const resume = continueReading();
  const more = take(items, 6);
  const topics = app.sections.filter(sec => sec.in_menu).map(sec => ({ sec, n: items.filter(p => p.section_id === sec.id).length })).filter(x => x.n);

  const leadSection = sectionById(lead.section_id);
  main.innerHTML = `
  <h1 class="sr-only" tabindex="-1">${esc(app.settings.site_name)}: ${esc(pick(app.settings, 'tagline'))}</h1>
  <div class="band greet-band">${greetingHtml()}</div>
  <section class="hero band ${latest.length ? '' : 'solo'}" aria-label="${esc(t('top_stories'))}" style="--c:${esc(leadSection?.color || 'var(--brand)')}">
    <div class="hero-main">
      ${card(lead, 'hero', { headingLevel: 2 })}
    </div>
    ${latest.length ? `<aside class="hero-side" aria-labelledby="latest-h">
      <h2 id="latest-h" class="side-title">${icon('clock')}<span>${esc(t('latest'))}</span></h2>
      <ol class="latest">
        ${latest.map(p => `<li>${card(p, 'mini', { headingLevel: 3, showExcerpt: false })}</li>`).join('')}
      </ol>
    </aside>` : ''}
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
  ${more.length ? `
  <section class="band" aria-labelledby="more-h">
    <h2 id="more-h" class="band-title">${esc(t('more_articles'))}</h2>
    ${grid(more, 'medium', { headingLevel: 3 })}
  </section>` : ''}
  ${topics.length ? `
  <section class="band" aria-labelledby="topics-h">
    <h2 id="topics-h" class="band-title">${esc(t('browse_topics'))}</h2>
    <ul class="topic-tiles">
      ${topics.map(({ sec, n }) => `<li style="--c:${esc(sec.color)}"><a href="${url('/section/' + sec.slug)}">
        <span class="tt-name">${esc(sectionName(sec))}</span>
        ${pick(sec, 'description') ? `<span class="tt-text">${esc(pick(sec, 'description'))}</span>` : ''}
        <span class="tt-count">${esc(t('n_articles', { n }))}</span>${icon('arrow', 'flip')}</a></li>`).join('')}
    </ul>
  </section>` : ''}
  <section class="band duo ${popular.length >= 2 ? '' : 'solo'}">
    ${popular.length >= 2 ? `<div class="popular" aria-labelledby="pop-h">
      <h2 id="pop-h" class="side-title">${icon('star')}<span>${esc(t('most_read_week'))}</span></h2>
      <ol class="ranked">
        ${popular.map(p => `
          <li style="--c:${esc(sectionById(p.section_id)?.color || 'var(--brand)')}">
            <img src="${esc(coverOf(p))}" alt="" loading="lazy">
            <div>
              <h3 lang="${p.lang}" dir="${p.lang === 'dv' ? 'rtl' : 'ltr'}"><a class="stretch" href="${url('/article/' + p.slug)}">${esc(p.title)}</a></h3>
              ${meta(p, { author: false })}
            </div>
          </li>`).join('')}
      </ol>
    </div>` : ''}
    <div class="about-card">
      <h2>${esc(t('about_this_site'))}</h2>
      ${app.owner ? `<div class="about-owner">${avatar(app.owner, 'hero-photo', app.owner.avatar_url ? t('photo_of', { name: nameOf(app.owner) }) : '')}<p><a class="about-name" href="${url('/author/' + app.owner.id)}">${esc(nameOf(app.owner))}</a>${app.owner.bio ? `<span data-contacts>${esc(app.owner.bio)}</span>` : ''}</p></div>` : ''}
      ${pick(app.settings, 'about') ? `<p>${esc(pick(app.settings, 'about'))}</p>` : ''}
      <div class="about-links">
        ${app.pages.filter(p => p.in_menu || p.in_footer).slice(0, 3).map(p => `<a class="btn ghost" href="${url('/page/' + p.slug)}">${esc(pageTitle(p))}</a>`).join('')}
        <a class="btn ghost" href="${url('/saved')}">${icon('bookmark')}<span>${esc(t('saved_articles'))}</span></a>
      </div>
    </div>
  </section>`;
  main.querySelectorAll('[data-contacts]').forEach(linkifyContacts);
}
