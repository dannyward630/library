// The pages of library.flisk.si: home, results, the reading view of one article, and the error pages.
// Server-rendered HTML, no framework, no build step. Everything that comes from Wikipedia goes through esc().
import { SEARCH_LINK } from './opensearch.js';
import { LANGS, RTL, LICENSE_URL, attributionFor, filePage } from './wiki.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const svg = (d, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  search: (s) => svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', s),
  book: (s) => svg('<path d="M12 7c-1.6-1.4-4-2-8-2v12c4 0 6.4.6 8 2 1.6-1.4 4-2 8-2V5c-4 0-6.4.6-8 2z"/><path d="M12 7v12"/>', s),
  globe: (s) => svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', s),
};

// Our own links. The language always travels with the link, so a page reads the same for whoever opens it.
export const slugOf = (title) => encodeURIComponent(String(title).replace(/ /g, '_'));
export const wikiPath = (title, lang) => `/wiki/${slugOf(title)}?lang=${lang}`;
export const searchPath = (q, lang) => `/?q=${encodeURIComponent(q)}&lang=${lang}`;
const dirOf = (lang) => (RTL.has(lang) ? 'rtl' : 'ltr');
const txt = (lang) => `lang="${esc(lang)}" dir="${dirOf(lang)}"`; // the language of text that comes from Wikipedia

const FONTS = '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap">';
const BAR = '<script src="https://flisk.si/assets/bar.js" data-product="Library" data-icon="search" data-accent="#b45309" data-text="Search an encyclopedia and read it, from the address bar." defer></script>';
const ANALYTICS = '<script defer data-domain="library.flisk.si" src="https://flisk.sh/a.js"></script>';
const FOOTER_JS = '<script src="https://flisk.si/assets/footer.js" defer></script>';

