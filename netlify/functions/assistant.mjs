// The writing helper's background work (see netlify/shared/assistant.js). The
// Telegram bot and the Studio hand each request here; it can take a minute,
// so it runs in the background. Answers go to Telegram, or into the Studio
// conversation for its page to pick up.
import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { jobSecret, runHelper, runWebHelper } from '../shared/assistant.js';

function fromSite(req) {
  const a = Buffer.from(req.headers.get('x-helper-secret') || ''), b = Buffer.from(jobSecret());
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async req => {
  if (req.method !== 'POST' || !process.env.SUPABASE_SERVICE_ROLE_KEY || !fromSite(req)) return;
  const job = await req.json().catch(() => null);
  const base = (process.env.URL || new URL(req.url).origin).replace(/\/$/, '');
  try {
    if (job?.web) await runWebHelper(job.web, base);
    else if (job?.telegram_user_id && job?.chat_id) await runHelper(job, base);
  } catch (err) {
    console.error('writing helper', err);
  }
};

export const config = { path: '/api/assistant', background: true };
