// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// domain_cards.mjs <a free port>: draw gfx/og-<name>.png, 1200 by 630, the card a shared link shows, for each name in domains.json.
import { readFileSync, existsSync, mkdirSync } from 'node:fs'; import { browser } from '../test/profile/browser/cdp.mjs';
const at = new URL('main-pages/', import.meta.url).pathname, logos = new URL('arns-sites/logos/', import.meta.url).pathname, cfg = JSON.parse(readFileSync(at + 'domains.json')), b = await browser(Number(process.argv[2] || 8970));
const LOOK = { bankon: ['#05070d', '#dba744', '#3f74c9', '600 {s}px Inter,system-ui,sans-serif'], spintrade: ['#050b09', '#50c8a0', '#26a69a', '700 {s}px ui-monospace,Menlo,Consolas,monospace'], overlord: ['#0E1117', '#00cc00', '#f0b90b', '800 {s}px Inter,system-ui,sans-serif'], deltaverse: ['#04030a', '#b794ff', '#37d5e8', '300 {s}px Inter,system-ui,sans-serif'], dreamodus: ['#0c0d12', '#6d9bf5', '#2dd4bf', '600 {s}px Inter,system-ui,sans-serif'] };
mkdirSync(at + 'gfx', { recursive: true }); await b.cmd('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
for (const n of cfg.order) {
  const [bg, acc, two, font] = LOOK[n], d = cfg.domains[n], f = logos + n + '.jpg', F = (s) => font.replace('{s}', s);
  const logo = existsSync(f) ? `<img src="data:image/jpeg;base64,${readFileSync(f).toString('base64')}" style="width:300px;height:300px;border-radius:28px;object-fit:cover${n === 'dreamodus' ? ';background:#fff' : ''}">` : `<div style="width:300px;height:300px;border-radius:28px;border:3px solid ${acc};display:grid;place-items:center;font:${F(170)};color:${acc}">S</div>`;
  const doc = `<!DOCTYPE html><meta charset="utf-8"><body style="margin:0;width:1200px;height:630px;box-sizing:border-box;overflow:hidden;background:${bg};color:#fff;border-top:14px solid ${acc};border-image:linear-gradient(90deg,${acc},${two}) 1;display:grid;grid-template-columns:1fr 300px;gap:50px;align-items:center;padding:0 80px"><div style="min-width:0"><div style="font:600 27px Inter,system-ui,sans-serif;color:#aeb6c4;margin-bottom:26px">Permanent names on ar.io</div><div style="font:${F(70)};line-height:1.12">${d.card}</div><div id="a" style="margin-top:44px;white-space:nowrap;font:600 40px ui-monospace,Menlo,Consolas,monospace"><span style="color:#aeb6c4">yourname_</span><span style="color:${acc}">${n}</span><span style="color:#aeb6c4">.ar.io</span></div><div style="margin-top:22px;font:400 25px Inter,system-ui,sans-serif;color:#aeb6c4">Paid once. Its page is kept on Arweave.</div></div>${logo}</body>`;
  await b.goto('data:text/html;base64,' + Buffer.from(doc).toString('base64'));
  const over = await b.js("(()=>{const a=document.getElementById('a');for(let s=40;s>22&&a.scrollWidth>a.clientWidth;s--)a.style.fontSize=s+'px';return a.scrollWidth>a.clientWidth||document.body.scrollHeight>630})()"); if (over) throw new Error(n + ': the words do not fit');
  await b.shot(at + 'gfx/og-' + n + '.png', false); console.log('drew og-' + n + '.png');
}
process.exit(0);
