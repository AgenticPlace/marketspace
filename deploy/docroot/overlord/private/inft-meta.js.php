<?php http_response_code(404); __halt_compiler(); ?>
/* overlord/inft-meta.js: the deployer's records module. After the suite is on a chain, the holder of an iNFT (for the
 * canonical tokens, bankon.eth) builds the token's record, checks it, and sets it with setTokenURI, one signature per
 * token and chain. This is not a step of the signing list: the canonical tokens are minted without a record, and their
 * records are set later (operator's decision of 2026-12-11; contracts/inft4/AFTER_SIGNATURE.md §3a).
 *
 * The record is ERC-721 (name, description, image). HIP-412 (format HIP412@2.0.0: also type, and optionally creator and
 * the image's SHA-256) is an option, off unless ticked. Explained in contracts/inft4/src/iNFT_7857.md, "Token metadata".
 * setTokenURI changes only the presentation: contentRoot, storageURI and metadataRoot never move.
 *
 * Nothing is sent until the second press (arm, then sign), after a dry run from the connected address. The page never
 * fetches ipfs:// or ar:// through a gateway; an https:// record can be compared with the one built here.
 * Loaded by inft.js (in the gated entrance from a blob, so its one import is made a full address by build.py). */
import { encodeFunctionData, decodeFunctionResult, parseAbi, keccak256, stringToHex, getAddress } from 'https://agenticplace.pythai.net/overlord/viem-2.58.8-91294a6c.js';

const ABI = parseAbi([
  'function setTokenURI(uint256 tokenId, string tokenURI_)',
  'function tokenURI(uint256 tokenId) view returns (string)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function getApproved(uint256 tokenId) view returns (address)',
  'function isApprovedForAll(address owner, address operator) view returns (bool)',
  'function totalMinted() view returns (uint256)',
  'function paused() view returns (bool)',
]);
const MAX_URI = 2048, HEX64 = /^[0-9a-f]{64}$/;
const MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'image/avif'];

