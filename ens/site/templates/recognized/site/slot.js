/* slot.js: which slot of the permaweb this page is, and whose it is.
   Copyright (C) 2026 Professor Codephreak · SPDX-License-Identifier: GPL-3.0-or-later
   A slot is a name under overlord: <label>_overlord, opened by any ar.io gateway as <label>_overlord.<gateway>
   (ar.io, permagate.io, …). The page reads its own address to learn its slot and its gateway, then reads the public
   list of records to learn which wallet the slot belongs to. The wallet that SIGNS IN and is that wallet is the
   overlord of this slot: sovereign over it, and nothing else. (OVERLORD in capitals is bankon.eth alone.) */
const LABEL = /^[a-z0-9-]{1,51}$/;
export function slotOf(host, cfg = {}) {
  const parent = (cfg.parent || 'overlord').toLowerCase(), h = String(host || '').toLowerCase().split(':')[0];
  const m = h.match(/^([a-z0-9-]+)_([a-z0-9-]+)\.(.+)$/);
  if (m && m[2] === parent && LABEL.test(m[1])) return { label: m[1], parent, gateway: m[3], name: m[1] + '_' + parent, from: 'address' };
  const label = String(cfg.label || '').toLowerCase();
  if (LABEL.test(label)) return { label, parent, gateway: cfg.gateway || 'ar.io', name: label + '_' + parent, from: 'settings' };
  return null;                                                   // not under overlord: a domain of the client's own
}
/* found (with or without a recorded owner) · missing · unreachable */
export async function slotRecord(slot, cfg = {}) {
  if (!slot) return { state: 'none' };
  const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
  try {
    const r = await fetch(cfg.records || 'https://overlord.pythai.net/arns-records.json', { signal: c.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(), rec = (j.records || {})[slot.label];
    if (!rec) return { state: 'missing', readAt: j.readAt || '' };
    return { state: 'found', owner: rec.owner ? String(rec.owner) : '', target: rec.transactionId || '', readAt: j.readAt || '' };
  } catch (e) { return { state: 'unreachable' }; } finally { clearTimeout(t); }
}
export const sameAddress = (a, b) => !!a && !!b && (/^0x/i.test(a) ? a.toLowerCase() === String(b).toLowerCase() : a === b);
/* where the minter is: on the same gateway the visitor is already using, or at slot.minterUrl when the settings name one */
export function doors(slot, cfg = {}) {
  const gw = (slot && slot.gateway) || cfg.gateway || 'ar.io', set = /^https:\/\/[^\s?#]+$/.test(cfg.minterUrl || '') ? cfg.minterUrl : '';
  const minter = set || 'https://' + (cfg.minter || 'overlord_overlord') + '.' + gw + '/';
  return { mint: minter, edit: slot ? minter + '?edit=' + encodeURIComponent(slot.label) : minter, open: slot ? 'https://' + slot.name + '.' + gw + '/' : '' };
}
