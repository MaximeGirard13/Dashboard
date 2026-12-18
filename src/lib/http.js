/** Nettoie une URL éventuellement collée au format Markdown `[texte](url)`. */
export function sanitizeUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  const md = s.match(/^\[[^\]]+\]\(([^)]+)\)$/);
  return md ? md[1].trim() : s;
}

export async function fetchWithTimeout(url, ms = 10000, init = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(sanitizeUrl(url), { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson(url, ms) {
  return (await fetchWithTimeout(url, ms)).json();
}
