import { describe, expect, test } from 'bun:test';
import { handle, csp } from '../src/index.js';
import { parseFeed, feedDate, feedKey, getFeed, randomTitle, titleFromSummaryLocation, feedIsEmpty, EMPTY_FEED } from '../src/wiki.js';
import { homePage, topicsFor } from '../src/page.js';
import { fakeWikipedia, fakeCache, FEED } from './fakes.js';

const env = { PUBLIC_ORIGIN: 'https://library.flisk.si' };
const NOW = new Date('2026-11-29T20:30:00Z');
// A home view with a fake Wikipedia, a fake cache and a fixed clock.
const make = (opts, now = NOW) => {
  const wiki = fakeWikipedia(opts);
  const cache = fakeCache();
  const deps = { fetch: wiki.fetch, cache, now };
  return { wiki, cache, deps, get: (path, init) => handle(new Request(`https://library.flisk.si${path}`, init), env, deps) };
};
const feedCalls = (wiki) => wiki.calls.filter((c) => c.url.includes('/feed/featured/'));

describe('parseFeed: blocks are optional, nothing throws', () => {
  test('a full feed: featured article, top 10 most read, 5 events, the picture', () => {
    const f = parseFeed(FEED, 'en');
    expect(f.tfa.title).toBe('Fish & Chips "Classic"');
    expect(f.tfa.url).toBe('https://en.wikipedia.org/wiki/Fish_%26_Chips_%22Classic%22');
    expect(f.tfa.thumbnail.src).toContain('upload.wikimedia.org');
    expect(f.mostread).toHaveLength(10);
    expect(f.onthisday).toHaveLength(5);
    expect(f.image.credit).toBe('https://commons.wikimedia.org/wiki/File:Poplar_Sunset_Morocco.jpg');
    expect(f.image.file).toBe('Poplar Sunset Morocco.jpg');
  });

  test('most read: special pages are filtered, order and views kept, a missing views count is null', () => {
    const titles = parseFeed(FEED).mostread.map((r) => r.title);
    expect(titles.slice(0, 5)).toEqual(['Bronson Reed', 'Archaic smile', 'Ramayana: Part 1', 'Elizabeth Holmes', 'Deaths in 2026']);
    for (const bad of ['Main Page', 'Special:Search', 'Wikipedia:Featured articles', 'Portal:Arts']) expect(titles).not.toContain(bad);
    const r = parseFeed(FEED).mostread;
    expect(r[0].views).toBe(705423);
    expect(r.find((x) => x.title === 'Ansel Adams').views).toBeNull();
  });

  test('most read: help, file, category and talk pages are filtered even without a namespace field, a real "Main Page Pizza" is kept', () => {
    const f = parseFeed({ mostread: { articles: ['Help:Contents', 'File:X.jpg', 'Category:Y', 'Talk:Z', 'Main_Page', 'Main Page Pizza'].map((title) => ({ title, views: 5 })) } });
    expect(f.mostread.map((r) => r.title)).toEqual(['Main Page Pizza']);
  });

  test('most read: a duplicate is listed once, odd entries are skipped', () => {
    const f = parseFeed({ mostread: { articles: [null, 5, 'x', { title: 'A', views: 'many' }, { title: 'A', views: 3 }, { views: 3 }, { title: ['A'] }] } });
    expect(f.mostread).toEqual([{ title: 'A', description: '', views: null }]);
  });

  test('on this day: the first related article that is a real article, the year, empty text skipped, at most 5', () => {
    const e = parseFeed(FEED).onthisday;
    expect(e[0]).toEqual({ year: 2012, text: 'The General Assembly accorded Palestine the status of a non-member observer state.', title: 'United Nations General Assembly resolution 67/19' });
    expect(e.map((x) => x.year)).toEqual([2012, 2007, -44, 1987, 1982]);
    expect(e.find((x) => x.year === 1987).title).toBeNull();
  });

  test('picture of the day: only an image, not too big, from Wikimedia, with a file page for credit', () => {
    const img = (patch) => parseFeed({ image: { ...FEED.image, ...patch } }).image;
    expect(img({})).not.toBeNull();
    expect(img({ title: 'File:Clip.webm' })).toBeNull();
    expect(img({ title: 'File:Song.ogg' })).toBeNull();
    expect(img({ title: 'Poplar.jpg' })).toBeNull();
    expect(img({ thumbnail: { ...FEED.image.thumbnail, width: 3000, height: 2000 } })).toBeNull();
    expect(img({ thumbnail: { ...FEED.image.thumbnail, width: 800, height: 5000 } })).toBeNull();
    expect(img({ thumbnail: { source: 'https://evil.example/a.jpg', width: 600, height: 400 } })).toBeNull();
    expect(img({ thumbnail: { source: 'http://upload.wikimedia.org/a.jpg', width: 600, height: 400 } })).toBeNull();
    expect(img({ thumbnail: undefined })).toBeNull();
    expect(img({ thumbnail: { ...FEED.image.thumbnail, width: 'x' } })).toBeNull();
  });

  test('picture of the day: the credit link is a Wikimedia file page, else worked out from the image URL, else no picture', () => {
    const img = (file_page) => parseFeed({ image: { ...FEED.image, file_page } }).image;
    expect(img('https://evil.example/wiki/File:X.jpg').credit).toBe('https://commons.wikimedia.org/wiki/File:Poplar_Sunset_Morocco.jpg');
    expect(img(undefined).credit).toBe('https://commons.wikimedia.org/wiki/File:Poplar_Sunset_Morocco.jpg');
    expect(img('javascript:alert(1)').credit).toContain('https://commons.wikimedia.org/');
    expect(img('https://en.wikipedia.org/wiki/File:Local.png').credit).toBe('https://en.wikipedia.org/wiki/File:Local.png');
    const odd = { ...FEED.image, file_page: undefined, thumbnail: { source: 'https://upload.wikimedia.org/odd/path.jpg', width: 600, height: 400 } };
    expect(parseFeed({ image: odd }).image).toBeNull();
  });

  test("picture of the day: the photographer's name and e-mail from the feed are not carried", () => {
    expect(JSON.stringify(parseFeed(FEED).image)).not.toContain('example.com');
  });

  test('partial feeds keep what they have', () => {
    expect(parseFeed({ mostread: FEED.mostread })).toMatchObject({ tfa: null, onthisday: [], image: null });
    expect(parseFeed({ mostread: FEED.mostread }).mostread).toHaveLength(10);
    expect(parseFeed({ tfa: FEED.tfa }).mostread).toEqual([]);
    expect(parseFeed({ onthisday: FEED.onthisday }).onthisday).toHaveLength(5);
  });

  test('empty and malformed input is the empty feed, never a throw', () => {
    for (const bad of [null, undefined, 0, 'x', [], {}, { tfa: 'x', mostread: 'x', onthisday: {}, image: [] }, { tfa: { title: 5 }, mostread: { articles: 'x' }, onthisday: [null, 1, { text: 5 }], image: { title: 5 } }]) {
      expect(parseFeed(bad)).toEqual(EMPTY_FEED);
    }
    expect(feedIsEmpty(parseFeed({}))).toBe(true);
    expect(feedIsEmpty(parseFeed(FEED))).toBe(false);
  });

  test('a featured article that is not an article (wrong namespace, bad title) is skipped', () => {
    expect(parseFeed({ tfa: { ...FEED.tfa, namespace: { id: 4 } } }).tfa).toBeNull();
    expect(parseFeed({ tfa: { title: '<script>x</script>' } }).tfa).toBeNull();
    expect(parseFeed({ tfa: { title: '../etc' } }).tfa).toBeNull();
  });

  test('a huge answer is bounded', () => {
    const many = Array.from({ length: 5000 }, (_, i) => ({ title: `A${i}`, views: i }));
    expect(parseFeed({ mostread: { articles: many } }).mostread).toHaveLength(10);
  });
});

