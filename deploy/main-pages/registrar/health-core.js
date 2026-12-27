/* SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 BANKON. All rights preserved. */
/* health-core.js: is a name in order? Pure checks over facts that were read elsewhere: nothing here asks a network.
 *
 * Each check answers { id, group, state, what, why, fix }:
 *   state   good | attention | problem | unread. A fact that is null was not read, and is never reported as a fault
 *   fix     { at, set, words } where the holder can put it right: the field to open, and what to put in it; or null */
import { wrong, addrOut, pageOut, COINS, same } from './profile-core.js?v=52994c5b14';

const DAY = 864e5, day = (s) => new Date(s * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
export const GROUPS = [['owner', 'Ownership'], ['pay', 'Payments'], ['control', 'Control'], ['show', 'Display'], ['content', 'Content'], ['agent', 'Agent']];
const ORDER = { problem: 0, attention: 1, unread: 2, good: 3 };

/** F: { P, now, kind, parent, parentExpiry, may, code, there, shown, access, whole, resolverOk, shares, picture, gateway, seat, inft }. null = not read; undefined = does not apply */
export function diagnose(F) {
  const P = F.P, out = [], now = F.now || Date.now(), add = (id, group, state, what, why = '', fix = null) => out.push({ id, group, state, what, why, fix }), unread = (id, group, what) => add(id, group, 'unread', what, 'It could not be read just now. That says nothing about the name.');
  const eth = addrOut('eth', P.addrs.eth), left = (s) => (s * 1000 - now) / DAY, until = (id, s, who) => (s === null ? unread(id, 'owner', 'When ' + who + ' ends') : !s ? null : left(s) <= 0 ? add(id, 'owner', 'problem', who + ' has ended', 'It ended on ' + day(s) + '. Renew it before somebody else can take it.') : left(s) < 90 ? add(id, 'owner', 'attention', who + ' ends on ' + day(s), 'That is ' + Math.ceil(left(s)) + ' days from now.') : add(id, 'owner', 'good', who + ' is registered until ' + day(s)));

  // ---- ownership ----
  if (!P.owner) add('held', 'owner', 'problem', 'Nobody holds ' + P.name); else add('held', 'owner', 'good', 'Held by ' + short(P.owner));
  until('expiry', P.expiry === undefined ? null : P.expiry, P.name); if (F.parent && F.parent !== P.name) until('parent', F.parentExpiry, F.parent);
  if (F.kind === null) unread('kind', 'owner', 'Whether somebody can remove it'); else if (F.kind === 'sovereign') add('kind', 'owner', 'good', 'Sovereign: nobody can remove it'); else if (F.kind === 'ordinary') add('kind', 'owner', 'attention', 'Ordinary: the holder of ' + F.parent + ' can remove it', 'They cannot redirect it or touch what it receives. Paying for the name once makes it sovereign for good.', { at: 'sovereign', words: 'Make it sovereign' });

  // ---- payments ----
  if (!P.answers && P.resolver && !/^0x0+$/.test(P.resolver)) unread('pays', 'pay', 'Where it pays');
  else if (!eth) add('pays', 'pay', 'problem', 'It cannot be paid by name', 'It has no Ethereum address.', { at: 'pf-a-eth', set: P.owner, words: 'Pay my wallet' });
  else if (P.owner && !same(eth, P.owner)) add('pays', 'pay', 'attention', 'It pays ' + short(eth) + ', which does not hold it', 'That is fine when it is on purpose, such as a separate account. After a sale it is usually the earlier holder.', { at: 'pf-a-eth', set: P.owner, words: 'Pay my wallet' });
  else add('pays', 'pay', 'good', 'It pays its holder');
  const chains = Object.keys(COINS).filter((k) => COINS[k].evm && k !== 'eth' && P.addrs[k] !== '0x'), stray = chains.filter((k) => eth && !same(addrOut(k, P.addrs[k]), eth));
  if (P.answers && stray.length) add('chains', 'pay', 'attention', 'On ' + stray.map((k) => COINS[k].label).join(', ') + ' it pays another address', 'Check that ' + (stray.length > 1 ? 'they are' : 'it is') + ' yours: ' + stray.map((k) => short(addrOut(k, P.addrs[k]))).join(', ') + '.', { at: 'pf-a-' + stray[0], set: eth, words: 'Use the same address' });
  else if (P.answers && chains.includes('evm')) add('chains', 'pay', 'good', 'One address for every EVM chain'); else if (P.answers && eth) add('chains', 'pay', 'attention', 'Apps on other EVM chains may not find an address', 'One record, “Every other EVM chain”, answers for all of them.', { at: 'pf-a-evm', set: eth, words: 'Use the same address' });
  if (F.code === null) unread('contract', 'pay', 'Whether it pays a wallet or a contract'); else if (F.code === 'contract' && chains.length) { if (F.there === null) unread('contract', 'pay', 'Whether that contract exists on Base'); else if (F.there === false) add('contract', 'pay', 'problem', 'It pays a contract that does not exist on Base', 'Money sent to it there could be lost.', { at: 'pf-a-evm', set: '', words: 'Empty that address' }); else add('contract', 'pay', 'good', 'It pays a contract, which exists on Base too'); }

  // ---- control ----
  if (F.may === null) unread('may', 'control', 'Whether its holder can change its records'); else if (!F.may) add('may', 'control', 'problem', 'Its holder cannot change its records', !P.resolver || /^0x0+$/.test(P.resolver) ? 'It has no resolver yet, so it says nothing.' : 'Another account controls them, usually the wallet that had it before.', P.version === 2 ? { at: 'pf-take', words: 'Take over the records' } : null); else add('may', 'control', 'good', 'Its holder can change every record');
  if (F.access === null) unread('access', 'control', 'Who else can change its records');
  else if (F.access) { const others = [...new Set(F.access.filter((h) => !same(h.account, P.owner)).map((h) => h.account))], full = [...new Set(F.access.filter((h) => !same(h.account, P.owner) && !h.resource && h.bits >> 124n & 1n).map((h) => h.account))];
    if (full.length) add('access', 'control', 'problem', (full.length === 1 ? short(full[0]) + ' has' : full.length + ' other accounts have') + ' complete control over its records', 'That account can change where it pays. If you do not know it, take its access back.', { at: 'pf-access', words: 'See who has access' });
    else if (others.length) add('access', 'control', 'attention', 'Shared with ' + (others.length === 1 ? short(others[0]) : others.length + ' accounts'), 'Each can change only what it was given.', { at: 'pf-access', words: 'See who has access' }); else if (F.whole === false) unread('access', 'control', 'Whether anybody else has access'); else add('access', 'control', 'good', 'Nobody else can change its records'); }
  if (F.resolverOk === null) unread('code', 'control', 'Which code keeps its records'); else if (F.resolverOk === false) add('code', 'control', 'attention', 'Its records are kept by a contract this site does not know', 'It may be fine. Only ENS’s own resolver was checked here.'); else if (F.resolverOk) add('code', 'control', 'good', 'Its records are kept by ENS’s own resolver');
  if (F.shares && F.shares.length) add('shares', 'control', 'attention', 'Its resolver also serves ' + F.shares.slice(0, 3).join(', ') + (F.shares.length > 3 ? ' and ' + (F.shares.length - 3) + ' more' : ''), 'Access you share here covers those names too.');

  // ---- display ----
  if (P.owner) { if (F.shown === null) unread('shown', 'show', 'The name its holder shows as'); else if (F.shown === P.name) add('shown', 'show', 'good', 'Its holder shows as ' + P.name + ' in apps'); else add('shown', 'show', 'attention', F.shown ? 'Its holder shows as ' + F.shown : 'Its holder shows as a bare address in apps', F.shown ? 'A wallet shows one name. This is a choice, not a fault.' : '', same(eth, P.owner) ? { at: 'pf-show', words: 'Show my wallet as this name' } : { at: 'pf-a-eth', set: P.owner, words: 'First, pay my wallet' }); }

  // ---- content ----
  if (P.answers) {
    const bad = Object.entries(P.texts).filter(([k, v]) => v && wrong(k, v)); for (const [k, v] of bad) add('text:' + k, 'content', 'attention', 'The record “' + k + '” is not in the right form', wrong(k, v), { at: 'text:' + k, words: 'Correct it' }); if (!bad.length && Object.values(P.texts).some(Boolean)) add('texts', 'content', 'good', 'Every record it has is in the right form');
    if (!P.texts.avatar) add('picture', 'content', 'attention', 'No picture yet', '', { at: 'text:avatar', words: 'Add one' }); else if (F.picture === null) unread('picture', 'content', 'Whether its picture loads'); else add('picture', 'content', F.picture ? 'good' : 'attention', F.picture ? 'Its picture loads' : 'Its picture does not load here', F.picture ? '' : 'The link may be broken, or its host may be down.', F.picture ? null : { at: 'text:avatar', words: 'Change it' });
    if (!P.texts.description) add('about', 'content', 'attention', 'It does not say what it is', '', { at: 'text:description', words: 'Write a sentence' });
    if (P.page !== '0x') { const p = pageOut(P.page); if (/^0x/.test(p)) add('page', 'content', 'problem', 'Its page address cannot be read', '', { at: 'pf-page', words: 'Correct it' }); else if (F.gateway === null) unread('page', 'content', 'Whether its page opens'); else add('page', 'content', F.gateway ? 'good' : 'attention', F.gateway ? 'Its page opens at ' + P.name + '.limo' : 'Its page did not open at ' + P.name + '.limo', F.gateway ? '' : 'The page may still be spreading, or that gateway may be down.', F.gateway ? null : { at: 'pf-page', words: 'Check the address' }); }
  }

  // ---- agent ----
  if (F.inft !== undefined) { if (F.inft === null) unread('inft', 'agent', 'Its iNFT'); else if (F.inft.bad) add('inft', 'agent', 'problem', 'The iNFT it names is not there', F.inft.bad, { at: 'text:agenticplace.inft', words: 'Correct it' }); else if (!same(F.inft.owner, P.owner)) add('inft', 'agent', 'attention', 'Its iNFT is held by ' + short(F.inft.owner) + ', not by the holder of the name', 'Whoever holds the token controls that agent.'); else add('inft', 'agent', 'good', 'Its iNFT and the name are in the same hands'); }
  if (F.seat !== undefined) { if (F.seat === null) unread('seat', 'agent', 'Its entry in the public list of agents'); else if (F.seat.bad) add('seat', 'agent', 'problem', 'The agent it names is not in the public list', F.seat.bad, { at: 'text:agenticplace.erc8004', words: 'Correct it' }); else if (F.seat.back === null) unread('seat', 'agent', 'Whether its entry in the public list names it back'); else add('seat', 'agent', F.seat.back ? 'good' : 'attention', F.seat.back ? 'The name and its entry in the public list confirm each other' : 'Its entry in the public list does not name it back', F.seat.back ? '' : 'Until it does, others cannot be sure they belong together.', F.seat.back ? null : { at: '#agent', words: 'Open the agent' }); }
  return out;
}
/** the whole report in one line: { state, good, attention, problem, unread } */
export function sum(list) { const n = { good: 0, attention: 0, problem: 0, unread: 0 }; for (const c of list) n[c.state]++; return { ...n, state: n.problem ? 'problem' : n.attention ? 'attention' : n.good ? 'good' : 'unread' }; }
export const ranked = (list) => [...list].sort((a, b) => ORDER[a.state] - ORDER[b.state]);
/** the report as a file anyone can keep */
export const report = (P, list, when = new Date()) => ({ what: 'The state of an ENS name, as read by agenticplace.pythai.net. Not signed: read it again to be sure.', name: P.name, read: when.toISOString().slice(0, 19) + 'Z', holder: P.owner || null, summary: sum(list), checks: list.map(({ id, group, state, what, why }) => ({ id, group, state, what, ...(why ? { why } : {}) })) });
