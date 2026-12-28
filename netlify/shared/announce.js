// When an article goes live: post it to the Telegram channels and the Viber
// channel, notify readers who turned notifications on, and have it read
// aloud in the writer's own voice when they set one up. Each happens once per article and
// does nothing when it is not set up or is switched off in Site settings.
import { announce as toTelegram, dueArticles as dueTelegram } from './telegram.js';
import { notifyReaders, duePushArticles } from './push.js';
import { readAloud } from './voice.js';
import { announceViber, dueViber } from './viber.js';

export async function announceAll(postId, siteUrl) {
  const [telegram, viber, push, voice] = await Promise.all([toTelegram(postId, siteUrl), announceViber(postId, siteUrl), notifyReaders(postId, siteUrl), readAloud(postId, siteUrl)]);
  return { telegram, viber, push, voice };
}

// Live articles (scheduled ones whose time has come) not yet announced,
// oldest first, so channels get them in the order they went live and the
// newest ends up last.
export async function dueArticles() {
  const rows = [...(await dueTelegram()), ...(await dueViber()), ...(await duePushArticles())];
  const when = new Map(rows.map(r => [r.id, r.published_at]));
  return [...when.keys()].sort((a, b) => new Date(when.get(a)) - new Date(when.get(b)));
}
