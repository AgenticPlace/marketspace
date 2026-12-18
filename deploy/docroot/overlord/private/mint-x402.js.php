<?php http_response_code(404); __halt_compiler(); ?>
/* overlord-x402.js: pay Turbo for an upload in USDC on Base, by x402, for overlord-publish.js.
 *
 * This is ar.io's own method (docs.ar.io, "x402 Uploading To Turbo"; read 2026-12-09):
 *   1. POST the signed data item to  <upload>/v1/x402/data-item/signed.
 *   2. Turbo answers 402 with an offer: { x402Version: 1, accepts: [{ scheme: "exact", network: "base",
 *      maxAmountRequired, payTo, asset (USDC), extra: { name, version } }] }.
 *   3. The payer signs an EIP-3009 TransferWithAuthorization for that amount to payTo (typed data, EIP-712).
 *      It is a signature, not a transaction: the payer sends nothing and needs no ETH. Turbo settles it.
 *   4. POST again with the header  X-PAYMENT: base64(JSON of the signed authorization). Turbo stores the item.
 * The same offer can be read ahead of time, without sending the file:
 *   GET <payment>/v1/x402/price/<signature type>/<address>?bytes=<n>
 * The least Turbo asks is 0.01 USDC an item (read 2026-12-09).
 *
 * Nothing is signed that was not checked: the network, the token contract and the receiver must be the ones in
 * the page's settings, and the amount must fit inside what the participant approved for this publish.
 * No library: the wallet signs the typed data; this file only builds it. */

const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
export const usdc = (micro) => (Number(micro) / 1e6).toFixed(Number(micro) % 10000 ? 4 : 2);

