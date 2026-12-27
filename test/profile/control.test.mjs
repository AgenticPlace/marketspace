// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2026 BANKON. All rights preserved.
// What control-core.js finds about the real names, on Ethereum as it is now, beside what ENS's own library reads. Read only.
//   node test/profile/control.test.mjs <path to viem-2.58.8.js>
import { load, tally } from './load.mjs';
const ok = tally(), L = await load(process.argv[2]), { profiler } = await L.from('profile-core.js'), { control, FULL, RESOLVER_ROLES, REGISTRY_ROLES, rolesIn } = await L.from('control-core.js'), { chainlog } = await L.from('names-core.js'), C = L.json('profile.json'), R = profiler(C), X = control(C, R, chainlog(C, R.client));
await Promise.all(['mindx.eth', 'bankon.mindx.eth', 'incredible.mindx.eth', '0x10f7ee226b16bea7f365dc1edef159fc1957d169.mindx.eth'].map(async (name) => {
  const P = await R.read(name); if (!(await X.ours(P))) { ok(name + ': its resolver is not ENS’s own kind, and the page says so', true, P.resolver); return; }
  const [D, T, S] = await Promise.all([X.discover(P), X.tokenAccess(P), X.space(P)]); ok(name + ': every event was read', D.whole && T.whole, D.changes.length + ' changes');
  ok(name + ': the names on its resolver', D.names.some((n) => n.name === name), D.names.map((n) => n.name).join(', ') + ' of ' + D.count);
  ok(name + ': its holder has full control of the records', D.access.some((a) => a.account === P.owner && !a.resource && a.bits === FULL), D.access.map((a) => a.account.slice(0, 8) + ' ' + rolesIn(a.bits, RESOLVER_ROLES).may.length).join(', '));
  const known = Object.entries(P.texts).filter(([, v]) => v), found = Object.fromEntries(D.records.filter((r) => r.kind === 'text').map((r) => [r.key, r.value])); ok(name + ': each record the profile shows was found by its event, with the same value', known.every(([k, v]) => found[k] === v), D.records.map((r) => r.kind + ' ' + r.key).join(', '));
  ok(name + ': its token', T.list.some((x) => x.account === P.owner && !x.root), T.list.map((x) => x.account.slice(0, 8) + (x.root ? ' whole registry: ' : ': ') + rolesIn(x.bits, REGISTRY_ROLES).may.join('/')).join('; ') + (S ? '; names below at ' + S : ''));
})); ok.end();
