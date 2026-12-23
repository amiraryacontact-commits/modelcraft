/**
 * "5 minutes ago"-style text in the page's language: the recovery list (app-autosave.js) and the start screen's recent files
 * (host.js). Some browsers name Azerbaijani as a language they know but have no words for it ("-6 min", "2026 M12 23"), so
 * those words are kept here.
 *
 *   whenText(t, now, locale, { days, time })   days: up to a week ago in days; time: the time of day beside an older date
 */
const UNITS = { minute: 'dəqiqə', hour: 'saat', day: 'gün' };
const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];
const isAz = (locale) => /^az\b/i.test(String(locale || ''));

function ago(n, unit, locale) {
  if (!isAz(locale)) return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(n, unit);
  if (!n) return unit === 'day' ? 'bu gün' : 'indi';
  if (unit === 'day' && n === -1) return 'dünən';
  return `${Math.abs(n)} ${UNITS[unit]} ${n < 0 ? 'əvvəl' : 'sonra'}`;
}

function dateText(t, locale, time) {
  const d = new Date(t);
  if (!isAz(locale)) return time ? d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : d.toLocaleDateString(locale, { dateStyle: 'medium' });
  const two = (x) => String(x).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` + (time ? `, ${two(d.getHours())}:${two(d.getMinutes())}` : '');
}

export function whenText(t, now = Date.now(), locale, { days = false, time = true } = {}) {
  const diff = Math.round((t - now) / 1000), abs = Math.abs(diff);
  try {
    if (abs < 45) return ago(0, 'second', locale);
    if (abs < 3600) return ago(Math.round(diff / 60), 'minute', locale);
    if (abs < 86400) return ago(Math.round(diff / 3600), 'hour', locale);
    if (days && abs < 7 * 86400) return ago(Math.round(diff / 86400), 'day', locale);
    return dateText(t, locale, time);
  } catch { return new Date(t).toLocaleString(); }
}
