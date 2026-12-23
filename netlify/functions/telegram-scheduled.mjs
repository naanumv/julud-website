// Every 15 minutes: posts scheduled articles whose time has come to the
// Telegram channel (articles published with "Right away" are posted at once).
import { announce, dueArticles, telegramReady } from '../shared/telegram.js';

export default async () => {
  if (!telegramReady() || !process.env.URL) return;
  for (const id of await dueArticles()) await announce(id, process.env.URL);
};

export const config = { schedule: '*/15 * * * *' };
