// When an article goes live: post it to the Telegram channels, notify
// readers who turned notifications on, and have it read aloud in the
// writer's own voice when they set one up. Each happens once per article and
// does nothing when it is not set up or is switched off in Site settings.
import { announce as toTelegram, dueArticles as dueTelegram } from './telegram.js';
import { notifyReaders, duePushArticles } from './push.js';
import { readAloud } from './voice.js';

export async function announceAll(postId, siteUrl) {
  const [telegram, push, voice] = await Promise.all([toTelegram(postId, siteUrl), notifyReaders(postId, siteUrl), readAloud(postId, siteUrl)]);
  return { telegram, push, voice };
}

// Live articles (scheduled ones whose time has come) not yet announced.
export async function dueArticles() {
  return [...new Set([...(await dueTelegram()), ...(await duePushArticles())])];
}
