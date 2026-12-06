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

// Like clip, but ends at a sentence (or at least a word) so a card never stops in the middle of one.
const clipText = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (end >= n * 0.45) return cut.slice(0, end + 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).trimEnd()}…`;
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

// ---- the featured-content feed (home page): every block is optional ----
export const EMPTY_FEED = { tfa: null, mostread: [], onthisday: [], image: null };
const FEED_MOSTREAD = 10;
const FEED_EVENTS = 5;
const FEED_SCAN = 80; // entries looked at per block, so a huge answer cannot make the parser slow
const PICTURE_MAX_SIDE = 1280; // the thumbnail we would load: bigger than this is "too big" for a home page
const PICTURE_EXT = /\.(jpe?g|png|webp|gif|svg)$/i; // a picture of the day can also be a video or a sound: those are skipped
// Pages that are not articles. The feed already leaves most out and gives a namespace; this is the second check.
const NOT_ARTICLE = /^(main[ _]page$|(special|spezial|wikipedia|portal|help|file|category|template|talk|user|mediawiki|draft|module):)/i;

// A page object from the feed -> { title, description, thumbnail } or null when it is not an article.
function feedPage(p) {
  if (!p || typeof p !== 'object') return null;
  if (p.namespace && typeof p.namespace === 'object' && p.namespace.id !== 0) return null;
  const raw = typeof p.titles?.normalized === 'string' ? p.titles.normalized : typeof p.title === 'string' ? p.title : '';
  const title = cleanTitle(raw);
  if (!title || NOT_ARTICLE.test(title)) return null;
  return { title: clip(title, 200), description: clip(p.description, 200), thumbnail: image(p.thumbnail), extract: typeof p.extract === 'string' ? stripMath(p.extract) : '' };
}

const list = (v) => (Array.isArray(v) ? v.slice(0, FEED_SCAN) : []);
const dimension = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : null);

// feed/featured/{yyyy}/{mm}/{dd} -> { tfa, mostread, onthisday, image }. Whatever is missing or malformed is skipped
// (null or []); this never throws.
export function parseFeed(j, lang = DEFAULT_LANG) {
  const out = { tfa: null, mostread: [], onthisday: [], image: null };
  if (!j || typeof j !== 'object') return out;

  try {
    const t = feedPage(j.tfa);
    if (t) out.tfa = { title: t.title, description: t.description, extract: clipText(t.extract, 620), thumbnail: t.thumbnail, url: articleUrl(lang, t.title) };
  } catch {}

  try {
    const seen = new Set();
    for (const a of list(j.mostread?.articles)) {
      const p = feedPage(a);
      if (!p || seen.has(p.title)) continue;
      seen.add(p.title);
      const views = Number(a.views);
      out.mostread.push({ title: p.title, description: p.description, views: Number.isFinite(views) && views >= 0 ? Math.round(views) : null });
      if (out.mostread.length >= FEED_MOSTREAD) break;
    }
  } catch {}

  try {
    const events = [];
    for (const e of list(j.onthisday)) {
      if (!e || typeof e.text !== 'string') continue;
      const text = clip(stripMath(e.text), 300);
      if (!text) continue;
      const year = Number(e.year);
      const page = list(e.pages).map(feedPage).find(Boolean) || null; // the first related article that is a real article
      events.push({ year: Number.isInteger(year) ? year : null, text, title: page ? page.title : null });
      if (events.length >= FEED_EVENTS) break;
    }
    out.onthisday = events;
  } catch {}

  try {
    const im = j.image;
    const file = typeof im?.title === 'string' ? im.title : '';
    const thumbnail = image(im?.thumbnail);
    const width = dimension(thumbnail?.width), height = dimension(thumbnail?.height);
    if (/^File:/i.test(file) && PICTURE_EXT.test(file) && thumbnail && width && height && width <= PICTURE_MAX_SIDE && height <= PICTURE_MAX_SIDE) {
      // The credit link: the feed's file page when it points to a Wikimedia site, else worked out from the image URL.
      let credit = null;
      try {
        const u = new URL(String(im.file_page));
        if (u.protocol === 'https:' && (u.hostname === 'commons.wikimedia.org' || (u.hostname.endsWith('.wikipedia.org') && isLang(u.hostname.split('.')[0]))) && u.pathname.startsWith('/wiki/File:')) credit = u.origin + u.pathname;
      } catch {}
      credit = credit || filePage(thumbnail.src);
      if (credit) {
        const dl = typeof im.description?.lang === 'string' ? im.description.lang.toLowerCase() : lang;
        out.image = {
          file: clip(file.replace(/^File:/i, ''), 200),
          thumbnail: { ...thumbnail, width, height },
          caption: clip(typeof im.description?.text === 'string' ? im.description.text : '', 400),
          captionLang: isLang(dl) ? dl : lang,
          license: clip(im.license?.type, 40),
          credit,
        };
      }
    }
  } catch {}

  return out;
}

export const feedIsEmpty = (f) => !f || (!f.tfa && !f.mostread?.length && !f.onthisday?.length && !f.image);

// A page title from the Location header of the random-article redirect: only a REST summary URL on this language's own
// host counts, anything else is null.
export function titleFromSummaryLocation(location, lang) {
  try {
    const u = new URL(String(location), `https://${lang}.wikipedia.org/api/rest_v1/page/random/summary`);
    const prefix = '/api/rest_v1/page/summary/';
    if (u.protocol !== 'https:' || u.hostname !== `${lang}.wikipedia.org` || !u.pathname.startsWith(prefix)) return null;
    const t = cleanTitle(decodeURIComponent(u.pathname.slice(prefix.length)));
    return t && !NOT_ARTICLE.test(t) ? t : null;
  } catch {
    return null;
  }
}

