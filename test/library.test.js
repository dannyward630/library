import { describe, expect, test } from 'bun:test';
import { handle, csp } from '../src/index.js';
import { LANGS, isLang, resolveLang, fromAcceptLanguage, cleanTitle, cleanQuery, parseSearch, parseSummary, parseSections, parseArticle, stripMath, image, filePage } from '../src/wiki.js';
import { esc } from '../src/page.js';
import { fakeWikipedia, fakeCaseSensitiveWikipedia, fakeCache, SEARCH, SUMMARY, ARTICLE, LJ_EXTRACT } from './fakes.js';

const env = { PUBLIC_ORIGIN: 'https://library.flisk.si' };
const make = (opts) => {
  const wiki = fakeWikipedia(opts);
  const cache = fakeCache();
  return { wiki, cache, get: (path, init) => handle(new Request(`https://library.flisk.si${path}`, init), env, { fetch: wiki.fetch, cache }) };
};
const nocache = (opts) => {
  const wiki = fakeWikipedia(opts);
  return { wiki, get: (path, init) => handle(new Request(`https://library.flisk.si${path}`, init), env, { fetch: wiki.fetch, cache: null }) };
};

describe('languages: an allow-list, never a free-form host', () => {
  test('about 30 or more Wikipedia codes, each two letters', () => {
    const codes = Object.keys(LANGS);
    expect(codes.length).toBeGreaterThanOrEqual(30);
    for (const c of ['en', 'uk', 'ru', 'de', 'fr', 'es', 'it', 'pt', 'pl', 'nl', 'sl', 'hr', 'sr', 'cs', 'sk', 'tr', 'ar', 'he', 'hi', 'zh', 'ja', 'ko', 'sv', 'no', 'da', 'fi', 'el', 'hu', 'ro', 'bg']) expect(isLang(c)).toBe(true);
    for (const c of codes) expect(c).toMatch(/^[a-z]{2}$/);
  });

  test('isLang accepts only own keys of the list', () => {
    for (const bad of ['evil.com/x', 'en.evil.com', '', 'xx', '__proto__', 'constructor', 'toString', 'EN', 'en ', null, undefined, 5]) expect(isLang(bad)).toBe(false);
  });

  test('?lang= wins, is case-insensitive, and an unknown value is null (the caller answers 400)', () => {
    expect(resolveLang('uk', 'de')).toBe('uk');
    expect(resolveLang('DE', undefined)).toBe('de');
    expect(resolveLang('evil.com/x', 'de')).toBeNull();
    expect(resolveLang('xx', 'de')).toBeNull();
  });

  test('without ?lang= the first supported language in Accept-Language is used, else English', () => {
    expect(resolveLang(undefined, 'de-DE,de;q=0.9')).toBe('de');
    expect(resolveLang('', undefined)).toBe('en');
    expect(fromAcceptLanguage('uk-UA,uk;q=0.9,en;q=0.8')).toBe('uk');
    expect(fromAcceptLanguage('xx,de;q=0.5')).toBe('de');
    expect(fromAcceptLanguage('fr;q=0.5, de;q=0.9')).toBe('de');
    expect(fromAcceptLanguage('en;q=0, fr;q=0.1')).toBe('fr');
    expect(fromAcceptLanguage('nb-NO,nb;q=0.9')).toBe('no');
    expect(fromAcceptLanguage('zh-Hant-TW')).toBe('zh');
    expect(fromAcceptLanguage('*')).toBeNull();
    expect(fromAcceptLanguage('')).toBeNull();
    expect(fromAcceptLanguage(undefined)).toBeNull();
    expect(fromAcceptLanguage('x'.repeat(5000))).toBeNull();
  });

  test('an evil lang is rejected with 400 on pages and the API, and nothing is fetched', async () => {
    const { wiki, get } = make();
    for (const evil of ['evil.com/x', 'en.evil.com', 'en%2F%40evil.com', '..%2Fen', '__proto__', 'constructor', 'xx', 'en%0d%0ahost:evil.com']) {
      for (const path of [`/?q=x&lang=${evil}`, `/wiki/Ljubljana?lang=${evil}`, `/api/search?q=x&lang=${evil}`, `/api/summary?title=Ljubljana&lang=${evil}`, `/api/article?title=Ljubljana&lang=${evil}`]) {
        const r = await get(path);
        expect([path, r.status]).toEqual([path, 400]);
      }
    }
    expect(wiki.calls).toHaveLength(0);
    const body = await (await get('/api/search?q=x&lang=evil.com/x')).json();
    expect(body.error).toBe('unsupported lang');
    expect(body.supported).toContain('en');
  });

  test('every request goes to {allowed code}.wikipedia.org with a descriptive User-Agent and no e-mail', async () => {
    const { wiki, get } = make();
    for (const path of ['/?q=ljubljana&lang=uk', '/wiki/Ljubljana?lang=de', '/api/search?q=x&lang=ja', '/api/summary?title=Ljubljana&lang=fr', '/api/article?title=Ljubljana&lang=sl']) await get(path);
    expect(wiki.calls.length).toBeGreaterThan(4);
    for (const c of wiki.calls) {
      const u = new URL(c.url);
      expect(u.protocol).toBe('https:');
      expect(u.hostname).toMatch(/^[a-z]{2}\.wikipedia\.org$/);
      expect(isLang(u.hostname.split('.')[0])).toBe(true);
      expect(c.headers['user-agent']).toBe('flisk-library/1.0 (https://library.flisk.si)');
      expect(c.headers['user-agent']).not.toContain('@');
    }
  });

  test('the language is picked from Accept-Language when ?lang= is missing', async () => {
    const { wiki, get } = make();
    const r = await get('/api/search?q=ljubljana', { headers: { 'accept-language': 'uk-UA,uk;q=0.9,en;q=0.8' } });
    expect((await r.json()).lang).toBe('uk');
    expect(new URL(wiki.calls[0].url).hostname).toBe('uk.wikipedia.org');
  });
});

