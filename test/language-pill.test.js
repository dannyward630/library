import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { LANGS } from '../src/wiki.js';
import { fakeWikipedia, fakeCache } from './fakes.js';

const env = { PUBLIC_ORIGIN: 'https://library.flisk.si' };
const get = (path, init) => handle(new Request(`https://library.flisk.si${path}`, init), env, { fetch: fakeWikipedia().fetch, cache: fakeCache() });

// The one pill in a page, as HTML.
const pillOf = (html) => /<details class="lang">[\s\S]*?<\/details>/.exec(html)?.[0] ?? '';
const rowsOf = (pill) => [...pill.matchAll(/<li><a href="([^"]*)" lang="([^"]*)" hreflang="([^"]*)"( aria-current="true")?>/g)].map((m) => ({ href: m[1], lang: m[2], hreflang: m[3], current: Boolean(m[4]) }));

describe('language pill', () => {
  test('lists exactly the languages this site serves, English first, each in its own name', async () => {
    const html = await (await get('/?lang=uk')).text();
    const pill = pillOf(html);
    expect(pill).not.toBe('');
    const codes = Object.keys(LANGS);
    expect(codes[0]).toBe('en');
    const rows = rowsOf(pill);
    expect(rows.map((r) => r.hreflang)).toEqual(codes);
    expect(rows.map((r) => r.lang)).toEqual(codes);
    expect(rows.map((r) => r.href)).toEqual(codes.map((c) => `/?lang=${c}`));
    const names = [...pill.matchAll(/<span>([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(names).toEqual(Object.values(LANGS));
  });

  test('the summary is labelled Language and shows the current short code', async () => {
    const pill = pillOf(await (await get('/?lang=de')).text());
    expect(pill).toContain('<summary aria-label="Language">');
    expect(pill).toContain('<span lang="de">DE</span>');
  });

  test('CJK languages show their native name on the pill', async () => {
    expect(pillOf(await (await get('/?lang=ja')).text())).toContain('<span lang="ja">日本語</span>');
    expect(pillOf(await (await get('/?lang=zh')).text())).toContain('<span lang="zh">中文</span>');
    expect(pillOf(await (await get('/?lang=ko')).text())).toContain('<span lang="ko">한국어</span>');
  });

  test('exactly one row is marked current, with aria-current and a check', async () => {
    const pill = pillOf(await (await get('/?lang=fr')).text());
    const current = rowsOf(pill).filter((r) => r.current);
    expect(current.map((r) => r.lang)).toEqual(['fr']);
    expect(pill.match(/aria-current="true"/g)).toHaveLength(1);
    expect(pill.match(/class="ck"/g)).toHaveLength(1);
  });

  test('the pill is on the results and the article-less pages too, once per page', async () => {
    const results = await (await get('/?q=Ljubljana&lang=es')).text();
    expect(results.match(/<details class="lang">/g)).toHaveLength(1);
    expect(results).toContain('<header class="top">');
  });

  test('no redirect by browser language: a German Accept-Language still gets the page, not a redirect', async () => {
    const r = await get('/', { headers: { 'accept-language': 'de-DE,de;q=0.9' }, redirect: 'manual' });
    expect(r.status).toBe(200);
    expect(r.headers.get('location')).toBeNull();
    const html = await r.text();
    expect(html).toContain('<html lang="en">');
    expect(html).not.toContain('navigator');
    expect(html).not.toContain('Accept-Language');
  });

  test('keyboard and click-outside script is present and reads no browser language', async () => {
    const html = await (await get('/?lang=uk')).text();
    expect(html).toContain("e.key!=='Escape'");
    expect(html).toContain('ds[i].contains(e.target)');
    expect(html).not.toMatch(/navigator\.|languages/);
  });
});

describe('language pill links', () => {
  test('a translated article links each row to the same article in that language', async () => {
    const pill = pillOf(await (await get('/wiki/Ljubljana?lang=en')).text());
    const rows = Object.fromEntries(rowsOf(pill).map((r) => [r.lang, r.href]));
    expect(rows.de).toBe('/wiki/Ljubljana?lang=de');
    expect(rows.uk).toContain('?lang=uk');
    expect(rows.uk).not.toContain('/?q=');
  });

  test('an untranslated language on an article links to that language home page, not a search', async () => {
    const pill = pillOf(await (await get('/wiki/Ljubljana?lang=en')).text());
    const rows = Object.fromEntries(rowsOf(pill).map((r) => [r.lang, r.href]));
    expect(rows.fr).toBe('/?lang=fr');
    expect(rows.ja).toBe('/?lang=ja');
    expect(Object.values(rows).some((h) => h.includes('q='))).toBe(false);
  });

  test('the not-found page links every row to that language home page', async () => {
    const html = await (await get('/wiki/Zz_no_such_article_zz?lang=en')).text();
    const rows = rowsOf(pillOf(html));
    expect(rows.length).toBe(Object.keys(LANGS).length);
    expect(rows.map((r) => r.href)).toEqual(Object.keys(LANGS).map((c) => `/?lang=${c}`));
  });

  test('the home page has the pill inside its header bar, not in the body', async () => {
    const html = await (await get('/?lang=en')).text();
    const header = /<header class="top">[\s\S]*?<\/header>/.exec(html)?.[0] ?? '';
    expect(header).toContain('<details class="lang">');
    expect(html.match(/<details class="lang">/g)).toHaveLength(1);
  });
});

describe('language pill on results', () => {
  test('each row keeps the same search and switches only the language', async () => {
    const rows = rowsOf(pillOf(await (await get('/?q=Ljubljana&lang=es')).text()));
    expect(rows.map((r) => r.href)).toEqual(Object.keys(LANGS).map((c) => `/?q=Ljubljana&amp;lang=${c}`));
  });
});
