<?php http_response_code(404); __halt_compiler(); ?>
/* salt.js: grinds salts for the contracts in the launch plans, in this browser. The work is grind.wasm
 * (deploy/saltgrinder/grind.rs), one copy per core. Every find is computed again here with viem, then read from the factory
 * on Ethereum. No wallet. Before it offers to start, it must reproduce the address of every salt now in the plan. */
import { createPublicClient, http, keccak256, concat, stringToHex, encodeAbiParameters, getAddress } from 'https://agenticplace.pythai.net/overlord/viem-2.58.8-85a64c8e.js';
const OVER = (() => { try { return JSON.parse(localStorage.getItem('overlordDeploy') || '{}'); } catch (e) { return {}; } })();
const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const pub = createPublicClient({ transport: http((OVER.rpc && OVER.rpc['1']) || 'https://ethereum-rpc.publicnode.com', { timeout: 20000 }) });
const PROXY = keccak256('0x67363d3d37363d34f03d5260086018f3'), same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const ABI = [{ type: 'function', name: 'addressOf', stateMutability: 'view', inputs: [{ type: 'address' }, { type: 'bytes32' }], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'predictProxyAddress', stateMutability: 'view', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [{ type: 'address' }] }];
let J, W, workers = [], run = null, rate = 0;

/* the address of a salt, written a second time with viem */
const regSalt = (t, v) => keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'bytes32' }, { type: 'uint256' }], [keccak256(stringToHex('UserRegistry')), t.node, BigInt(v)]));
function addressOf(t, s) {
  const tail = (h) => '0x' + h.slice(26), c2 = (salt, code) => tail(keccak256(concat(['0xff', t.factory, salt, code])));
  if (t.kind === 'create3d') return getAddress(tail(keccak256(concat(['0xd694', c2(keccak256(concat([t.deployer, keccak256(stringToHex(s))])), PROXY), '0x01']))));
  const outer = keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [t.deployer, BigInt(regSalt(t, s))]));
  return getAddress(c2(outer, keccak256(concat(['0x3d604d80600a3d3981f3363d3d373d3d3d363d73', t.logic, '0x5af43d82803e903d91602b57fd5bf3', outer]))));
}
const onChain = (t, s) => pub.readContract(t.kind === 'create3d' ? { address: t.factory, abi: ABI, functionName: 'addressOf', args: [t.deployer, keccak256(stringToHex(s))] }
  : { address: t.factory, abi: ABI, functionName: 'predictProxyAddress', args: [t.deployer, BigInt(regSalt(t, s))] });

/* the job grind.wasm reads: the same order as struct Job in grind.rs */
const bytes = (h) => Uint8Array.from(h.replace(/^0x/, '').match(/../g) || [], (x) => parseInt(x, 16));
function job(t, start, end) {
  const b = new Uint8Array(238), stem = t.kind === 'create3d' ? new TextEncoder().encode(t.stem) : new Uint8Array(0);
  if (stem.length > 64) throw new Error('That label is too long.');
  b.set(bytes(t.deployer), 0); b.set(bytes(t.factory), 20); b.set(bytes(t.kind === 'create3d' ? PROXY : t.node), 40); if (t.logic) b.set(bytes(t.logic), 72); b.set(stem, 92);
  [...start].forEach((c, i) => { b[156 + i] = parseInt(c, 16); b[196 + i] = 1; });
  [...end].forEach((c, i) => { const p = 40 - end.length + i; b[156 + p] = parseInt(c, 16); b[196 + p] = 1; });
  b[236] = t.kind === 'create3d' ? 0 : 1; b[237] = stem.length; return b;
}
const label = (t, i) => (t.kind === 'create3d' ? t.stem + i.toString(36) : String(i));
// each worker takes every n-th block, so no salt is tried twice; it works in short slices and reports each one
const WORKER = `onmessage = async (e) => { const { wasm, job, k, n, from } = e.data, { exports: x } = await WebAssembly.instantiate(wasm), N = 1 << 14;
  new Uint8Array(x.memory.buffer).set(job, x.job());
  for (let b = k; ; b += n) { const s = from + b * N; let i = s; for (;;) { const r = x.find(i, s + N - i); if (r < 0) break; postMessage({ hit: r }); i = r + 1; if (i >= s + N) break; } postMessage({ did: N }); } };`;