describe('titles and queries are checked', () => {
  test('good titles', () => {
    expect(cleanTitle('Ljubljana')).toBe('Ljubljana');
    expect(cleanTitle('AC/DC')).toBe('AC/DC');
    expect(cleanTitle('Star Wars: Episode IV')).toBe('Star Wars: Episode IV');
    expect(cleanTitle('Любляна')).toBe('Любляна');
    expect(cleanTitle('New_York  City ')).toBe('New York City');
  });
  test('titles MediaWiki would refuse, and junk, are null', () => {
    for (const bad of ['', '   ', 'a|b', 'a<b>', 'a{b}', 'a[b]', 'a#b', 'a%20b', '..', '.', '../x', 'x/../y', ':x', '/x', 'a'.repeat(201), 'a\u0000b', 'a\nb', 'a\\b', null, undefined, 123, {}]) expect([bad, cleanTitle(bad)]).toEqual([bad, null]);
  });
  test('a query is one short line', () => {
    expect(cleanQuery('  black \n\t hole  ')).toBe('black hole');
    expect(cleanQuery(null)).toBe('');
    expect(cleanQuery('x'.repeat(5000))).toHaveLength(200);
  });
  test('an oversized query is capped before it reaches Wikipedia', async () => {
    const { wiki, get } = nocache();
    await get(`/api/search?q=${'a'.repeat(5000)}`);
    expect(new URL(wiki.calls[0].url).searchParams.get('gsrsearch')).toHaveLength(200);
  });
  test('invalid titles are 400 in the API and a 404 page, and are never fetched', async () => {
    const { wiki, get } = nocache();
    expect((await get('/api/article?title=a%7Cb')).status).toBe(400);
    expect((await get('/api/summary?title=')).status).toBe(400);
    expect((await get('/api/article')).status).toBe(400);
    expect((await get('/wiki/a%7Cb')).status).toBe(404);
    expect((await get('/wiki/%E0%A4%A')).status).toBe(404); // broken percent-encoding
    expect(wiki.calls).toHaveLength(0);
  });
});

