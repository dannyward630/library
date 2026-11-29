# library.flisk.si

Search an encyclopedia and read the articles in a clean page. A Cloudflare Worker with no database, no keys and no dependencies. The content comes from Wikipedia's public APIs.

- `/` is a search box and, under it, a day's reading from Wikipedia's featured content in the visitor's language: the featured article, the 10 most read articles of the previous day, 5 events "on this day" and the picture of the day, then a "Random article" button and a few starting topics (Science, History, Geography, Art, Music, Space, Animals, Technology) as search links. Every block is optional: if Wikipedia does not answer, or a language has no such block, the home still shows the search box and the rest.
- `/random?lang=` asks Wikipedia for one random article and redirects (302) to its reading view `/wiki/<Title>?lang=`. If Wikipedia does not answer it goes back to the home.
- `/?q=black+hole` lists articles (title, short description, snippet, thumbnail). When the top result's title is exactly what you typed, its summary card comes first with a "Read the article" button.
- `/wiki/<Title>` is the reading view of one article: title, description, lead image, the text in sections with headings, a table of contents, related articles, light and dark by `prefers-color-scheme`. It is built from Wikipedia's plain-text extract and rendered here, so no Wikipedia HTML is injected.
- Languages: `?lang=` takes one of about 36 Wikipedia language codes (en, uk, ru, de, fr, es, it, pt, pl, nl, sl, hr, sr, cs, sk, tr, ar, he, hi, zh, ja, ko, sv, no, da, fi, el, hu, ro, bg, and more). Without it, the first supported language in `Accept-Language` is used, else `en`. Any other value is a 400.
- Results come from Wikipedia and are kept in the Cache API (search 1 hour, articles 6 hours, the home page's feed 1 hour per language and day). Requests carry the User-Agent `flisk-library/1.0 (https://library.flisk.si)`.

API (public JSON, CORS open, no cookies):

| Path | Answer |
|------|--------|
| `/api/search?q=&lang=` | `{ q, lang, results }`, each result `{ title, description, extract, thumbnail, url }` |
| `/api/summary?title=&lang=` | the summary of one article, with its attribution |
| `/api/article?title=&lang=` | `{ title, lang, sections, ... }`, sections are `{ level, heading, paragraphs }` |

Errors are JSON `{ error }` with 400 (bad `q`, `title` or `lang`), 404 (no such article) or 502 (Wikipedia did not answer).

## Attribution

Text from Wikipedia, available under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The home page, every article and every summary page name the source, link the original article, its history page (the authors) and the license, and say the text was changed only by reformatting: the wording is not edited, but tables, formulas and most images are left out. Images are the thumbnails Wikipedia's API returns, with a link to the file page for credit. library.flisk.si is not Wikipedia and is not affiliated with it or the Wikimedia Foundation.

## Make it a search engine in Dia/Chrome/Edge/Firefox

The site publishes an OpenSearch descriptor at `https://library.flisk.si/opensearch.xml` (search template `https://library.flisk.si/?q={searchTerms}`, a 16x16 icon), and the home and result pages advertise it with a `<link rel="search">` tag.

- **Dia, Chrome, Edge** (Chromium): open `https://library.flisk.si`, then Settings, Search engine, Manage search engines. The site should appear under "Add search engine" or add it by hand: name `flisk library`, shortcut `lib`, URL `https://library.flisk.si/?q=%s`. Then type `lib`, a space, and your question in the address bar.
- **Firefox**: open the site and use the address bar's "Add search engine" entry, or Settings, Search, "Add" under Search Shortcuts. Suggested keyword: `lib`.

```bash
bun test
bun run dev        # http://localhost:8802, live Wikipedia, in-memory cache
bun run check      # wrangler dry-run bundle
bun scripts/make-icon.js   # regenerate src/icon.js and src/icon-16.js
```