function selfTest() {
  const x = new WebAssembly.Instance(W, {}).exports, mem = () => new Uint8Array(x.memory.buffer);
  const at = (t, i) => { mem().set(job(t, '', ''), x.job()); x.at(i); return getAddress('0x' + [...mem().slice(x.out(), x.out() + 20)].map((b) => b.toString(16).padStart(2, '0')).join('')); };
  for (const [n, t] of Object.entries(J.targets)) {
    if (!same(addressOf(t, t.now), t.address)) throw new Error(n + ': this page gives another address than the plan');
    const tail = t.kind === 'create3d' ? t.now.slice(t.stem.length) : t.now, i = parseInt(tail, t.kind === 'create3d' ? 36 : 10);
    if ((t.kind !== 'create3d' || t.now.startsWith(t.stem)) && label(t, i) === t.now && !same(at(t, i), t.address)) throw new Error(n + ': the grinder gives another address than the plan');
    for (const k of [0, 35, 36, 123456789]) if (!same(at(t, k), addressOf(t, label(t, k)))) throw new Error(n + ': the grinder and this page disagree');
  }
}
const T = () => J.targets[$('sg-target').value], hex = (id) => $(id).value.trim().toLowerCase().replace(/^0x/, '');
const span = (s) => (s < 90 ? Math.max(1, Math.round(s)) + ' seconds' : s < 5400 ? Math.round(s / 60) + ' minutes' : s < 172800 ? Math.round(s / 3600) + ' hours' : s < 3.2e7 ? Math.round(s / 86400) + ' days' : 'years');
function say(t, bad) { $('sg-msg').textContent = t; $('sg-msg').className = bad ? 'bad' : 'muted'; }
function ask() { // what is wanted, and how long it takes
  const s = hex('sg-start'), e = hex('sg-end'), ok = /^[0-9a-f]*$/.test(s + e) && s.length + e.length > 0 && s.length + e.length <= 12 && Number($('sg-cores').value) >= 1;
  $('sg-go').disabled = !run && !ok;
  const tries = 16 ** (s.length + e.length);
  $('sg-cost').textContent = !/^[0-9a-f]*$/.test(s + e) ? 'An address has only the characters 0 to 9 and a to f.' : !ok ? 'Choose up to 12 characters in all, at the beginning, the end, or both.'
    : 'About one address in ' + tries.toLocaleString('en-US') + ' fits.' + (rate ? ' On average ' + span(tries / rate) + ' for each find at the last measured speed.' : ' The time is shown once it runs.');
  return ok && { s, e };
}
async function chosen() {
  const t = T(), me = $('sg-target').value; $('sg-found').textContent = ''; $('sg-use').hidden = true; history.replaceState(null, '', '#' + me);
  $('sg-now').textContent = 'Now in the plan: ' + t.address + ', from ' + (t.kind === 'registry' ? 'salt version ' : '') + t.now + '.';
  J.shortlist.filter((h) => h.contract === me).forEach((h) => found(t, h.salt, true)); ask();
  try { const c = await pub.getCode({ address: t.address }); if (T() === t && c && c !== '0x') $('sg-now').textContent += ' It is already deployed on Ethereum, so its address there is final.'; } catch (e) { /* the grinder works without the chain */ }
}
async function found(t, s, listed) {
  const a = addressOf(t, s), tr = el('tr'), ad = el('td', undefined, 'mono'), ck = el('td', listed ? 'ground beforehand' : 'computed twice'), bt = el('td'), b = el('button', 'Use this', 'cta alt');
  ad.append(a); b.type = 'button'; b.addEventListener('click', () => use(t, s, a)); bt.append(b); tr.append(ad, el('td', s, 'mono'), ck, bt); $('sg-found').prepend(tr);
  try { const c = await onChain(t, s); ck.textContent = same(c, a) ? 'confirmed by the factory on Ethereum' : 'THE FACTORY SAYS ' + c + '. Do not use it.'; if (!same(c, a)) { ck.className = 'bad'; b.disabled = true; } } catch (e) { ck.textContent += '; Ethereum did not answer'; }
}
function use(t, s, a) {
  const me = $('sg-target').value, names = me === 'minter' || me === 'registry';
  $('sg-use').hidden = false;
  $('sg-use-text').textContent = t.contract + ' would be at ' + a + '. ' + (names ? 'This command puts it in the plan and rebuilds the steps. Then the rehearsal is run again and the pages are uploaded again.'
    : me === 'BankonPythai' || me === 'MasterMind' ? 'Put this label in the token’s config as its salt, with the new address. Then the rehearsal and the launch list are run again.' : 'Put this label in contracts/inft4/config/mainnet.json, under salts. It moves the contract on all four chains, and contracts built to point at it are rebuilt. Then every rehearsal and the launch list are run again.');
  $('sg-use-cmd').textContent = names ? 'python3 deploy/publish_mindx.py ' + (me === 'minter' ? '--salt ' : '--registry-version ') + s : '"' + me + '": "' + s + '"';
  $('sg-use').scrollIntoView({ block: 'nearest' });
}
function stop(text) { workers.forEach((w) => w.terminate()); workers = []; run = null; $('sg-go').textContent = 'Start'; ['sg-target', 'sg-start', 'sg-end', 'sg-cores'].forEach((i) => { $(i).disabled = false; }); if (text) say(text); ask(); }
function start() {
  const q = ask(); if (!q) return;
  const t = T(), n = Math.min(64, Math.floor(Number($('sg-cores').value))), from = Math.floor(Math.random() * 2 ** 40), url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
  const me = run = { t0: performance.now(), did: 0, hits: 0 };
  ['sg-target', 'sg-start', 'sg-end', 'sg-cores'].forEach((i) => { $(i).disabled = true; }); $('sg-go').textContent = 'Stop'; say('Grinding…');
  const b = job(t, q.s, q.e);
  for (let k = 0; k < n; k++) {
    const w = new Worker(url); workers.push(w); w.onerror = (e) => stop('The grinder stopped: ' + (e.message || 'this browser refused it') + '.');
    w.onmessage = (e) => { if (run !== me) return;
      if (e.data.did) { me.did += e.data.did; const now = performance.now(); if (now - (me.drawn || 0) > 500) { me.drawn = now; rate = me.did / ((now - me.t0) / 1000); say(me.did.toLocaleString('en-US') + ' tried, ' + Math.round(rate).toLocaleString('en-US') + ' a second. Found: ' + me.hits + '.'); ask(); } return; }
      me.hits++; found(t, label(t, e.data.hit)); if (me.hits >= 10) stop('Ten found. Stopped.'); };
    w.postMessage({ wasm: W, job: b, k, n, from });
  }
}
try {
  J = await (await (window.overlordGet ? window.overlordGet('source.json') : fetch('source.json', { cache: 'no-store' }))).json();
  W = await WebAssembly.compile(Uint8Array.from(atob(J.wasm), (c) => c.charCodeAt(0)));
  selfTest();
  Object.entries(J.targets).forEach(([k, t]) => { const o = el('option', k === 'minter' ? 'SovereignNames, the subminter for yourname.mindx.eth' : k === 'registry' ? 'UserRegistry, where the mindx.eth names are kept' : t.contract); o.value = k; $('sg-target').append(o); });
  if (J.targets[location.hash.slice(1)]) $('sg-target').value = location.hash.slice(1);
  $('sg-cores').value = Math.max(1, (navigator.hardwareConcurrency || 2) - 1); $('sg-start').value = '111111';
  $('sg-state').textContent = 'ready'; $('sg-state').className = 'tag ok';
  $('sg-target').addEventListener('change', chosen); ['sg-start', 'sg-end', 'sg-cores'].forEach((i) => $(i).addEventListener('input', ask));
  $('sg-form').addEventListener('submit', (e) => { e.preventDefault(); if (!run) start(); });
  $('sg-go').addEventListener('click', () => (run ? stop('Stopped.') : start())); await chosen();
} catch (e) { stop(); $('sg-go').disabled = true; $('sg-state').textContent = 'not ready'; $('sg-state').className = 'tag bad'; say('The grinder did not start: ' + String((e && e.message) || e).slice(0, 200), true); }
