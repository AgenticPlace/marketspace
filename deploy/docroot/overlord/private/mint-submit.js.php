<?php http_response_code(404); __halt_compiler(); ?>
/* Submissions to the OVERLORD: how a participant who is not the owner of a name asks for an undername under it.
 *
 * Only the owner of a name (or a controller the owner added) can write its records. Anyone else submits: the page
 * puts a small JSON record on Arweave, signed by the participant's own Solana wallet, that says which undername,
 * which page it should open, and which Solana address should own it. It is free (well under Turbo's free size),
 * permanent and public, and needs no server: the OVERLORD's page finds every submission by its tags through a
 * gateway's GraphQL, checks the signature's key against the address in the record, and mints it with one press.
 *
 * Tags of a submission:
 *   App-Name: OVERLORD-Names · Type: overlord-submission · Base-Name: <name> · Undername: <label>
 *   Target: <43-char Arweave id> · Owner: <Solana address> · Content-Type: application/json
 *
 * Explained for participants in docs/reference/OVERLORD_SLOTS.md.
 */

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function b58decode(s) {
  let n = 0n; for (const c of s) { const i = B58.indexOf(c); if (i < 0) throw new Error('not base58'); n = n * 58n + BigInt(i); }
  const out = []; while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c === '1') out.unshift(0); else break; }
  return new Uint8Array(out);
}
const b64url = (u) => { let s = ''; u.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };

/** The submission record for one undername. `binding` (optional) is an iNFT binding from names-bind.js. */
export function record({ base, label, target, owner, note, binding }) {
  const r = { type: 'overlord-submission', version: 1, base, undername: label, name: label + '_' + base, target, owner, submitted: new Date().toISOString() };
  if (note) r.note = String(note).slice(0, 500);
  if (binding) r.binding = binding;
  return r;
}

/** Put a submission on Arweave. `PUB` is overlord-publish.js; `signer` its walletSigner (preferred) or browserSigner. */
export async function submit(PUB, turbo, appName, rec, signer) {
  const signed = signer.kind === 'wallet';
  const tags = [
    { name: 'Content-Type', value: 'application/json' }, { name: 'App-Name', value: appName || 'OVERLORD-Names' },
    { name: 'Type', value: 'overlord-submission' }, { name: 'Base-Name', value: rec.base }, { name: 'Undername', value: rec.undername },
    { name: 'Target', value: rec.target }, { name: 'Owner', value: rec.owner }, { name: 'Signed-By-Owner', value: signed ? 'yes' : 'no' },
  ];
  const item = await PUB.dataItem(new TextEncoder().encode(JSON.stringify(rec)), tags, signer);
  await PUB.postItem(turbo, item);
  return { id: item.id, signed };
}

/** Every submission under `base`, newest first, from the first gateway that answers. */
export async function list(base, gateways) {
  const q = { query: 'query($b:[String!]!){transactions(first:100,sort:HEIGHT_DESC,tags:[{name:"Type",values:["overlord-submission"]},{name:"Base-Name",values:$b}]){edges{node{id owner{key} block{height timestamp} tags{name value}}}}}', variables: { b: [base] } };
  let last = null;
  for (const g of gateways || ['arweave.net', 'turbo-gateway.com']) {
    try {
      const r = await fetch('https://' + g + '/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) });
      if (!r.ok) throw new Error(g + ' answered ' + r.status);
      const edges = ((((await r.json()) || {}).data || {}).transactions || {}).edges || [];
      return edges.map(({ node }) => {
        const t = {}; (node.tags || []).forEach((x) => { t[x.name] = x.value; });
        let signed = false; try { signed = !!t.Owner && b64url(b58decode(t.Owner)) === node.owner.key; } catch (e) {}
        return { id: node.id, label: t.Undername || '', target: t.Target || '', owner: t.Owner || '', signed, at: node.block ? new Date(node.block.timestamp * 1000).toISOString() : '', pending: !node.block, gateway: g };
      }).filter((s) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(s.label) && /^[A-Za-z0-9_-]{43}$/.test(s.target));
    } catch (e) { last = e; }
  }
  throw last || new Error('No gateway answered.');
}

/** Where a submission stands against the name's records: open, minted as asked, or the undername taken otherwise. */
export function status(s, records) {
  const r = records[s.label];
  if (!r) return 'open';
  return r.transactionId === s.target ? 'minted' : 'taken';
}