/** The offer for `bytes`, read without sending anything. Returns the "exact" entry, or throws. */
export async function quote(cfg, bytes, address) {
  const r = await fetch(cfg.payment + '/v1/x402/price/4/' + encodeURIComponent(address) + '?bytes=' + bytes);
  if (!r.ok) throw new Error('Turbo did not give a price (' + r.status + ').');
  return pick(await r.json());
}
function pick(body) {
  const a = (body && body.accepts || []).filter((x) => x && x.scheme === 'exact')[0];
  if (!a) throw new Error('Turbo\'s offer had no payment this page knows.');
  return a;
}
/** Refuses an offer that is not the one this page was set up to pay. want = cfg.x402. */
export function check(offer, want) {
  if (offer.network !== want.network) throw new Error('The offer asked to be paid on ' + offer.network + ', not ' + want.network + '. Nothing was signed.');
  if (String(offer.asset).toLowerCase() !== want.asset.toLowerCase()) throw new Error('The offer asked for a token that is not USDC on ' + want.network + '. Nothing was signed.');
  if (String(offer.payTo).toLowerCase() !== want.payTo.toLowerCase()) throw new Error('The offer asked to be paid at an address this page does not know. Nothing was signed.');
  const amount = String(offer.amount || offer.maxAmountRequired || '');   // x402 v2 says amount, v1 maxAmountRequired
  if (!/^\d+$/.test(amount)) throw new Error('The offer had no amount.');
  return BigInt(amount);
}
/** The typed data the wallet signs for an offer. */
export function authorization(offer, want, from) {
  const now = Math.floor(Date.now() / 1000), nonce = new Uint8Array(32); crypto.getRandomValues(nonce);
  const message = { from, to: offer.payTo, value: String(offer.amount || offer.maxAmountRequired), validAfter: String(now - 600),
    validBefore: String(now + Number(offer.maxTimeoutSeconds || 300)), nonce: '0x' + Array.from(nonce, (b) => b.toString(16).padStart(2, '0')).join('') };
  return { message, typed: {
    types: { EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }],
      TransferWithAuthorization: [{ name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' },
        { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' }] },
    primaryType: 'TransferWithAuthorization',
    domain: { name: (offer.extra && offer.extra.name) || 'USD Coin', version: (offer.extra && offer.extra.version) || '2', chainId: want.chainId, verifyingContract: offer.asset },
    message } };
}
export function header(offer, message, signature) {
  return b64(JSON.stringify({ x402Version: 1, scheme: 'exact', network: offer.network, payload: { signature, authorization: message } }));
}

/** Post one signed data item and pay for it. payer = { address, signTyped(typed) -> 0x signature }.
 *  budget = { left: bigint micro-USDC }: lowered by what is paid; an offer above it is refused before signing.
 *  Returns Turbo's receipt, with .paidMicro and .settlement (the Base transaction, when Turbo reports it). */
export async function post(cfg, raw, payer, budget, note) {
  const url = cfg.upload + '/v1/x402/data-item/signed', head = { 'content-type': 'application/octet-stream' };
  const first = await fetch(url, { method: 'POST', headers: head, body: raw });
  if (first.ok) return Object.assign(await first.json(), { paidMicro: 0n });   // Turbo took it without payment
  if (first.status !== 402) throw new Error('Turbo answered ' + first.status + ': ' + (await first.text()).slice(0, 160));
  const offer = pick(await first.json()), amount = check(offer, cfg.x402);
  if (amount > budget.left) throw new Error('Turbo asks ' + usdc(amount) + ' USDC for this file, which is more than is left of what you approved (' + usdc(budget.left) + '). Nothing was signed.');
  const { message, typed } = authorization(offer, cfg.x402, payer.address);
  note && note(amount);
  const signature = await payer.signTyped(typed, cfg.x402);
  const paid = await fetch(url, { method: 'POST', headers: Object.assign({ 'X-PAYMENT': header(offer, message, signature) }, head), body: raw });
  const text = await paid.text();
  if (!paid.ok) {
    let why = text.slice(0, 200); try { const j = JSON.parse(text); why = j.error || j.message || why; } catch (e) {}
    throw new Error(paid.status === 402 ? 'Turbo did not accept the payment: ' + why : 'Turbo answered ' + paid.status + ': ' + why);
  }
  budget.left -= amount;
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error('Turbo\'s answer could not be read.'); }
  let settlement = (j.x402Payment && j.x402Payment.txHash) || '';
  try { const h = paid.headers.get('x-payment-response'); if (h && !settlement) settlement = JSON.parse(atob(h)).transaction || ''; } catch (e) {}
  return Object.assign(j, { paidMicro: amount, settlement });
}

/* ---------- buying from a desk that speaks x402 v2 (mindX: the name desk) ----------
 * The same exchange with a JSON order: POST the order, read the 402 offer, check it against the page's settings
 * (want: network, token, receiver) and against the price the page showed (maxMicro), sign, and POST again with
 *   PAYMENT-SIGNATURE: base64({ x402Version: 2, scheme, network, accepted: <the offer>, payload: { signature, authorization } }).
 * Returns the desk's answer. An answer that is not 402 on the first POST is a refusal and is thrown with its reason:
 * the desk refuses a name it cannot sell before it names a price, so a refusal costs nothing. */
const why = (text, status) => { try { const j = JSON.parse(text), d = j.detail || j; return d.reason || d.message || d.code || text.slice(0, 200); } catch (e) { return text.slice(0, 200) || 'answer ' + status; } };
export async function buy(url, order, payer, want, maxMicro, note) {
  const head = { 'content-type': 'application/json' }, body = JSON.stringify(order);
  const first = await fetch(url, { method: 'POST', headers: head, body });
  const text = await first.text();
  if (first.status !== 402) throw new Error(first.ok ? 'The desk answered without asking for payment. Nothing was signed.' : why(text, first.status));
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error('The desk\'s offer could not be read.'); }
  const offer = ((j.detail || j).accepts || []).filter((x) => x && x.scheme === 'exact' && x.network === want.network)[0];
  if (!offer) throw new Error('The desk did not offer payment in USDC on ' + want.chainName + '. Nothing was signed.');
  const amount = check(offer, want);
  if (amount > maxMicro) throw new Error('The desk asks ' + usdc(amount) + ' USDC, more than the ' + usdc(maxMicro) + ' shown. Nothing was signed.');
  const { message, typed } = authorization(offer, want, payer.address);
  note && note(amount);
  const signature = await payer.signTyped(typed, want);
  const paid = await fetch(url, { method: 'POST', body, headers: Object.assign({ 'PAYMENT-SIGNATURE': b64(JSON.stringify({ x402Version: 2, scheme: 'exact', network: offer.network, accepted: offer, payload: { signature, authorization: message } })) }, head) });
  const answer = await paid.text();
  if (!paid.ok) throw new Error((paid.status === 402 ? 'The payment was not accepted: ' : '') + why(answer, paid.status));
  try { return Object.assign(JSON.parse(answer), { paidMicro: amount }); } catch (e) { throw new Error('The desk\'s answer could not be read. Your payment may have settled: check your wallet before trying again.'); }
}