const CSS = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1f2328;--mut:#5f6368;--line:#e7e2d9;--soft:#faf6ef;--acc:#b45309;--onacc:#fff;--link:#9a3f06;--ring:#b45309;--pill-line:#e7e2d9;--pill-bg:rgba(0,0,0,.03)}
@media (prefers-color-scheme:dark){:root{--bg:#16130f;--fg:#ece7df;--mut:#a79f93;--line:#352f27;--soft:#201c16;--acc:#f59e0b;--onacc:#1b1206;--link:#f3b562;--ring:#f59e0b;--pill-line:rgba(255,255,255,.2);--pill-bg:rgba(255,255,255,.05)}}
*{box-sizing:border-box}html,body{margin:0}
body{font:15px/1.5 Geist,system-ui,-apple-system,Segoe UI,sans-serif;color:var(--fg);background:var(--bg)}
a{color:var(--link);text-decoration:none}a:hover{text-decoration:underline}
:focus-visible{outline:2px solid var(--ring);outline-offset:2px;border-radius:4px}
.box{display:flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:24px;padding:0 6px 0 16px;height:46px;background:var(--bg);box-shadow:0 1px 6px rgba(0,0,0,.08)}
.box:focus-within{border-color:var(--acc)}
.box input[type=search]{flex:1;min-width:0;border:0;outline:0;font:inherit;font-size:16px;background:transparent;color:inherit}
.box .go{display:inline-grid;place-items:center;width:36px;height:36px;border-radius:50%;border:0;background:transparent;color:var(--acc);cursor:pointer;flex:none}
.box .go:hover{background:var(--soft)}
.logo{font-weight:700;font-size:22px;letter-spacing:-.02em;color:var(--fg);display:inline-flex;align-items:center;gap:6px}.logo span{color:var(--acc)}.logo svg{color:var(--acc)}.logo:hover{text-decoration:none}
.home{display:flex;flex-direction:column;align-items:center;padding:44px 24px 20px;gap:22px}
.home .logo{font-size:44px}.home form{width:min(620px,100%)}.home p.tag{margin:0;color:var(--mut);text-align:center;max-width:34rem}
.chips{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:18px;background:var(--soft);border:1px solid var(--line);color:var(--fg);font-size:14px}.chip:hover{text-decoration:none;border-color:var(--acc)}
header.top{display:flex;align-items:center;gap:16px;padding:16px 24px;flex-wrap:nowrap;border-bottom:1px solid var(--line)}
header.top form{flex:1 1 auto;max-width:620px;min-width:0}
header.top .logo{flex:none;white-space:nowrap}
.lang{position:relative;flex:none;margin-left:auto}
.lang summary{list-style:none;cursor:pointer;white-space:nowrap;padding:6px 12px;border:1px solid var(--pill-line);border-radius:999px;background:var(--pill-bg);font-size:14px;line-height:20px;display:inline-flex;gap:6px;align-items:center;color:var(--fg)}
.lang summary:hover,.lang[open] summary{border-color:var(--acc)}
.lang summary svg{stroke-width:1.5;flex:none}
.lang summary::-webkit-details-marker{display:none}
.lang summary::marker{content:""}
.lang ul{position:absolute;right:0;top:calc(100% + 6px);z-index:5;margin:0;padding:6px;list-style:none;background:var(--bg);border:1px solid var(--line);border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.18);width:max-content;min-width:11rem;max-width:calc(100vw - 32px);max-height:70vh;overflow:auto}
.lang li a{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:6px 10px;border-radius:8px;color:var(--fg);font-size:14px;white-space:nowrap}
.lang li a:hover{background:var(--soft);text-decoration:none}
.lang li a[aria-current]{font-weight:600;color:var(--acc)}
.lang li .ck{flex:none;color:var(--acc)}
@media (max-width:640px){header.top{padding:12px 16px;gap:10px}header.top .logo{font-size:18px;gap:4px}header.top .logo svg{width:22px;height:22px}.lang summary{padding:5px 10px;gap:4px}}
@media (max-width:400px){header.top .logo svg{display:none}}
.res{max-width:760px;margin:0 auto;padding:22px 24px 60px}
.meta{color:var(--mut);font-size:13px;margin:0 0 16px}
.sum{display:grid;grid-template-columns:auto 1fr;gap:18px;padding:18px;border:1px solid var(--line);border-radius:16px;background:var(--soft);margin:0 0 26px}
.sum .pic{width:150px;height:150px;border-radius:12px;object-fit:cover;background:var(--line)}
.sum h2{margin:0 0 2px;font-size:24px;line-height:1.25}.sum h2 a{color:var(--fg)}
.sum .d{margin:0 0 8px;color:var(--mut)}.sum p.x{margin:0 0 14px}
.sum .attr-s{grid-column:1/-1;margin:0;font-size:12px;color:var(--mut);border-top:1px solid var(--line);padding-top:10px}
@media (max-width:560px){.sum{grid-template-columns:1fr}.sum .pic{width:100%;height:180px}}
.btn{display:inline-block;background:var(--acc);color:var(--onacc);padding:9px 18px;border-radius:20px;font-weight:600;font-size:15px}.btn:hover{text-decoration:none;filter:brightness(1.08)}
ol.list{list-style:none;margin:0;padding:0}
.r{display:grid;grid-template-columns:72px 1fr;gap:14px;margin:0 0 22px}.r.nopic{grid-template-columns:1fr}
.r img{width:72px;height:72px;border-radius:10px;object-fit:cover;background:var(--line);display:block}
.r h3{margin:0 0 2px;font-size:18px;font-weight:600;line-height:1.3}.r .d{margin:0;color:var(--mut);font-size:13px}.r p.x{margin:2px 0 0;font-size:14px}
.empty{color:var(--mut)}.empty b{color:var(--fg)}
.foot{margin-top:30px;padding-top:14px;border-top:1px solid var(--line);font-size:12.5px;color:var(--mut)}
.doc{max-width:1040px;margin:0 auto;padding:24px 24px 70px;display:grid;grid-template-columns:230px minmax(0,1fr);gap:48px;align-items:start}
.toc{position:sticky;top:16px;font-size:14px;max-height:calc(100vh - 32px);overflow:auto}
.toc b{display:block;margin-bottom:8px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}
.toc ol{list-style:none;margin:0;padding:0}.toc li{margin:0}.toc a{display:block;padding:4px 0;color:var(--fg)}.toc a:hover{color:var(--link)}.toc li.l3 a{padding-left:14px;color:var(--mut)}
@media (max-width:900px){.doc{grid-template-columns:minmax(0,1fr);gap:18px;padding:18px 16px 60px}.toc{position:static;max-height:13rem;border:1px solid var(--line);border-radius:12px;padding:12px 14px}}
article{max-width:40rem;min-width:0}
article h1{font-size:34px;line-height:1.15;margin:0 0 6px;letter-spacing:-.01em}
article .desc{margin:0 0 6px;color:var(--mut);font-size:17px}
article .from{margin:0 0 20px;font-size:13px;color:var(--mut)}
figure.lead{margin:0 0 24px}figure.lead img{display:block;max-width:100%;height:auto;border-radius:12px;background:var(--line)}figure.lead figcaption{margin-top:6px;font-size:12px;color:var(--mut)}
.body{font:19px/1.72 Charter,'Iowan Old Style','Source Serif 4',Georgia,'Noto Serif',serif;overflow-wrap:break-word}
.body p{margin:0 0 1.05em}
.body h2,.body h3,.body h4{font-family:Geist,system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.25;scroll-margin-top:16px}
.body h2{font-size:26px;margin:1.9em 0 .6em;padding-bottom:.25em;border-bottom:1px solid var(--line)}.body h3{font-size:21px;margin:1.6em 0 .5em}.body h4{font-size:18px;margin:1.4em 0 .4em;color:var(--mut)}
.more,.attr{font-size:14px;line-height:1.55}
.related{margin:0;padding:0;list-style:none;display:grid;gap:10px}
h2.rel{margin:44px 0 10px;font-size:20px}
.related a{display:block;padding:10px 14px;border:1px solid var(--line);border-radius:12px;color:var(--fg)}.related a:hover{border-color:var(--acc);text-decoration:none}.related small{display:block;color:var(--mut)}
.attr{margin:44px 0 0;padding:16px 18px;border:1px solid var(--line);border-radius:12px;background:var(--soft);color:var(--fg)}
.attr p{margin:0 0 6px}.attr p:last-child{margin:0}
.attr .links{display:flex;gap:14px;flex-wrap:wrap}
.attr small{color:var(--mut);font-size:13px}
.feed{max-width:1060px;margin:0 auto;padding:8px 24px 60px}
.dateline{margin:0 0 14px;color:var(--mut);font-size:13px;letter-spacing:.04em;text-transform:uppercase}
.kicker{margin:0 0 6px;font-size:12px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--acc)}
.tfa{display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:26px;padding:26px;border:1px solid var(--line);border-radius:18px;background:var(--soft);margin:0 0 30px}
.tfa.nopic{grid-template-columns:minmax(0,1fr)}
.tfa h2{margin:0 0 4px;font-size:32px;line-height:1.15;letter-spacing:-.01em}.tfa h2 a{color:var(--fg)}
.tfa .d{margin:0 0 12px;color:var(--mut);font-size:16px}
.tfa .x{margin:0 0 18px;font:17px/1.65 Charter,'Iowan Old Style','Source Serif 4',Georgia,'Noto Serif',serif}
.tfa .pic{width:100%;height:auto;max-height:300px;border-radius:12px;object-fit:cover;background:var(--line);display:block}
.src{margin:0;font-size:12.5px;color:var(--mut);line-height:1.5}
.tfa .src{grid-column:1/-1;border-top:1px solid var(--line);padding-top:12px}
.cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:36px;margin:0 0 34px;align-items:start}
.blk h2{margin:0 0 14px;font-size:21px;line-height:1.25}
.blk .src{margin-top:14px}
ol.top,ul.day{list-style:none;margin:0;padding:0}
ol.top li{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;align-items:baseline;padding:10px 0;border-top:1px solid var(--line)}
ol.top li:first-child,ul.day li:first-child{border-top:0;padding-top:0}
.rk{color:var(--mut);font-variant-numeric:tabular-nums;font-size:14px}
.top a{color:var(--fg);font-weight:500}.top a:hover{color:var(--link)}
.top small{display:block;color:var(--mut);font-size:13px;font-weight:400}
.vw{color:var(--mut);font-size:12.5px;white-space:nowrap;font-variant-numeric:tabular-nums}
ul.day li{display:grid;grid-template-columns:64px minmax(0,1fr);gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.yr{font-weight:700;color:var(--acc);font-variant-numeric:tabular-nums}
.day p{margin:0}.day a{font-size:13.5px;display:inline-block;margin-top:2px}
.pod{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:26px;align-items:center;margin:0 0 34px;padding:18px;border:1px solid var(--line);border-radius:18px}
.pod figure{margin:0}.pod img{display:block;width:100%;height:auto;border-radius:12px;background:var(--line)}
.pod h2{margin:0 0 8px;font-size:21px}.pod p{margin:0 0 10px}
.disc{margin:0 0 34px}.disc h2{margin:0 0 12px;font-size:21px}.disc .chips{justify-content:flex-start}
.disc .btn{margin:0 0 16px}
.feed .attr{margin-top:10px}
@media (max-width:860px){.cols{grid-template-columns:minmax(0,1fr);gap:30px}.pod{grid-template-columns:minmax(0,1fr)}}
@media (max-width:640px){.feed{padding:4px 16px 48px}.tfa{grid-template-columns:minmax(0,1fr);padding:18px;gap:16px}.tfa h2{font-size:26px}.tfa .pic{max-height:220px}.home{padding:28px 16px 12px}.home .logo{font-size:36px}ol.top li{grid-template-columns:24px minmax(0,1fr)}.vw{grid-column:2}ul.day li{grid-template-columns:54px minmax(0,1fr)}}
.nf{max-width:620px;margin:0 auto;padding:48px 24px}.nf h1{font-size:28px;margin:0 0 10px}.nf p{color:var(--mut)}.nf form{margin:22px 0 14px}
`;

const shell = (title, body, { description, canonical, noindex = false, search = true, lang = 'en' } = {}) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${esc(title)}</title><meta name="description" content="${esc(description || 'library.flisk.si: search an encyclopedia and read the articles. Free, no sign-in, no tracking ads. Text from Wikipedia.')}">${noindex ? '<meta name="robots" content="noindex">' : ''}${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}<link rel="icon" type="image/svg+xml" href="/icon.svg"><link rel="icon" type="image/png" sizes="16x16" href="/icon-16.png">${search ? SEARCH_LINK : ''}${FONTS}${ANALYTICS}<style>${CSS}</style></head><body data-lang="${esc(lang)}">${BAR}${FOOTER_JS}${body}${LANG_JS}</body></html>`;

const searchBox = (q, lang, autofocus = false) =>
  `<form class="box" action="/" method="get" role="search"><input type="hidden" name="lang" value="${esc(lang)}"><input type="search" name="q" value="${esc(q)}" aria-label="Search the library" placeholder="Search articles" autocomplete="off" maxlength="200"${autofocus ? ' autofocus' : ''}><button class="go" type="submit" aria-label="Search">${ICON.search(20)}</button></form>`;

// The language pill: a globe and the current language (short code, or the native name for CJK). Its panel lists the
// languages this site serves, in their own names. <details> keeps it working without script; the small script at the
// end of the body adds Escape and click-outside. Nothing here reads the browser language: the page is the URL's ?lang=.
const SHORT = (c) => (c === 'zh' || c === 'ja' || c === 'ko' ? LANGS[c] : c.toUpperCase());
const CHECK = '<svg class="ck" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const langMenu = (current, hrefFor) =>
  `<details class="lang"><summary aria-label="Language">${ICON.globe(16)}<span lang="${esc(current)}">${esc(SHORT(current))}</span></summary><ul>${Object.entries(LANGS)
    .map(([c, name]) => `<li><a href="${esc(hrefFor(c))}" lang="${esc(c)}" hreflang="${esc(c)}"${c === current ? ' aria-current="true"' : ''}><span>${esc(name)}</span>${c === current ? CHECK : ''}</a></li>`)
    .join('')}</ul></details>`;
// Escape closes an open picker (focus goes back to its summary); a click anywhere else closes it too.
const LANG_JS = `<script>(function(){var ds=document.querySelectorAll('details.lang');document.addEventListener('click',function(e){for(var i=0;i<ds.length;i++){if(ds[i].open&&!ds[i].contains(e.target))ds[i].open=false;}});document.addEventListener('keydown',function(e){if(e.key!=='Escape')return;for(var i=0;i<ds.length;i++){if(ds[i].open){var s=ds[i].querySelector('summary');var inside=ds[i].contains(document.activeElement);ds[i].open=false;if(inside&&s)s.focus();}}});})();</script>`;

const logo = (lang) => `<a class="logo" href="/?lang=${esc(lang)}">${ICON.book(30)}<b>library<span>.</span>flisk</b></a>`;
const topBar = ({ q = '', lang, hrefFor }) => `<header class="top">${logo(lang)}${searchBox(q, lang)}${langMenu(lang, hrefFor)}</header>`;

// ---- attribution: CC BY-SA 4.0 requires credit, a link to the license and to the source, and a note of changes ----
export const attributionBlock = (lang, title) => {
  const a = attributionFor(lang, title);
  return `<footer class="attr" aria-label="Attribution"><p><b>Text from Wikipedia, available under <a href="${esc(a.licenseUrl)}" rel="license noopener">CC BY-SA 4.0</a>.</b></p><p class="links"><a href="${esc(a.source)}" rel="noopener">Original article</a><a href="${esc(a.history)}" rel="noopener">History and authors</a><a href="${esc(a.licenseUrl)}" rel="license noopener">License</a></p><p><small>${esc(a.changes)} Images come from Wikimedia Commons and Wikipedia; open the file page of an image for its credit.</small></p></footer>`;
};
const attributionLine = (lang, title) => {
  const a = attributionFor(lang, title);
  return `Text from Wikipedia, available under <a href="${esc(a.licenseUrl)}" rel="license noopener">CC BY-SA 4.0</a> · <a href="${esc(a.source)}" rel="noopener">original article</a> · <a href="${esc(a.history)}" rel="noopener">history and authors</a> · <a href="${esc(a.licenseUrl)}" rel="license noopener">license</a> · reformatted only, wording not changed.`;
};

const thumb = (t, cls, size) => (t ? `<img class="${cls}" src="${esc(t.src)}" alt="" loading="lazy" width="${size}" height="${size}">` : '');

// ---- home ----
// A few hand-picked starting points, as search links. Worded in the visitor's language where we know the words; the
// rest see English.
const TOPIC_KEYS = ['Science', 'History', 'Geography', 'Art', 'Music', 'Space', 'Animals', 'Technology'];
const TOPICS = {
  en: TOPIC_KEYS,
  uk: ['Наука', 'Історія', 'Географія', 'Мистецтво', 'Музика', 'Космос', 'Тварини', 'Технології'],
  ru: ['Наука', 'История', 'География', 'Искусство', 'Музыка', 'Космос', 'Животные', 'Технологии'],
  de: ['Wissenschaft', 'Geschichte', 'Geographie', 'Kunst', 'Musik', 'Weltraum', 'Tiere', 'Technologie'],
  fr: ['Science', 'Histoire', 'Géographie', 'Art', 'Musique', 'Espace', 'Animaux', 'Technologie'],
  es: ['Ciencia', 'Historia', 'Geografía', 'Arte', 'Música', 'Espacio', 'Animales', 'Tecnología'],
  it: ['Scienza', 'Storia', 'Geografia', 'Arte', 'Musica', 'Spazio', 'Animali', 'Tecnologia'],
  pt: ['Ciência', 'História', 'Geografia', 'Arte', 'Música', 'Espaço', 'Animais', 'Tecnologia'],
  pl: ['Nauka', 'Historia', 'Geografia', 'Sztuka', 'Muzyka', 'Kosmos', 'Zwierzęta', 'Technologia'],
  sl: ['Znanost', 'Zgodovina', 'Geografija', 'Umetnost', 'Glasba', 'Vesolje', 'Živali', 'Tehnologija'],
};
export const topicsFor = (lang) => TOPICS[lang] || TOPIC_KEYS;

export const randomPath = (lang) => `/random?lang=${lang}`;
const nf = new Intl.NumberFormat('en-US');
const yearLabel = (y) => (y == null ? '' : y < 0 ? `${-y} BC` : String(y));
// The feed's date is a UTC day (YYYY-MM-DD); the label is built from the pieces so no timezone can shift it.
const dayLabel = (iso, { shift = 0, weekday = false } = {}) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) return '';
  const t = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + shift));
  return t.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(weekday ? { weekday: 'long', year: 'numeric' } : {}) });
};
const wikiHome = (lang) => `https://${lang}.wikipedia.org/`;
const licenseLink = `<a href="${esc(LICENSE_URL)}" rel="license noopener">CC BY-SA 4.0</a>`;

