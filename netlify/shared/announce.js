// When an article goes live: post it to the Telegram channel and notify
// readers who turned notifications on. Each happens once per article and
// does nothing when it is not set up or is switched off in Site settings.
import { announce as toTelegram, dueArticles as dueTelegram } from './telegram.js';
import { notifyReaders, duePushArticles } from './push.js';

export async function announceAll(postId, siteUrl) {
  const [telegram, push] = await Promise.all([toTelegram(postId, siteUrl), notifyReaders(postId, siteUrl)]);
  return { telegram, push };
}

// Live articles (scheduled ones whose time has come) not yet announced.
export async function dueArticles() {
  return [...new Set([...(await dueTelegram()), ...(await duePushArticles())])];
}
