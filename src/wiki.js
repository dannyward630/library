// library.flisk.si talks to Wikipedia's public APIs and nothing else. This file holds everything about that:
// which languages are allowed (the host is built from the code, so the allow-list is what stops SSRF), how titles
// and queries are checked, the requests (never more than a couple per page view), their parsers, and the Cache API
// in front of them. Wikimedia's etiquette: a descriptive User-Agent, no personal e-mail, cache, never hammer.

export const DEFAULT_LANG = 'en';
// Wikipedia language codes -> the language's own name. Only these become a host: `https://{code}.wikipedia.org`.
export const LANGS = {
  en: 'English', uk: 'Українська', ru: 'Русский', de: 'Deutsch', fr: 'Français', es: 'Español', it: 'Italiano', pt: 'Português', pl: 'Polski',
  nl: 'Nederlands', sl: 'Slovenščina', hr: 'Hrvatski', sr: 'Српски', cs: 'Čeština', sk: 'Slovenčina', tr: 'Türkçe', ar: 'العربية', he: 'עברית',
  hi: 'हिन्दी', zh: '中文', ja: '日本語', ko: '한국어', sv: 'Svenska', no: 'Norsk', da: 'Dansk', fi: 'Suomi', el: 'Ελληνικά', hu: 'Magyar',
  ro: 'Română', bg: 'Български', id: 'Bahasa Indonesia', vi: 'Tiếng Việt', fa: 'فارسی', ca: 'Català', lt: 'Lietuvių', lv: 'Latviešu', et: 'Eesti',
};
export const RTL = new Set(['ar', 'he', 'fa']);
export const isLang = (l) => typeof l === 'string' && Object.hasOwn(LANGS, l);

// Browsers send some codes that Wikipedia spells differently.
const ACCEPT_ALIAS = { nb: 'no', nn: 'no', iw: 'he' };

// The first supported language in an Accept-Language header, by q-value, else null.
export function fromAcceptLanguage(header) {
  const wanted = String(header ?? '')
    .slice(0, 300)
    .split(',')
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(';');
      const q = Number(/^\s*q=([\d.]+)\s*$/.exec(params.join(';'))?.[1] ?? 1);
      const primary = tag.trim().toLowerCase().split('-')[0];
      return { code: ACCEPT_ALIAS[primary] || primary, q: Number.isFinite(q) ? q : 0, i };
    })
    .filter((w) => w.q > 0 && isLang(w.code))
    .sort((a, b) => b.q - a.q || a.i - b.i);
  return wanted[0]?.code ?? null;
}

// The ?lang= value if there is one (it must be on the allow-list, otherwise null: the caller answers 400), else the
// browser's first supported language, else English.
export function resolveLang(param, acceptLanguage) {
  if (param != null && param !== '') {
    const l = String(param).slice(0, 12).toLowerCase();
    return isLang(l) ? l : null;
  }
  return fromAcceptLanguage(acceptLanguage) || DEFAULT_LANG;
}

// What the person typed: one line, no control characters, at most 200 characters.
export const cleanQuery = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);

