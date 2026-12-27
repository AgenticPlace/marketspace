// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// The page's own modules, loaded in node: copied beside the vendored viem, in a folder that goes away afterwards.
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync, readdirSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { writeFileSync } from 'node:fs';
export const at = new URL('../../deploy/main-pages/registrar/', import.meta.url).pathname;
export async function load(viem) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-')); process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'vendor')); mkdirSync(join(dir, 'main/registrar'), { recursive: true }); writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); copyFileSync(viem, join(dir, 'vendor/viem-2.58.8.js'));
  for (const f of readdirSync(at).filter((x) => /(-core|ens-kit|ens-roles)\.js$/.test(x))) copyFileSync(at + f, join(dir, 'main/registrar', f));
  return { dir, V: await import(join(dir, 'vendor/viem-2.58.8.js')), from: (f) => import(join(dir, 'main/registrar', f)), json: (f) => JSON.parse(readFileSync(at + f)) };
}
export function tally() { let n = 0, bad = 0; const ok = (w, v, m) => { n++; if (!v) bad++; console.log((v ? 'ok   ' : 'FAIL ') + w + (m ? ': ' + m : '')); }; ok.end = () => { console.log(n - bad + ' of ' + n + ' ok'); process.exit(bad ? 1 : 0); }; process.on('uncaughtException', (e) => { console.log('FAIL stopped: ' + String(e.shortMessage || e.stack || e).slice(0, 600)); process.exit(1); }); return ok; }
