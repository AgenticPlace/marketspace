// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* paimint-a2a.js: the A2A option of PAImint. For agents that speak Agent2Agent: an Agent Card that lists the sales as
 * skills, and one function that answers a request for a skill. It carries no transport and no key: serve the card and
 * pass requests in from whatever A2A server you run. Every skill reads and adds up. None signs, pays or sends.
 *
 *   import * as Sale from './sale.js'; import a2a from './paimint-a2a.js'
 *   const A = Sale.PAImint.use(a2a(Sale))
 *   A.card({ url: 'https://…your agent', name: 'My desk', provider: { organization: '…', url: 'https://…' } })
 *   await A.handle({ skill: 'quote', steps: ['name:5'] })       or { skill: 'paths' }, { skill: 'next', sale: 'inft' }, { skill: 'sale-quote', sale: 'inft' } */
export default (Sale) => function a2a(PAImint) {
  const SKILLS = [
    { id: 'paths', name: 'The three paths', description: 'Every sale on AgenticPlace, in order: its gateway, what to read first, where it is paid, and where it leads.', tags: ['sale', 'flow'], examples: ['What do I need to get a mindx.eth name?'] },
    { id: 'next', name: 'Where a sale leads', description: 'For a completed sale: the sale to go on to, and the one before it.', tags: ['sale', 'flow'], examples: ['I minted the iNFT. What is next?'] },
    { id: 'quote', name: 'Price in PAI', description: 'An estimate in PAI of what given steps cost now, from the chains. 1 PAI = 1 USDC.', tags: ['price', 'PAI', 'gas'], examples: ['What does a five-letter name and an iNFT cost today?'] },
    { id: 'sale-quote', name: 'Price of one sale', description: 'An estimate in PAI of one sale.', tags: ['price', 'PAI'], examples: ['What does the listing cost?'] }];
  function card(o) {
    o = o || {}; if (!/^https:\/\//.test(o.url || '')) throw new Error('give the https address the agent answers at (url)');
    return { name: o.name || 'AgenticPlace sales', description: o.description || 'What is sold on AgenticPlace, in which order, and what each step costs in PAI. It reads and adds up; it does not sign or pay.', url: o.url, version: o.version || '1.0.0',
      ...(o.provider ? { provider: o.provider } : {}), capabilities: { streaming: false, pushNotifications: false }, defaultInputModes: ['application/json', 'text/plain'], defaultOutputModes: ['application/json'], skills: SKILLS.map((s) => ({ ...s })) };
  }
  const plain = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
  async function handle(req) {
    req = req || {};
    if (req.skill === 'paths') return plain(Sale.paths());
    if (req.skill === 'next') { if (!Sale.get(req.sale)) throw new Error('no sale called ' + req.sale); return plain({ sale: req.sale, back: Sale.back(req.sale), next: Sale.next(req.sale), then: Sale.get(req.sale).then || null }); }
    if (req.skill === 'quote') { if (!Array.isArray(req.steps) || !req.steps.length) throw new Error('give steps'); return plain(PAImint.quote(req.steps, await PAImint.read())); }
    if (req.skill === 'sale-quote') return plain(await Sale.quote(req.sale));
    throw new Error('no skill called ' + req.skill);
  }
  return { name: 'a2a', skills: SKILLS, card, handle };
};
