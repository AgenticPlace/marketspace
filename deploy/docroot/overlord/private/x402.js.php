<?php http_response_code(404); __halt_compiler(); ?>
/* x402.js: the gated x402 page. Pays the live testnet demo from the visitor's wallet, and writes x402.json for another
 * domain. The 402's terms are checked against the constants here before the wallet is asked; testnet only. */
const URL_ = 'https://agenticplace.pythai.net/api/x402-demo.php', NET = 'eip155:84532', CHAIN = 84532, RPC = 'https://sepolia.base.org';
const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e', PAYTO = '0x80040C8C06B886654bCc48fFf648514b7A2dC9F0', MAX = 10000n; // $0.01
const $ = (id) => document.getElementById(id), same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const b64 = (o) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))), un64 = (s) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))));
const say = (id, t, bad) => { $(id).textContent = t || ''; $(id).className = bad ? 'bad' : 'muted'; };
const why = (e) => (e && e.code === 4001 ? 'You declined in the wallet. Nothing was paid.' : String((e && e.message) || e).slice(0, 240));
const usd = (n) => (Number(n) / 1e6).toString() + ' USDC';
const wallet = (method, params) => { if (!window.ethereum) throw new Error('No Ethereum wallet was found in this browser.'); return window.ethereum.request({ method, params: params || [] }); };
const S = { pr: null, offer: null, me: null, bal: null, busy: false };

function facts() {
  const rows = [['Price', S.offer ? usd(S.offer.amount) : '…'], ['Network', 'Base Sepolia (testnet)'], ['Paid to', PAYTO + ' (agent-8004)']];
  if (S.me) rows.push(['Your wallet', S.me], ['Your testnet USDC', S.bal === null ? 'could not be read' : usd(S.bal)]);
  $('x4-facts').textContent = '';
  for (const r of rows) { const tr = document.createElement('tr'); for (const c of r) { const td = document.createElement('td'); td.textContent = c; tr.append(td); } $('x4-facts').append(tr); }
  $('x4-pay').disabled = S.busy || !S.offer || !S.me || S.bal === null || S.bal < BigInt(S.offer.amount);
  $('x4-pay').textContent = S.offer ? 'Pay ' + usd(S.offer.amount) : 'Pay';
}
async function price() {
  const r = await fetch(URL_, { cache: 'no-store' });
  if (r.status !== 402) throw new Error('The demo answered ' + r.status + ', not 402.');
  const pr = un64(r.headers.get('payment-required') || ''), o = (pr.accepts || []).find((a) => a.network === NET);
  if (!o || o.scheme !== 'exact' || !same(o.asset, USDC) || !same(o.payTo, PAYTO) || !/^[1-9][0-9]*$/.test(o.amount) || BigInt(o.amount) > MAX) throw new Error('The demo asks for something other than the planned price. Stop here.');
  S.pr = pr; S.offer = o; $('x4-state').textContent = 'live'; $('x4-state').className = 'tag ok';
}
async function balance() {
  S.bal = null;
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: USDC, data: '0x70a08231' + S.me.slice(2).toLowerCase().padStart(64, '0') }, 'latest'] }) }).then((x) => x.json()).catch(() => ({}));
  if (/^0x[0-9a-f]+$/i.test(r.result || '')) S.bal = BigInt(r.result);
}
async function onChain() {
  const id = '0x' + CHAIN.toString(16);
  try { await wallet('wallet_switchEthereumChain', [{ chainId: id }]); } catch (e) {
    if (e.code !== 4902 && !(e.data && e.data.originalError && e.data.originalError.code === 4902)) throw e;
    await wallet('wallet_addEthereumChain', [{ chainId: id, chainName: 'Base Sepolia', rpcUrls: [RPC], nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, blockExplorerUrls: ['https://sepolia.basescan.org'] }]);
  }
}
async function connect() {
  try { S.me = (await wallet('eth_requestAccounts'))[0]; await balance(); facts(); say('x4-msg', S.bal === null ? 'Your balance could not be read. Try again.' : S.bal < BigInt(S.offer ? S.offer.amount : 1) ? 'This wallet has too little testnet USDC. Get some from the faucet, then connect again.' : ''); } catch (e) { say('x4-msg', why(e), true); }
}
async function pay() {
  if (S.busy) return; S.busy = true; $('x4-out').hidden = true; facts(); let sent = false;
  try {
    await price(); await onChain();
    const o = S.offer, t = Math.floor(Date.now() / 1000), n = crypto.getRandomValues(new Uint8Array(32));
    const authorization = { from: S.me, to: PAYTO, value: o.amount, validAfter: String(t - 30), validBefore: String(t + 120), nonce: '0x' + [...n].map((x) => x.toString(16).padStart(2, '0')).join('') };
    const f = (s) => s.split(',').map((x) => { const [type, name] = x.split(' '); return { name, type }; });
    say('x4-msg', 'Sign the payment in your wallet.');
    const signature = await wallet('eth_signTypedData_v4', [S.me, JSON.stringify({ types: { EIP712Domain: f('string name,string version,uint256 chainId,address verifyingContract'), TransferWithAuthorization: f('address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce') }, domain: { name: 'USDC', version: '2', chainId: CHAIN, verifyingContract: USDC }, primaryType: 'TransferWithAuthorization', message: authorization })]);
    say('x4-msg', 'Paying…'); sent = true;
    const r = await fetch(URL_, { cache: 'no-store', headers: { 'PAYMENT-SIGNATURE': b64({ x402Version: 2, resource: S.pr.resource, accepted: o, payload: { signature, authorization } }) } });
    const body = await r.text(), h = r.headers.get('payment-response'), rc = h ? un64(h) : null;
    $('x4-out').textContent = 'HTTP ' + r.status + '\n' + body + (rc ? '\n\nReceipt\n' + JSON.stringify(rc, null, 2) : ''); $('x4-out').hidden = false;
    if (r.ok && rc && rc.success) { say('x4-msg', 'Paid. Transaction: '); const a = document.createElement('a'); a.href = 'https://sepolia.basescan.org/tx/' + encodeURIComponent(rc.transaction); a.target = '_blank'; a.rel = 'noopener'; a.textContent = rc.transaction; $('x4-msg').append(a); }
    else say('x4-msg', 'Not delivered: ' + ((rc && rc.errorReason) || 'HTTP ' + r.status), true);
    await balance();
  } catch (e) { say('x4-msg', why(e) + (sent ? ' The payment may have gone through: check your balance before paying again.' : ''), true); }
  S.busy = false; facts();
}

