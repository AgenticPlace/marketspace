/* delegate.js: the holder of mindx.eth signs once that another key signs quotes. A signature; nothing is sent.
 * The one transaction on this page is "Revoke all", for when a quote key is lost. */
import * as SM from './signed-mint.js';
const { $, el, row, say } = SM;
const S = { C: null, holder: null, token: null, epoch: 0n };

async function readEpoch() {
  S.epoch = BigInt(await SM.call(S.C.rpc, S.C.gate, SM.withAddrs(SM.SEL.epochOf, S.holder)));
  say($('dg-epoch'), 'The holder has revoked ' + S.epoch + ' time' + (S.epoch === 1n ? '' : 's') + '. A delegation signed now counts until the next revocation or its own end.');
}
async function sign(ev) {
  ev.preventDefault(); const C = S.C, msg = $('dg-msg'); $('dg-out').hidden = true;
  try {
    const key = $('dg-key').value.trim(), days = Number($('dg-days').value), floorText = $('dg-floor').value.trim();
    if (!SM.isAddr(key) || SM.same(key, SM.ZERO)) throw new Error('The quote key must be an address: 0x and 40 characters.');
    if (SM.same(key, S.holder)) throw new Error('That is the holder itself. Delegate to a separate key.');
    if (!Number.isInteger(days) || days < 1 || days > 366) throw new Error('Valid for: between 1 and 366 days.');
    const perEth = floorText ? SM.parseUnits(floorText, S.token.decimals) : 0n, bps = SM.parseUnits($('dg-markup').value, 2);
    if (bps > 100000n) throw new Error('A markup above 1000% is surely a slip.');
    if (floorText && perEth === 0n) throw new Error('A floor of zero would let the key give the contract\u2019s ETH away. Leave it empty for ETH fees only.');
    say(msg, 'Open your wallet: connect as the holder of ' + C.parent + '.');
    const account = await SM.connect(C);
    if (!SM.same(account, S.holder)) throw new Error('The wallet is on ' + SM.short(account) + '. Only the holder of ' + C.parent + ', ' + SM.short(S.holder) + ', can delegate. Nothing was signed.');
    await readEpoch();
    const head = await SM.rpc(C.rpc, 'eth_getBlockByNumber', ['latest', false]);
    const d = SM.cleanDelegation({ key, until: String(Number(BigInt(head.timestamp)) + days * 86400), epoch: S.epoch.toString(), token: perEth ? S.token.address : SM.ZERO, tokenPerEth: perEth.toString(), markupBps: bps.toString() });
    say(msg, 'Read the delegation in the wallet and sign. This is a signature: it sends nothing and costs nothing.');
    const grant = await SM.provider().request({ method: 'eth_signTypedData_v4', params: [account, JSON.stringify(SM.delegationTyped(C.chainId, C.gate, d))] });
    const rows = $('dg-rows'); rows.replaceChildren();
    row(rows, 'Quote key', d.key, C.explorer + '/address/' + d.key); row(rows, 'Until', new Date(Number(d.until) * 1000).toLocaleString());
    row(rows, 'Fees it may quote', perEth ? 'ETH, or ' + S.token.symbol + ' at no less than ' + SM.formatUnits(perEth, S.token.decimals) + ' for 1 ETH of fee' : 'ETH only');
    row(rows, 'Every quote carries', 'the registrar\u2019s price, the PHIfee on the gas, and a markup of at least ' + (Number(bps) / 100) + '%');
    row(rows, 'It cannot', 'move ' + C.parent + ', change a price, or withdraw');
    const text = JSON.stringify({ v: 1, chainId: C.chainId, gate: C.gate, delegation: d, grant }, null, 1);
    $('dg-json').value = text; $('dg-out').hidden = false; say(msg, '');
    $('dg-copy').onclick = () => navigator.clipboard.writeText(text).then(() => say($('dg-check'), 'Delegation copied.', 'ok'));
    // a free try with an empty quote signature: refused for the quote, not for the delegation, means the delegation is good
    const check = $('dg-check'), probe = { label: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', owner: d.key, sovereign: false, token: SM.ZERO, amount: '0', deadline: d.until, salt: '0' };
    try { await SM.call(C.rpc, C.gate, SM.mintDelegatedData(probe, '0x' + '00'.repeat(65), d, grant)); say(check, 'The contract could not be asked.', 'bad'); }
    catch (e) { const why = SM.reason(e); if (/not the mindx\.eth holder\u2019s for this quote/.test(why)) say(check, 'Checked on Ethereum: the contract accepts this delegation.', 'ok'); else say(check, 'The contract does not accept this delegation: ' + why, 'bad'); }
  } catch (e) { say(msg, SM.reason(e), 'bad'); }
}
async function revoke() {
  const C = S.C, line = $('dg-revoke-say'), btn = $('dg-revoke'); btn.disabled = true;
  try {
    say(line, 'Open your wallet: connect as the holder of ' + C.parent + '.');
    const account = await SM.connect(C);
    if (!SM.same(account, S.holder)) throw new Error('The wallet is on ' + SM.short(account) + '. Only the holder, ' + SM.short(S.holder) + ', can revoke. Nothing was sent.');
    const tx = { from: account, to: C.gate, data: SM.SEL.revokeAll };
    await SM.call(C.rpc, tx.to, tx.data, { from: tx.from });
    say(line, 'Confirm in your wallet: this transaction ends every delegation the holder signed.');
    const hash = await SM.provider().request({ method: 'eth_sendTransaction', params: [tx] });
    say(line, 'Sent. Waiting for Ethereum…'); const rc = await SM.receipt(C, hash);
    if (rc.status !== '0x1') throw new Error('The transaction was reverted: ' + C.explorer + '/tx/' + hash);
    await readEpoch(); line.replaceChildren('Every earlier delegation is ended. ', el('a', 'The transaction', { href: C.explorer + '/tx/' + hash, target: '_blank', rel: 'noopener' })); line.className = 'tool-msg ok';
  } catch (e) { say(line, SM.reason(e), 'bad'); }
  btn.disabled = false;
}
(async () => {
  try {
    const C = S.C = await SM.config(), st = $('dg-state');
    S.token = C.tokens.find((t) => t.address !== SM.ZERO); $('dg-unit').textContent = S.token.symbol + ' for 1 ETH';
    say($('dg-floor-say'), 'The least ' + S.token.symbol + ' the key may ask for each 1 ETH of fee. Set it near the price of ETH.');
    $('dg-markup').value = String((C.markupBps || 0) / 100);
    S.holder = '0x' + (await SM.call(C.rpc, C.registrar, SM.SEL.holder)).slice(-40);
    const hold = $('dg-holder'); hold.textContent = C.test ? 'Stand-in holder on the local copy: ' : 'Holder of ' + C.parent + ': '; hold.append(el('a', SM.short(S.holder), { href: C.explorer + '/address/' + S.holder, target: '_blank', rel: 'noopener', title: S.holder }));
    if (C.gate && (await SM.rpc(C.rpc, 'eth_getCode', [C.gate, 'latest'])).length <= 2) C.gate = null;
    if (!C.gate) { st.textContent = 'not deployed'; say($('dg-msg'), 'The SignedMint contract is not deployed yet, so nothing can be delegated.', 'bad'); say($('dg-epoch'), ''); return; }
    st.textContent = C.test ? 'rehearsal: local copy' : 'ready'; const g = $('dg-gate'); g.href = C.explorer + '/address/' + C.gate; g.hidden = false;
    await readEpoch(); $('dg-go').disabled = false; $('dg-revoke').disabled = false;
    $('dg-form').addEventListener('submit', sign); $('dg-revoke').addEventListener('click', revoke);
  } catch (e) { $('dg-state').textContent = 'unreachable'; say($('dg-msg'), 'Ethereum could not be read: ' + SM.reason(e), 'bad'); }
})();
