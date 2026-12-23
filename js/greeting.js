// A short line at the top of the home page that changes with the time of day
// where the reader is, picked at random from a few for each part of the day.
import { t } from './i18n.js';
import { esc, icon } from './ui.js';

const PARTS = [
  // [from hour, key, icon, how many lines]
  [0, 'late', 'star', 3], [4, 'dawn', 'sun', 3], [6, 'early', 'sun', 3], [9, 'morning', 'sun', 3],
  [12, 'afternoon', 'sun', 3], [16, 'evening', 'sun', 3], [19, 'night', 'star', 3],
];

export function greetingHtml(now = new Date()) {
  const h = now.getHours();
  const [, key, ic, count] = [...PARTS].reverse().find(([from]) => h >= from);
  const n = 1 + Math.floor(Math.random() * count);
  return `<p class="greeting greet-${key}">${icon(ic)}<span>${esc(t(`greet_${key}_${n}`))}</span></p>`;
}
