/* The mindX ledger: every transaction the mindX names page sent, kept in this browser for accounting and records.
 *
 * One row per sent action under mindx.eth: a mint, a name issued by mindX, a name made sovereign, a removal, records
 * written. Each row carries the chain, the transaction id and its explorer link, what was spent in ETH, and the same
 * amount in PAI (1 PAI = 1 USDC) as read by PAI.oracle at that moment. Dry runs are not recorded: nothing happened.
 *
 * The chain is the record; this list is the index to it. It lives in localStorage under its own key, apart from every
 * other page's list, can be exported as CSV (for a spreadsheet) or JSON (complete), and is never sent anywhere.
 *
 *   import * as LEDGER from 'mindx-ledger.js' (beside the page);
 *   await LEDGER.add({ kind: 'mint', name: 'yourname.mindx.eth', chain: 'eip155:1', tx, url, amount: 0.001, asset: 'ETH' });
 */
let PAI = null;   // PAI.oracle (pai-oracle.js), handed in by the page: behind the gate modules load from blobs
/** Give the ledger PAI.oracle, so each row is valued in PAI when it is recorded. */
export function use(oracle) { PAI = oracle; }
const fmt = (v) => (PAI ? PAI.format(v) : (Math.round(v * 1e6) / 1e6) + ' PAI');

const KEY = 'mindxNamesLedger.v1', MAX = 2000;
export const KINDS = {
  mint: 'Mint', issue: 'Issued by mindX', sovereign: 'Made sovereign', remove: 'Removed by mindX', resolver: 'Resolver made',
  records: 'Records written', setup: 'mindx.eth setup',
};
/** A small amount as plain digits (0.000000427), never in exponent form. Display only: the row keeps the number. */
const plain = (v) => (typeof v === 'number' && v !== 0 && Math.abs(v) < 1e-6 ? v.toFixed(18).replace(/0+$/, '').replace(/\.$/, '') : String(v));
const COLS = ['at', 'kind', 'name', 'chain', 'tx', 'url', 'from', 'target', 'amount', 'asset', 'pai', 'paiRate', 'paiSource', 'note'];

function load() { try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
function save(l) { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, MAX))); return true; } catch (e) { return false; } }
function changed() { try { window.dispatchEvent(new CustomEvent('mindx-ledger')); } catch (e) {} }

/* Rows this page wrote into the list it once shared with another page move here once, so no record is lost and
 * the two lists hold nothing of each other's. */
(function migrate() {
  try {
    if (localStorage.getItem(KEY + '.migrated')) return;
    const SHARED = 'apNamesLedger.v1', mine = (r) => r && /(^|\.)mindx\.eth$/.test(String(r.name || ''));
    const old = JSON.parse(localStorage.getItem(SHARED) || '[]');
    if (Array.isArray(old) && old.some(mine)) {
      const l = load(); old.filter(mine).forEach((r) => { if (!l.some((x) => x.tx && x.tx === r.tx)) l.push(r); });
      l.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      if (!save(l)) return;
      localStorage.setItem(SHARED, JSON.stringify(old.filter((r) => !mine(r))));
    }
    localStorage.setItem(KEY + '.migrated', '1');
  } catch (e) {}
})();

/** Every row, newest first. */
export function all() { return load(); }

/** Record one transaction. Prices `amount` of `asset` in PAI when both are given. Returns the row. */
export async function add(row) {
  const r = Object.assign({ at: new Date().toISOString() }, row);
  if (r.amount != null && r.asset && PAI) {
    const q = await PAI.toPAI(r.amount, r.asset).catch(() => null);
    if (q && q.state === 'value') { r.pai = q.pai; r.paiRate = q.rate; r.paiSource = q.source; } else r.paiSource = 'not priced: no source answered';
  }
  const l = load(); l.unshift(r); save(l); changed(); return r;
}

/** Forget every row in this browser. The transactions themselves stay on their chains. */
export function clear() { save([]); changed(); }

/** Totals in PAI, by kind, and the rows that could not be priced. */
export function totals(rows) {
  rows = rows || load(); const by = {}; let pai = 0, unpriced = 0;
  rows.forEach((r) => { if (typeof r.pai === 'number') { pai += r.pai; by[r.kind] = (by[r.kind] || 0) + r.pai; } else if (r.amount != null) unpriced++; });
  return { pai, by, unpriced, count: rows.length };
}

function cell(v) { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
export function csv(rows) { rows = rows || load(); return [COLS.join(',')].concat(rows.map((r) => COLS.map((c) => cell(r[c])).join(','))).join('\n') + '\n'; }
export function json(rows) { return JSON.stringify({ ledger: 'mindX names', unit: 'PAI (1 PAI = 1 USDC)', exported: new Date().toISOString(), rows: rows || load() }, null, 1) + '\n'; }

/** Save the ledger as a file. */
export function download(kind) {
  const body = kind === 'json' ? json() : csv(), a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type: kind === 'json' ? 'application/json' : 'text/csv' }));
  a.download = 'mindx-ledger-' + new Date().toISOString().slice(0, 10) + '.' + (kind === 'json' ? 'json' : 'csv');
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** Draw the ledger into a table body and a totals line. Builds DOM nodes; no row text is parsed as HTML. */
export function render(tbody, totalsEl) {
  const rows = load(); tbody.textContent = '';
  const td = (t, cls) => { const e = document.createElement('td'); if (t instanceof Node) e.appendChild(t); else e.textContent = t == null ? '' : String(t); if (cls) e.className = cls; return e; };
  rows.slice(0, 200).forEach((r) => {
    const tr = document.createElement('tr');
    tr.appendChild(td(String(r.at || '').replace('T', ' ').slice(0, 16)));
    tr.appendChild(td(KINDS[r.kind] || r.kind));
    tr.appendChild(td(r.name || '', 'mono'));
    let tx = r.tx ? String(r.tx) : '';
    if (tx && r.url) { const a = document.createElement('a'); a.href = r.url; a.rel = 'noopener'; a.target = '_blank'; a.textContent = tx.length > 14 ? tx.slice(0, 6) + '…' + tx.slice(-6) : tx; a.title = r.chain + ' ' + tx; tx = a; }
    tr.appendChild(td(tx, 'mono'));
    tr.appendChild(td(r.amount != null ? plain(r.amount) + ' ' + (r.asset || '') : ''));
    tr.appendChild(td(typeof r.pai === 'number' ? fmt(r.pai) : r.amount != null ? 'not priced' : ''));
    tbody.appendChild(tr);
  });
  if (totalsEl) {
    const t = totals(rows);
    totalsEl.textContent = rows.length ? rows.length + ' transaction' + (rows.length === 1 ? '' : 's') + ' recorded in this browser. Spent: ' + fmt(t.pai || 0) + (t.unpriced ? ', plus ' + t.unpriced + ' not priced' : '') + ', valued in PAI when each was sent.' + (rows.length > 200 ? ' The table shows the newest 200; the export holds all.' : '') : 'Nothing recorded yet. Every mint, issue, removal and record sent from this page is listed here.';
  }
  return rows.length;
}