const P = {
  mindx: { site: 'https://mindx.pythai.net', name: 'mindX', route: 'POST /boardroom/convene', settle: 'before', steps: ['Unzip the kit on the server. Copy python/agenticplace_x402 next to the app.', 'Put x402.json beside it and follow examples/mindx/app.py. Call check_app(app, pay) after the last route.', 'Let the paid paths through the login check, or buyers see 401 instead of a price.', 'Restart mindX, then run: npx x402 probe'] },
  bankon: { site: 'https://bankon.pythai.net', name: 'BANKON', route: 'GET /api/x402-demo.php', settle: 'after' },
  php: { site: '', name: '', route: 'GET /api/x402-demo.php', settle: 'after' },
  node: { site: '', name: '', route: 'GET /report', settle: 'after', steps: ['Install the package from the kit (npm install, npm run build).', 'Put x402.json beside your server and follow examples/node/server.mjs.', 'Start it, then run: npx x402 probe'] },
};
const PHP_STEPS = ['Make a folder x402 beside public_html, never inside it. Put php/x402.php, php/registry.json and x402.json in it.', 'Copy examples/hostinger/public_html/x402/demo.php to the path in your route. Set the same route inside it, and the path to the x402 folder.', 'Upload, then run: npx x402 probe'];
function preset() {
  const p = P[$('x4-domain').value]; $('x4-site').value = p.site; $('x4-site-l').hidden = !!p.site; $('x4-route').value = p.route; $('x4-settle').value = p.settle; $('x4-steps').textContent = '';
  for (const s of p.steps || PHP_STEPS) { const li = document.createElement('li'); li.textContent = s; $('x4-steps').append(li); } say('x4-cmsg', '');
}
function config() {
  const v = (id) => $(id).value.trim(), p = P[$('x4-domain').value], site = v('x4-site').replace(/\/+$/, ''), m = /^(GET|POST|PUT|PATCH|DELETE) \/[^\s?#]*$/;
  if (!/^https:\/\/[^\s/?#]+$/.test(site)) throw new Error('The site must be an https address with no path.');
  if (!/^0x[0-9a-fA-F]{40}$/.test(v('x4-payto')) || /^0x0+$/.test(v('x4-payto'))) throw new Error('Enter the address that receives the payments.');
  if (!m.test(v('x4-route'))) throw new Error('Write the route as a method and a path, like GET /report.');
  if (!/^[0-9]{1,9}(\.[0-9]{1,6})?$/.test(v('x4-price')) || !/[1-9]/.test(v('x4-price'))) throw new Error('The price must be above 0, with at most 6 decimals.');
  if (!v('x4-desc')) throw new Error('Enter a description.');
  return { version: 1, site, name: p.name || new URL(site).hostname.slice(0, 32), mode: 'testnet', rails: { base: { network: NET, asset: 'USDC', payTo: v('x4-payto'), facilitator: 'https://x402.org/facilitator' } }, routes: { [v('x4-route')]: { price: v('x4-price'), description: v('x4-desc'), settle: v('x4-settle') } } };
}
const save = (name, data, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
$('x4-config').onclick = () => { try { save('x402.json', JSON.stringify(config(), null, 2) + '\n', 'application/json'); say('x4-cmsg', 'x402.json is ready.'); } catch (e) { say('x4-cmsg', why(e), true); } };
$('x4-kit').onclick = async () => { try { const t = await (await window.overlordGet('x402-kit.txt')).text(); save('x402-kit.zip', Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)), 'application/zip'); } catch (e) { say('x4-cmsg', why(e), true); } };
$('x4-domain').onchange = preset; $('x4-connect').onclick = connect; $('x4-pay').onclick = pay; preset(); facts();
price().then(facts, (e) => { $('x4-state').textContent = 'not answering'; $('x4-state').className = 'tag bad'; say('x4-msg', why(e), true); });
