/* overlord-landing.js: a minimal landing page for a name, made in the browser, ready to publish.
 *
 * One file, index.html, with nothing outside itself: no script, no font, no image, no request to any
 * server. So it opens the same from every gateway and by its bare id, and it is a few kilobytes, far
 * inside the size ar.io's upload service takes free. It follows the reader's light or dark setting,
 * fits a phone, and carries the title and description a link preview reads.
 * With an avatar, a small picture named for the name (tv.jpg for tv_overlord) goes with it: the picture at the top of the page, the page's favicon (the icon
 * in the browser tab and on a phone's home screen), the picture a link preview shows, and the image of the name's iNFT.
 * With follow set, a second small file goes with it, agent.json (name, description, external_url), and the page
 * ends with two follow-up cards that carry its name to the Marketspace minters:
 *   mint.html?name=&uri=&desc=&content=&from=   an iNFT for the name: its record address is the name's agent.json,
 *                                               and the text it commits to is that file, byte for byte
 *   thot.html?text=&from=                       a THOT that anchors a line about the name
 * Everything typed is escaped; a link is kept only if it is https, http, ar, mailto or a bare ar.io name. */

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ACCENTS = { green: '#22c55e', blue: '#3b82f6', gold: '#d4a017', red: '#ef4444', violet: '#8b5cf6', grey: '#8a8f98' };
export const accents = Object.keys(ACCENTS);
/** The colour behind an accent's name, as #rrggbb. */
export const accentHex = (a) => ACCENTS[a] || ACCENTS.green;

