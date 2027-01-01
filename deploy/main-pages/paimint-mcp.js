// SPDX-License-Identifier: Apache-2.0
// Copyright (c) 2027 BANKON. All rights preserved.
/* paimint-mcp.js: the MCP option of PAImint. The sales and their prices as tools a Model Context Protocol server can
 * offer: the tool list (tools/list) and one function that answers a call (tools/call). It carries no transport: mount
 * it in whatever MCP server you run. Every tool reads and adds up. None signs, pays or sends.
 *
 *   import * as Sale from './sale.js'; import mcp from './paimint-mcp.js'
 *   const M = Sale.PAImint.use(mcp(Sale))
 *   M.tools                                   what to answer tools/list with
 *   await M.call('paimint_quote', { steps: ['name:5', 'inft'] })      what to answer tools/call with */
export default (Sale) => function mcp(PAImint) {
  const text = (o) => ({ content: [{ type: 'text', text: JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v)) }] });
  const slim = (q) => ({ at: q.at, unit: 'PAI', note: '1 PAI = 1 USDC; an estimate, the minting page shows the exact amount', total: Number(q.pai.toFixed(6)), rows: q.rows.map((r) => ({ id: r.id, name: r.words, chain: r.chain, pai: Number(r.pai.toFixed(6)), gasPai: Number(r.gasPai.toFixed(6)), wei: r.wei })) });
  const tools = [
    { name: 'paimint_steps', description: 'List every step PAImint can price: its id, chain and measured gas.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'paimint_quote', description: 'Estimate in PAI what the given steps cost now, read from Ethereum and Base. An estimate: the minting page shows the exact amount.', inputSchema: { type: 'object', properties: { steps: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'step ids from paimint_steps' } }, required: ['steps'], additionalProperties: false } },
    { name: 'sale_paths', description: 'The three paths of AgenticPlace (a mindx.eth name, permaweb storage, cognitive potential): each sale with its gateway, access, sale page and steps.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'sale_next', description: 'Given a completed sale, the sale to go on to and the one it came from.', inputSchema: { type: 'object', properties: { sale: { type: 'string' } }, required: ['sale'], additionalProperties: false } },
    { name: 'sale_quote', description: 'Estimate in PAI what one sale costs now.', inputSchema: { type: 'object', properties: { sale: { type: 'string' } }, required: ['sale'], additionalProperties: false } }];
  async function call(name, args) {
    args = args || {};
    try {
      if (name === 'paimint_steps') return text(PAImint.steps());
      if (name === 'paimint_quote') { if (!Array.isArray(args.steps) || !args.steps.length) throw new Error('give steps'); return text(slim(PAImint.quote(args.steps, await PAImint.read()))); }
      if (name === 'sale_paths') return text(Sale.paths());
      if (name === 'sale_next') { if (!Sale.get(args.sale)) throw new Error('no sale called ' + args.sale); return text({ sale: args.sale, back: Sale.back(args.sale), next: Sale.next(args.sale), then: Sale.get(args.sale).then || null }); }
      if (name === 'sale_quote') return text(slim(await Sale.quote(args.sale)));
      throw new Error('no tool called ' + name);
    } catch (e) { return { isError: true, content: [{ type: 'text', text: String((e && e.message) || e) }] }; }
  }
  return { name: 'mcp', tools, call };
};