describe('the date and the cache key', () => {
  test('the feed date is the UTC day, zero padded', () => {
    expect(feedDate(new Date('2026-03-05T23:59:59Z'))).toEqual({ y: '2026', m: '03', d: '05', iso: '2026-03-05' });
    expect(feedDate(new Date('2026-03-06T00:00:00Z')).iso).toBe('2026-03-06');
    expect(feedDate(Date.UTC(2026, 11, 31)).iso).toBe('2026-12-31');
    expect(feedDate(new Date('nonsense')).iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  test('the key has the language and the date', () => {
    const a = feedKey('en', '2026-11-29');
    expect(a).toContain('lang=en');
    expect(a).toContain('date=2026-11-29');
    expect(feedKey('de', '2026-11-29')).not.toBe(a);
    expect(feedKey('en', '2026-11-30')).not.toBe(a);
  });
});

describe('getFeed: one request, cached for an hour per language and day', () => {
  test('one request to the language host with the descriptive User-Agent, then served from the cache', async () => {
    const { wiki, cache, deps } = make();
    const a = await getFeed('de', deps);
    expect(feedCalls(wiki).map((c) => c.url)).toEqual(['https://de.wikipedia.org/api/rest_v1/feed/featured/2026/11/29']);
    expect(feedCalls(wiki)[0].headers['user-agent']).toBe('flisk-library/1.0 (https://library.flisk.si)');
    expect(a.date).toBe('2026-11-29');
    expect(a.mostread).toHaveLength(10);
    const b = await getFeed('de', deps);
    expect(feedCalls(wiki)).toHaveLength(1);
    expect(b).toEqual(a);
    const stored = [...cache.store.entries()].filter(([k]) => k.includes('/feed/'));
    expect(stored).toHaveLength(1);
    expect(stored[0][0]).toContain('lang=de');
    expect(stored[0][0]).toContain('date=2026-11-29');
    expect(stored[0][1].headers['cache-control']).toBe('public, max-age=3600');
    expect(stored[0][1].body).not.toContain('extract_html'); // the parsed result is kept, not the 350 KB answer
  });
  test('another language or another day is another request', async () => {
    let now = NOW;
    const { wiki, deps } = make({}, () => now);
    await getFeed('en', deps);
    await getFeed('uk', deps);
    now = new Date('2026-11-30T00:00:01Z');
    await getFeed('en', deps);
    expect(feedCalls(wiki).map((c) => c.url.split('/featured/')[1])).toEqual(['2026/11/29', '2026/11/29', '2026/11/30']);
  });
  test('a failure is not cached, so the next view tries again', async () => {
    const { wiki, deps } = make({ down: true });
    expect(await getFeed('en', deps)).toBeNull();
    expect(await getFeed('en', deps)).toBeNull();
    expect(feedCalls(wiki)).toHaveLength(2);
  });
  test('malformed and non-JSON answers', async () => {
    expect(await getFeed('en', make({ feed: '<html>nope</html>' }).deps)).toBeNull();
    expect(await getFeed('en', make({ feed: '[1,2]' }).deps)).toMatchObject({ tfa: null, mostread: [], onthisday: [] });
  });
  test('a 404 (no feed for that day or language) is an empty feed, kept for 10 minutes', async () => {
    const { wiki, cache, deps } = make({ feed: null });
    expect(await getFeed('en', deps)).toEqual({ date: '2026-11-29', ...EMPTY_FEED });
    await getFeed('en', deps);
    expect(feedCalls(wiki)).toHaveLength(1);
    expect([...cache.store.entries()].find(([k]) => k.includes('/feed/'))[1].headers['cache-control']).toBe('public, max-age=600');
  });
  test('without a cache it still works, and a broken cache does not break it', async () => {
    const wiki = fakeWikipedia();
    expect((await getFeed('en', { fetch: wiki.fetch, cache: null, now: NOW })).tfa.title).toContain('Fish');
    const bad = { match: async () => { throw new Error('boom'); }, put: async () => { throw new Error('boom'); } };
    expect((await getFeed('en', { fetch: wiki.fetch, cache: bad, now: NOW })).mostread).toHaveLength(10);
  });
});

describe('the home page', () => {
  test('shows every block: featured article, most read, on this day, picture of the day, discover', async () => {
    const { get } = make();
    const r = await get('/?lang=en');
    expect(r.status).toBe(200);
    const h = await r.text();
    expect(h).toContain('name="q"');
    expect(h).toContain('Sunday, 29 November 2026');
    expect(h).toContain('Featured article');
    expect(h).toContain('href="/wiki/Fish_%26_Chips_%22Classic%22?lang=en"');
    expect(h).toContain('>Read</a>');
    expect(h).toContain('Most read');
    expect(h).toContain('href="/wiki/Bronson_Reed?lang=en"');
    expect(h).toContain('705,423 views');
    expect(h).toContain('on 28 November');
    expect(h).toContain('On this day, 29 November');
    expect(h).toContain('44 BC');
    expect(h).toContain('href="/wiki/United_Nations_General_Assembly_resolution_67%2F19?lang=en"');
    expect(h).toContain('Picture of the day');
    expect(h).toContain('href="https://commons.wikimedia.org/wiki/File:Poplar_Sunset_Morocco.jpg"');
    expect(h).toContain('licensed CC BY-SA 4.0');
    expect(h).toContain('Discover');
    expect(h).toContain('href="/random?lang=en"');
    expect(h.match(/<ol class="top"/g)).toHaveLength(1);
    expect(h.match(/<li><span class="rk">/g)).toHaveLength(10);
    expect(h.match(/<span class="yr">/g)).toHaveLength(5);
  });

  test('special pages are not listed in most read', async () => {
    const h = await (await make().get('/?lang=en')).text();
    for (const bad of ['Main_Page', 'Special%3ASearch', 'Special:Search', 'Portal%3AArts', 'Wikipedia%3AFeatured']) expect(h).not.toContain(bad);
  });

  test('one request to Wikipedia per home view, none for a cached one', async () => {
    const { get, wiki } = make();
    await get('/?lang=en');
    await get('/?lang=en');
    await get('/?lang=en');
    expect(wiki.calls).toHaveLength(1);
  });

  test('a results page does not ask for the feed', async () => {
    const { get, wiki } = make();
    await get('/?q=ljubljana');
    expect(feedCalls(wiki)).toHaveLength(0);
  });

  test('HTML in titles, descriptions, extracts and captions is escaped, never injected', async () => {
    const h = await (await make().get('/?lang=en')).text();
    expect(h).not.toContain('<script>alert(1)</script>');
    expect(h).not.toContain('<img src=x');
    expect(h).not.toContain('<b>markup</b>');
    expect(h).not.toContain('<b>fraudster</b>');
    expect(h).not.toContain('<b>at sunset</b>');
    expect(h).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(h).toContain('Fish &amp; Chips &quot;Classic&quot;');
    expect(h).toContain('&lt;b&gt;markup&lt;/b&gt; &amp; an ampersand');
    expect(h).not.toContain('someone@example.com');
    // only our own markup carries script tags: the Flisk bar, the shared footer, the analytics snippet and the language picker's script, nothing from the feed
    expect(h.match(/<script/g)).toHaveLength(4);
  });

  test('attribution: the CC BY-SA 4.0 line with the license link, a credit per block, the picture links to its file page, no logo', async () => {
    const h = await (await make().get('/?lang=en')).text();
    expect(h).toContain('Text from Wikipedia, available under <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license noopener">CC BY-SA 4.0</a>');
    expect(h).toContain("Today's featured article on");
    expect(h).toContain('The most read articles on');
    expect(h).toContain('“On this day”');
    expect(h).toContain('Image from Wikimedia Commons');
    expect(h).toContain('history and authors');
    expect(h).toContain('not Wikipedia and is not affiliated');
    expect(h).not.toMatch(/<img[^>]+(wikipedia-logo|wordmark)/i);
  });

  test('every image comes from a Wikimedia host the CSP allows', async () => {
    const h = await (await make().get('/?lang=en')).text();
    const srcs = [...h.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
    expect(srcs.length).toBeGreaterThanOrEqual(2);
    for (const s of srcs) expect(new URL(s.replace(/&amp;/g, '&')).hostname).toMatch(/^(upload|thumb)\.wikimedia\.org$/);
    const c = csp();
    expect(c).toContain('https://upload.wikimedia.org');
    expect(c).toContain('https://thumb.wikimedia.org');
  });

  test('the content is in the visitor language: lang attribute, host and links', async () => {
    const { get, wiki } = make();
    const h = await (await get('/?lang=uk')).text();
    expect(wiki.calls[0].url).toStartWith('https://uk.wikipedia.org/api/rest_v1/feed/featured/');
    expect(h).toContain('lang="uk" dir="ltr"');
    expect(h).toContain('/wiki/Bronson_Reed?lang=uk');
    expect(h).toContain('/?q=%D0%9D%D0%B0%D1%83%D0%BA%D0%B0&amp;lang=uk');
  });

  test('the language comes from Accept-Language when ?lang= is missing, and an evil lang is a 400 with no request', async () => {
    const { get, wiki } = make();
    await get('/', { headers: { 'accept-language': 'de-DE,de;q=0.9' } });
    expect(wiki.calls[0].url).toStartWith('https://de.wikipedia.org/');
    const w2 = make();
    for (const evil of ['evil.com/x', '../../etc', 'en.evil.com%23', 'en%0d%0a', 'zz', '%00', 'xx']) {
      const r = await w2.get(`/?lang=${evil}`);
      expect([evil, r.status]).toEqual([evil, 400]);
    }
    expect((await w2.get('/random?lang=evil.com')).status).toBe(400);
    expect(w2.wiki.calls).toHaveLength(0);
  });

  test('Wikipedia is down: the home is a 200 with the search box, Discover and the attribution, not an error', async () => {
    const { get } = make({ down: true });
    const r = await get('/?lang=en');
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store'); // the thin page is not kept by browsers
    const h = await r.text();
    expect(h).toContain('name="q"');
    expect(h).toContain('Discover');
    expect(h).toContain('href="/random?lang=en"');
    expect(h).toContain('CC BY-SA 4.0');
    expect(h).not.toContain('Most read');
    expect(h).not.toContain('Featured article');
  });

  test('the fetch itself throws: still a 200 with the search box', async () => {
    const r = await handle(new Request('https://library.flisk.si/?lang=en'), env, { fetch: async () => { throw new Error('network'); }, cache: null });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('name="q"');
  });

  test('garbage from Wikipedia: still a 200 with the search box', async () => {
    for (const feed of ['<html>', '{"mostread":"x"}', {}, null]) {
      const r = await make({ feed }).get('/?lang=en');
      expect(r.status).toBe(200);
      const h = await r.text();
      expect(h).toContain('name="q"');
      expect(h).toContain('Discover');
    }
  });

  test('a partial feed shows the blocks it has and skips the others', async () => {
    const h = await (await make({ feed: { mostread: FEED.mostread } }).get('/?lang=en')).text();
    expect(h).toContain('Most read');
    expect(h).not.toContain('Featured article');
    expect(h).not.toContain('On this day');
    expect(h).not.toContain('Picture of the day');
    const h2 = await (await make({ feed: { image: FEED.image } }).get('/?lang=en')).text();
    expect(h2).toContain('Picture of the day');
    expect(h2).not.toContain('Most read');
  });

  test('Discover: topics are search links, in the language where we know the words, English otherwise', async () => {
    const { get } = make({ feed: null });
    const en = await (await get('/?lang=en')).text();
    for (const t of ['Science', 'History', 'Geography', 'Art', 'Music', 'Space', 'Animals', 'Technology']) expect(en).toContain(`href="/?q=${t}&amp;lang=en"`);
    const sl = await (await get('/?lang=sl')).text();
    expect(sl).toContain('q=Zgodovina&amp;lang=sl');
    const ja = await (await get('/?lang=ja')).text();
    expect(ja).toContain('q=Science&amp;lang=ja');
    expect(topicsFor('en')).toHaveLength(8);
    for (const l of ['uk', 'ru', 'de', 'fr', 'es', 'it', 'pt', 'pl', 'sl']) expect(topicsFor(l)).toHaveLength(8);
  });

  test('responsive and themed: two columns on wide screens, one on phones, light and dark', async () => {
    const h = await (await make().get('/?lang=en')).text();
    expect(h).toContain('.cols{display:grid;grid-template-columns:repeat(2');
    expect(h).toContain('@media (max-width:860px)');
    expect(h).toContain('prefers-color-scheme:dark');
    expect(h).toContain('name="viewport"');
  });

  test('homePage renders with no feed at all', () => {
    expect(homePage({ lang: 'en' })).toContain('name="q"');
    expect(homePage({ lang: 'en', feed: null })).toContain('Discover');
  });

  test('the strict CSP and nosniff are on the home; short caching only with ?lang= and content', async () => {
    const r = await make().get('/?lang=en');
    expect(r.headers.get('content-security-policy')).toBe(csp());
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('cache-control')).toBe('public, max-age=300');
    expect((await make().get('/')).headers.get('cache-control')).toBe('no-store');
  });

  test('HEAD answers with the headers and no body; POST is 405', async () => {
    const { get, wiki } = make();
    const head = await get('/?lang=en', { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    expect(head.headers.get('content-type')).toBe('text/html; charset=utf-8');
    const before = wiki.calls.length;
    for (const p of ['/', '/random', '/?lang=en']) {
      const r = await get(p, { method: 'POST', body: 'x=1' });
      expect([p, r.status]).toEqual([p, 405]);
      expect(r.headers.get('allow')).toBe('GET, HEAD');
    }
    expect(wiki.calls).toHaveLength(before);
  });

  test('the OpenSearch link and the Flisk bar are still there', async () => {
    const h = await (await make().get('/?lang=en')).text();
    expect(h).toContain('rel="search"');
    expect(h).toContain('https://flisk.si/assets/bar.js');
    expect(h).toContain('https://flisk.si/assets/footer.js');
  });
});

describe('/random', () => {
  test('asks Wikipedia for a random summary without following its redirect, then 302s to our reader', async () => {
    const { get, wiki } = make();
    const r = await get('/random?lang=en');
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/wiki/Andr%C3%A9_Briche?lang=en');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(wiki.calls).toHaveLength(1);
    expect(wiki.calls[0].url).toBe('https://en.wikipedia.org/api/rest_v1/page/random/summary');
    expect(wiki.calls[0].redirect).toBe('manual');
    expect(wiki.calls[0].headers['user-agent']).toBe('flisk-library/1.0 (https://library.flisk.si)');
  });
  test('uses the language host, and the language travels on', async () => {
    const { get, wiki } = make();
    const r = await get('/random?lang=sl');
    expect(wiki.calls[0].url).toStartWith('https://sl.wikipedia.org/');
    expect(r.headers.get('location')).toEndWith('?lang=sl');
    const r2 = await get('/random', { headers: { 'accept-language': 'fr' } });
    expect(r2.headers.get('location')).toEndWith('?lang=fr');
  });
  test('is random every time: never cached', async () => {
    const { get, wiki, cache } = make();
    await get('/random?lang=en');
    await get('/random?lang=en');
    expect(wiki.calls).toHaveLength(2);
    expect(cache.store.size).toBe(0);
  });
  test('a JSON answer instead of a redirect also works', async () => {
    const r = await make({ random: 'json' }).get('/random?lang=en');
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/wiki/Maribor?lang=en');
  });
  test('an unexpected redirect target, a bad title or an error falls back to the home, never to a foreign address', async () => {
    for (const random of ['evil', 'nopath', 'badtitle', 'special', 'empty', 'error', 'html']) {
      const r = await make({ random }).get('/random?lang=en');
      expect([random, r.status, r.headers.get('location')]).toEqual([random, 302, '/?lang=en']);
    }
    const down = await make({ down: true }).get('/random?lang=de');
    expect(down.headers.get('location')).toBe('/?lang=de');
  });
  test('a fetch that throws falls back to the home', async () => {
    const r = await handle(new Request('https://library.flisk.si/random?lang=en'), env, { fetch: async () => { throw new Error('x'); } });
    expect(r.headers.get('location')).toBe('/?lang=en');
  });
  test('the location is always our own relative path', async () => {
    const r = await make().get('/random?lang=en');
    expect(r.headers.get('location')).toMatch(/^\/wiki\/[^/]+\?lang=[a-z]{2}$/);
  });
  test('HEAD works, robots.txt keeps crawlers off it', async () => {
    const { get } = make();
    const r = await get('/random?lang=en', { method: 'HEAD' });
    expect(r.status).toBe(302);
    expect(await (await get('/robots.txt')).text()).toContain('Disallow: /random');
  });
  test('titleFromSummaryLocation and randomTitle', async () => {
    expect(titleFromSummaryLocation('https://en.wikipedia.org/api/rest_v1/page/summary/Foo_bar', 'en')).toBe('Foo bar');
    expect(titleFromSummaryLocation('/api/rest_v1/page/summary/Foo', 'en')).toBe('Foo');
    expect(titleFromSummaryLocation('https://de.wikipedia.org/api/rest_v1/page/summary/Foo', 'en')).toBeNull();
    expect(titleFromSummaryLocation('http://en.wikipedia.org/api/rest_v1/page/summary/Foo', 'en')).toBeNull();
    expect(titleFromSummaryLocation('https://en.wikipedia.org.evil.com/api/rest_v1/page/summary/Foo', 'en')).toBeNull();
    expect(titleFromSummaryLocation('https://en.wikipedia.org/api/rest_v1/page/summary/%E0%A4%A', 'en')).toBeNull();
    expect(titleFromSummaryLocation(null, 'en')).toBeNull();
    expect(await randomTitle('en', { fetch: fakeWikipedia().fetch })).toBe('André Briche');
  });
});

describe('long text is cut at a sentence, not in a word', () => {
  test('the featured extract ends at a full stop when it has to be shortened', () => {
    const long = `${'First sentence is here. '.repeat(20)}Tail without end ${'word '.repeat(80)}`;
    const t = parseFeed({ tfa: { title: 'Long', extract: long } }).tfa;
    expect(t.extract.length).toBeLessThanOrEqual(620);
    expect(t.extract.endsWith('.')).toBe(true);
    const noStops = parseFeed({ tfa: { title: 'Long', extract: 'word '.repeat(300) } }).tfa.extract;
    expect(noStops.endsWith('word…')).toBe(true);
  });
});

describe('Flisk analytics', () => {
  test('the page head carries the analytics snippet and the CSP allows it', async () => {
    const r = await make().get('/?lang=en');
    const h = await r.text();
    const head = h.slice(h.indexOf('<head>'), h.indexOf('</head>'));
    expect(head).toContain('<script defer data-domain="library.flisk.si" src="https://flisk.sh/a.js"></script>');
    const c = csp();
    expect(c).toMatch(/script-src[^;]*https:\/\/flisk\.sh/);
    expect(c).toMatch(/connect-src[^;]*https:\/\/flisk\.sh/);
  });
});