const featuredCard = (t, lang) => {
  const a = attributionFor(lang, t.title);
  return `<section class="tfa${t.thumbnail ? '' : ' nopic'}" aria-labelledby="h-tfa"><div ${txt(lang)}><p class="kicker" lang="en" dir="ltr">Featured article</p><h2 id="h-tfa"><a href="${esc(wikiPath(t.title, lang))}">${esc(t.title)}</a></h2>${t.description ? `<p class="d">${esc(t.description)}</p>` : ''}${t.extract ? `<p class="x">${esc(t.extract)}</p>` : ''}<a class="btn" lang="en" dir="ltr" href="${esc(wikiPath(t.title, lang))}">Read</a></div>${
    t.thumbnail ? `<img class="pic" src="${esc(t.thumbnail.src)}" alt=""${t.thumbnail.width && t.thumbnail.height ? ` width="${t.thumbnail.width}" height="${t.thumbnail.height}"` : ''}>` : ''
  }<p class="src" lang="en" dir="ltr">Today's featured article on <a href="${esc(wikiHome(lang))}" rel="noopener">Wikipedia</a> (${esc(LANGS[lang])}). Text from Wikipedia, available under ${licenseLink} · <a href="${esc(a.source)}" rel="noopener">original article</a> · <a href="${esc(a.history)}" rel="noopener">history and authors</a> · reformatted only.</p></section>`;
};

