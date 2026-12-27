// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// The pages as they would be served, to try before an upload: node test/flow/preview.mjs <copy of the live site> [port] [--lan]
// --lan also answers phones and televisions on the same network. The chains and wallets are the real ones: a mint made here is a mint.
import http from 'node:http'; import { readFileSync, existsSync, statSync } from 'node:fs'; import { join, extname, normalize, resolve, sep } from 'node:path';
const [site, port = '8790'] = process.argv.slice(2).filter((x) => x !== '--lan'), root = resolve(site), pages = new URL('../../deploy/main-pages', import.meta.url).pathname, T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
http.createServer((q, r) => { let p; try { p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^\/+/, ''); } catch (e) { r.writeHead(400); return r.end(); } if (!p || p === 'main') { r.writeHead(302, { location: '/main/' }); return r.end(); } if (p.endsWith('/')) p += 'index.html';
  for (const [base, f] of [[pages, p.startsWith('main/') ? join(pages, p.slice(5)) : ''], [root, join(root, p)]]) if (f.startsWith(base + sep) && existsSync(f) && statSync(f).isFile()) { r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); return r.end(readFileSync(f)); }
  r.writeHead(404); r.end('Not in this preview.'); }).listen(Number(port), process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/main/'));
