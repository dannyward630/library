import { describe, expect, test } from 'bun:test';
import { handle } from '../src/index.js';
import { openSearchXml, SEARCH_LINK, OPENSEARCH_TYPE } from '../src/opensearch.js';
import { fakeWikipedia } from './fakes.js';

const env = { PUBLIC_ORIGIN: 'https://library.flisk.si' };
const deps = () => ({ fetch: fakeWikipedia().fetch, cache: null });
const get = (path, init, e = env, d = deps()) => handle(new Request(`https://library.flisk.si${path}`, init), e, d);

describe('OpenSearch descriptor', () => {
  test('/opensearch.xml is served as an OpenSearch description with the search template', async () => {
    const r = await get('/opensearch.xml');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe(OPENSEARCH_TYPE);
    const xml = await r.text();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/"');
    expect(xml).toContain('<ShortName>flisk library</ShortName>');
    expect(xml).toContain('<Url type="text/html" method="get" template="https://library.flisk.si/?q={searchTerms}"/>');
    expect(xml.trimEnd().endsWith('</OpenSearchDescription>')).toBe(true);
  });

  test('the icon is a 16x16 PNG, the size Chromium accepts for a search engine', async () => {
    const xml = await (await get('/opensearch.xml')).text();
    expect(xml).toContain('<Image width="16" height="16" type="image/png">https://library.flisk.si/icon-16.png</Image>');
    const r = await get('/icon-16.png');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await r.arrayBuffer());
    // PNG signature, then the IHDR chunk: width and height as 32-bit big-endian at bytes 16..23.
    expect(Array.from(bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(new TextDecoder().decode(bytes.slice(12, 16))).toBe('IHDR');
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(16)).toBe(16);
    expect(view.getUint32(20)).toBe(16);
  });

  test('the 512 icon is a 512x512 PNG and the SVG and favicon are served', async () => {
    const png = new Uint8Array(await (await get('/icon-512.png')).arrayBuffer());
    const view = new DataView(png.buffer);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([512, 512]);
    const fav = await get('/favicon.ico');
    expect(fav.headers.get('content-type')).toBe('image/png');
    const svg = await get('/icon.svg');
    expect(svg.headers.get('content-type')).toBe('image/svg+xml');
    expect(await svg.text()).toContain('#b45309');
  });

  test('HEAD answers with the headers and no body', async () => {
    const r = await get('/opensearch.xml', { method: 'HEAD' });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe(OPENSEARCH_TYPE);
    expect(await r.text()).toBe('');
  });

  test('the template follows PUBLIC_ORIGIN, so a local or staging copy advertises itself', () => {
    const xml = openSearchXml('http://localhost:8802/');
    expect(xml).toContain('template="http://localhost:8802/?q={searchTerms}"');
    expect(xml).toContain('<moz:SearchForm>http://localhost:8802/</moz:SearchForm>');
  });

  test('the template is a real search: filling it in reaches the results page for that query', async () => {
    const xml = await (await get('/opensearch.xml')).text();
    const template = xml.match(/template="([^"]+)"/)[1];
    const r = await handle(new Request(template.replace('{searchTerms}', encodeURIComponent('ljubljana'))), env, deps());
    expect(r.status).toBe(200);
    const page = await r.text();
    expect(page).toContain('Articles for “ljubljana”');
    expect(page).toContain('Read the article');
  });
});

describe('pages advertise the descriptor', () => {
  test('the home page links the OpenSearch descriptor', async () => {
    expect(await (await get('/')).text()).toContain(SEARCH_LINK);
  });
  test('a results page links it too', async () => {
    expect(await (await get('/?q=ljubljana')).text()).toContain(SEARCH_LINK);
  });
  test('the link is relative', () => {
    expect(SEARCH_LINK).toContain('href="/opensearch.xml"');
    expect(SEARCH_LINK).toContain('rel="search"');
    expect(SEARCH_LINK).toContain(`type="${OPENSEARCH_TYPE}"`);
  });
});
