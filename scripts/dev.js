// Local run without wrangler (wrangler dev cannot forward requests under Bun): bun scripts/dev.js
// It talks to the live Wikipedia, so a small in-memory cache stands in for the Cache API: reload as much as you
// like, each search or article is asked of Wikipedia once. Keep manual runs light.
import { handle } from '../src/index.js';
const port = Number(process.env.PORT || 8802);

const store = new Map();
const cache = {
  match: async (req) => {
    const hit = store.get(req.url);
    return hit && hit.expires > Date.now() ? new Response(hit.body, { headers: hit.headers }) : undefined;
  },
  put: async (req, res) => {
    const seconds = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] || 60);
    store.set(req.url, { body: await res.text(), headers: { 'content-type': 'application/json' }, expires: Date.now() + seconds * 1000 });
  },
};

const env = { PUBLIC_ORIGIN: `http://localhost:${port}` };
Bun.serve({ port, idleTimeout: 30, fetch: (req) => handle(req, env, { cache }) });
console.log(`library on http://localhost:${port} (live Wikipedia, in-memory cache)`);