const mostReadBlock = (items, lang, date) =>
  `<section class="blk" aria-labelledby="h-mr"><h2 id="h-mr" lang="en" dir="ltr">Most read</h2><ol class="top" ${txt(lang)}>${items
    .map((r, i) => `<li><span class="rk">${i + 1}</span><span><a href="${esc(wikiPath(r.title, lang))}">${esc(r.title)}</a>${r.description ? `<small>${esc(r.description)}</small>` : ''}</span>${r.views != null ? `<span class="vw" lang="en" dir="ltr">${nf.format(r.views)} views</span>` : ''}</li>`)
    .join('')}</ol><p class="src" lang="en" dir="ltr">The most read articles on <a href="${esc(wikiHome(lang))}" rel="noopener">Wikipedia</a> (${esc(LANGS[lang])}) on ${esc(dayLabel(date, { shift: -1 }) || 'the previous day')}. Titles and descriptions from Wikipedia, ${licenseLink}.</p></section>`;

const onThisDayBlock = (items, lang, date) =>
  `<section class="blk" aria-labelledby="h-otd"><h2 id="h-otd" lang="en" dir="ltr">On this day${dayLabel(date) ? `, ${esc(dayLabel(date))}` : ''}</h2><ul class="day" ${txt(lang)}>${items
    .map((e) => `<li><span class="yr">${esc(yearLabel(e.year))}</span><div><p>${esc(e.text)}</p>${e.title ? `<a href="${esc(wikiPath(e.title, lang))}">${esc(e.title)}</a>` : ''}</div></li>`)
    .join('')}</ul><p class="src" lang="en" dir="ltr">Events from <a href="${esc(wikiHome(lang))}" rel="noopener">Wikipedia</a>'s “On this day” (${esc(LANGS[lang])}). Text available under ${licenseLink}.</p></section>`;

