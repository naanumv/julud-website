// Starts the "Read articles aloud" GitHub workflow (.github/workflows/voice.yml),
// which reads articles in their writer's own voice. Started after an article
// by a writer with "My voice" is published or changed, and when a writer saves
// or removes their voice. Needs GITHUB_TOKEN (allowed to start workflows in
// this site's repository); without it, nothing happens and Listen uses the
// phone's voice. The site's address goes with it, for the channel post's
// buttons.
import { db } from './telegram.js';

const env = name => process.env[name] || '';
const REPO = () => env('GITHUB_REPO') || 'naanumv/julud-website';

export async function startReadAloud(siteUrl) {
  if (!env('GITHUB_TOKEN')) return 'skipped';
  const res = await fetch(`https://api.github.com/repos/${REPO()}/actions/workflows/voice.yml/dispatches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('GITHUB_TOKEN')}`, Accept: 'application/vnd.github+json', 'User-Agent': 'juloodh-site', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: env('GITHUB_BRANCH') || 'main', inputs: { site: siteUrl.replace(/\/$/, '') } }),
  }).catch(() => null);
  return res?.status === 204 ? 'started' : 'failed';
}

// Only for articles whose writer has a voice set up.
// Never stops the rest of publishing if it fails.
export async function readAloud(postId, siteUrl) {
  if (!env('GITHUB_TOKEN') || !env('SUPABASE_SERVICE_ROLE_KEY')) return 'skipped';
  try {
    const [post] = (await db(`posts?id=eq.${encodeURIComponent(postId)}&select=author_id`)) || [];
    if (!post) return 'skipped';
    const [voice] = (await db(`voices?profile_id=eq.${post.author_id}&select=profile_id`)) || [];
    return voice ? await startReadAloud(siteUrl) : 'skipped';
  } catch { return 'failed'; }
}
