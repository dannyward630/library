// A fake Wikipedia (fetch) and a fake Cache API for the tests. Nothing here touches the network.
export const thumb = (name, w = 160, h = 120) => ({ source: `https://upload.wikimedia.org/wikipedia/commons/thumb/c/c7/${name}/${w}px-${name}`, width: w, height: h });

export const LJ_EXTRACT = [
  'Ljubljana is the capital of Slovenia. It is <b>not</b> a <script>alert(1)</script> city.',
  'It stands on a river.',
  '',
  '',
  '== History ==',
  '',
  'A Roman city called Emona stood here. The formula {\\displaystyle e^{i\\pi }+1=0} is famous.',
  '',
  '',
  '=== Antiquity <img src=x onerror=alert(1)> ===',
  '',
  'Emona was founded in the 1st century.',
  '',
  '',
  '== Geography ==',
  '=== Climate ===',
  '',
  'Cold winters.',
  '',
  '',
  '== References ==',
  '',
  '',
  '== External links ==',
  '',
].join('\n');

export const SEARCH = {
  batchcomplete: true,
  query: {
    pages: [
      { pageid: 2, ns: 0, title: 'University of Ljubljana', index: 3, extract: 'The university <b>x</b>.', description: 'Public university in Slovenia', thumbnail: thumb('Uni.jpg') },
      { pageid: 1, ns: 0, title: 'Ljubljana', index: 1, extract: 'Ljubljana is the capital and largest city of Slovenia.', description: 'Capital and largest city of Slovenia', thumbnail: thumb('Lj.jpg') },
      { pageid: 3, ns: 0, title: 'Ljubljana Gap', index: 2, extract: 'A gap.' },
    ],
  },
};
export const RELATED = { batchcomplete: true, query: { pages: [{ pageid: 1, ns: 0, title: 'Ljubljana', index: 1 }, { pageid: 9, ns: 0, title: 'Maribor', index: 2, description: 'City in Slovenia' }, { pageid: 10, ns: 0, title: 'Zagreb', index: 3 }] } };
export const ARTICLE = {
  batchcomplete: true,
  query: {
    pages: [{ pageid: 1, ns: 0, title: 'Ljubljana', extract: LJ_EXTRACT, description: 'Capital and largest city of Slovenia', thumbnail: thumb('Lj_old_town.jpg', 800, 600), langlinks: [{ lang: 'de', title: 'Ljubljana' }, { lang: 'uk', title: 'Любляна' }, { lang: 'xx', title: 'Nope' }, { lang: 'sl', title: 'Ljubljana' }] }],
  },
};
export const SUMMARY = { type: 'standard', title: 'Ljubljana', namespace: { id: 0, text: '' }, description: 'Capital and largest city of Slovenia', extract: 'Ljubljana is the capital of Slovenia.', thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c7/Lj.jpg/330px-Lj.jpg', width: 330, height: 248 }, content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Ljubljana' } } };


