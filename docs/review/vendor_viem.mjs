#!/usr/bin/env node
/* vendor_viem.mjs: bundles viem (MIT, github.com/wevm/viem) from agent/'s locked packages into www/vendor/viem/, so the
 * pages that sign with a wallet load no code from another site. Run after changing viem's version in agent/.
 *   node docs/review/vendor_viem.mjs */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), agent = join(ROOT, 'agent'), pnpm = join(agent, 'node_modules/.pnpm');
const es = readdirSync(pnpm).find((d) => d.startsWith('esbuild@')); if (!es) throw new Error('esbuild is not installed: run pnpm install in agent/');
const esbuild = createRequire(import.meta.url)(join(pnpm, es, 'node_modules/esbuild'));
const version = JSON.parse(readFileSync(join(agent, 'node_modules/viem/package.json'))).version;
const out = join(ROOT, 'www/vendor/viem'); mkdirSync(out, { recursive: true });
for (const [name, from] of [['viem', 'viem'], ['chains', 'viem/chains'], ['ens', 'viem/ens']]) {
  const r = await esbuild.build({ stdin: { contents: `export * from '${from}';`, resolveDir: agent }, bundle: true, minify: true, write: false, format: 'esm', target: 'es2022', legalComments: 'none',
    banner: { js: `/* viem ${version} (MIT, github.com/wevm/viem), ${name}: bundled by docs/review/vendor_viem.mjs. Loads nothing from another site. */` } });
  writeFileSync(join(out, name + '.js'), r.outputFiles[0].contents); console.log(name + '.js', r.outputFiles[0].contents.length, 'bytes, viem', version);
}
writeFileSync(join(out, 'package.json'), '{ "type": "module" }\n');