// An article title as MediaWiki would accept it: underscores are spaces, at most 200 characters, none of the
// characters MediaWiki forbids in titles (# < > [ ] | { }), no raw percent escapes, no dot segments. Null if not.
export function cleanTitle(v) {
  if (typeof v !== 'string' || /[\u0000-\u001f\u007f]/.test(v)) return null;
  const t = v.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 200) return null;
  if (/[<>[\]{}|#\\]/.test(t) || /%[0-9a-f]{2}/i.test(t)) return null;
  if (t === '.' || t === '..' || /(^|\/)\.{1,2}(\/|$)/.test(t) || t.startsWith(':') || t.startsWith('/')) return null;
  return t;
}

const slug = (title) => encodeURIComponent(title.replace(/ /g, '_'));
export const articleUrl = (lang, title) => `https://${lang}.wikipedia.org/wiki/${slug(title)}`;
export const historyUrl = (lang, title) => `https://${lang}.wikipedia.org/w/index.php?title=${slug(title)}&action=history`;
export const LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';

// Attribution for the CC BY-SA 4.0 text: shown on every page that shows article text and returned by the API.
export const attributionFor = (lang, title) => ({
  text: 'Text from Wikipedia, available under CC BY-SA 4.0',
  license: 'CC BY-SA 4.0',
  licenseUrl: LICENSE_URL,
  source: articleUrl(lang, title),
  history: historyUrl(lang, title),
  changes: 'Reformatted only: the wording is not edited, but tables, formulas and most images are left out.',
});

// Images come only from what the API returns, and only from Wikimedia's own image hosts.
const IMAGE_HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);
export function image(t) {
  try {
    const u = new URL(String(t?.source));
    if (u.protocol !== 'https:' || !IMAGE_HOSTS.has(u.hostname)) return null;
    const width = Number(t.width), height = Number(t.height);
    return { src: u.href, width: Number.isFinite(width) ? width : null, height: Number.isFinite(height) ? height : null };
  } catch {
    return null;
  }
}
// The file page for an image's credit, from its URL: /wikipedia/commons/thumb/c/c7/Name.jpg/250px-Name.jpg -> File:Name.jpg
export function filePage(src) {
  const m = /\/wikipedia\/([a-z-]+)\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/.exec(String(src));
  if (!m || !/^[A-Za-z0-9%._~()'!*,-]+$/.test(m[2])) return null;
  const host = m[1] === 'commons' ? 'commons.wikimedia.org' : isLang(m[1]) ? `${m[1]}.wikipedia.org` : null;
  return host ? `https://${host}/wiki/File:${m[2]}` : null;
}

const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

// ---- parsers: each takes whatever the API said and returns clean data, never throws ----

// action=query&generator=search (and morelike): the pages, in the order the search ranked them.
export function parseSearch(j, lang = DEFAULT_LANG) {
  const pages = j?.query?.pages;
  if (!Array.isArray(pages)) return [];
  return pages
    .filter((p) => p && typeof p.title === 'string' && p.title && (p.ns === undefined || p.ns === 0) && !p.missing && !p.invalid)
    .sort((a, b) => (Number(a.index) || 1e9) - (Number(b.index) || 1e9))
    .map((p) => ({
      title: clip(p.title, 200),
      description: clip(p.description, 200),
      extract: clip(typeof p.extract === 'string' ? stripMath(p.extract) : '', 700),
      thumbnail: image(p.thumbnail),
      url: articleUrl(lang, p.title),
    }));
}

// REST /page/summary/{title}: one card. Null when it is not an article.
export function parseSummary(j, lang = DEFAULT_LANG) {
  if (!j || typeof j !== 'object' || typeof j.title !== 'string' || !j.title) return null;
  if (j.namespace && j.namespace.id !== 0) return null;
  const extract = typeof j.extract === 'string' ? clip(stripMath(j.extract), 1500) : '';
  return {
    title: clip(j.title, 200),
    lang,
    description: clip(j.description, 200),
    extract,
    thumbnail: image(j.thumbnail),
    type: j.type === 'disambiguation' ? 'disambiguation' : 'standard',
    url: articleUrl(lang, j.title),
    attribution: attributionFor(lang, j.title),
  };
}

// The plain-text extract has formulas as "{\displaystyle ...}" with nested braces; they are noise in a text view.
export function stripMath(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const at = text.indexOf('{\\displaystyle', i);
    if (at < 0) {
      out += text.slice(i);
      break;
    }
    out += text.slice(i, at);
    let depth = 0, j = at;
    for (; j < text.length; j++) {
      if (text[j] === '{') depth++;
      else if (text[j] === '}' && --depth === 0) break;
    }
    i = j + 1;
  }
  return out.replace(/ {2,}/g, ' ').replace(/ +([,.;:)])/g, '$1').replace(/\( +/g, '(').trim();
}

const MAX_TEXT = 400000; // characters of article text kept, so a huge page cannot blow the response up
const HEADING = /^(={2,6})\s*(.+?)\s*\1$/;

// The plain-text extract (exsectionformat=wiki marks headings as "== History ==") -> sections of paragraphs.
// A section is { level, heading, paragraphs }: level 0 is the lead, 2..6 are headings. A heading with nothing
// under it is dropped unless a deeper heading follows (it is then the parent of that one).
export function parseSections(text) {
  const out = [];
  let cur = { level: 0, heading: '', paragraphs: [] };
  let total = 0;
  let truncated = false;
  for (const raw of String(text ?? '').split('\n')) {
    const line = stripMath(raw).trim();
    if (!line) continue;
    const h = HEADING.exec(line);
    if (h) {
      out.push(cur);
      cur = { level: h[1].length, heading: clip(h[2], 200), paragraphs: [] };
      continue;
    }
    total += line.length;
    if (total > MAX_TEXT) {
      truncated = true;
      break;
    }
    cur.paragraphs.push(line);
  }
  out.push(cur);
  const kept = out.filter((s, i) => s.paragraphs.length || (s.level > 0 && out[i + 1] && out[i + 1].level > s.level));
  return { sections: kept, truncated };
}

// action=query&prop=extracts|pageimages|description|langlinks for one title.
export function parseArticle(j, lang = DEFAULT_LANG) {
  const p = Array.isArray(j?.query?.pages) ? j.query.pages[0] : null;
  if (!p || typeof p.title !== 'string') return { missing: true };
  if (p.missing || p.invalid || (p.ns !== undefined && p.ns !== 0) || typeof p.extract !== 'string' || !p.extract.trim()) return { missing: true };
  const { sections, truncated } = parseSections(p.extract);
  if (!sections.length) return { missing: true };
  const seen = new Set();
  const languages = (Array.isArray(p.langlinks) ? p.langlinks : [])
    .filter((l) => l && isLang(l.lang) && l.lang !== lang && typeof l.title === 'string' && cleanTitle(l.title) && !seen.has(l.lang) && seen.add(l.lang))
    .map((l) => ({ lang: l.lang, title: cleanTitle(l.title) }));
  return {
    title: clip(p.title, 200),
    lang,
    description: clip(p.description, 200),
    thumbnail: image(p.thumbnail),
    url: articleUrl(lang, p.title),
    sections,
    truncated,
    languages,
    attribution: attributionFor(lang, p.title),
  };
}

// ---- requests ----
const UA = { 'user-agent': 'flisk-library/1.0 (https://library.flisk.si)', 'api-user-agent': 'flisk-library/1.0 (https://library.flisk.si)', accept: 'application/json' };
const TIMEOUT_MS = 6000;
export const SEARCH_SECONDS = 3600; // search answers: 1 hour
export const ARTICLE_SECONDS = 21600; // articles and summaries: 6 hours
export const MISSING_SECONDS = 3600; // "no such article": 1 hour, so a typo is not asked again and again
const RESULTS = 12;
const RELATED = 6;

const apiUrl = (lang, params) => `https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })}`;

// { status, json }: status 0 means the request itself failed (timeout, network). json is null unless a 200 gave JSON
// without an API-level error.
async function getJson(fetch, url) {
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return { status: r.status, json: null };
    const json = await r.json().catch(() => null);
    return { status: r.status, json: json && typeof json === 'object' && !json.error ? json : null };
  } catch {
    return { status: 0, json: null };
  }
}

