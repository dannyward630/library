// Draws the product icon (amber rounded square, white open book) with no dependencies and writes
//   src/icon.js     the 512x512 PNG as base64, plus the same icon as SVG
//   src/icon-16.js  the 16x16 PNG as base64, drawn on the 16 px grid so it stays crisp (Chromium only takes 16x16
//                   for a search engine's icon in an OpenSearch descriptor)
// Run: bun scripts/make-icon.js
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const AMBER = [180, 83, 9], WHITE = [255, 255, 255]; // #b45309, #fff

// ---- shapes: polygons from straight lines and cubic curves, so the SVG and the PNGs share one definition ----
const cubic = ([x0, y0], [x1, y1], [x2, y2], [x3, y3], n = 24) =>
  Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n, u = 1 - t;
    return [u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3];
  });
// A page: start, curve to the outer top, down the outer edge, curve to the inner bottom, back to the start.
const page = ({ start, c1, c2, topOuter, bottomOuter, c3, c4, bottomInner }) => ({
  poly: [start, ...cubic(start, c1, c2, topOuter), ...[bottomOuter], ...cubic(bottomOuter, c3, c4, bottomInner)],
  d: `M${start.join(' ')}C${c1.join(' ')} ${c2.join(' ')} ${topOuter.join(' ')}V${bottomOuter[1]}C${c3.join(' ')} ${c4.join(' ')} ${bottomInner.join(' ')}Z`,
});
const flip = (pt, w) => [w - pt[0], pt[1]];
const mirrored = (spec, w) => page(Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, flip(v, w)])));

const inPoly = (x, y, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

// 512 canvas: rounded square r=112; two pages with a 16 px spine gap.
const BIG = 512;
const bigLeft = page({ start: [248, 182], c1: [214, 156], c2: [168, 148], topOuter: [116, 154], bottomOuter: [116, 334], c3: [168, 328], c4: [214, 338], bottomInner: [248, 364] });
const bigRight = mirrored({ start: [248, 182], c1: [214, 156], c2: [168, 148], topOuter: [116, 154], bottomOuter: [116, 334], c3: [168, 328], c4: [214, 338], bottomInner: [248, 364] }, BIG);
const bigShapes = (x, y) => {
  const cx = Math.min(Math.max(x, 112), 400), cy = Math.min(Math.max(y, 112), 400);
  if (Math.hypot(x - cx, y - cy) > 112) return null;
  return inPoly(x, y, bigLeft.poly) || inPoly(x, y, bigRight.poly) ? WHITE : AMBER;
};

// 16 canvas: rounded square r=3.5; pages sit on whole pixels (x 2..7 and 9..14) so the edges are sharp.
const smallSpec = { start: [7, 5.5], c1: [6, 4.2], c2: [4, 3.8], topOuter: [2, 4], bottomOuter: [2, 11], c3: [4, 10.8], c4: [6, 11.2], bottomInner: [7, 12.5] };
const smallLeft = page(smallSpec);
const smallRight = mirrored(smallSpec, 16);
const smallShapes = (x, y) => {
  const cx = Math.min(Math.max(x, 3.5), 12.5), cy = Math.min(Math.max(y, 3.5), 12.5);
  if (Math.hypot(x - cx, y - cy) > 3.5) return null;
  return inPoly(x, y, smallLeft.poly) || inPoly(x, y, smallRight.poly) ? WHITE : AMBER;
};

// ---- PNG encoding ----
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
};
// n x n RGBA, `ss` samples per axis per pixel, `scale` maps a pixel to the shape's own units.
const render = (n, ss, scale, sample) => {
  const raw = Buffer.alloc((n * 4 + 1) * n);
  for (let y = 0; y < n; y++) {
    raw[y * (n * 4 + 1)] = 0;
    for (let x = 0; x < n; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let i = 0; i < ss; i++) for (let j = 0; j < ss; j++) {
        const c = sample((x + (i + 0.5) / ss) * scale, (y + (j + 0.5) / ss) * scale);
        if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
      }
      const o = y * (n * 4 + 1) + 1 + x * 4, k = ss * ss;
      raw[o] = a ? Math.round(r / a) : 0; raw[o + 1] = a ? Math.round(g / a) : 0; raw[o + 2] = a ? Math.round(b / a) : 0; raw[o + 3] = Math.round((255 * a) / k);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
};

const png512 = render(BIG, 3, 1, bigShapes);
const png16 = render(16, 8, 1, smallShapes);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" x="0" y="0" rx="112" fill="#b45309"/><path d="${bigLeft.d}" fill="#fff"/><path d="${bigRight.d}" fill="#fff"/></svg>`;

writeFileSync(new URL('../src/icon.js', import.meta.url), `// Generated by scripts/make-icon.js. Do not edit by hand.\nexport const ICON_SVG = ${JSON.stringify(svg)};\nexport const ICON_PNG_BASE64 = ${JSON.stringify(png512.toString('base64'))};\n`);
writeFileSync(new URL('../src/icon-16.js', import.meta.url), `// Generated by scripts/make-icon.js. Do not edit by hand.\n// The product icon at 16x16 for the OpenSearch descriptor. Chromium (Dia, Chrome, Edge) only takes a 16x16\n// image for a search engine's icon; a bigger one is ignored and the engine shows a plain globe.\nexport const ICON_16_PNG_BASE64 = ${JSON.stringify(png16.toString('base64'))};\n`);
console.log(`icon.js written (PNG ${png512.length} bytes), icon-16.js written (PNG ${png16.length} bytes)`);

if (process.argv.includes('--ascii')) {
  for (let y = 0; y < 16; y++) {
    let row = '';
    for (let x = 0; x < 16; x++) {
      let a = 0, w = 0;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const c = smallShapes(x + (i + 0.5) / 8, y + (j + 0.5) / 8); if (c) { a++; if (c === WHITE) w++; } }
      row += a === 0 ? '  ' : w / a > 0.66 ? '##' : w / a > 0.2 ? '++' : '..';
    }
    console.log(row);
  }
}