const pictureBlock = (im, lang) =>
  `<section class="pod" aria-labelledby="h-pod"><figure><img src="${esc(im.thumbnail.src)}" alt="${esc(clipAlt(im.caption))}" width="${im.thumbnail.width}" height="${im.thumbnail.height}" loading="lazy"></figure><div><p class="kicker" lang="en" dir="ltr">Picture of the day</p><h2 id="h-pod" lang="en" dir="ltr">${esc(im.file.replace(/\.[A-Za-z0-9]+$/, '').replace(/_/g, ' '))}</h2>${
    im.caption ? `<p lang="${esc(im.captionLang)}" dir="${dirOf(im.captionLang)}">${esc(im.caption)}</p>` : ''
  }<p class="src" lang="en" dir="ltr">Image from Wikimedia Commons${im.license ? `, licensed ${esc(im.license)}` : ''}. <a href="${esc(im.credit)}" rel="noopener">Open the file page for the author and license</a>.</p></div></section>`;
const clipAlt = (s) => (s.length > 140 ? `${s.slice(0, 139).trimEnd()}…` : s);

const discoverBlock = (lang) =>
  `<section class="disc" aria-labelledby="h-disc"><h2 id="h-disc" lang="en" dir="ltr">Discover</h2><a class="btn" lang="en" dir="ltr" href="${esc(randomPath(lang))}" rel="nofollow">Random article</a><div class="chips" ${txt(lang)}>${topicsFor(lang)
    .map((t) => `<a class="chip" href="${esc(searchPath(t, lang))}">${ICON.search(14)}${esc(t)}</a>`)
    .join('')}</div></section>`;