// Read through the Cache API: make() returns { value, seconds } to store, or null when the upstream failed (not stored).
async function cached(cache, key, make) {
  const req = new Request(key);
  try {
    const hit = await cache?.match(req);
    if (hit) return await hit.json();
  } catch {}
  const made = await make();
  if (!made) return null;
  try {
    await cache?.put(req, new Response(JSON.stringify(made.value), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${made.seconds}` } }));
  } catch {}
  return made.value;
}

const KEY = 'https://library.flisk.si/cache';
const deps0 = (d) => ({ fetch: d.fetch ?? globalThis.fetch, cache: d.cache === undefined ? globalThis.caches?.default : d.cache });

// Articles matching q: one request (search with extracts, descriptions and thumbnails in the same answer).
// Returns an array, or null when Wikipedia did not answer.
export async function searchArticles(q, lang, deps = {}) {
  const { fetch, cache } = deps0(deps);
  return cached(cache, `${KEY}/search/v1?lang=${lang}&q=${encodeURIComponent(q.toLowerCase())}`, async () => {
    const { json } = await getJson(
      fetch,
      apiUrl(lang, {
        generator: 'search', gsrsearch: q, gsrnamespace: '0', gsrlimit: String(RESULTS), prop: 'extracts|pageimages|description',
        exintro: '1', explaintext: '1', exsentences: '3', exlimit: 'max', piprop: 'thumbnail', pithumbsize: '160', pilimit: 'max',
      }),
    );
    // No "query" in an answer that is otherwise fine means the search found nothing.
    return json ? { value: json.query ? parseSearch(json, lang) : [], seconds: SEARCH_SECONDS } : null;
  });
}

// One summary card by exact title (follows redirects). { summary } | { missing: true } | null (Wikipedia did not answer).
export async function getSummary(title, lang, deps = {}) {
  const { fetch, cache } = deps0(deps);
  return cached(cache, `${KEY}/summary/v1?lang=${lang}&t=${encodeURIComponent(title.toLowerCase())}`, async () => {
    const { status, json } = await getJson(fetch, `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${slug(title)}?redirect=true`);
    if (status === 404) return { value: { missing: true }, seconds: MISSING_SECONDS };
    if (!json) return null;
    const summary = parseSummary(json, lang);
    return { value: summary ? { summary } : { missing: true }, seconds: summary ? ARTICLE_SECONDS : MISSING_SECONDS };
  });
}

// The whole article as plain text in sections. The API normalizes the title and follows redirects, so the title in
// the answer may differ from the one asked for. { ...article } | { missing: true } | null.
export async function getArticle(title, lang, deps = {}) {
  const { fetch, cache } = deps0(deps);
  return cached(cache, `${KEY}/article/v1?lang=${lang}&t=${encodeURIComponent(title.toLowerCase())}`, async () => {
    const { json } = await getJson(
      fetch,
      apiUrl(lang, {
        titles: title, redirects: '1', prop: 'extracts|pageimages|description|langlinks', explaintext: '1', exsectionformat: 'wiki', exlimit: '1',
        piprop: 'thumbnail', pithumbsize: '800', lllimit: '500',
      }),
    );
    if (!json) return null;
    const article = parseArticle(json, lang);
    return { value: article, seconds: article.missing ? MISSING_SECONDS : ARTICLE_SECONDS };
  });
}

// Articles like this one (CirrusSearch "morelike:"), one more request, and only a nicety: [] when it fails.
export async function getRelated(title, lang, deps = {}) {
  const { fetch, cache } = deps0(deps);
  const list = await cached(cache, `${KEY}/related/v1?lang=${lang}&t=${encodeURIComponent(title.toLowerCase())}`, async () => {
    const { json } = await getJson(
      fetch,
      apiUrl(lang, { generator: 'search', gsrsearch: `morelike:${title}`, gsrnamespace: '0', gsrlimit: String(RELATED + 1), prop: 'description|pageimages', piprop: 'thumbnail', pithumbsize: '96', pilimit: 'max' }),
    );
    return json ? { value: json.query ? parseSearch(json, lang) : [], seconds: ARTICLE_SECONDS } : null;
  });
  return (list || []).filter((r) => r.title.toLowerCase() !== title.toLowerCase()).slice(0, RELATED);
}
