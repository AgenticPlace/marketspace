// the pure parts of the admin ladder, without a browser: viem is stubbed with what they use
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const src = readFileSync((process.argv[2] || new URL('../../deploy/main-pages/admin.js', import.meta.url).pathname), 'utf8').replace(/import \{[^}]+\} from '\.\.\/vendor\/viem[^']+';/, "const parseEther=(s)=>{const [a,b='']=s.split('.');return BigInt(a)*10n**18n+BigInt((b+'0'.repeat(18)).slice(0,18));},formatEther=(w)=>{const a=w/10n**18n,b=(w%10n**18n).toString().padStart(18,'0').replace(/0+$/,'');return a+(b?'.'+b:'');},parseAbi=()=>[],createPublicClient=()=>({}),http=()=>({}),encodeFunctionData=()=>'',keccak256=()=>'',stringToHex=()=>'',getAddress=(a)=>a,isAddress=()=>true;").replace(/import \* as SM from[^;]+;/, 'const SM={};').replace(/^import [^;]+;$/gm, '');
const at = src.search(/^(async function |function )/m); const cut = src.slice(0, at > 0 ? at : src.length);
writeFileSync((process.argv[3] || (await import('node:os')).tmpdir() + '/admin-ladder.cut.mjs'), cut);
const m = await import((process.argv[3] || (await import('node:os')).tmpdir() + '/admin-ladder.cut.mjs')); let n = 0; const ok = (c, t) => { n++; if (!c) { console.log('FAIL', t); process.exitCode = 1; } };
ok(m.usdToEth('0.67', '1587.47') === '0.000422', 'usd ' + m.usdToEth('0.67', '1587.47'));
ok(m.usdToEth('0.67', '0') === null, 'no price');
const e = m.usdToEth(m.LADDER.usd, '1587.47'); ok(e === '0.000548', 'flat ' + e); ok(m.LADDER.freeFrom === 13 && m.LADDER.sovereignUsd === '0.87', 'rule');
const p = Array(9).fill(m.ethIn(e)), rows = m.buyerRows(p, m.LADDER.freeFrom, m.ethIn(e));
ok(rows.length === 14, 'rows'); ok(rows.slice(0, 12).every((r) => !r.free && r.wei === m.ethIn(e) && r.kind === 'sovereign from the mint'), '1 to 12 cost the same, sovereign');
ok(rows[12].free && rows[12].fee === m.ethIn(e) && rows[13].free, '13 and more are free, sovereign for the fee');
console.log(n + ' checks', process.exitCode ? 'FAILED' : 'passed');