const homeAttribution = (lang, hasFeed) =>
  `<footer class="attr" aria-label="Attribution" lang="en" dir="ltr"><p><b>Text from Wikipedia, available under <a href="${esc(LICENSE_URL)}" rel="license noopener">CC BY-SA 4.0</a>.</b></p><p class="links"><a href="${esc(wikiHome(lang))}" rel="noopener">Wikipedia (${esc(LANGS[lang])})</a><a href="${esc(LICENSE_URL)}" rel="license noopener">License</a></p><p><small>${hasFeed ? 'The featured article, most read, on this day and the picture of the day come from Wikipedia\'s featured content. ' : ''}Every article here links to its original and its history page (the authors). Texts are reformatted only, not edited. library.flisk.si is not Wikipedia and is not affiliated with it or the Wikimedia Foundation.</small></p></footer>`;

// `feed` is what getFeed returned (or null when Wikipedia did not answer): every block in it is optional.
export const homePage = ({ lang, feed = null }) => {
  const f = feed || {};
  const blocks = [];
  if (f.tfa) blocks.push(featuredCard(f.tfa, lang));
  const cols = [f.mostread?.length ? mostReadBlock(f.mostread, lang, f.date) : '', f.onthisday?.length ? onThisDayBlock(f.onthisday, lang, f.date) : ''].filter(Boolean);
  if (cols.length) blocks.push(`<div class="cols">${cols.join('')}</div>`);
  if (f.image) blocks.push(pictureBlock(f.image, lang));
  const dateline = dayLabel(f.date, { weekday: true });
  return shell(
    'library: search an encyclopedia and read it',
    `<header class="top">${logo(lang)}${langMenu(lang, (c) => `/?lang=${c}`)}</header><div class="home"><p class="tag">Search an encyclopedia and read the articles in a clean page. Articles come from Wikipedia.</p>${searchBox('', lang, true)}<div class="chips"><a class="chip" href="${esc(randomPath(lang))}" rel="nofollow">${ICON.book(14)}Random article</a><a class="chip" href="${esc(searchPath('Ljubljana', lang))}">${ICON.search(14)}Ljubljana</a><a class="chip" href="${esc(searchPath('Marie Curie', lang))}">${ICON.search(14)}Marie Curie</a><a class="chip" href="${esc(searchPath('Black hole', lang))}">${ICON.search(14)}Black hole</a></div></div><main class="feed">${
      blocks.length && dateline ? `<p class="dateline" lang="en" dir="ltr">${esc(dateline)}</p>` : ''
    }${blocks.join('')}${discoverBlock(lang)}${homeAttribution(lang, blocks.length > 0)}</main>`,
    { lang },
  );
};