// A realistic slice of Wikipedia's featured-content feed (feed/featured/{yyyy}/{mm}/{dd}): the real thing has the same
// shape with far more in it. Includes what the home must filter or escape.
const page = (title, extra = {}) => ({
  type: 'standard', title: title.replace(/ /g, '_'), displaytitle: `<span class="mw-page-title-main">${title}</span>`, namespace: { id: 0, text: '' },
  titles: { canonical: title.replace(/ /g, '_'), normalized: title }, pageid: 1, lang: 'en', dir: 'ltr', ...extra,
});
export const FEED = {
  tfa: page('Fish & Chips "Classic"', {
    description: 'British dish <img src=x onerror=alert(1)>',
    extract: 'Fish and chips is a hot dish. <script>alert(1)</script> It is sold in shops.',
    extract_html: '<p>Fish and chips is a hot dish.</p>',
    thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Fish.jpg/330px-Fish.jpg', width: 330, height: 220 },
  }),
  mostread: {
    date: '2026-11-28Z',
    articles: [
      page('Main Page', { views: 9000000, rank: 1 }),
      page('Special:Search', { namespace: { id: -1, text: 'Special' }, views: 800000, rank: 2 }),
      { ...page('Wikipedia:Featured articles', { views: 700000, rank: 3 }), namespace: { id: 4, text: 'Wikipedia' } },
      { title: 'Portal:Arts', views: 600000, rank: 4 }, // no namespace field: caught by the prefix
      page('Bronson Reed', { views: 705423, rank: 5, description: 'Australian wrestler' }),
      page('Archaic smile', { views: 262694, rank: 6 }),
      page('Ramayana: Part 1', { views: 248713, rank: 7 }), // a colon in a real article title is fine
      page('Elizabeth Holmes', { views: 147420, rank: 8, description: 'American <b>fraudster</b>' }),
      page('Deaths in 2026', { views: 132283, rank: 9 }),
      page('Ansel Adams', { rank: 10 }), // no views
      page('Jess Wilson', { views: 140649, rank: 11 }),
      page('Survivor Series', { views: 142922, rank: 12 }),
      page('The Feeling of Power', { views: 104480, rank: 13 }),
      page('Moby-Dick', { views: 100000, rank: 14 }),
      page('Hamlet', { views: 99000, rank: 15 }),
      page('Zagreb', { views: 98000, rank: 16 }),
    ],
  },
  onthisday: [
    { text: 'The General Assembly accorded Palestine the status of a non-member observer state.', year: 2012, pages: [{ ...page('Category:Palestine'), namespace: { id: 14, text: 'Category' } }, page('United Nations General Assembly resolution 67/19')] },
    { text: 'Event with <b>markup</b> & an ampersand.', year: 2007, pages: [page('Ljubljana')] },
    { text: '', year: 1999, pages: [page('Empty text')] },
    { text: 'Julius Caesar was assassinated.', year: -44, pages: [page('Julius Caesar')] },
    { text: 'An event with no related articles.', year: 1987, pages: [] },
    { text: 'Event six.', year: 1982, pages: [page('Six')] },
    { text: 'Event seven.', year: 1979, pages: [page('Seven')] },
  ],
  image: {
    title: 'File:Poplar Sunset Morocco.jpg',
    thumbnail: { source: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fb/Poplar_Sunset_Morocco.jpg/960px-Poplar_Sunset_Morocco.jpg?utm_source=commons.wikimedia.org', width: 640, height: 427 },
    image: { source: 'https://upload.wikimedia.org/wikipedia/commons/f/fb/Poplar_Sunset_Morocco.jpg', width: 8318, height: 5545 },
    file_page: 'https://commons.wikimedia.org/wiki/File:Poplar_Sunset_Morocco.jpg',
    artist: { html: '<a href="mailto:someone@example.com">Someone</a>', text: 'Someone someone@example.com' },
    license: { type: 'CC BY-SA 4.0', code: 'cc-by-sa-4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0' },
    description: { html: '<b>x</b>', text: 'Black poplar glows <b>at sunset</b>. Sheep follow the shepherd home.', lang: 'en' },
  },
  news: [],
  dyk: [],
};

// A fetch that answers like Wikipedia. `calls` records every request (url and headers).
// feed: a feed object, a string (sent as is), or null (the feed 404s). random: 'redirect' | 'json' | 'evil' | 'nopath' | 'bad' | 'empty' | 'error'.
export function fakeWikipedia({ down = false, feed = FEED, random = 'redirect' } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    calls.push({ url: String(url), headers: init.headers || {}, redirect: init.redirect });
    if (down) return new Response('busy', { status: 503 });
    if (u.pathname.startsWith('/api/rest_v1/feed/featured/')) {
      if (feed === null) return new Response('{"type":"not_found"}', { status: 404 });
      return typeof feed === 'string' ? new Response(feed, { status: 200 }) : Response.json(feed);
    }
    if (u.pathname === '/api/rest_v1/page/random/summary') {
      const to = (loc) => new Response('See Other', { status: 303, headers: { location: loc } });
      switch (random) {
        case 'redirect': return to('https://' + u.hostname + '/api/rest_v1/page/summary/Andr%C3%A9_Briche');
        case 'json': return Response.json({ ...SUMMARY, title: 'Maribor' });
        case 'evil': return to('https://evil.example/api/rest_v1/page/summary/Pwned');
        case 'nopath': return to('https://' + u.hostname + '/wiki/Elsewhere');
        case 'badtitle': return to('https://' + u.hostname + '/api/rest_v1/page/summary/A%23B');
        case 'special': return to('https://' + u.hostname + '/api/rest_v1/page/summary/Special%3ASearch');
        case 'empty': return to('');
        case 'error': return new Response('x', { status: 500 });
        default: return new Response('<html>no</html>', { status: 200 });
      }
    }
    if (u.pathname.startsWith('/api/rest_v1/page/summary/')) {
      const t = decodeURIComponent(u.pathname.split('/').pop());
      return t === 'Ljubljana' ? Response.json(SUMMARY) : new Response('{"type":"https://mediawiki.org/wiki/HyperSwitch/errors/not_found"}', { status: 404 });
    }
    const p = u.searchParams;
    if (p.get('generator') === 'search') {
      const q = p.get('gsrsearch');
      if (q.startsWith('morelike:')) return q.includes('Brokenrelated') ? new Response('nope', { status: 500 }) : Response.json(RELATED);
      if (q === 'nothing') return Response.json({ batchcomplete: true });
      if (q === 'broken') return Response.json({ query: { pages: 'oops' } });
      if (q === 'garbage') return new Response('<html>not json</html>', { status: 200 });
      if (q === 'apierror') return Response.json({ error: { code: 'badvalue', info: 'x' } });
      return Response.json(SEARCH);
    }
    if (p.get('titles')) {
      const t = p.get('titles');
      if (t === 'Nosuch') return Response.json({ batchcomplete: true, query: { pages: [{ ns: 0, title: 'Nosuch', missing: true }] } });
      if (t === 'Talk:Ljubljana') return Response.json({ query: { pages: [{ ns: 1, title: 'Talk:Ljubljana', extract: 'x' }] } });
      if (t === 'Emptyextract') return Response.json({ query: { pages: [{ ns: 0, title: 'Emptyextract', extract: '' }] } });
      if (t === 'Brokenrelated') return Response.json({ query: { pages: [{ ...ARTICLE.query.pages[0], title: 'Brokenrelated' }] } });
      if (t === 'Ljubljana' || t === 'LJ' || t === 'ljubljana') return Response.json(ARTICLE);
    }
    return new Response('{}', { status: 404 });
  };
  return { fetch, calls };
}

