// library.flisk.si: search an encyclopedia and read the articles. Content comes from Wikipedia's public APIs.
//   GET /                 home (featured article, most read, on this day, picture of the day), or results with ?q=   (&lang=xx, default: the browser's first supported language)
//   GET /random           302 to a random article in our reader (?lang=xx)
//   GET /wiki/<Title>     the reading view of one article: sections, contents, related, attribution
//   GET /api/search       { q, lang, results }        ?q=&lang=
//   GET /api/summary      the summary of one article  ?title=&lang=
//   GET /api/article      { title, lang, sections }   ?title=&lang=
//   GET /icon-512.png     the product icon (also /icon.svg, /favicon.ico and /icon-16.png)
//   GET /opensearch.xml   the OpenSearch descriptor: a browser can add the site as a search engine
// No database, no keys: Wikipedia's free APIs, answers kept in the Cache API (search 1 hour, articles 6 hours, the home page's feed 1 hour).
import { LANGS, resolveLang, cleanQuery, cleanTitle, searchArticles, getSummary, getArticle, getRelated, getFeed, randomTitle, attributionFor } from './wiki.js';
import { homePage, resultsPage, articlePage, notFoundPage, messagePage, wikiPath } from './page.js';
import { ICON_SVG, ICON_PNG_BASE64 } from './icon.js';
import { ICON_16_PNG_BASE64 } from './icon-16.js';
import { openSearchXml, OPENSEARCH_TYPE } from './opensearch.js';

const origin = (env) => String(env.PUBLIC_ORIGIN || 'https://library.flisk.si').replace(/\/+$/, '');

export const csp = () =>
  [
    "default-src 'none'",
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "script-src 'unsafe-inline' https://flisk.si https://flisk.sh",
    "img-src 'self' data: https://flisk.si https://upload.wikimedia.org https://thumb.wikimedia.org",
    "connect-src 'self' https://analytics.flisk.si https://flisk.sh",
    "form-action 'self'",
    "frame-ancestors https://analytics.flisk.si",
    "base-uri 'none'",
  ].join('; ');

const BASE_HEADERS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };

export const html = (body, { status = 200, cacheSeconds = 0 } = {}) =>
  new Response(body, {
    status,
    headers: { ...BASE_HEADERS, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp(), 'cache-control': cacheSeconds ? `public, max-age=${cacheSeconds}` : 'no-store', vary: 'accept-language' },
  });

// Public data and no cookies, so any page may read it.
export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': status === 200 ? 'public, max-age=300' : 'no-store', vary: 'accept-language' } });

const asset = (body, type) => new Response(body, { headers: { ...BASE_HEADERS, 'content-type': type, 'cache-control': 'public, max-age=86400' } });
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const redirect = (to) => new Response(null, { status: 302, headers: { ...BASE_HEADERS, location: to, 'cache-control': 'no-store' } });

const BAD_LANG = { error: 'unsupported lang', supported: Object.keys(LANGS) };
const UPSTREAM = 'Wikipedia did not answer. Try again in a moment.';