// ---- results ----
const summaryCard = (r, lang) =>
  `<section class="sum" aria-label="Summary" ${txt(lang)}>${r.thumbnail ? `<img class="pic" src="${esc(r.thumbnail.src)}" alt="" width="150" height="150">` : ''}<div><h2><a href="${esc(wikiPath(r.title, lang))}">${esc(r.title)}</a></h2>${r.description ? `<p class="d">${esc(r.description)}</p>` : ''}${r.extract ? `<p class="x">${esc(r.extract)}</p>` : ''}<a class="btn" href="${esc(wikiPath(r.title, lang))}">Read the article</a></div><p class="attr-s" lang="en" dir="ltr">${attributionLine(lang, r.title)}</p></section>`;

const resultItem = (r, lang) =>
  `<li class="r${r.thumbnail ? '' : ' nopic'}" ${txt(lang)}>${r.thumbnail ? thumb(r.thumbnail, 'th', 72) : ''}<div><h3><a href="${esc(wikiPath(r.title, lang))}">${esc(r.title)}</a></h3>${r.description ? `<p class="d">${esc(r.description)}</p>` : ''}${r.extract ? `<p class="x">${esc(r.extract.length > 240 ? `${r.extract.slice(0, 239).trimEnd()}…` : r.extract)}</p>` : ''}</div></li>`;

// `card` is the result whose title equals the query (shown first as a summary), `results` the rest.
export const resultsPage = ({ q, lang, results, card }) =>
  shell(
    `${q}: library`,
    `${topBar({ q, lang, hrefFor: (c) => searchPath(q, c) })}<main class="res">${
      card || results.length
        ? `<p class="meta">Articles for “${esc(q)}”</p>${card ? summaryCard(card, lang) : ''}${results.length ? `<ol class="list">${results.map((r) => resultItem(r, lang)).join('')}</ol>` : ''}`
        : `<p class="empty">No articles found for <b>${esc(q)}</b> in ${esc(LANGS[lang])}. Check the spelling, try fewer words, or pick another language.</p>`
    }<p class="foot">Results from Wikipedia (${esc(LANGS[lang])}), text available under <a href="${LICENSE_URL}" rel="license noopener">CC BY-SA 4.0</a>. Open an article for the full credit.</p></main>`,
    { lang, noindex: true },
  );

