# AGENTS.md

library.flisk.si: a Cloudflare Worker (`src/index.js`). No database, no secrets, no dependencies. Search and read an encyclopedia; the content is Wikipedia's.

- Check before you push: `bun test` and `bunx wrangler@4 deploy --dry-run --outdir dist-worker` (CI runs both). Put the dry-run output outside the repo when you can.
- Run locally: `bun run dev` (port 8802, live Wikipedia with an in-memory cache). `wrangler dev` does not work under Bun.
- `wrangler deploy` is the user's call. Never run it without asking.
- Wikimedia's API etiquette (`src/wiki.js`): send the descriptive `User-Agent` (`flisk-library/1.0 (https://library.flisk.si)`, no personal e-mail), keep the Cache API in front of every call (search 1 hour, articles 6 hours), never make more than a couple of requests per page view, and never hammer the live API from tests or scripts. Tests use the fakes in `test/fakes.js`; do a few real `curl` calls by hand at most.
- The language is built into a host (`https://{lang}.wikipedia.org`). It must come from the allow-list `LANGS` in `src/wiki.js`; never build a host from free-form input (SSRF).
- Attribution is a legal requirement (CC BY-SA 4.0): every page that shows article text names Wikipedia as the source and links the original article, its history (authors) and the license, and says it was reformatted only. Do not add the Wikipedia logo or wordmark, and do not call the product Wikipedia. Never inject Wikipedia's HTML: render the plain-text extract and escape everything.
- The icons are generated: edit `scripts/make-icon.js`, run `bun scripts/make-icon.js`, commit `src/icon.js` and `src/icon-16.js`.