/** A link the page may carry, or '' when it is not one. A bare word.word is taken as https. */
export function cleanLink(v) {
  v = String(v || '').trim(); if (!v) return '';
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(v)) v = 'https://' + v;
  if (/^mailto:[^\s<>"']+@[^\s<>"']+$/i.test(v)) return v;
  if (/^ar:\/\/[A-Za-z0-9_-]+(\/\S*)?$/.test(v)) return v;
  try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch (e) { return ''; }
}

const firstLine = (title, text) => (String(text || '').trim().split(/\n\s*\n/)[0] || title || '').replace(/\s+/g, ' ').slice(0, 300);

/** The record that goes with the page as agent.json: what an iNFT for the name points at. One line, no newline,
 *  so the bytes on Arweave and the text handed to the iNFT minter are the same and hash the same. */
/** The picture's file name: the name's own prefix, so tv_overlord.ar.io ships tv.jpg. The card a shared link shows is
 *  share.jpg, or share-card.jpg for the one name whose picture is itself share.jpg. */
export function avatarName(address) { const l = String(address || '').split('.')[0].split('_')[0].toLowerCase(); return (/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(l) ? l : 'avatar') + '.jpg'; }
export function shareName(address) { return avatarName(address) === 'share.jpg' ? 'share-card.jpg' : 'share.jpg'; }
export function agentRecord(o) {
  if (!o || !o.address) return '';
  const rec = { name: o.address.split('.')[0] }, d = firstLine((o.title || '').trim(), o.text);
  if (d) rec.description = d;
  if (o.avatar) rec.image = 'https://' + o.address + '/' + avatarName(o.address);
  rec.external_url = 'https://' + o.address + '/';
  return JSON.stringify(rec);
}

/** The follow-up steps for a name: its iNFT, its THOT, and where the identity changes hands. base is the Marketspace address; address is label_name.gateway;
 *  record is the text of agent.json when the page ships one, else '' (the iNFT then points at the page itself);
 *  image is true when the picture ships with the page. */
export function followLinks(base, address, title, text, record, image) {
  if (!base || !address) return [];
  const url = 'https://' + address + '/', nm = address.split('.')[0], line = firstLine(title, text);
  const q = (o) => Object.keys(o).filter((k) => o[k]).map((k) => k + '=' + encodeURIComponent(o[k])).join('&');
  return [
    { href: base + 'mint.html?' + q({ name: nm.slice(0, 48), uri: record ? url + 'agent.json' : url, desc: line, image: image ? url + avatarName(address) : '', content: record || '', from: address }),
      label: 'Mint an iNFT for ' + nm, head: 'Mint its iNFT', note: record ? 'An agent token whose record is this name\u2019s agent.json.' : 'An agent token that points at this name.' },
    { href: base + 'thot.html?' + q({ text: (title ? title + '. ' : '') + (line && line !== title ? line + ' ' : '') + url, from: address }),
      label: 'Anchor a THOT for ' + nm, head: 'Anchor its THOT', note: 'One line about this name, kept on chain as a memory.' },
    { href: base + 'inft.html', label: 'Exchange ' + nm + ' on AgenticPlace', head: 'Exchange it', note: 'Once minted, the iNFT is the identity: look it up and hand it to another holder.' },
  ];
}

/** The page. o = { title, text, links: [{ label, href }], accent, address, follow, avatar }.
 *  steps: false leaves the next-step cards out (the maker puts the two minters in the page's own links instead).
 *  avatar is the picture's address as the page uses it: its file name beside the page, or a data: address for a
 *  preview or a page saved as one file; empty for no picture.
 *  follow is the Marketspace address (https://…/marketspace/), or empty for no follow-up cards and no agent.json.
 *  address is the name it will open under, shown as a chip at the top (for example shop_overlord.ar.io). */
export function landing(o) {
  const title = (o.title || '').trim() || 'Untitled', text = (o.text || '').trim(), c = ACCENTS[o.accent] || ACCENTS.green;
  const links = (o.links || []).map((l) => ({ href: cleanLink(l.href), label: (l.label || '').trim() })).filter((l) => l.href).slice(0, 6);
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const base = cleanLink(o.follow), record = base ? agentRecord(o) : '';
  const next = followLinks(base, o.address, title, text, record, !!o.avatar);
  const av = /^([a-z0-9][a-z0-9-]*\.jpg|data:image\/jpeg;base64,[A-Za-z0-9+/=]+)$/.test(o.avatar || '') ? o.avatar : '';
  const fav = /^(favicon\.png|data:image\/png;base64,[A-Za-z0-9+/=]+)$/.test(o.favicon || '') ? o.favicon : '';   // the visitor's own favicon; without one the picture is the favicon
  const desc = (paras[0] || title).replace(/\s+/g, ' ').slice(0, 200);
  // what a shared link reads: the page's own address under its name, and share.jpg (1200 by 600 or so, a card) when it ships beside the page.
  // The addresses are whole ones, under the name, so a link shared from any gateway or by its Arweave id shows the same card.
  const home = o.address ? 'https://' + esc(o.address) + '/' : '', card = home && o.share ? home + shareName(o.address) : '';
  // seo: what the maker's share fields hold; each falls back to what the page itself says
  const seo = o.seo || {}, sTitle = (seo.title || '').trim() || title, sDesc = (seo.desc || '').replace(/\s+/g, ' ').trim().slice(0, 300) || desc, sAlt = (seo.alt || '').trim() || title + (o.address ? ', at ' + o.address : ''), sSite = (seo.site || '').trim() || o.address || '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(sDesc)}">
<meta name="robots" content="index, follow, max-image-preview:large">
${home ? '<link rel="canonical" href="' + home + '">\n<meta property="og:url" content="' + home + '">\n<meta property="og:site_name" content="' + esc(sSite) + '">\n' : ''}<meta property="og:type" content="website">
<meta property="og:title" content="${esc(sTitle)}">
<meta property="og:description" content="${esc(sDesc)}">
${card ? '<meta property="og:image" content="' + card + '">\n<meta property="og:image:type" content="image/jpeg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="' + esc(sAlt) + '">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="' + card + '">\n<meta name="twitter:image:alt" content="' + esc(sAlt) + '">'
    : (av && home ? '<meta property="og:image" content="' + home + avatarName(o.address) + '">\n' : '') + '<meta name="twitter:card" content="summary">'}
<meta name="twitter:title" content="${esc(sTitle)}">
<meta name="twitter:description" content="${esc(sDesc)}">
${home ? '<script type="application/ld+json">' + JSON.stringify(Object.assign({ '@context': 'https://schema.org', '@type': 'WebPage', name: sTitle, description: sDesc, url: home }, card ? { image: card } : {})).replace(/</g, '\\u003c') + '</script>\n' : ''}<meta name="color-scheme" content="dark light">
${fav ? '<link rel="icon" type="image/png" href="' + fav + '">\n<link rel="apple-touch-icon" href="' + fav + '">' : av ? '<link rel="icon" type="image/jpeg" href="' + av + '">\n<link rel="apple-touch-icon" href="' + av + '">' : ''}
${record ? '<link rel="alternate" type="application/json" href="agent.json" title="Agent record">' : ''}
<style>
:root{--bg:#0a0c0f;--card:#13161b;--well:#0d1014;--fg:#eceef1;--dim:#9aa1ab;--line:#272c35;--hi:rgba(255,255,255,.07);--sh:rgba(0,0,0,.6);--a:${c}}
@media (prefers-color-scheme:light){:root{--bg:#eef0ee;--card:#fff;--well:#f4f5f3;--fg:#15171a;--dim:#5c636d;--line:#d9dde2;--hi:#fff;--sh:rgba(20,28,40,.2)}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1.2rem;background:var(--bg);color:var(--fg);font:18px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
body{background:radial-gradient(56rem 26rem at 50% -8rem,color-mix(in srgb,var(--a) 16%,transparent),transparent 70%),var(--bg)}
main{position:relative;width:100%;max-width:42rem;padding:2.6rem 2.2rem 1.6rem;background:var(--card);border:1px solid var(--line);border-radius:1.25rem;box-shadow:0 1px 0 var(--hi) inset,0 1px 2px var(--sh),0 28px 56px -28px var(--sh);overflow:hidden}
main::before{content:"";position:absolute;inset:0 0 auto;height:3px;background:linear-gradient(90deg,var(--a),transparent 85%)}
.n{display:inline-flex;align-items:center;gap:.5rem;margin:0 0 1.4rem;padding:.25rem .75rem;font:.78rem/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--dim);background:var(--well);border:1px solid var(--line);border-radius:999px;box-shadow:inset 0 1px 3px var(--sh);white-space:normal}
.n i{flex:none;width:.5rem;height:.5rem;border-radius:50%;background:var(--a);box-shadow:0 0 0 3px color-mix(in srgb,var(--a) 22%,transparent)}
.av{display:block;width:4.75rem;height:4.75rem;margin:0 0 1.2rem;border-radius:1.1rem;border:1px solid var(--line);object-fit:cover;background:var(--well);box-shadow:0 1px 2px var(--sh),0 12px 22px -12px var(--sh)}
h1{margin:0 0 1.2rem;font-size:clamp(2rem,7vw,3.2rem);line-height:1.1;letter-spacing:-.02em;overflow-wrap:anywhere}
p{margin:0 0 1rem;color:var(--dim);white-space:pre-line;overflow-wrap:anywhere}
a{color:var(--fg);text-decoration:none;overflow-wrap:anywhere;transition:border-color .12s,transform .12s,box-shadow .12s}
a:focus-visible{outline:2px solid var(--a);outline-offset:2px}
nav{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:1.8rem}
nav a{padding:.6rem 1.05rem;background:var(--card);border:1px solid var(--line);border-radius:.65rem;box-shadow:0 1px 0 var(--hi) inset,0 2px 0 var(--line)}
nav a:first-child{background:var(--a);border-color:var(--a);color:#0a0c0f;font-weight:600;box-shadow:0 1px 0 rgba(255,255,255,.3) inset,0 2px 0 color-mix(in srgb,var(--a) 60%,#000)}
nav a:hover{border-color:var(--a);transform:translateY(-1px)}
nav a:active{transform:translateY(1px);box-shadow:none}
section{margin-top:2.4rem;padding-top:1.4rem;border-top:1px solid var(--line)}
h2{margin:0 0 .8rem;font-size:.74rem;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.i{margin:0 0 .9rem;font-size:.9rem}
.k{display:grid;grid-template-columns:repeat(auto-fit,minmax(10.5rem,1fr));gap:.7rem}
.k a{display:grid;gap:.2rem;padding:.9rem 1rem;background:var(--well);border:1px solid var(--line);border-radius:.8rem;box-shadow:inset 0 1px 3px var(--sh)}
.k a:hover{border-color:var(--a);transform:translateY(-2px);box-shadow:inset 0 1px 3px var(--sh),0 10px 22px -14px var(--sh)}
.k b{font-size:1rem}
.k b::after{content:" \\2192";color:var(--a)}
.k span{font-size:.82rem;line-height:1.45;color:var(--dim)}
footer{margin-top:2.2rem;font-size:.76rem;color:var(--dim);overflow-wrap:anywhere}
footer a{color:var(--dim);text-decoration:underline;text-underline-offset:.15em}
footer a:hover{color:var(--fg)}
footer code{font:inherit;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (max-width:30rem){main{padding:2rem 1.3rem 1.3rem;border-radius:1rem}}
@media (prefers-reduced-motion:reduce){a{transition:none}a:hover{transform:none}}
</style>
</head>
<body>
<main>
${av ? '<img class="av" src="' + av + '" alt="" width="76" height="76">' : ''}
${o.address ? '<p class="n"><i></i>' + esc(o.address) + '</p>' : ''}
<h1>${esc(title)}</h1>
${paras.map((p) => '<p>' + esc(p) + '</p>').join('\n')}
${links.length ? '<nav>\n' + links.map((l) => '<a href="' + esc(l.href) + '" rel="noopener">' + esc(l.label || l.href.replace(/^(https?:\/\/|mailto:)/, '').replace(/\/$/, '')) + '</a>').join('\n') + '\n</nav>' : ''}
${next.length && o.steps !== false ? '<section>\n<h2>Next for this name</h2>\n<p class="i">An iNFT gives this name agency that cannot be altered, a THOT anchors its memory, and the identity can change hands on AgenticPlace.</p>\n<div class="k">\n' + next.map((l) => '<a href="' + esc(l.href) + '" rel="noopener"><b>' + esc(l.head) + '</b><span>' + esc(l.note) + '</span></a>').join('\n') + '\n</div>\n</section>' : ''}
<footer>${o.address ? 'Reference: <a href="https://' + esc(o.address) + '/"><code>https://' + esc(o.address) + '/</code></a> \u00b7 <code>ar://' + esc(o.address.split('.')[0]) + '</code><br>' : ''}Kept on Arweave${record ? ' \u00b7 <a href="agent.json">agent.json</a>' : ''}</footer>
</main>
</body>
</html>
`;
}

/** What the publisher takes: index.html, avatar.jpg when a picture is given (a JPEG Blob), share.jpg when a card is given, and agent.json beside
 *  them when the page carries the follow-up cards. */
export function landingFiles(o, picture, share, favicon) {
  o = Object.assign({}, o, { avatar: picture ? avatarName(o.address) : '', share: !!share, favicon: favicon ? 'favicon.png' : '' });
  const out = [new File([landing(o)], 'index.html', { type: 'text/html' })], record = cleanLink(o.follow) ? agentRecord(o) : '';
  if (picture) out.push(new File([picture], avatarName(o.address), { type: 'image/jpeg' }));
  if (favicon) out.push(new File([favicon], 'favicon.png', { type: 'image/png' }));
  if (share) out.push(new File([share], shareName(o.address), { type: 'image/jpeg' }));   // the card a shared link shows
  if (record) out.push(new File([record], 'agent.json', { type: 'application/json' }));
  return out;
}
/** The page alone, as one file: give the picture as a data: address in o.avatar to keep it inside the file. */
export function landingFile(o) { return new File([landing(o)], 'index.html', { type: 'text/html' }); }
