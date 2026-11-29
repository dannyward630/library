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

// A fetch that answers like Wikipedia. `calls` records every request (url and headers).
export function fakeWikipedia({ down = false } = {}) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    calls.push({ url: String(url), headers: init.headers || {} });
    if (down) return new Response('busy', { status: 503 });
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
