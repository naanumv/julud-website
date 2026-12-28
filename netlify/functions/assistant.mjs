// The writing helper's background work (see netlify/shared/assistant.js). The
// Telegram bot hands each request here; it can take a minute, so it runs in
// the background and sends its answer to the writer in Telegram itself.
import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { jobSecret, runHelper } from '../shared/assistant.js';

function fromBot(req) {
  const a = Buffer.from(req.headers.get('x-helper-secret') || ''), b = Buffer.from(jobSecret());
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async req => {
  if (req.method !== 'POST' || !process.env.TELEGRAM_BOT_TOKEN || !fromBot(req)) return;
  const job = await req.json().catch(() => null);
  if (!job?.telegram_user_id || !job?.chat_id) return;
  try {
    await runHelper(job, (process.env.URL || new URL(req.url).origin).replace(/\/$/, ''));
  } catch (err) {
    console.error('writing helper', err);
  }
};

export const config = { path: '/api/assistant', background: true };