export function fakeCache() {
  const store = new Map();
  return {
    store,
    match: async (req) => {
      const hit = store.get(req.url);
      return hit ? new Response(hit.body, { headers: hit.headers }) : undefined;
    },
    put: async (req, res) => {
      store.set(req.url, { body: await res.text(), headers: Object.fromEntries(res.headers) });
    },
  };
}

export function fakeCaseSensitiveWikipedia() {
  const calls = [];
  const titles = new Map([['Us', 'Us'], ['US', 'United States'], ['United States', 'United States'], ['The Longest Journey', 'The Longest Journey']]);
  const fetch = async (raw) => {
    const url = new URL(raw);
    calls.push(url);
    const summary = url.pathname.startsWith('/api/rest_v1/page/summary/');
    const relatedQuery = url.searchParams.get('gsrsearch');
    if (relatedQuery?.startsWith('morelike:')) {
      const title = relatedQuery === 'morelike:Us' ? 'Names and meanings' : 'Countries and regions';
      return Response.json({ query: { pages: [{ title, ns: 0, index: 1 }] } });
    }
    const requested = summary ? decodeURIComponent(url.pathname.split('/').at(-1)).replaceAll('_', ' ') : url.searchParams.get('titles');
    const title = titles.get(requested);
    if (summary) return title ? Response.json({ type: 'standard', title, namespace: { id: 0 }, extract: `Summary of ${title}` }) : new Response(null, { status: 404 });
    return Response.json({ query: { pages: [
      title ? { title, ns: 0, extract: `An article about ${title}.` } : { title: requested, ns: 0, missing: true },
    ] } });
  };
  return { fetch, calls };
}