/* ---------- the paying wallet: an Ethereum wallet in this browser (EIP-6963, or window.ethereum) ---------- */
export function evmWallets(onFound) {
  const seen = {};
  const add = (info, provider) => { if (!provider || seen[info.name]) return; seen[info.name] = true; onFound({ name: info.name, provider }); };
  window.addEventListener('eip6963:announceProvider', (e) => { try { add(e.detail.info, e.detail.provider); } catch (x) {} });
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  setTimeout(() => { if (!Object.keys(seen).length && window.ethereum) add({ name: 'Browser wallet' }, window.ethereum); }, 600);
}
/** Connects, moves the wallet to the paying chain (a wallet signs typed data only for the chain it is on), and
 *  returns { address, signTyped, balance() }. want = cfg.x402. */
export async function connect(provider, want) {
  const accounts = await provider.request({ method: 'eth_requestAccounts' }), address = accounts && accounts[0];
  if (!address) throw new Error('The wallet shared no account.');
  await onChain(provider, want);
  // the wallet may have been moved since it connected: the account and the chain are asked for again before each signature
  const signTyped = async (typed, w) => {
    const now = (await provider.request({ method: 'eth_accounts' }).catch(() => []))[0] || '';
    if (now.toLowerCase() !== address.toLowerCase()) throw new Error('The wallet is now on another account. Connect it again. Nothing was signed.');
    await onChain(provider, w || want);
    return provider.request({ method: 'eth_signTypedData_v4', params: [address, JSON.stringify(typed)] });
  };
  return { address, signTyped, balance: () => balanceOf(want, address) };
}
const same = (a, b) => { try { return BigInt(a) === BigInt(b); } catch (e) { return false; } };
/** The wallet on the chain an action needs: nothing happens if it is there, the wallet asks to switch if not, and the
 *  chain is read again afterwards, because some wallets answer before they have moved. */
export async function onChain(provider, want) {
  const hex = '0x' + want.chainId.toString(16), at = () => provider.request({ method: 'eth_chainId' });
  if (same(await at().catch(() => ''), hex)) return;
  const go = () => provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
  try { await go(); }
  catch (e) {
    const code = e && (e.code === 4902 || (e.data && e.data.originalError && e.data.originalError.code === 4902));
    if (!code) throw new Error('The wallet did not switch to ' + want.chainName + '. Nothing was signed.');
    await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: want.chainName, rpcUrls: [want.rpc], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, blockExplorerUrls: [want.explorer] }] });
    if (!same(await at(), hex)) await go();
  }
  if (!same(await at(), hex)) throw new Error('The wallet is not on ' + want.chainName + ' yet. Switch it there and press again. Nothing was signed.');
}
/** USDC held, in millionths, read from a public endpoint (no wallet needed). */
export async function balanceOf(want, address) {
  const r = await fetch(want.rpc, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: want.asset, data: '0x70a08231' + address.slice(2).toLowerCase().padStart(64, '0') }, 'latest'] }) });
  const j = await r.json(); if (!j.result) throw new Error('The balance could not be read.');
  return BigInt(j.result);
}
