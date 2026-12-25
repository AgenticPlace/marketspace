/* sign.js: the signing tool. The holder of mindx.eth signs one quote; nothing is sent to the chain from here. */
import * as SM from './signed-mint.js';
const { $, el, row, say } = SM;
const S = { C: null, holder: null, holderIsContract: false, state: null, due: 0n, label: '', D: null };   // D: the delegation in use, or null when the holder signs
const KEEP = 'signedMintDelegation';
const tokenNow = () => S.C.tokens.find((t) => t.address === $('sg-token').value);
const labelOf = (v) => { let s = String(v || '').trim().toLowerCase(); if (s.endsWith('.' + S.C.parent)) s = s.slice(0, -S.C.parent.length - 1); return s; };

async function readName() {
  const label = labelOf($('sg-name').value); S.label = label; S.state = null; S.due = 0n; $('sg-sov-f').hidden = true; ready();
  if (!label) return say($('sg-quote'), '');
  if (!SM.validLabel(label)) return say($('sg-quote'), 'Lowercase letters, digits and hyphens only.', 'bad');
  say($('sg-quote'), 'Asking the registrar…');
  try {
    const st = await SM.nameState(S.C, label); if (label !== S.label) return;
    S.state = st; $('sg-sov-f').hidden = !st.gratis; if (!st.gratis) $('sg-sov').checked = false;
    if (!st.isOpen) say($('sg-quote'), 'Minting under ' + S.C.parent + ' is closed.', 'bad');
    else if (st.isReserved) say($('sg-quote'), label + ' is reserved: it is not sold through a quote.', 'bad');
    else if (!st.notTaken) say($('sg-quote'), label + '.' + S.C.parent + ' is already taken.', 'bad');
    else if (!st.canMint) say($('sg-quote'), label + '.' + S.C.parent + ' cannot be minted now.', 'bad');
    else say($('sg-quote'), label + '.' + S.C.parent + ' can be minted.', 'ok');
    await readDue();
  } catch (e) { say($('sg-quote'), 'The registrar could not be read: ' + SM.reason(e), 'bad'); }
  ready();
}
/** what the client is asked for, part by part: PHIprice (the registrar's), PHIfee on the gas, and the markup. mindX pays nothing:
 *  the client sends the transaction and pays its gas, so every part above the registrar's take is income to the payee. */