describe('parsing: search', () => {
  test('good: ranked by the API index, text clipped and tidy, thumbnails kept', () => {
    const out = parseSearch(SEARCH, 'en');
    expect(out.map((r) => r.title)).toEqual(['Ljubljana', 'Ljubljana Gap', 'University of Ljubljana']);
    expect(out[0]).toMatchObject({ description: 'Capital and largest city of Slovenia', url: 'https://en.wikipedia.org/wiki/Ljubljana' });
    expect(out[0].thumbnail.src).toStartWith('https://upload.wikimedia.org/');
    expect(out[1].thumbnail).toBeNull();
  });
  test('empty and malformed answers give an empty list, never a throw', () => {
    for (const j of [null, undefined, {}, { batchcomplete: true }, { query: {} }, { query: { pages: 'oops' } }, { query: { pages: [null, 5, {}, { title: '' }, { title: 'x', missing: true }, { title: 'y', ns: 14 }] } }, 'text', [], 7]) expect(parseSearch(j)).toEqual([]);
  });
  test('a page with odd fields still parses', () => {
    const [r] = parseSearch({ query: { pages: [{ title: 'T', extract: 42, description: { a: 1 }, thumbnail: 'x' }] } });
    expect(r).toMatchObject({ title: 'T', description: '[object Object]', extract: '', thumbnail: null });
  });
  test('images only from Wikimedia hosts over https', () => {
    expect(image({ source: 'https://evil.com/x.png', width: 1, height: 1 })).toBeNull();
    expect(image({ source: 'http://upload.wikimedia.org/x.png' })).toBeNull();
    expect(image({ source: 'javascript:alert(1)' })).toBeNull();
    expect(image({ source: 'https://upload.wikimedia.org.evil.com/x.png' })).toBeNull();
    expect(image(null)).toBeNull();
    expect(image({ source: 'https://thumb.wikimedia.org/a.png', width: 10, height: 5 })).toEqual({ src: 'https://thumb.wikimedia.org/a.png', width: 10, height: 5 });
  });
  test('the file page of an image, for credit', () => {
    expect(filePage('https://upload.wikimedia.org/wikipedia/commons/thumb/c/c7/Lj_old_town.jpg/800px-Lj_old_town.jpg')).toBe('https://commons.wikimedia.org/wiki/File:Lj_old_town.jpg');
    expect(filePage('https://upload.wikimedia.org/wikipedia/commons/c/c7/Lj.jpg')).toBe('https://commons.wikimedia.org/wiki/File:Lj.jpg');
    expect(filePage('https://upload.wikimedia.org/wikipedia/en/thumb/a/ab/Logo.png/100px-Logo.png')).toBe('https://en.wikipedia.org/wiki/File:Logo.png');
    expect(filePage('https://upload.wikimedia.org/other/x.png')).toBeNull();
    expect(filePage('https://upload.wikimedia.org/wikipedia/commons/c/c7/a"b.png')).toBeNull();
  });
});

describe('parsing: summary', () => {
  test('good', () => {
    const s = parseSummary(SUMMARY, 'en');
    expect(s).toMatchObject({ title: 'Ljubljana', lang: 'en', description: 'Capital and largest city of Slovenia', type: 'standard', url: 'https://en.wikipedia.org/wiki/Ljubljana' });
    expect(s.thumbnail.src).toContain('upload.wikimedia.org');
    expect(s.attribution.license).toBe('CC BY-SA 4.0');
  });
  test('a disambiguation page is marked', () => expect(parseSummary({ ...SUMMARY, type: 'disambiguation' }).type).toBe('disambiguation'));
  test('malformed, empty and non-article answers are null', () => {
    for (const j of [null, undefined, {}, [], 'x', { extract: 'no title' }, { title: '' }, { title: 5 }, { ...SUMMARY, namespace: { id: 14 } }]) expect(parseSummary(j)).toBeNull();
  });
  test('no extract is an empty one, not a crash', () => expect(parseSummary({ title: 'T' }).extract).toBe(''));
});

describe('parsing: article text', () => {
  test('headings and paragraphs; empty sections dropped, a heading with deeper ones under it kept', () => {
    const { sections, truncated } = parseSections(LJ_EXTRACT);
    expect(truncated).toBe(false);
    expect(sections.map((s) => [s.level, s.heading])).toEqual([[0, ''], [2, 'History'], [3, 'Antiquity <img src=x onerror=alert(1)>'], [2, 'Geography'], [3, 'Climate']]);
    expect(sections[0].paragraphs).toHaveLength(2);
    expect(sections[1].paragraphs).toEqual(['A Roman city called Emona stood here. The formula is famous.']);
    expect(sections[3].paragraphs).toEqual([]);
  });
  test('formulas in {\\displaystyle ...} are removed, nested braces included', () => {
    expect(stripMath('Euler: {\\displaystyle e^{i\\pi }+1=0} is nice, {\\displaystyle x} too.')).toBe('Euler: is nice, too.');
    expect(stripMath('no math')).toBe('no math');
    expect(stripMath('broken {\\displaystyle e^{x')).toBe('broken');
  });
  test('empty and odd input', () => {
    expect(parseSections('').sections).toEqual([]);
    expect(parseSections(null).sections).toEqual([]);
    expect(parseSections('== Only heading ==').sections).toEqual([]);
    expect(parseSections('Just text').sections).toEqual([{ level: 0, heading: '', paragraphs: ['Just text'] }]);
  });
  test('a huge article is cut and says so', () => {
    const { sections, truncated } = parseSections(Array.from({ length: 500 }, () => 'x'.repeat(1000)).join('\n'));
    expect(truncated).toBe(true);
    expect(sections[0].paragraphs.join('').length).toBeLessThanOrEqual(400000);
  });
  test('article: good, with the languages that are on the allow-list', () => {
    const a = parseArticle(ARTICLE, 'en');
    expect(a).toMatchObject({ title: 'Ljubljana', lang: 'en', description: 'Capital and largest city of Slovenia', url: 'https://en.wikipedia.org/wiki/Ljubljana' });
    expect(a.sections).toHaveLength(5);
    expect(a.languages.map((l) => l.lang)).toEqual(['de', 'uk', 'sl']); // "xx" is not an allowed language
  });
  test('article: missing, wrong namespace, no text and malformed answers are { missing: true }', () => {
    for (const j of [null, {}, { query: {} }, { query: { pages: [] } }, { query: { pages: [{ title: 'X', missing: true }] } }, { query: { pages: [{ title: 'X', ns: 1, extract: 'a' }] } }, { query: { pages: [{ title: 'X', extract: '' }] } }, { query: { pages: [{ title: 'X', extract: 5 }] } }, { query: { pages: [{ title: 'X', extract: '== A ==' }] } }]) expect(parseArticle(j)).toEqual({ missing: true });
  });
});

