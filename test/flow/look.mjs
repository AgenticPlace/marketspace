// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// Pictures of the pages at each width: node test/flow/look.mjs <copy of the live site> <folder> [page ...]
import { spawn } from 'node:child_process'; import { mkdirSync } from 'node:fs'; import { browser } from '../profile/browser/cdp.mjs';
const [,, site, out, ...only] = process.argv, P = Number(process.env.PORT || 18700), pages = new URL('../../deploy/main-pages', import.meta.url).pathname; mkdirSync(out, { recursive: true });
const s = spawn(process.execPath, [new URL('../profile/browser/server.mjs', import.meta.url).pathname, pages, site, String(P)], { stdio: 'ignore' }); process.on('exit', () => s.kill());
const b = await browser(P + 1), W = [[390, 844], [768, 1024], [1366, 650], [1920, 1080]], LIST = [['index', 'index.html?name=ada-test-agent'], ['mint', 'mint.html?name=ada-test-agent'], ['thot', 'thot.html?name=ada-test-agent'], ['dnft', 'dnft.html?id=1'], ['names', 'names.html'], ['names-typed', 'names.html?label=ada-test-agent']].filter((x) => !only.length || only.includes(x[0]));
for (const [name, url] of LIST) for (const [w, h] of W) { await b.size(w, h); await b.goto('http://127.0.0.1:' + P + '/main/' + url); await new Promise((r) => setTimeout(r, 6000)); await b.shot(`${out}/${name}-${w}.png`, false); await b.shot(`${out}/${name}-${w}-full.png`, true); console.log(name, w, 'sideways:', await b.js('document.documentElement.scrollWidth-innerWidth')); }
console.log([...new Set(b.errors)].slice(0, 8).join('\n')); process.exit(0);
