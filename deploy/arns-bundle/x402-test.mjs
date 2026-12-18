// x402-test: sign a real EIP-3009 authorization with a key made here (it holds nothing) and send it to ar.io's TEST service.
// Expected: the quote is read, checked and signed; Turbo's facilitator refuses the payment because the key has no USDC.
import { createRequire } from 'node:module';
const { ethers } = createRequire('/home/hacker/contract.builder/')('ethers');
const P = await import(new URL('../../www/', import.meta.url).href + 'overlord-publish.js'), X = await import(new URL('../../www/', import.meta.url).href + 'overlord-x402.js');
const cfg = { upload: 'https://upload.services.ar-io.dev', payment: 'https://payment.services.ar-io.dev',
  x402: { network: 'base-sepolia', chainId: 84532, asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', payTo: '0x9B13eb5096264B12532b8C648Eba4A662b4078ce', rpc: 'https://base-sepolia-rpc.publicnode.com' } };
const w = ethers.Wallet.createRandom();
const payer = { address: w.address, signTyped: async (t) => { const types = { ...t.types }; delete types.EIP712Domain; const sig = await w.signTypedData(t.domain, types, t.message);
  console.log('signature recovers to the payer:', ethers.verifyTypedData(t.domain, types, t.message, sig) === w.address); return sig; } };
const signer = await P.browserSigner();
const q = await X.quote(cfg, 150000, 'Dhma3UDUUJGZDKeGAXKi3MjjSQgnQiUbmB47sufymvMg'); console.log('quote', q.network, q.maxAmountRequired, 'checked amount', String(X.check(q, cfg.x402)));
console.log('balance of the new key', String(await X.balanceOf(cfg.x402, w.address)));
try { X.check({ ...q, payTo: '0x0000000000000000000000000000000000000001' }, cfg.x402); } catch (e) { console.log('wrong receiver ->', e.message); }
try { X.check({ ...q, network: 'base' }, cfg.x402); } catch (e) { console.log('wrong network ->', e.message); }
const item = await P.dataItem(new Uint8Array(150000).fill(66), [{ name: 'Content-Type', value: 'text/plain' }], signer);
try { await X.post(cfg, item.raw, payer, { left: 1n }, null); } catch (e) { console.log('budget of 0.000001 ->', e.message); }
try { const r = await X.post(cfg, item.raw, payer, { left: 1000000n }, (a) => console.log('asked to sign for', X.usdc(a), 'USDC')); console.log('ACCEPTED?', JSON.stringify(r, (k, v) => typeof v === 'bigint' ? String(v) : v).slice(0, 300)); }
catch (e) { console.log('unfunded payment ->', e.message.slice(0, 400)); }