async function route(request, env, deps) {
  const url = new URL(request.url);
  const path = url.pathname;
  const o = origin(env);
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { ...BASE_HEADERS, allow: 'GET, HEAD' } });

  const api = path.startsWith('/api/');
  if (path === '/' || path.startsWith('/wiki/') || api) {
    const lang = resolveLang(url.searchParams.get('lang'), request.headers.get('accept-language'));
    if (!lang) return api ? json(BAD_LANG, 400) : html(messagePage({ title: 'Unsupported language', message: `Choose one of: ${Object.values(LANGS).join(', ')}.` }), { status: 400 });

    if (path === '/') {
      const q = cleanQuery(url.searchParams.get('q'));
      if (!q) {
        // One request to Wikipedia's featured-content feed (cached for an hour). If it fails the home is just the search box.
        const feed = await getFeed(lang, deps);
        return html(homePage({ lang, feed }), { cacheSeconds: feed && url.searchParams.has('lang') ? 300 : 0 });
      }
      const found = await searchArticles(q, lang, deps);
      if (!found) return html(messagePage({ title: 'No answer', message: UPSTREAM, lang }), { status: 502 });
      const want = q.toLowerCase().replace(/[_\s]+/g, ' ');
      const card = found.find((r) => r.title.toLowerCase() === want) || null;
      return html(resultsPage({ q, lang, card, results: found.filter((r) => r !== card) }));
    }

    if (path.startsWith('/wiki/')) {
      let raw;
      try {
        raw = decodeURIComponent(path.slice(6));
      } catch {
        raw = '';
      }
      const title = cleanTitle(raw);
      if (!title) return html(notFoundPage({ title: cleanQuery(raw) || 'that title', lang }), { status: 404 });
      const [article, related] = await Promise.all([getArticle(title, lang, deps), getRelated(title, lang, deps)]);
      if (!article) return html(messagePage({ title: 'No answer', message: UPSTREAM, lang }), { status: 502 });
      if (article.missing) return html(notFoundPage({ title, lang }), { status: 404 });
      // A redirect or a differently written title (ljubljana, Ljubljana_) goes to the canonical address.
      if (article.title !== title) return redirect(wikiPath(article.title, lang));
      return html(articlePage({ article, related, lang, origin: o }), { cacheSeconds: url.searchParams.has('lang') ? 600 : 0 });
    }

    switch (path) {
      case '/api/search': {
        const q = cleanQuery(url.searchParams.get('q'));
        if (!q) return json({ error: 'add ?q=' }, 400);
        const results = await searchArticles(q, lang, deps);
        return results ? json({ q, lang, results }) : json({ error: 'upstream' }, 502);
      }
      case '/api/summary': {
        const title = cleanTitle(url.searchParams.get('title'));
        if (!title) return json({ error: 'add a valid ?title=' }, 400);
        const r = await getSummary(title, lang, deps);
        if (!r) return json({ error: 'upstream' }, 502);
        return r.summary ? json(r.summary) : json({ error: 'not found' }, 404);
      }
      case '/api/article': {
        const title = cleanTitle(url.searchParams.get('title'));
        if (!title) return json({ error: 'add a valid ?title=' }, 400);
        const r = await getArticle(title, lang, deps);
        if (!r) return json({ error: 'upstream' }, 502);
        if (r.missing) return json({ error: 'not found' }, 404);
        const { title: t, description, thumbnail, url: source, sections, truncated, languages } = r;
        return json({ title: t, lang, description, thumbnail, url: source, sections, truncated, languages, attribution: attributionFor(lang, t) });
      }
      default:
        return json({ error: 'not found' }, 404);
    }
  }

  switch (path) {
    case '/wiki':
      return redirect('/');
    case '/random': {
      // A random article: ask Wikipedia for one title, check it, and send the visitor to our reader. If it will not say, back to the home.
      const lang = resolveLang(url.searchParams.get('lang'), request.headers.get('accept-language'));
      if (!lang) return html(messagePage({ title: 'Unsupported language', message: `Choose one of: ${Object.values(LANGS).join(', ')}.` }), { status: 400 });
      const title = await randomTitle(lang, deps);
      return redirect(title ? wikiPath(title, lang) : `/?lang=${lang}`);
    }
    case '/icon-512.png':
    case '/favicon.ico': // the PNG: browsers read PNG data at this path
      return asset(bytes(ICON_PNG_BASE64), 'image/png');
    case '/icon-16.png': // the search engine's icon in Dia, Chrome and Edge (they take only 16x16)
      return asset(bytes(ICON_16_PNG_BASE64), 'image/png');
    case '/icon.svg':
      return asset(ICON_SVG, 'image/svg+xml');
    case '/opensearch.xml': // browsers read it to add library.flisk.si as a search engine
      return asset(openSearchXml(o), OPENSEARCH_TYPE);
    case '/robots.txt':
      return new Response('User-agent: *\nAllow: /$\nDisallow: /wiki/\nDisallow: /?\nDisallow: /random\nDisallow: /api/\n', { headers: { ...BASE_HEADERS, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' } });
    default:
      return new Response('Not found', { status: 404, headers: { ...BASE_HEADERS, 'content-type': 'text/plain; charset=utf-8' } });
  }
}

export async function handle(request, env = {}, deps = {}) {
  const res = await route(request, env, deps);
  // HEAD gets the headers of the GET and no body.
  return request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
}

export default { fetch: (request, env) => handle(request, env) };