// ---- the reading view ----
const idOf = (i) => `s${i}`;

export function articlePage({ article, related = [], lang, origin }) {
  const { title, description, thumbnail, sections, truncated, languages = [], url } = article;
  const toc = sections.map((s, i) => ({ s, i })).filter(({ s }) => s.level === 2 || s.level === 3);
  const body = sections
    .map((s, i) => {
      const tag = s.level === 0 ? '' : `h${Math.min(s.level, 4)}`;
      return `${tag ? `<${tag} id="${idOf(i)}">${esc(s.heading)}</${tag}>` : ''}${s.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}`;
    })
    .join('');
  const credit = thumbnail ? filePage(thumbnail.src) : null;
  const byLang = new Map(languages.map((l) => [l.lang, l.title]));
  // The same article in that language when it exists, otherwise that language's home page (never a search).
  const hrefFor = (c) => (byLang.has(c) ? wikiPath(byLang.get(c), c) : `/?lang=${c}`);
  const dims = thumbnail?.width && thumbnail?.height ? ` width="${thumbnail.width}" height="${thumbnail.height}"` : '';
  return shell(
    `${title}: library`,
    `${topBar({ lang, hrefFor })}<div class="doc">${
      toc.length >= 2 ? `<aside class="toc"><nav aria-label="Contents"><b>Contents</b><ol ${txt(lang)}>${toc.map(({ s, i }) => `<li class="l${s.level}"><a href="#${idOf(i)}">${esc(s.heading)}</a></li>`).join('')}</ol></nav></aside>` : '<span></span>'
    }<article ${txt(lang)}><h1>${esc(title)}</h1>${description ? `<p class="desc">${esc(description)}</p>` : ''}<p class="from" lang="en" dir="ltr">From Wikipedia · <a href="${esc(LICENSE_URL)}" rel="license noopener">CC BY-SA 4.0</a> · <a href="${esc(url)}" rel="noopener">original article</a></p>${
      thumbnail ? `<figure class="lead"><img src="${esc(thumbnail.src)}" alt="${esc(title)}"${dims}>${credit ? `<figcaption lang="en" dir="ltr"><a href="${esc(credit)}" rel="noopener">Image file page and credit</a></figcaption>` : '<figcaption lang="en" dir="ltr">Image from Wikimedia</figcaption>'}</figure>` : ''
    }<div class="body">${body}</div>${truncated ? `<p class="more" lang="en" dir="ltr">This reading view stops here because the article is very long. <a href="${esc(url)}" rel="noopener">Read the rest on Wikipedia.</a></p>` : ''}${
      related.length ? `<h2 class="rel" lang="en" dir="ltr">Related</h2><ul class="related">${related.map((r) => `<li><a href="${esc(wikiPath(r.title, lang))}" ${txt(lang)}>${esc(r.title)}${r.description ? `<small>${esc(r.description)}</small>` : ''}</a></li>`).join('')}</ul>` : ''
    }<div lang="en" dir="ltr">${attributionBlock(lang, title)}</div></article></div>`,
    { lang, canonical: `${origin}${wikiPath(title, lang)}`, description: description ? `${title}: ${description}` : undefined },
  );
}

// ---- errors ----
export const notFoundPage = ({ title, lang }) =>
  shell(
    'Article not found: library',
    `${topBar({ q: title, lang, hrefFor: (c) => `/?lang=${c}` })}<main class="nf"><h1>No article called “${esc(title)}”</h1><p>There is no ${esc(LANGS[lang])} article with exactly that title. Search for it instead:</p><p><a class="btn" href="${esc(searchPath(title, lang))}">Search for “${esc(title)}”</a></p></main>`,
    { lang, noindex: true },
  );

export const messagePage = ({ title, message, lang = 'en' }) =>
  shell(`${title}: library`, `${topBar({ lang, hrefFor: (c) => `/?lang=${c}` })}<main class="nf"><h1>${esc(title)}</h1><p>${esc(message)}</p><p><a href="/">Back to the search box</a></p></main>`, { lang, noindex: true });