async function readDue() {
  const st = S.state, C = S.C; if (!st) return;
  const sov = $('sg-sov').checked && st.gratis, d = S.D && S.D.delegation;
  let due = st.price;
  const gasFee = await SM.gasFeeNow(C);   // the registrar's service fee and SignedMint's PHIfee, both from the block's base fee
  if (st.gratis) { due = gasFee; if (sov) due += BigInt(await SM.call(C.rpc, C.registrar, SM.SEL.sovereignFee)); }
  const phi = st.gratis ? 0n : gasFee, least = due + phi;   // a free-length name pays that fee to the registrar already, so it is not asked twice
  const bps = BigInt(Math.max(C.markupBps || 0, d ? Number(d.markupBps) : 0)), markup = due * bps / 10000n;
  // the PHIfee steps up tenfold when the gas fee gains a digit, so the suggestion carries one step of room
  const total = (st.gratis ? due + gasFee * 9n : due + phi * 10n) + markup;   // one tenfold step of room, whichever fee follows the gas
  S.due = due; S.least = least; S.floor = d ? SM.floorEth(d, least, due) : least; S.total = total;
  const t = tokenNow(), eth = (v) => SM.formatUnits(v, 18) + ' ETH';
  let line = (st.gratis ? 'Registrar (service fee, the PHIfee on a free name): ' : 'PHIprice (registrar): ') + eth(due) + (st.gratis ? '' : '. PHIfee on the gas: ' + eth(phi) + ' now, ' + eth(phi * 10n) + ' quoted for room') + '. Markup ' + (Number(bps) / 100) + '%: ' + eth(markup) + '. Suggested fee: ' + eth(total) + '. The client also pays the gas.';
  let bad = false;
  if (t.address === SM.ZERO) { if (!$('sg-amount').value.trim()) $('sg-amount').value = SM.formatUnits(total, 18); line += ' Never less than ' + eth(S.floor) + '.'; }
  else {
    if (d && SM.same(d.token, t.address) && d.tokenPerEth !== '0') { const tf = total * BigInt(d.tokenPerEth) / 10n ** 18n + 1n; if (!$('sg-amount').value.trim()) $('sg-amount').value = SM.formatUnits(tf, t.decimals); line += ' In ' + t.symbol + ' at the delegation\u2019s rate: ' + SM.formatUnits(tf, t.decimals) + '.'; }
    else line += ' Set the ' + t.symbol + ' fee to at least the worth of that.';
    if (C.gate) { const bal = BigInt(await SM.rpc(C.rpc, 'eth_getBalance', [C.gate, 'latest'])); bad = bal < due; line += ' The registrar is paid from the contract, which holds ' + eth(bal) + (bad ? ': not enough, so top it up before the client mints.' : '.'); }
  }
  say($('sg-due'), line, bad ? 'bad' : '');
}
/** the delegation pasted or kept in this browser: read, checked against the chain, and said in a sentence */
async function readDelegation() {
  const C = S.C, box = $('sg-deleg'), line = $('sg-deleg-say'), text = box.value.trim(); S.D = null;
  if (!text) { localStorage.removeItem(KEEP); say(line, 'Empty: the holder of ' + C.parent + ' signs each quote with its own key.'); return ready(); }
  try {
    if (!C.gate) throw new Error('The contract is not deployed yet.');
    const D = SM.readDelegation(text, C), d = D.delegation;
    const head = await SM.rpc(C.rpc, 'eth_getBlockByNumber', ['latest', false]);
    if (BigInt(head.timestamp) > BigInt(d.until)) throw new Error('This delegation ended on ' + new Date(Number(d.until) * 1000).toLocaleString() + '.');
    if (BigInt(await SM.call(C.rpc, C.gate, SM.withAddrs(SM.SEL.epochOf, S.holder))) !== BigInt(d.epoch)) throw new Error('This delegation was revoked by the holder.');
    // a free try with an empty quote signature: any refusal but "not signed by the holder" means the holder's signature on the delegation is good
    const probe = { label: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', owner: d.key, sovereign: false, token: SM.ZERO, amount: '0', deadline: d.until, salt: '0' };
    try { await SM.call(C.rpc, C.gate, SM.mintDelegatedData(probe, '0x' + '00'.repeat(65), d, D.grant)); } catch (e) { const why = SM.reason(e); if (/not signed by the holder|has ended or was revoked/.test(why)) throw new Error(why); }
    S.D = D; localStorage.setItem(KEEP, text);
    const tok = C.tokens.find((t) => SM.same(t.address, d.token) && t.address !== SM.ZERO);
    say(line, 'Quotes are signed by the delegated key ' + SM.short(d.key) + ' until ' + new Date(Number(d.until) * 1000).toLocaleString() + '. Fees: ETH' + (tok && d.tokenPerEth !== '0' ? ', or ' + tok.symbol + ' at no less than ' + SM.formatUnits(d.tokenPerEth, tok.decimals) + ' for 1 ETH of fee.' : ' only.') + ' Markup at least ' + (Number(d.markupBps) / 100) + '%.', 'ok');
  } catch (e) { say(line, SM.reason(e) + ' It is not used.', 'bad'); }
  ready(); readDue().catch(() => {});
}
function ready() { $('sg-go').disabled = !(S.C && S.C.gate && S.holder && S.state && S.state.canMint); }

async function sign(ev) {
  ev.preventDefault(); const msg = $('sg-msg'); $('sg-out').hidden = true;
  try {
    const C = S.C, t = tokenNow(), owner = $('sg-owner').value.trim(), mins = Number($('sg-mins').value);
    if (!SM.isAddr(owner) || SM.same(owner, SM.ZERO)) throw new Error('The owner must be an address: 0x and 40 characters.');
    if (!Number.isInteger(mins) || mins < 1 || mins > 10080) throw new Error('Valid for: between 1 minute and 7 days (10080).');
    const amount = SM.parseUnits($('sg-amount').value, t.decimals); if (amount === 0n && S.due > 0n) throw new Error('The fee cannot be zero.');
    await readDue();
    if (t.address === SM.ZERO && amount < S.floor) throw new Error('The fee is below the least for this name now: ' + SM.formatUnits(S.floor, 18) + ' ETH (PHIprice, PHIfee on the gas' + (S.D ? ', markup' : '') + ').');
    const d = S.D && S.D.delegation;
    if (d && t.address !== SM.ZERO) {
      if (!SM.same(d.token, t.address) || d.tokenPerEth === '0') throw new Error('The delegated key may not quote a fee in ' + t.symbol + '.');
      const floor = SM.floorToken(d, S.least, S.due); if (amount < floor) throw new Error('The fee is below the floor the holder set for this key: at least ' + SM.formatUnits(floor, t.decimals) + ' ' + t.symbol + ' for this name now.');
    }
    say(msg, d ? 'Open your wallet: connect as the delegated key ' + SM.short(d.key) + '.' : 'Open your wallet: connect as the holder of ' + C.parent + '.');
    const account = await SM.connect(C);
    if (d && !SM.same(account, d.key)) throw new Error('The wallet is on ' + SM.short(account) + '. The delegation names ' + SM.short(d.key) + ' as the key that signs. Nothing was signed.');
    if (!d && !S.holderIsContract && !SM.same(account, S.holder)) throw new Error('The wallet is on ' + SM.short(account) + '. Only the holder of ' + C.parent + ', ' + SM.short(S.holder) + ', can sign a quote. Nothing was signed.');
    const salt = BigInt('0x' + [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''));
    const head = await SM.rpc(C.rpc, 'eth_getBlockByNumber', ['latest', false]);
    const q = SM.clean({ label: S.label, owner, sovereign: $('sg-sov').checked && S.state.gratis, token: t.address, amount: amount.toString(), deadline: String(Math.min(Number(BigInt(head.timestamp)) + mins * 60, d ? Number(d.until) : Infinity)), salt: salt.toString() });
    say(msg, 'Read the quote in the wallet and sign. This is a signature: it sends nothing and costs nothing.');
    const signature = await SM.provider().request({ method: 'eth_signTypedData_v4', params: [account, JSON.stringify(SM.typedData(C.chainId, C.gate, q))] });
    show({ chainId: C.chainId, gate: C.gate, quote: q, signature, ...(d ? { delegation: d, grant: S.D.grant } : {}) }, t); say(msg, '');
  } catch (e) { say(msg, SM.reason(e), 'bad'); }
}

async function show(p, t) {
  const C = S.C, q = p.quote, rows = $('sg-rows'); rows.replaceChildren();
  row(rows, 'Name', q.label + '.' + C.parent); row(rows, 'Owner', q.owner, C.explorer + '/address/' + q.owner);
  row(rows, 'Fee', SM.formatUnits(q.amount, t.decimals) + ' ' + t.symbol); row(rows, 'Kind', q.sovereign || !S.state.gratis ? 'sovereign' : 'ordinary');
  row(rows, 'Valid until', new Date(Number(q.deadline) * 1000).toLocaleString()); row(rows, 'Works', 'once');
  try { const g = await SM.gasCost(C, { from: q.owner, to: C.gate, data: SM.mintCall(p), value: q.token === SM.ZERO ? '0x' + BigInt(q.amount).toString(16) : '0x0' }); row(rows, 'Client\u2019s total, about', (q.token === SM.ZERO ? SM.formatUnits(BigInt(q.amount) + g.cost, 18) + ' ETH' : SM.formatUnits(q.amount, t.decimals) + ' ' + t.symbol + ' and ' + SM.formatUnits(g.cost, 18) + ' ETH') + ', with gas of about ' + SM.formatUnits(g.cost, 18) + ' ETH at ' + SM.formatUnits(g.price, 9) + ' gwei'); const pai = await SM.paiRate(C); if (pai) row(rows, 'Client\u2019s total in paiUSD, about', (q.token === SM.ZERO ? pai.of(BigInt(q.amount) + g.cost) : SM.formatUnits(q.amount, t.decimals) + ' ' + t.symbol + ' and ' + pai.of(g.cost) + ' for gas') + ' (1 paiUSD = 1 USDC; 1 ETH is ' + pai.perEth + ' paiUSD now)'); } catch (e) { /* the estimate is a courtesy */ }
  row(rows, 'Signed by', p.delegation ? 'the delegated key ' + SM.short(p.delegation.key) : 'the holder of ' + C.parent);
  const link = new URL('signed.html', location.href); link.hash = 'q=' + SM.pack(p);
  $('sg-link').value = link.href; $('sg-open').href = link.href; $('sg-out').hidden = false;
  $('sg-copy').onclick = () => navigator.clipboard.writeText(link.href).then(() => say($('sg-check'), 'Link copied.', 'ok'));
  $('sg-copyjson').onclick = () => navigator.clipboard.writeText(JSON.stringify({ v: 1, ...p }, null, 1)).then(() => say($('sg-check'), 'Quote copied as JSON.', 'ok'));
  // the contract is asked, for free, whether it takes this signature: a refusal for any reason but the signature means it does
  const check = $('sg-check'); say(check, 'Asking the contract whether it accepts the signature…');
  try {
    const value = q.token === SM.ZERO ? '0x' + BigInt(q.amount).toString(16) : '0x0';
    await SM.rpc(C.rpc, 'eth_call', [{ from: q.owner, to: C.gate, data: SM.mintCall(p), value }, 'latest', { [q.owner]: { balance: '0x' + (10n ** 21n).toString(16) } }]);
    say(check, 'Checked on Ethereum: the contract accepts this quote, and the mint would go through now.', 'ok');
  } catch (e) {
    const why = SM.reason(e);
    if (/not the mindx\.eth holder|not signed by the holder|has ended or was revoked|below the floor/.test(why)) say(check, 'The contract refuses this quote: ' + why + ' Do not send it.', 'bad');
    else if (/token transfer was refused/.test(why)) say(check, 'Checked on Ethereum: the contract accepts the signature. The client still has to approve the ' + t.symbol + ' before minting.', 'ok');
    else say(check, 'The signature could not be confirmed here: ' + why, 'bad');
  }
}

(async () => {
  try {
    const C = S.C = await SM.config();
    for (const t of C.tokens) $('sg-token').append(el('option', t.symbol, { value: t.address }));
    $('sg-mins').value = String(C.validMinutes || 60);
    S.holder = '0x' + (await SM.call(C.rpc, C.registrar, SM.SEL.holder)).slice(-40);
    S.holderIsContract = (await SM.rpc(C.rpc, 'eth_getCode', [S.holder, 'latest'])).length > 2;
    // read from the registrar each time the page loads, never written into the page
    const hold = $('sg-holder'); hold.textContent = (C.test ? 'Stand-in holder on the local copy: ' : 'Holder of ' + C.parent + ': '); hold.append(el('a', SM.short(S.holder), { href: C.explorer + '/address/' + S.holder, target: '_blank', rel: 'noopener', title: S.holder }));
    const st = $('sg-state');
    if (!C.gate) { st.textContent = 'not deployed'; say($('sg-msg'), 'The SignedMint contract is not deployed yet, so no quote can be signed. You can still check a name and what the registrar takes for it.', 'bad'); }
    else if ((await SM.rpc(C.rpc, 'eth_getCode', [C.gate, 'latest'])).length <= 2) { S.C.gate = null; st.textContent = 'not deployed'; say($('sg-msg'), 'The SignedMint contract is not placed yet: it is step 10 of the mindx.eth handoff. Until then no quote can be signed. You can still check a name and what the registrar takes for it.', 'bad'); }
    else { st.textContent = C.test ? 'rehearsal: local copy' : 'ready'; const g = $('sg-gate'); g.href = C.explorer + '/address/' + C.gate; g.hidden = false; }
    let timer; $('sg-name').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(readName, 350); });
    $('sg-token').addEventListener('change', () => { $('sg-amount').value = ''; readDue().catch(() => {}); });
    $('sg-sov').addEventListener('change', () => { if (tokenNow().address === SM.ZERO) $('sg-amount').value = ''; readDue().catch(() => {}); });
    $('sg-form').addEventListener('submit', sign);
    let dt; $('sg-deleg').addEventListener('input', () => { clearTimeout(dt); dt = setTimeout(readDelegation, 400); });
    $('sg-deleg').value = localStorage.getItem(KEEP) || ''; await readDelegation();
    const pre = new URLSearchParams(location.search); if (pre.get('name')) { $('sg-name').value = pre.get('name'); readName(); } if (SM.isAddr(pre.get('owner'))) $('sg-owner').value = pre.get('owner');
  } catch (e) { $('sg-state').textContent = 'unreachable'; say($('sg-msg'), 'Ethereum could not be read: ' + SM.reason(e), 'bad'); }
})();
