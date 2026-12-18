/* Analyse des agendas : .ics, JSON et saisie manuelle. Fonctions pures, testées. */

function unfold(icsText) {
  return String(icsText || '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
}

function unescapeIcs(s) {
  return String(s || '').replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();
}

function* icsEvents(icsText) {
  for (const blk of unfold(icsText).split('BEGIN:VEVENT').slice(1)) {
    const sum = blk.match(/^SUMMARY(?:;[^:]*)?:(.*)$/m);
    const dt = blk.match(/^DTSTART(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/m);
    if (!sum || !dt) continue;
    const loc = blk.match(/^LOCATION(?:;[^:]*)?:(.*)$/m);
    yield {
      summary: unescapeIcs(sum[1]),
      location: loc ? unescapeIcs(loc[1]) : '',
      y: Number(dt[1]), m: Number(dt[2]) - 1, d: Number(dt[3]),
      hasTime: Boolean(dt[4]),
      hr: dt[4] ? Number(dt[4]) : 9, mn: dt[5] ? Number(dt[5]) : 0, sc: dt[6] ? Number(dt[6]) : 0,
      utc: dt[7] === 'Z'
    };
  }
}

function eventDate(ev) {
  return ev.hasTime && ev.utc
    ? new Date(Date.UTC(ev.y, ev.m, ev.d, ev.hr, ev.mn, ev.sc))
    : new Date(ev.y, ev.m, ev.d, ev.hr, ev.mn, ev.sc);
}

export function looksLikeCalendar(text) {
  const t = String(text || '');
  return t.includes('BEGIN:VCALENDAR') || t.trim().startsWith('[');
}

/* ---------- Anniversaires ---------- */

export function cleanBirthdayName(rawTitle) {
  const raw = String(rawTitle || '');
  let s = unescapeIcs(raw);
  s = s.replace(/^(anniversaire\s+de\s+|anniversaire\s+d'|anniversaire\s+|birthday\s+of\s+|🎂\s*)/i, '').trim();
  return s.replace(/\s*-\s*anniversaire$/i, '').trim() || raw.trim();
}

export function parseManualBirthdays(text) {
  const list = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.trim().match(/^(\d{1,2})[/-](\d{1,2})\s+(.+?)(?:\s+\(?((?:19|20)\d{2})\)?)?$/);
    if (!m) continue;
    const day = Number(m[1]), month = Number(m[2]), name = m[3].trim();
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && name) {
      list.push({ name, day, month, birthYear: m[4] ? Number(m[4]) : null });
    }
  }
  return list;
}

export function parseIcsBirthdays(icsText, filterMode = 'all') {
  const out = [];
  for (const ev of icsEvents(icsText)) {
    if (filterMode === 'keyword' && !/anniv|🎂|🎉|birthday|fête/i.test(ev.summary)) continue;
    const date = ev.hasTime && ev.utc ? eventDate(ev) : new Date(ev.y, ev.m, ev.d);
    const yr = ev.summary.match(/\b((?:19|20)\d{2})\b/);
    out.push({
      name: cleanBirthdayName(ev.summary.replace(/\(\s*(?:19|20)\d{2}\s*\)/g, '')),
      day: date.getDate(), month: date.getMonth() + 1,
      birthYear: yr ? Number(yr[1]) : null
    });
  }
  return out;
}

export function parseJsonBirthdays(text) {
  return JSON.parse(text).map((it) => ({
    name: cleanBirthdayName(it.name || it.title || 'Contact'),
    day: Number(it.day), month: Number(it.month),
    birthYear: it.year ? Number(it.year) : null
  }));
}

/* ---------- Rendez-vous ---------- */

export function parseManualAppointments(text, now = new Date()) {
  const out = [];
  const curYear = now.getFullYear();
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.trim().match(/^(\d{1,2})[/-](\d{1,2})(?:\s+(\d{1,2})[:h](\d{2}))?\s+([^@]+?)(?:\s*@\s*(.+))?$/i);
    if (!m) continue;
    const day = Number(m[1]), month = Number(m[2]);
    const hour = m[3] ? Number(m[3]) : 9, min = m[4] ? Number(m[4]) : 0;
    const title = String(m[5] || '').trim(), location = String(m[6] || '').trim();
    if (!title || month < 1 || month > 12 || day < 1 || day > 31) continue;
    let date = new Date(curYear, month - 1, day, hour, min, 0);
    if (date.getTime() < now.getTime() - 3600000) date = new Date(curYear + 1, month - 1, day, hour, min, 0);
    out.push({ title, date, location });
  }
  return out;
}

export function parseIcsAppointments(icsText) {
  return Array.from(icsEvents(icsText), (ev) => ({ title: ev.summary, date: eventDate(ev), location: ev.location }));
}

export function parseJsonAppointments(text) {
  return JSON.parse(text).map((it) => ({
    title: String(it.title || 'RDV'),
    date: new Date(it.date || it.ts),
    location: it.location || ''
  }));
}
