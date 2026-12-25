/* signed.js: the client page. Reads a quote signed by the holder of mindx.eth, checks it for free, and has the
 * client's wallet send one transaction with the fee. The page holds no key and sends nothing itself. */
import * as SM from './signed-mint.js';
const { $, row, say } = SM;
const S = { C: null, P: null, token: null, account: null, good: false, done: false, busy: false };
const value = () => (S.P.quote.token === SM.ZERO ? '0x' + BigInt(S.P.quote.amount).toString(16) : '0x0');
const feeText = () => SM.formatUnits(S.P.quote.amount, S.token.decimals) + ' ' + S.token.symbol;

async function read(text) {
  const C = S.C, msg = $('sm-msg'); $('sm-card').hidden = true; S.P = null; S.good = false; S.done = false;
  try {
    if (!C.gate) throw new Error('The SignedMint contract is not deployed yet, so no quote can be minted here.');
    const P = SM.unpack(text);
    if (P.chainId !== C.chainId || !SM.same(P.gate, C.gate)) throw new Error('This quote was made for a different contract than the one this page knows. It is refused.');
    const token = C.tokens.find((t) => SM.same(t.address, P.quote.token)); if (!token) throw new Error('This quote asks for payment in a token this page does not know. It is refused.');
    S.P = P; S.token = token; say(msg, ''); await draw();
  } catch (e) { say(msg, SM.reason(e), 'bad'); }
}

async function draw() {
  const C = S.C, q = S.P.quote, rows = $('sm-rows'), verdict = $('sm-verdict'); rows.replaceChildren();
  $('sm-title').textContent = q.label + '.' + C.parent;
  row(rows, 'Name', q.label + '.' + C.parent); row(rows, 'Goes to', q.owner, C.explorer + '/address/' + q.owner);
  row(rows, 'Valid until', new Date(Number(q.deadline) * 1000).toLocaleString());
  row(rows, 'Signed by', S.P.delegation ? 'a key the holder of ' + C.parent + ' delegated, ' + SM.short(S.P.delegation.key) + ', until ' + new Date(Number(S.P.delegation.until) * 1000).toLocaleDateString() + ' (both checked by the contract)' : 'the holder of ' + C.parent + ' (checked by the contract)'); row(rows, 'Contract', C.gate, C.explorer + '/address/' + C.gate);
  $('sm-card').hidden = false; say(verdict, 'Checking the quote on Ethereum…'); S.good = false; button();
  try {
    const head = await SM.rpc(C.rpc, 'eth_getBlockByNumber', ['latest', false]);
    if (BigInt(head.timestamp) > BigInt(q.deadline)) throw new Error(SM.WHY['0x203d82d8']);
    const hash = await SM.call(C.rpc, C.gate, SM.hashOfData(q));
    if (BigInt(await SM.call(C.rpc, C.gate, SM.SEL.used + hash.slice(2))) === 1n) {
      const owner = '0x' + (await SM.call(C.rpc, C.registry, SM.withString(SM.SEL.findOwner, q.label))).slice(-40);
      if (SM.same(owner, q.owner)) { S.done = true; next(); say(verdict, 'This quote was used: ' + q.label + '.' + C.parent + ' is minted and held by ' + SM.short(owner) + '.', 'ok'); return button(); }
      throw new Error(SM.WHY['0x31a496a3']);
    }
    const st = await SM.nameState(C, q.label);
    if (!st.isOpen) throw new Error(SM.WHY['0x1cdde67b']); if (st.isReserved) throw new Error(SM.WHY['0x0a858f85']); if (!st.notTaken) throw new Error(SM.WHY['0x7b2002ce']); if (!st.canMint) throw new Error('This name cannot be minted now.');
    // a free try from the owner's address with a made-up balance: only the signature and the name are being tested
    try { await SM.rpc(C.rpc, 'eth_call', [{ from: q.owner, to: C.gate, data: SM.mintCall(S.P), value: value() }, 'latest', { [q.owner]: { balance: '0x' + (10n ** 21n).toString(16) } }]); }
    catch (e) { const why = SM.reason(e); if (!/token transfer was refused/.test(why)) throw new Error(why); }
    // the whole price to the client: the fee in the quote, part by part, and the network's gas
    const paid = st.gratis ? BigInt(await SM.call(C.rpc, C.registrar, SM.SEL.serviceFee)) + (q.sovereign ? BigInt(await SM.call(C.rpc, C.registrar, SM.SEL.sovereignFee)) : 0n) : st.price;
    const g = await SM.gasCost(C, { from: q.owner, to: C.gate, data: SM.mintCall(S.P), value: value() }), eth = (v) => SM.formatUnits(v, 18) + ' ETH', isEth = q.token === SM.ZERO;
    row(rows, 'Name price', eth(paid) + (st.gratis ? ' (the registrar\u2019s service fee for a free-length name)' : ' (to the registrar)'));
    if (isEth) row(rows, 'PHIfee on gas and markup', eth(BigInt(q.amount) - paid) + ' (to ' + C.parent + '\u2019s payee)');
    row(rows, 'Fee in the quote', feeText() + (isEth ? '' : ' (the name price is paid out of it by the contract)'));
    row(rows, 'Network gas, about', eth(g.cost) + ' (' + g.gas + ' gas at ' + SM.formatUnits(g.price, 9) + ' gwei; your wallet sets the final figure)');
    row(rows, 'Total, about', isEth ? eth(BigInt(q.amount) + g.cost) : feeText() + ' and ' + eth(g.cost) + ' for gas');
    const pai = await SM.paiRate(C);
    if (pai) row(rows, 'Total in paiUSD, about', (isEth ? pai.of(BigInt(q.amount) + g.cost) : feeText() + ' and ' + pai.of(g.cost) + ' for gas') + ' (1 paiUSD = 1 USDC; 1 ETH is ' + pai.perEth + ' paiUSD now. You pay in ' + (isEth ? 'ETH' : 'the token above') + ')');
    S.good = true; say(verdict, 'Checked on Ethereum: ' + (S.P.delegation ? 'the holder\u2019s delegation and the key\u2019s signature are good' : 'the signature is the holder\u2019s') + ', the quote is unused and the name is not taken.', 'ok');
  } catch (e) { say(verdict, SM.reason(e), 'bad'); }
  button();
}

