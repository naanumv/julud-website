// Every 15 minutes: announces scheduled articles whose time has come, on the
// Telegram and Viber channels and to readers with notifications on (articles
// published with "Right away" are announced at once). One at a time, oldest
// first, so each channel shows them in the order they went live.
import { announceAll, dueArticles } from '../shared/announce.js';

export default async () => {
  if (!process.env.URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  for (const id of await dueArticles()) await announceAll(id, process.env.URL);
};

export const config = { schedule: '*/15 * * * *' };