// ---- requests ----
const UA = { 'user-agent': 'flisk-library/1.0 (https://library.flisk.si)', 'api-user-agent': 'flisk-library/1.0 (https://library.flisk.si)', accept: 'application/json' };
const TIMEOUT_MS = 6000;
export const SEARCH_SECONDS = 3600; // search answers: 1 hour
export const ARTICLE_SECONDS = 21600; // articles and summaries: 6 hours
export const MISSING_SECONDS = 3600; // "no such article": 1 hour, so a typo is not asked again and again
export const FEED_SECONDS = 3600; // the home page's featured content: 1 hour per language and day
export const EMPTY_FEED_SECONDS = 600; // a feed with nothing usable in it (or none yet today): looked at again after 10 minutes
const FEED_TIMEOUT_MS = 4000; // the home page waits less than an article does
const RESULTS = 12;
const RELATED = 6;

const apiUrl = (lang, params) => `https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })}`;

// { status, json }: status 0 means the request itself failed (timeout, network). json is null unless a 200 gave JSON
// without an API-level error.
async function getJson(fetch, url, timeout = TIMEOUT_MS) {
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(timeout) });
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
// Article titles can differ after their first character by case alone. Avoid old case-folded entries.
const titleKey = (kind, lang, title) => `${KEY}/${kind}/v2?lang=${lang}&t=${encodeURIComponent(title)}`;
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
  return cached(cache, titleKey('summary', lang, title), async () => {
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
  return cached(cache, titleKey('article', lang, title), async () => {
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
  const list = await cached(cache, titleKey('related', lang, title), async () => {
    const { json } = await getJson(
      fetch,
      apiUrl(lang, { generator: 'search', gsrsearch: `morelike:${title}`, gsrnamespace: '0', gsrlimit: String(RELATED + 1), prop: 'description|pageimages', piprop: 'thumbnail', pithumbsize: '96', pilimit: 'max' }),
    );
    return json ? { value: json.query ? parseSearch(json, lang) : [], seconds: ARTICLE_SECONDS } : null;
  });
  return (list || []).filter((r) => r.title !== title).slice(0, RELATED);
}

// The date the feed is asked for: UTC, as Wikipedia's feed is. { y, m, d } padded, plus iso 'YYYY-MM-DD'.
export function feedDate(now = new Date()) {
  const t = new Date(now instanceof Date || typeof now === 'number' ? now : Date.now());
  const iso = Number.isNaN(t.getTime()) ? new Date().toISOString().slice(0, 10) : t.toISOString().slice(0, 10);
  const [y, m, d] = iso.split('-');
  return { y, m, d, iso };
}
export const feedKey = (lang, iso) => `${KEY}/feed/v1?lang=${lang}&date=${iso}`;

// The home page's content: ONE request (Wikipedia's featured-content feed for this language and day), parsed and kept
// in the Cache API for an hour. Returns { date, tfa, mostread, onthisday, image }, or null when Wikipedia did not
// answer. A day or language the feed does not cover is the same shape with nothing in it.
export async function getFeed(lang, deps = {}) {
  const { fetch, cache } = deps0(deps);
  const when = typeof deps.now === 'function' ? deps.now() : deps.now;
  const { y, m, d, iso } = feedDate(when);
  return cached(cache, feedKey(lang, iso), async () => {
    const { status, json } = await getJson(fetch, `https://${lang}.wikipedia.org/api/rest_v1/feed/featured/${y}/${m}/${d}`, FEED_TIMEOUT_MS);
    if (status === 404) return { value: { date: iso, ...EMPTY_FEED }, seconds: EMPTY_FEED_SECONDS };
    if (!json) return null;
    const feed = parseFeed(json, lang);
    return { value: { date: iso, ...feed }, seconds: feedIsEmpty(feed) ? EMPTY_FEED_SECONDS : FEED_SECONDS };
  });
}

// A random article's title. The REST endpoint answers with a redirect to the summary of the article; it is not
// followed, the Location is read and checked instead (a summary URL on this language's own host, nothing else).
// Null when Wikipedia did not answer or answered something unexpected. Never cached: it must be random.
export async function randomTitle(lang, deps = {}) {
  const { fetch } = deps0(deps);
  try {
    const r = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/random/summary`, { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(FEED_TIMEOUT_MS) });
    if (r.status >= 300 && r.status < 400) return titleFromSummaryLocation(r.headers.get('location'), lang);
    if (!r.ok) return null;
    const s = parseSummary(await r.json().catch(() => null), lang);
    return s && !NOT_ARTICLE.test(s.title) ? s.title : null;
  } catch {
    return null;
  }
}