export function mountRecords(x) {
  const { S, $, el, link, short, same, why } = x;
  const R = { armed: '', tok: null, busy: false };
  const say = (t, bad) => { const p = $('md-msg'); p.textContent = t; p.className = bad ? 'bad' : 'muted'; };
  const bytes = (s) => new TextEncoder().encode(s).length;
  const b64 = (s) => { let b = ''; new TextEncoder().encode(s).forEach((c) => { b += String.fromCharCode(c); }); return btoa(b); };
  const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const uriOk = (u) => /^(ipfs|ar):\/\/[A-Za-z0-9_-]{20,}(\/[^\s]*)?$/.test(u) || /^https:\/\/[^\s/]+\.[^\s]+$/.test(u);
  const gatewayed = (u) => /^https:\/\/[^/]+\/(ipfs|ipns)\//.test(u) || /^https:\/\/(arweave\.net|[^/]*\.arweave\.net|ar-io\.net)\//.test(u);
  const inft = () => S.chain && S.chain.addresses && S.chain.addresses.iNFT_7857;
  const rd = async (fn, args) => decodeFunctionResult({ abi: ABI, functionName: fn, data: (await S.pub.call({ to: inft(), data: encodeFunctionData({ abi: ABI, functionName: fn, args }) })).data });

  // the canonical tokens are the first three mints on a fresh contract: their names come from the list's mint steps
  function canon() { return (S.chain ? S.chain.steps : []).filter((s) => /^mint-/.test(s.id)).map((s, i) => ({ id: i + 1, label: s.id.slice(5) })); }

  function record() {
    const name = $('md-name').value.trim(), desc = $('md-desc').value.trim(), image = $('md-image').value.trim();
    const hip = $('md-hip').checked, creator = $('md-creator').value.trim(), sum = $('md-sum').value.trim().toLowerCase();
    const at = $('md-at').value.trim(), errs = [], notes = [];
    $('md-hip-f').hidden = !hip;
    if (!name) errs.push('name: required (ERC-721 and HIP-412)');
    if (image && !uriOk(image)) errs.push('image: an ipfs://, ar:// or https:// address, with no spaces');
    if (image && gatewayed(image)) notes.push('image: a gateway link is not a primary source (HIP-412); prefer ipfs:// or ar://');
    if (hip && !image) errs.push('image: required by HIP-412');
    if (hip && sum && !HEX64.test(sum)) errs.push('checksum: 64 hex characters (SHA-256 of the image)');
    if (hip && image && !sum && /^https:/.test(image)) notes.push('checksum: recommended by HIP-412 for an image on an ordinary server');
    if (at && !uriOk(at)) errs.push('record address: an ipfs://, ar:// or https:// address');
    if (at && gatewayed(at)) notes.push('record address: a gateway link; prefer ipfs:// or ar://');
    const rec = { name };
    if (hip && creator) rec.creator = creator;
    if (desc) rec.description = desc;
    if (image) rec.image = image;
    if (hip && image) { if (sum) rec.checksum = sum; rec.type = $('md-mime').value; rec.format = 'HIP412@2.0.0'; }
    const json = JSON.stringify(rec, null, 2) + '\n';
    const uri = at || 'data:application/json;base64,' + b64(JSON.stringify(rec));
    if (bytes(uri) > MAX_URI) errs.push('the token URI is ' + bytes(uri) + ' bytes; the contract takes ' + MAX_URI + '. Upload the record and give its address');
    if (!at) notes.push('no record address: the record is written on chain as a data address (' + bytes(uri) + ' bytes; more gas, nothing to host)');
    return { rec, json, uri, at, hip, errs, notes };
  }

  async function draw() {
    const r = record();
    $('md-json').textContent = r.json;
    $('md-uri').textContent = r.at ? r.at : 'data:application/json;base64,… (' + bytes(r.uri) + ' bytes)';
    $('md-sha').textContent = await sha256(r.json);
    $('md-kec').textContent = keccak256(stringToHex(r.json));
    const ul = $('md-check'); ul.textContent = '';
    const line = (t, cls) => ul.append(el('li', t, cls));
    line('Shape: ' + (r.hip ? 'HIP-412 (HIP412@2.0.0), which is also valid ERC-721 metadata' : 'ERC-721 (name, description, image)'), 'muted');
    if (r.hip) line('HIP-412 required fields: name ' + (r.rec.name ? 'yes' : 'no') + ', image ' + (r.rec.image ? 'yes' : 'no') + ', type ' + (r.rec.type ? r.rec.type : 'no'), r.rec.name && r.rec.image && r.rec.type ? 'ok' : 'bad');
    r.errs.forEach((t) => line(t, 'bad')); r.notes.forEach((t) => line(t, 'muted'));
    if (!r.errs.length) line('Ready. The file below is exactly what the record address must serve: save it, upload it, then give its address.', 'ok');
    R.armed = ''; button();
    return r;
  }

  async function readToken() {
    const t = $('md-facts'); t.textContent = ''; R.tok = null;
    const row = (k, v, note) => { const tr = el('tr'); tr.append(el('td', k)); const td = el('td'); if (v instanceof Node) td.append(v); else td.textContent = v; if (note) td.append(el('span', ' ' + note, 'muted')); tr.append(td); t.append(tr); };
    if (S.list === 'token' || !inft()) return button();
    const id = BigInt($('md-id').value || '0');
    const code = await S.pub.getCode({ address: inft() }).catch(() => null);
    if (!code || code === '0x') { row('iNFT_7857', link(inft(), S.chain.explorer + '/address/' + inft()), 'is not deployed on ' + S.chain.name + ' yet: records come after the list'); return button(); }
    try {
      const [owner, uri, minted, paused] = await Promise.all([rd('ownerOf', [id]), rd('tokenURI', [id]), rd('totalMinted', []), rd('paused', [])]);
      let approved = false;
      if (S.account && !same(S.account, owner)) approved = same(await rd('getApproved', [id]), S.account) || await rd('isApprovedForAll', [owner, S.account]);
      R.tok = { id, owner: getAddress(owner), uri, paused, may: !!S.account && (same(S.account, owner) || approved) };
      row('Token', '#' + id + ' of ' + minted + ' minted', '');
      row('Holder', link(owner, S.chain.explorer + '/address/' + owner), same(owner, S.M.deployer) ? 'bankon.eth' : '');
      row('Record now', uri ? el('code', uri.length > 120 ? uri.slice(0, 117) + '…' : uri) : 'none (empty tokenURI)');
      row('Connected', S.account || 'no wallet', S.account ? (R.tok.may ? 'may set this record' : 'is not the holder or approved: the contract would refuse') : '');
      if (paused) row('Paused', 'yes', 'setTokenURI refuses while the iNFT is paused');
    } catch (e) { row('Token', '#' + id, 'could not be read: ' + why(e)); }
    button();
  }

  function button() {
    const b = $('md-go'), r = record();
    let block = '';
    if (S.list === 'token') block = 'Records are for the iNFT suite';
    else if (!R.tok) block = 'Read a deployed token first';
    else if (r.errs.length) block = 'Fix the record first';
    else if (!S.account) block = 'Connect a wallet';
    else if (S.walletChain !== S.chain.chainId) block = 'Switch your wallet to ' + S.chain.name;
    else if (!R.tok.may) block = 'Only the holder or an approved address can set this record';
    else if (R.tok.paused) block = 'The iNFT is paused';
    else if (R.tok.uri === r.uri) block = 'This record is already set';
    b.disabled = !!block;
    b.textContent = block || (R.armed === key(r) ? 'Sign setTokenURI for token #' + R.tok.id + ' on ' + S.chain.name + ' now' : 'Set the record of token #' + R.tok.id);
  }
  const key = (r) => S.chain.chainId + ':' + (R.tok ? R.tok.id : '') + ':' + r.uri;

  async function go() {
    const r = record();
    if (r.errs.length || !R.tok || !R.tok.may) throw new Error('The record or the token is not ready. Nothing was sent.');
    if (S.walletChain !== S.chain.chainId) throw new Error('Switch your wallet to ' + S.chain.name + '. Nothing was sent.');
    if (R.armed !== key(r)) { R.armed = key(r); say('Armed: setTokenURI(' + R.tok.id + ', ' + (r.at || 'a data address') + ') on ' + S.chain.name + '. It can be changed again later. Press again to sign; any edit stands down.'); return button(); }
    R.armed = '';
    const data = encodeFunctionData({ abi: ABI, functionName: 'setTokenURI', args: [R.tok.id, r.uri] }), call = { account: S.account, to: inft(), data };
    say('Dry run…');
    try { await S.pub.call(call); } catch (e) { throw new Error('The dry run failed, so nothing was sent: ' + why(e)); }
    let gas = null; try { gas = await S.pub.estimateGas(call); } catch (e) { /* the wallet estimates */ }
    say('Confirm in your wallet' + (gas ? ' (about ' + gas.toLocaleString('en-US') + ' gas)' : '') + '.');
    const tx = { from: S.account, to: inft(), data }; if (gas) tx.gas = '0x' + (gas * 12n / 10n).toString(16);
    const hash = await window.ethereum.request({ method: 'eth_sendTransaction', params: [tx] });
    say('Sent ' + short(hash) + '. Waiting for the chain…');
    const rc = await S.pub.waitForTransactionReceipt({ hash, timeout: 300000, pollingInterval: 3000 });
    if (rc.status !== 'success') throw new Error('The transaction ' + hash + ' was reverted by the chain.');
    const now = await rd('tokenURI', [R.tok.id]);
    say('Token #' + R.tok.id + ' on ' + S.chain.name + ': record set by ' + hash + ' (block ' + rc.blockNumber + ')' + (now === r.uri ? '; read back and it matches.' : '; but it reads back differently: check it.'), now !== r.uri);
    await readToken();
  }

  async function compare() {
    const r = record();
    if (!/^https:\/\//.test(r.at)) return say('Only an https:// record address can be compared here; ipfs:// and ar:// are not fetched through a gateway.', true);
    try {
      const got = await (await fetch(r.at, { cache: 'no-store' })).text();
      const [a, b] = await Promise.all([sha256(got), sha256(r.json)]);
      say(a === b ? 'The address serves exactly this record (SHA-256 ' + a.slice(0, 16) + '…).' : 'The address serves something else (SHA-256 ' + a.slice(0, 16) + '…, expected ' + b.slice(0, 16) + '…).', a !== b);
    } catch (e) { say('The address could not be fetched from this page (often a CORS refusal): ' + why(e), true); }
  }

  function save() {
    const r = record(), a = document.createElement('a'), name = (r.rec.name || 'record').replace(/[^A-Za-z0-9._-]+/g, '-');
    a.href = URL.createObjectURL(new Blob([r.json], { type: 'application/json' })); a.download = name + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function fillCanon() {
    const sel = $('md-pick'); sel.textContent = '';
    const o0 = el('option', 'another token id'); o0.value = ''; sel.append(o0);
    canon().forEach((c) => { const o = el('option', '#' + c.id + ' ' + c.label + ' (canonical)'); o.value = String(c.id); o.dataset.label = c.label; sel.append(o); });
  }

  const wrap = (f) => async () => { if (R.busy) return; R.busy = true; try { await f(); } catch (e) { R.armed = ''; say(e && e.code === 4001 ? 'You declined in the wallet. Nothing was sent.' : why(e), true); } R.busy = false; button(); };
  ['md-name', 'md-desc', 'md-image', 'md-hip', 'md-mime', 'md-creator', 'md-sum', 'md-at'].forEach((id) => $(id).addEventListener('input', () => { draw(); }));
  $('md-mime').textContent = ''; MIME.forEach((m) => $('md-mime').append(el('option', m)));
  $('md-pick').addEventListener('change', wrap(async () => { const o = $('md-pick').selectedOptions[0]; if (o && o.value) { $('md-id').value = o.value; if (!$('md-name').value) $('md-name').value = o.dataset.label; } await draw(); await readToken(); }));
  $('md-read').addEventListener('click', wrap(readToken));
  $('md-go').addEventListener('click', wrap(go));
  $('md-save').addEventListener('click', save);
  $('md-cmp').addEventListener('click', wrap(compare));

  // inft.js calls this when the list, the chain or the wallet changes
  return {
    refresh: async () => { $('md').hidden = S.list === 'token'; if (S.list === 'token') return; fillCanon(); await draw(); await readToken().catch(() => {}); },
  };
}
