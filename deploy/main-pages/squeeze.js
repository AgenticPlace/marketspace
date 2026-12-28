// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
/* squeeze.js: make pictures, favicons and whole pages small, on this device. Nothing here asks the network for anything.
 *   jpeg(blob, { side, budget })      a picture as a JPEG no wider or taller than side, and under budget bytes
 *   favicons(source)                  every favicon size, favicon.ico and the lines for <head>, from a picture or a letter
 *   strip(files, options)             a site's files down to what the page needs to be read */
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('This browser could not write the picture.'))), type, q));
async function bitmap(blob) {
  if (!/svg/.test(blob.type)) return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);   // an SVG has no size of its own to decode at: it is drawn as an image, which runs none of its scripts
  try { const i = new Image(); i.src = url; await i.decode(); const w = i.naturalWidth || 512, h = i.naturalHeight || 512, k = 512 / Math.max(w, h), c = canvas(w * k, h * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c; } finally { URL.revokeObjectURL(url); }
}
function seeThrough(bmp) { const c = canvas(Math.min(64, bmp.width), Math.min(64, bmp.height)), g = c.getContext('2d'); g.drawImage(bmp, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true; return false; }

/** Quality first, then size: the largest picture that fits the budget. keepClear: a see-through picture becomes WebP, not a JPEG on white. */
export async function jpeg(blob, { side = 1600, budget = 100 * 1024, ground = '#ffffff', keepClear = false } = {}) {
  const bmp = await bitmap(blob), was = [bmp.width, bmp.height], clear = seeThrough(bmp), type = clear && keepClear ? 'image/webp' : 'image/jpeg'; let out = null, w = 0, h = 0;
  if (!was[0] || !was[1]) throw new Error('That picture is empty.');
  for (let s = Math.min(1, side / Math.max(...was)); ; s *= 0.8) {
    w = Math.max(1, Math.round(was[0] * s)); h = Math.max(1, Math.round(was[1] * s)); const c = canvas(w, h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    if (type === 'image/jpeg') { g.fillStyle = ground; g.fillRect(0, 0, w, h); } g.drawImage(bmp, 0, 0, w, h);
    for (const q of [0.82, 0.72, 0.6, 0.48]) { out = await toBlob(c, type, q); if (out.size <= budget) break; }
    if (out.size <= budget || Math.max(w, h) < 64) break;
  }
  if (bmp.close) bmp.close(); return { blob: out, width: w, height: h, was, clear };
}

const SIZES = [16, 32, 48, 180, 192, 512];
/** source: { blob } a picture, cropped square; or { letter, ink, ground, round } drawn here. */
export async function favicons(source) {
  const bmp = source.blob ? await bitmap(source.blob) : null, out = [];
  for (const px of SIZES) {
    const c = canvas(px, px), g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    if (bmp) { const s = Math.min(bmp.width, bmp.height); if (px === 180) { g.fillStyle = source.ground || '#ffffff'; g.fillRect(0, 0, px, px); } g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, px, px); }   // a phone paints see-through icons black
    else {
      g.fillStyle = source.ground || '#111111'; g.beginPath(); g.roundRect(0, 0, px, px, px === 180 ? 0 : px * (source.round ? 0.5 : 0.18)); g.fill(); g.fillStyle = source.ink || '#ffffff'; g.textAlign = 'center'; const t = [...(source.letter || 'A').trim()].slice(0, 2).join('') || 'A';
      let f = px * 0.72; do { g.font = '800 ' + f + 'px Inter,system-ui,sans-serif'; f *= 0.94; } while (g.measureText(t).width > px * 0.8); const m = g.measureText(t); g.fillText(t, px / 2, px / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    }
    const name = px === 180 ? 'apple-touch-icon.png' : px >= 192 ? 'icon-' + px + '.png' : 'favicon-' + px + '.png'; out.push({ name, px, blob: await toBlob(c, 'image/png') });
  }
  out.push({ name: 'favicon.ico', px: 48, blob: await ico(out.filter((f) => f.px <= 48)) });
  const head = '<link rel="icon" href="favicon.ico" sizes="48x48">\n<link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png">\n<link rel="apple-touch-icon" href="apple-touch-icon.png">';
  return { files: out, head };
}
async function ico(pngs) {   // an icon file is a list of sizes, then the PNGs themselves
  const data = await Promise.all(pngs.map((p) => p.blob.arrayBuffer())), h = new DataView(new ArrayBuffer(6 + 16 * pngs.length)); let at = h.byteLength;
  h.setUint16(2, 1, true); h.setUint16(4, pngs.length, true);
  pngs.forEach((p, i) => { const o = 6 + 16 * i; h.setUint8(o, p.px); h.setUint8(o + 1, p.px); h.setUint16(o + 4, 1, true); h.setUint16(o + 6, 32, true); h.setUint32(o + 8, data[i].byteLength, true); h.setUint32(o + 12, at, true); at += data[i].byteLength; });
  return new Blob([h.buffer, ...data], { type: 'image/x-icon' });
}

/* ---------- a site, down to what is needed to read it ---------- */
const HOST = 'https://x.invalid/';
const dir = (p) => p.replace(/[^/]*$/, '');
/** The file a link in `from` leads to, or null when it leaves the site. */
export function inside(from, ref) { try { const u = new URL(ref, HOST + from); return u.origin + '/' === HOST && !/^(data|blob):/.test(ref) ? decodeURIComponent(u.pathname.slice(1)) : null; } catch (e) { return null; } }
function rel(from, to) { const a = dir(from).split('/').filter(Boolean), b = to.split('/'); while (a.length && b.length > 1 && a[0] === b[0]) { a.shift(); b.shift(); } return (a.map(() => '../').join('') + b.map(encodeURIComponent).join('/')).replace(/%40/g, '@').replace(/%7E/g, '~'); }
const urls = (css, f) => css.replace(/url\(\s*("[^"]*"|'[^']*'|[^)"'\s]+)\s*\)/gi, (m, v) => { const x = v.replace(/^["']|["']$/g, ''); return /^(data:|#)/i.test(x) ? m : 'url("' + f(x).replace(/"/g, '%22') + '")'; });
const PICTURE = /^image\/(png|jpe?g|webp|gif|avif|bmp)$/;

/** options: { scripts, fonts, side, budget }. scripts and fonts are kept only when asked for. Returns { files, gone, notes }. */
export async function strip(files, { scripts = false, fonts = false, side = 1200, budget = 100 * 1024 } = {}) {
  const by = new Map(files.map((f) => [f.path, f])), text = new Map(), moved = new Map(), made = new Map(), notes = [], pages = files.filter((f) => /^text\/html/.test(f.type)), docs = new Map();
  await Promise.all(files.filter((f) => /^text\/(html|css)/.test(f.type)).map(async (f) => text.set(f.path, await f.blob.text())));
  for (const f of files) if (PICTURE.test(f.type)) {   // each picture, if that makes it smaller; an animation would lose its movement
    if (f.type === 'image/gif') continue;
    try { const s = await jpeg(f.blob, { side, budget, keepClear: true }); if (s.blob.size < f.size * 0.95) { const to = f.path.replace(/\.[^./]*$/, '') + (s.blob.type === 'image/webp' ? '.webp' : '.jpg'), free = to === f.path || !by.has(to) && !made.has(to) ? to : f.path + (s.blob.type === 'image/webp' ? '.webp' : '.jpg'); moved.set(f.path, free); made.set(free, { path: free, type: s.blob.type, size: s.blob.size, blob: s.blob }); } } catch (e) {}   // not a picture this browser reads: it stays as it is
  }
  const after = (p) => moved.get(p) || p, point = (from, ref) => { const p = inside(from, ref); return p !== null && by.has(p) ? rel(from, after(p)) + ((/#.*$/.exec(ref) || [''])[0]) : ref; };
  const flat = (path, css, seen = []) => urls(css.replace(/\/\*[\s\S]*?\*\//g, ''), (u) => { const p = inside(path, u); return p !== null ? HOST + p : u; })   // sheets pulled in by a sheet become part of it
    .replace(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?\s*([^;]*);/gi, (m, u, media) => { const p = inside(path, u); if (p === null || !text.has(p) || seen.includes(p)) return ''; const inner = flat(p, text.get(p), [...seen, p]); return media.trim() ? '@media ' + media + '{' + inner + '}' : inner; });
  for (const f of pages) {
    const d = new DOMParser().parseFromString(text.get(f.path), 'text/html'); docs.set(f.path, d);
    if (!scripts) {
      d.querySelectorAll('noscript').forEach((n) => n.replaceWith(...n.childNodes)); d.querySelectorAll('script:not([type="application/ld+json"])').forEach((n) => n.remove());
      d.querySelectorAll('*').forEach((n) => [...n.attributes].forEach((a) => { if (/^on/i.test(a.name) || (/^(href|src|action|formaction|xlink:href)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) n.removeAttribute(a.name); }));
      d.querySelectorAll('img[data-src],img[data-lazy-src]').forEach((i) => { const s = i.dataset.src || i.dataset.lazySrc; if (!i.getAttribute('src') || /^data:/.test(i.getAttribute('src'))) i.setAttribute('src', s); i.removeAttribute('data-src'); i.removeAttribute('data-lazy-src'); });   // a script would have put the picture in
    }
    const walk = d.createTreeWalker(d, NodeFilter.SHOW_COMMENT), dead = []; while (walk.nextNode()) dead.push(walk.currentNode); dead.forEach((n) => n.remove());
    d.querySelectorAll('link').forEach((l) => { if (/\b(preload|prefetch|modulepreload|preconnect|dns-prefetch|manifest|alternate|pingback|EditURI|shortlink|mask-icon)\b/i.test(l.rel) && !/stylesheet/i.test(l.rel)) l.remove(); });
    d.querySelectorAll('meta[name=generator],meta[name^=msapplication]').forEach((n) => n.remove());
    d.querySelectorAll('picture').forEach((p) => { const i = p.querySelector('img'); if (i) p.replaceWith(i); }); d.querySelectorAll('[srcset]').forEach((i) => { if (!i.getAttribute('src')) i.setAttribute('src', i.getAttribute('srcset').trim().split(/[\s,]/)[0]); i.removeAttribute('srcset'); i.removeAttribute('sizes'); });
    d.querySelectorAll('img').forEach((i) => i.setAttribute('loading', 'lazy'));
  }
  /* A page that runs no script never changes, so a style that matches nothing in it never will. */
  const live = (sel, d) => sel.split(/,(?![^(]*\))/).some((one) => { const bare = one.replace(/::?(before|after|first-letter|first-line|selection|placeholder|marker|backdrop|hover|focus(-visible|-within)?|active|visited|link|target|checked|open|disabled|enabled|-[\w-]+)(\([^)]*\))?/gi, '').trim() || '*'; try { return !!d.querySelector(/[>+~]$/.test(bare) ? bare + '*' : bare); } catch (e) { return true; } });
  const prune = (rules, d) => { let out = ''; for (const r of rules) {
    if (r instanceof CSSStyleRule) { if (scripts || live(r.selectorText, d)) out += r.cssText; } else if (r instanceof CSSFontFaceRule) { if (fonts) out += r.cssText; }
    else if (r instanceof CSSMediaRule) { if (/^\s*print\s*$/i.test(r.conditionText)) continue; const inner = prune(r.cssRules, d); if (inner) out += '@media ' + r.conditionText + '{' + inner + '}'; }
    else if (r instanceof CSSSupportsRule) { const inner = prune(r.cssRules, d); if (inner) out += '@supports ' + r.conditionText + '{' + inner + '}'; } else out += r.cssText; } return out; };
  const small = (path, css, d) => { let out = css; try { const s = new CSSStyleSheet(); s.replaceSync(css); out = prune(s.cssRules, d); if (!out && css.trim() && !s.cssRules.length) out = css; } catch (e) {} return urls(out, (u) => (u.startsWith(HOST) ? point(path, rel(path, decodeURIComponent(u.slice(HOST.length)))) : u)).split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/).map((x, i) => (i % 2 ? x : x.replace(/\s+/g, ' ').replace(/\s*([{};,])\s*/g, '$1').replace(/;}/g, '}'))).join('').trim(); };   // what is in quotes is left alone
  const out = new Map(), need = [], want = (p) => { if (p !== null && !out.has(p)) need.push(p); };
  for (const [path, d] of docs) {
    let css = ''; d.querySelectorAll('link[rel~=stylesheet],style').forEach((n) => {   // every sheet of the page into the page itself, in order, with only what it uses
      const p = n.tagName === 'LINK' ? inside(path, n.getAttribute('href') || '') : path; if (n.tagName === 'LINK' && (p === null || !text.has(p))) { if (p === null) notes.push('A style sheet on another site was left as a link: ' + n.getAttribute('href')); return; }
      if (/^\s*print\s*$/i.test(n.media || '')) return n.remove();
      const body = small(path, flat(p, n.tagName === 'LINK' ? text.get(p) : n.textContent), d); css += n.media && !/^\s*all\s*$/i.test(n.media) ? '@media ' + n.media + '{' + body + '}' : body; n.remove(); });
    if (css) { const s = d.createElement('style'); s.textContent = css.replace(/<\/(style)/gi, '<\\/$1'); d.head.appendChild(s); urls(css, (u) => { want(inside(path, u)); return u; }); }
    d.querySelectorAll('[style]').forEach((n) => n.setAttribute('style', urls(n.getAttribute('style'), (u) => { const v = point(path, u); want(inside(path, v)); return v; })));
    d.querySelectorAll('[src],[href],[poster],[data],image').forEach((n) => ['src', 'href', 'poster', 'data', 'xlink:href'].forEach((k) => { const v = n.getAttribute(k); if (!v || /^#/.test(v)) return; const nv = point(path, v); if (nv !== v) n.setAttribute(k, nv); if (!/^(A|AREA)$/.test(n.tagName) || !/\.html?([?#]|$)/i.test(nv)) want(inside(path, nv)); }));
    const tw = d.createTreeWalker(d, NodeFilter.SHOW_TEXT); while (tw.nextNode()) { const n = tw.currentNode; if (!n.parentElement || !n.parentElement.closest('pre,textarea,script,style,code')) n.nodeValue = n.nodeValue.replace(/[ \t\r\n\f]+/g, ' '); }
    const b = new Blob(['<!DOCTYPE html>' + d.documentElement.outerHTML], { type: 'text/html' }); out.set(path, { path, type: 'text/html', size: b.size, blob: b, source: by.get(path).source });
  }
  while (need.length) { const p = need.pop(); if (out.has(p)) continue; const f = made.get(p) || by.get(p); if (!f || (!scripts && /javascript/.test(f.type)) || (!fonts && /font|\.(woff2?|ttf|otf|eot)$/i.test(f.type + ' ' + p))) continue; out.set(p, f); }
  if (scripts) files.forEach((f) => { if (!out.has(f.path) && !PICTURE.test(f.type) && f.type !== 'text/css' && (fonts || !/font/.test(f.type))) out.set(f.path, f); });   // a script may ask for any of them
  return { files: [...out.values()], gone: files.length - out.size, notes };
}

/** The page as one document, with everything it needs written into it, for a preview that can reach nothing. */
export async function alone(files, path = 'index.html') {
  const by = new Map(files.map((f) => [f.path, f])), d = new DOMParser().parseFromString(await by.get(path).blob.text(), 'text/html'), kept = new Map();
  const data = async (p) => { if (!kept.has(p)) kept.set(p, new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(''); r.readAsDataURL(by.get(p).blob); })); return kept.get(p); };
  const sheet = async (from, css) => { const jobs = []; urls(css, (u) => { const p = inside(from, u); if (p !== null && by.has(p)) jobs.push(data(p)); return u; }); await Promise.all(jobs); const got = new Map(); for (const [p, v] of kept) got.set(p, await v); return urls(css, (u) => { const p = inside(from, u); return p !== null && got.get(p) || u; }); };
  for (const l of d.querySelectorAll('link[rel~=stylesheet]')) { const p = inside(path, l.getAttribute('href') || ''); if (p !== null && by.has(p)) { const s = d.createElement('style'); s.textContent = await sheet(p, await by.get(p).blob.text()); if (l.media) s.media = l.media; l.replaceWith(s); } }
  for (const s of d.querySelectorAll('style')) s.textContent = await sheet(path, s.textContent);
  for (const n of d.querySelectorAll('[style]')) n.setAttribute('style', await sheet(path, n.getAttribute('style')));
  for (const n of d.querySelectorAll('img,source,image,video')) for (const k of ['src', 'href', 'poster']) { const v = n.getAttribute(k), p = v && inside(path, v); if (p && by.has(p)) n.setAttribute(k, await data(p)); }
  d.querySelectorAll('[srcset]').forEach((n) => n.removeAttribute('srcset')); d.querySelectorAll('script,base,meta[http-equiv]').forEach((n) => n.remove());
  const m = d.createElement('meta'); m.httpEquiv = 'Content-Security-Policy'; m.content = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; media-src data:"; d.head.prepend(m);
  return '<!DOCTYPE html>' + d.documentElement.outerHTML;
}