/** the transaction is in a block: the estimates give way to what was paid, from the receipt (gas used at the price paid) */
async function paid(rc) {
  const C = S.C, q = S.P.quote, rows = $('sm-rows'), isEth = q.token === SM.ZERO, eth = (v) => SM.formatUnits(v, 18) + ' ETH';
  if (!rc || !rc.gasUsed || !rc.effectiveGasPrice) return;   // a node that leaves the price out: the estimates stay, said as estimates
  const gas = BigInt(rc.gasUsed) * BigInt(rc.effectiveGasPrice);
  for (const tr of [...rows.querySelectorAll('tr')]) if (/^(Network gas, about|Total, about|Total in paiUSD, about)$/.test(tr.firstChild.textContent)) tr.remove();
  row(rows, 'Network gas, paid', eth(gas) + ' (' + BigInt(rc.gasUsed) + ' gas at ' + SM.formatUnits(BigInt(rc.effectiveGasPrice), 9) + ' gwei)');
  row(rows, 'Paid', isEth ? eth(BigInt(q.amount) + gas) : feeText() + ' and ' + eth(gas) + ' for gas');
  const pai = await SM.paiRate(C);
  if (pai) row(rows, 'Paid in paiUSD', (isEth ? pai.of(BigInt(q.amount) + gas) : feeText() + ' and ' + pai.of(gas) + ' for gas') + ' (1 paiUSD = 1 USDC; at 1 ETH = ' + pai.perEth + ' paiUSD, the rate when it was confirmed)');
}

/** the name is minted: the next steps open with it filled in (flow.js carries it from here) */
function next() {
  const name = S.P.quote.label + '.' + S.C.parent;
  try { sessionStorage.setItem('apFlow', JSON.stringify({ name })); } catch (e) { /* the links below carry it */ }
  const n = $('sm-next'); for (const a of n.querySelectorAll('a')) { const u = new URL(a.getAttribute('href').split('?')[0], location.href); u.searchParams.set('name', name); a.setAttribute('href', u.pathname.split('/').pop() + u.search); }
  n.hidden = false;
}
async function allowance() { return BigInt(await SM.call(S.C.rpc, S.token.address, SM.withAddrs(SM.SEL.allowance, S.account, S.C.gate))); }
async function button() {
  const go = $('sm-go'), ap = $('sm-approve'); ap.hidden = true;
  $('sm-wallet').textContent = S.account ? 'Your wallet: ' + S.account + (S.P && !SM.same(S.account, S.P.quote.owner) ? '. The name goes to ' + SM.short(S.P.quote.owner) + ', not to this wallet.' : '') : 'Your wallet: not connected';
  if (S.done) { go.hidden = true; return; } go.hidden = false;
  if (!S.good || S.busy) { go.disabled = true; go.textContent = S.busy ? 'Working…' : 'Nothing to mint'; return; }
  go.disabled = false;
  if (!S.account) { go.textContent = 'Connect wallet'; return; }
  go.textContent = 'Mint for ' + feeText();
  if (S.token.address !== SM.ZERO) { try { if ((await allowance()) < BigInt(S.P.quote.amount)) { ap.hidden = false; ap.textContent = '1 · Allow ' + feeText(); go.disabled = true; go.textContent = '2 · Mint for ' + feeText(); } } catch (e) { /* shown at mint */ } }
}
const working = (on) => { S.busy = on; return button(); };