describe('pages', () => {
  test('home: one search box, the language switcher, the bar script, light and dark', async () => {
    const { get } = nocache();
    const r = await get('/?lang=uk');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('text/html; charset=utf-8');
    const h = await r.text();
    expect(h).toContain('name="q"');
    expect(h).toContain('name="lang" value="uk"');
    expect(h).toContain('hreflang="uk"');
    expect(h).toContain('Українська');
    expect(h).toContain('<script src="https://flisk.si/assets/bar.js"');
    expect(h).toContain('<script src="https://flisk.si/assets/footer.js" defer></script>');
    expect(h).toContain('prefers-color-scheme:dark');
    expect(h).toContain('<b>library<span>.</span>flisk</b>');
  });

  test('results: an exact title match shows its summary card first, with the button, and is not repeated in the list', async () => {
    const { get } = nocache();
    const h = await (await get('/?q=LJUBLJANA&lang=en')).text();
    const card = h.indexOf('class="sum"');
    const list = h.indexOf('class="list"');
    expect(card).toBeGreaterThan(0);
    expect(card).toBeLessThan(list);
    expect(h).toContain('Capital and largest city of Slovenia');
    expect(h).toContain('>Read the article</a>');
    expect(h).toContain('href="/wiki/Ljubljana?lang=en"');
    expect(h.slice(list)).not.toContain('href="/wiki/Ljubljana?lang=en"');
    expect(h.slice(list)).toContain('href="/wiki/University_of_Ljubljana?lang=en"');
    expect(h).toContain('src="https://upload.wikimedia.org/');
  });

  test('results: no exact match, no card, only the list', async () => {
    const { get } = nocache();
    const h = await (await get('/?q=gap&lang=en')).text();
    expect(h).not.toContain('class="sum"');
    expect(h).toContain('class="list"');
    expect(h).toContain('Ljubljana Gap');
  });

  test('results: nothing found says so and still has the box', async () => {
    const { get } = nocache();
    const r = await get('/?q=nothing');
    expect(r.status).toBe(200);
    const h = await r.text();
    expect(h).toContain('No articles found for <b>nothing</b>');
    expect(h).toContain('name="q"');
  });

  test('results: text from Wikipedia is escaped, and a query that tries to break out stays text', async () => {
    const { get } = nocache();
    const h = await (await get('/?q=gap')).text();
    expect(h).toContain('The university &lt;b&gt;x&lt;/b&gt;.');
    expect(h).not.toContain('<b>x</b>');
    const evil = await (await get(`/?q=${encodeURIComponent('"><script>alert(1)</script>')}`)).text();
    expect(evil).not.toContain('<script>alert(1)');
    expect(evil).toContain('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  test('results: Wikipedia is down is a 502 page, not a crash', async () => {
    const { get } = nocache({ down: true });
    const r = await get('/?q=ljubljana');
    expect(r.status).toBe(502);
    expect(await r.text()).toContain('Wikipedia did not answer');
  });

  test('article: title, description, lead image with credit, headings with ids, table of contents, related', async () => {
    const { get } = nocache();
    const r = await get('/wiki/Ljubljana?lang=en');
    expect(r.status).toBe(200);
    const h = await r.text();
    expect(h).toContain('<h1>Ljubljana</h1>');
    expect(h).toContain('Capital and largest city of Slovenia');
    expect(h).toContain('<img src="https://upload.wikimedia.org/');
    expect(h).toContain('href="https://commons.wikimedia.org/wiki/File:Lj_old_town.jpg"');
    expect(h).toContain('<h2 id="s1">History</h2>');
    expect(h).toContain('<h3 id="s2">');
    expect(h).toContain('<a href="#s1">History</a>');
    expect(h).toContain('<a href="#s4">Climate</a>');
    expect(h).toContain('<p>Cold winters.</p>');
    expect(h).toContain('<p>A Roman city called Emona stood here. The formula is famous.</p>');
    expect(h).toContain('href="/wiki/Maribor?lang=en"');
    expect(h).not.toContain('href="/wiki/Ljubljana?lang=en">Ljubljana<small'); // not related to itself
    expect(h).toContain('<link rel="canonical" href="https://library.flisk.si/wiki/Ljubljana?lang=en">');
    expect(h).not.toContain('noindex');
    expect(h).toContain('prefers-color-scheme:dark');
  });

  test('article: HTML in the text and in headings is escaped, never injected', async () => {
    const { get } = nocache();
    const h = await (await get('/wiki/Ljubljana?lang=en')).text();
    expect(h).toContain('&lt;b&gt;not&lt;/b&gt; a &lt;script&gt;alert(1)&lt;/script&gt; city.');
    expect(h).not.toContain('<script>alert(1)');
    expect(h).not.toContain('<b>not</b>');
    expect(h).toContain('Antiquity &lt;img src=x onerror=alert(1)&gt;');
    expect(h).not.toContain('<img src=x');
  });

  test('article: language switcher links to the same article in other languages, else to that language home page', async () => {
    const { get } = nocache();
    const h = await (await get('/wiki/Ljubljana?lang=en')).text();
    expect(h).toContain(`href="/wiki/${encodeURIComponent('Любляна')}?lang=uk"`);
    expect(h).toContain('href="/wiki/Ljubljana?lang=de"');
    expect(h).toContain('href="/?lang=fr"');
    expect(h).not.toContain('href="/?q=Ljubljana&amp;lang=fr"');
  });

  test('article: a redirect or a differently written title goes to the canonical address', async () => {
    const { get } = nocache();
    for (const p of ['/wiki/LJ?lang=en', '/wiki/ljubljana?lang=en']) {
      const r = await get(p);
      expect([p, r.status, r.headers.get('location')]).toEqual([p, 302, '/wiki/Ljubljana?lang=en']);
    }
    expect((await get('/wiki/Ljubljana_?lang=en')).status).toBe(200);
  });

  test('article: unknown article is a 404 page that offers a search', async () => {
    const { get } = nocache();
    const r = await get('/wiki/Nosuch?lang=en');
    expect(r.status).toBe(404);
    const h = await r.text();
    expect(h).toContain('No article called “Nosuch”');
    expect(h).toContain('href="/?q=Nosuch&amp;lang=en"');
    expect(h).toContain('name="q" value="Nosuch"');
    expect(h).toContain('noindex');
    for (const t of ['Talk:Ljubljana', 'Emptyextract']) expect((await get(`/wiki/${t}`)).status).toBe(404); // other namespace, no text
  });

  test('article: the 404 page escapes the title', async () => {
    const { get } = nocache();
    const h = await (await get(`/wiki/${encodeURIComponent('<img src=x>')}`)).text();
    expect(h).not.toContain('<img src=x>');
  });

  test('article: Wikipedia is down is a 502 page', async () => {
    const { get } = nocache({ down: true });
    expect((await get('/wiki/Ljubljana?lang=en')).status).toBe(502);
  });

  test('article: related articles are a nicety, the page works without them', async () => {
    const { get } = nocache();
    const r = await get('/wiki/Brokenrelated?lang=en');
    expect(r.status).toBe(200);
    expect(await r.text()).not.toContain('class="related"');
  });

  test('article: an Arabic article is right-to-left', async () => {
    const { get } = nocache();
    const h = await (await get('/wiki/Ljubljana?lang=ar')).text();
    expect(h).toContain('<article lang="ar" dir="rtl">');
  });

  test('unknown paths are 404', async () => {
    const { get } = nocache();
    expect((await get('/nope')).status).toBe(404);
    expect((await get('/api/nope')).status).toBe(404);
    expect((await get('/wiki')).status).toBe(302);
  });

  // Articles are Wikipedia's own pages: a crawler that follows them walks all of Wikipedia through our 100k requests a day
  // (GPTBot did, 2026-12-01). Only the home is crawlable.
  test('robots.txt allows only the home, not articles, results or the API', async () => {
    const { get } = nocache();
    const t = await (await get('/robots.txt')).text();
    expect(t).toContain('Allow: /$');
    expect(t).toContain('Disallow: /wiki/');
    expect(t).not.toContain('Allow: /wiki/');
    expect(t).toContain('Disallow: /?');
    expect(t).toContain('Disallow: /api/');
  });
});

describe('attribution (CC BY-SA 4.0) is on every page that shows article text', () => {
  const must = (h, lang, title) => {
    expect(h).toContain('Text from Wikipedia, available under');
    expect(h).toContain('https://creativecommons.org/licenses/by-sa/4.0/');
    expect(h).toContain(`https://${lang}.wikipedia.org/wiki/${title}`);
    expect(h).toContain(`https://${lang}.wikipedia.org/w/index.php?title=${title}&amp;action=history`);
    expect(h.toLowerCase()).toContain('reformatted only');
  };
  test('the article page: credit, license, original, history, and what changed', async () => {
    const { get } = nocache();
    const h = await (await get('/wiki/Ljubljana?lang=en')).text();
    must(h, 'en', 'Ljubljana');
    expect(h).toContain('aria-label="Attribution"');
    expect(h).toContain('Original article');
    expect(h).toContain('History and authors');
  });
  test('the article page in another language points to that language', async () => {
    const { get } = nocache();
    must(await (await get('/wiki/Ljubljana?lang=de')).text(), 'de', 'Ljubljana');
  });
  test('the summary card on the results page', async () => {
    const { get } = nocache();
    must(await (await get('/?q=ljubljana&lang=en')).text(), 'en', 'Ljubljana');
  });
  test('the results list says where the text comes from', async () => {
    const { get } = nocache();
    const h = await (await get('/?q=gap')).text();
    expect(h).toContain('Results from Wikipedia');
    expect(h).toContain('https://creativecommons.org/licenses/by-sa/4.0/');
  });
  test('the API summary and article carry it too', async () => {
    const { get } = nocache();
    const s = await (await get('/api/summary?title=Ljubljana&lang=en')).json();
    expect(s.attribution).toMatchObject({ license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', source: 'https://en.wikipedia.org/wiki/Ljubljana', history: 'https://en.wikipedia.org/w/index.php?title=Ljubljana&action=history' });
    expect(s.attribution.changes).toContain('Reformatted only');
    const a = await (await get('/api/article?title=Ljubljana&lang=en')).json();
    expect(a.attribution.source).toBe('https://en.wikipedia.org/wiki/Ljubljana');
  });
  test('the page is not branded with the Wikipedia logo or name as the product', async () => {
    const { get } = nocache();
    for (const p of ['/', '/?q=ljubljana', '/wiki/Ljubljana?lang=en']) {
      const h = await (await get(p)).text();
      expect(h).toMatch(/<title>[^<]*library[^<]*<\/title>/);
      expect(h).not.toMatch(/<title>[^<]*Wikipedia/);
      expect(h).not.toContain('static/images/project-logos');
      expect(h).not.toContain('wikipedia.org/static');
    }
  });
});

describe('the API', () => {
  test('/api/search returns { q, lang, results } as public JSON without cookies', async () => {
    const { get } = nocache();
    const r = await get('/api/search?q=ljubljana&lang=en');
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('set-cookie')).toBeNull();
    expect(r.headers.get('content-type')).toContain('application/json');
    const j = await r.json();
    expect(Object.keys(j)).toEqual(['q', 'lang', 'results']);
    expect(j.q).toBe('ljubljana');
    expect(j.results.map((x) => x.title)).toEqual(['Ljubljana', 'Ljubljana Gap', 'University of Ljubljana']);
    expect(j.results[0]).toMatchObject({ title: 'Ljubljana', description: 'Capital and largest city of Slovenia', url: 'https://en.wikipedia.org/wiki/Ljubljana' });
  });
  test('/api/search: no q is 400; nothing found is 200 with []; malformed JSON from Wikipedia is 502', async () => {
    const { get } = nocache();
    expect((await get('/api/search')).status).toBe(400);
    expect((await get('/api/search?q=%20%20')).status).toBe(400);
    const none = await get('/api/search?q=nothing');
    expect(none.status).toBe(200);
    expect((await none.json()).results).toEqual([]);
    expect((await (await get('/api/search?q=broken')).json()).results).toEqual([]);
    for (const q of ['garbage', 'apierror']) {
      const r = await get(`/api/search?q=${q}`);
      expect([q, r.status, (await r.json()).error]).toEqual([q, 502, 'upstream']);
    }
  });
  test('/api/summary returns the card; an unknown title is 404', async () => {
    const { get } = nocache();
    const s = await (await get('/api/summary?title=Ljubljana&lang=en')).json();
    expect(s).toMatchObject({ title: 'Ljubljana', lang: 'en', extract: 'Ljubljana is the capital of Slovenia.' });
    const r = await get('/api/summary?title=Nosuch');
    expect(r.status).toBe(404);
    expect((await r.json()).error).toBe('not found');
  });
  test('/api/article returns { title, lang, sections }', async () => {
    const { get } = nocache();
    const a = await (await get('/api/article?title=Ljubljana&lang=en')).json();
    expect(a.title).toBe('Ljubljana');
    expect(a.lang).toBe('en');
    expect(a.sections[1]).toEqual({ level: 2, heading: 'History', paragraphs: ['A Roman city called Emona stood here. The formula is famous.'] });
    expect((await get('/api/article?title=Nosuch')).status).toBe(404);
  });
  test('upstream trouble is a JSON 502', async () => {
    const { get } = nocache({ down: true });
    for (const p of ['/api/search?q=x', '/api/summary?title=Ljubljana', '/api/article?title=Ljubljana']) {
      const r = await get(p);
      expect([p, r.status, (await r.json()).error]).toEqual([p, 502, 'upstream']);
    }
  });
});

describe('caching, request budget and protocol', () => {
  test('article links and related results keep the case of the requested title', async () => {
    const wiki = fakeCaseSensitiveWikipedia();
    const cache = fakeCache();
    const get = (path) => handle(new Request(`https://library.flisk.si${path}`), env, { fetch: wiki.fetch, cache });
    const disambiguation = await get('/wiki/Us?lang=en');
    expect(disambiguation.status).toBe(200);
    expect(await disambiguation.text()).toContain('Names and meanings');

    const country = await get('/wiki/US?lang=en');
    expect(country.status).toBe(302);
    expect(country.headers.get('location')).toBe('/wiki/United_States?lang=en');
    expect(await (await get('/wiki/United_States?lang=en')).text()).toContain('Countries and regions');
    const before = wiki.calls.length;
    expect((await get('/wiki/Us?lang=en')).status).toBe(200);
    expect((await get('/wiki/US?lang=en')).headers.get('location')).toBe('/wiki/United_States?lang=en');
    expect(wiki.calls).toHaveLength(before);
    expect(wiki.calls.map((call) => call.searchParams.get('gsrsearch'))).toContain('morelike:US');
  });

  test('a case-sensitive miss cannot hide a valid title, including an entry from the old cache', async () => {
    const wiki = fakeCaseSensitiveWikipedia();
    const cache = fakeCache();
    const legacy = new Request('https://library.flisk.si/cache/article/v1?lang=en&t=the%20longest%20journey');
    await cache.put(legacy, Response.json({ missing: true }));
    const get = (title) => handle(new Request(`https://library.flisk.si/api/article?lang=en&title=${encodeURIComponent(title)}`), env, { fetch: wiki.fetch, cache });
    expect((await get('The LoNgEsT JoUrNeY')).status).toBe(404);
    const present = await get('The Longest Journey');
    expect(present.status).toBe(200);
    expect((await present.json()).title).toBe('The Longest Journey');
    expect(wiki.calls).toHaveLength(2);
  });

  test('the summaries of Us and US stay distinct in the shared cache', async () => {
    const wiki = fakeCaseSensitiveWikipedia();
    const cache = fakeCache();
    const get = async (title) => {
      const response = await handle(new Request(`https://library.flisk.si/api/summary?lang=en&title=${title}`), env, { fetch: wiki.fetch, cache });
      expect(response.status).toBe(200);
      return (await response.json()).title;
    };
    expect(await get('US')).toBe('United States');
    expect(await get('Us')).toBe('Us');
    expect(await get('US')).toBe('United States');
    expect(wiki.calls).toHaveLength(2);
  });

  test('a search is asked of Wikipedia once, then served from the cache for an hour', async () => {
    const { wiki, cache, get } = make();
    await get('/api/search?q=Ljubljana&lang=en');
    await get('/api/search?q=ljubljana&lang=en'); // same query, other case
    await get('/?q=ljubljana&lang=en');
    expect(wiki.calls).toHaveLength(1);
    const [entry] = [...cache.store.entries()].filter(([k]) => k.includes('/search/'));
    expect(entry[1].headers['cache-control']).toBe('public, max-age=3600');
    await get('/api/search?q=ljubljana&lang=de'); // another language is another entry
    expect(wiki.calls).toHaveLength(2);
  });
  test('an article and its related list are kept for six hours', async () => {
    const { wiki, cache, get } = make();
    expect(await (await get('/wiki/Ljubljana?lang=en')).text()).toContain('Maribor');
    expect(wiki.calls).toHaveLength(2); // the article and the related list, nothing more per page view
    await get('/wiki/Ljubljana?lang=en');
    await get('/api/article?title=Ljubljana&lang=en');
    expect(wiki.calls).toHaveLength(2);
    for (const [k, v] of cache.store) if (/\/(article|related)\//.test(k)) expect(v.headers['cache-control']).toBe('public, max-age=21600');
  });
  test('a results page makes one request, a summary one', async () => {
    const a = make();
    await a.get('/?q=ljubljana&lang=en');
    expect(a.wiki.calls).toHaveLength(1);
    const b = make();
    await b.get('/api/summary?title=Ljubljana&lang=en');
    expect(b.wiki.calls).toHaveLength(1);
  });
  test('a failure is not cached, so the next view tries again', async () => {
    const wiki = fakeWikipedia({ down: true });
    const cache = fakeCache();
    const get = (p) => handle(new Request(`https://library.flisk.si${p}`), env, { fetch: wiki.fetch, cache });
    await get('/api/search?q=x');
    await get('/api/search?q=x');
    expect(wiki.calls).toHaveLength(2);
    expect(cache.store.size).toBe(0);
  });
  test('a missing article is remembered for an hour so a typo is not asked again', async () => {
    const { wiki, cache, get } = make();
    await get('/wiki/Nosuch?lang=en');
    const before = wiki.calls.length;
    await get('/wiki/Nosuch?lang=en');
    expect(wiki.calls.length).toBe(before);
    const [entry] = [...cache.store.entries()].filter(([k]) => k.includes('/article/'));
    expect(entry[1].headers['cache-control']).toBe('public, max-age=3600');
  });
  test('a broken cache does not break the page', async () => {
    const wiki = fakeWikipedia();
    const bad = { match: async () => { throw new Error('boom'); }, put: async () => { throw new Error('boom'); } };
    const r = await handle(new Request('https://library.flisk.si/?q=ljubljana'), env, { fetch: wiki.fetch, cache: bad });
    expect(r.status).toBe(200);
  });
  test('HEAD answers with the headers and no body', async () => {
    const { get } = nocache();
    for (const p of ['/', '/?q=ljubljana', '/wiki/Ljubljana?lang=en', '/api/search?q=x', '/icon-16.png', '/robots.txt']) {
      const r = await get(p, { method: 'HEAD' });
      expect([p, r.status]).toEqual([p, 200]);
      expect(await r.text()).toBe('');
    }
    expect((await get('/wiki/Ljubljana?lang=en', { method: 'HEAD' })).headers.get('content-type')).toBe('text/html; charset=utf-8');
  });
  test('only GET and HEAD: POST, PUT and DELETE are 405 with an Allow header', async () => {
    const { get, wiki } = nocache();
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      for (const p of ['/', '/?q=x', '/wiki/Ljubljana', '/api/search?q=x', '/opensearch.xml']) {
        const r = await get(p, { method, body: method === 'POST' || method === 'PUT' ? 'x=1' : undefined });
        expect([method, p, r.status]).toEqual([method, p, 405]);
        expect(r.headers.get('allow')).toBe('GET, HEAD');
      }
    }
    expect(wiki.calls).toHaveLength(0);
  });
  test('every HTML page has the strict CSP and nosniff', async () => {
    const { get } = nocache();
    for (const p of ['/', '/?q=ljubljana', '/wiki/Ljubljana?lang=en', '/wiki/Nosuch', '/?q=x&lang=zz']) {
      const r = await get(p);
      const c = r.headers.get('content-security-policy');
      expect([p, c]).toEqual([p, csp()]);
      expect(c).toContain("default-src 'none'");
      expect(c).toContain('frame-ancestors https://analytics.flisk.si');
      expect(c).not.toContain("frame-ancestors 'none'");
      expect(c).toContain("base-uri 'none'");
      expect(c).toContain("form-action 'self'");
      expect(c).toContain('https://upload.wikimedia.org');
      expect(c).not.toContain('*');
      expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });
  test('esc covers the five characters that matter', () => expect(esc(`<a href="x" y='z'>&`)).toBe('&lt;a href=&quot;x&quot; y=&#39;z&#39;&gt;&amp;'));
});