async function approve() {
  const C = S.C, sayit = $('sm-say'); await working(true);
  try {
    say(sayit, 'Confirm in your wallet: allow the contract to take exactly ' + feeText() + '.');
    const tx = await SM.provider().request({ method: 'eth_sendTransaction', params: [{ from: S.account, to: S.token.address, data: SM.approveData(C.gate, S.P.quote.amount) }] });
    say(sayit, 'Sent. Waiting for Ethereum…'); const rc = await SM.receipt(C, tx);
    say(sayit, rc.status === '0x1' ? 'Allowed. Now mint.' : 'The approval was reverted.', rc.status === '0x1' ? 'ok' : 'bad');
  } catch (e) { say(sayit, SM.reason(e), 'bad'); }
  await working(false);
}

async function mint() {
  const C = S.C, q = S.P.quote, sayit = $('sm-say');
  if (!S.account) { try { S.account = await SM.connect(C); say(sayit, ''); } catch (e) { say(sayit, SM.reason(e), 'bad'); } return button(); }
  await working(true);
  try {
    S.account = await SM.connect(C);
    const tx = { from: S.account, to: C.gate, data: SM.mintCall(S.P), value: value() };
    say(sayit, 'Trying it for free first…');
    try { await SM.call(C.rpc, tx.to, tx.data, { from: tx.from, value: tx.value }); }
    catch (e) { const why = SM.reason(e); throw new Error(/insufficient funds|exceeds balance/i.test(why) ? 'This wallet does not hold enough ETH for the fee and the gas. Nothing was sent.' : why + ' Nothing was sent.'); }
    say(sayit, 'Confirm in your wallet: ' + feeText() + ' for ' + q.label + '.' + C.parent + '.');
    const hash = await SM.provider().request({ method: 'eth_sendTransaction', params: [tx] });
    say(sayit, 'Sent. Waiting for Ethereum…'); const rc = await SM.receipt(C, hash);
    if (rc.status !== '0x1') throw new Error('The transaction was reverted and the fee was not taken. Look it up: ' + C.explorer + '/tx/' + hash);
    const owner = '0x' + (await SM.call(C.rpc, C.registry, SM.withString(SM.SEL.findOwner, q.label))).slice(-40);
    S.done = true; await paid(rc); row($('sm-rows'), 'Transaction', hash, C.explorer + '/tx/' + hash);
    next();
    say($('sm-verdict'), q.label + '.' + C.parent + ' is minted and held by ' + SM.short(owner) + '.', 'ok'); say(sayit, '');
  } catch (e) { say(sayit, SM.reason(e), 'bad'); }
  await working(false);
}

(async () => {
  try {
    const C = S.C = await SM.config(), st = $('sm-state');
    if (C.gate && (await SM.rpc(C.rpc, 'eth_getCode', [C.gate, 'latest'])).length <= 2) C.gate = null;
    if (!C.gate) { st.textContent = 'not deployed'; say($('sm-msg'), 'The SignedMint contract is not deployed yet, so no quote can be minted here.', 'bad'); }
    else { st.textContent = C.test ? 'rehearsal: local copy' : 'ready'; const g = $('sm-gate'); g.href = C.explorer + '/address/' + C.gate; g.hidden = false; }
    $('sm-paste').addEventListener('submit', (ev) => { ev.preventDefault(); read($('sm-text').value); });
    $('sm-go').addEventListener('click', mint); $('sm-approve').addEventListener('click', approve);
    const w = SM.provider(); if (w && w.on) w.on('accountsChanged', (a) => { S.account = (a && a[0]) || null; button(); });
    const open = () => { if (/[#&]q=/.test(location.hash)) { $('sm-text').value = location.href; read(location.hash); } };
    addEventListener('hashchange', open); open();
  } catch (e) { $('sm-state').textContent = 'unreachable'; say($('sm-msg'), 'Ethereum could not be read: ' + SM.reason(e), 'bad'); }
})();
