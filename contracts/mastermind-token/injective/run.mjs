// run.mjs: prove Create3d and an MTS token on Injective's live state, without sending anything.
//   cd contracts/mastermind-token/injective && forge build && node run.mjs
// One eth_call per network. A state override puts src/Probe.sol at bankon.eth's address for that call only, so the
// addresses are the ones bankon.eth would get. What it found, and what it means: ~/injective/docs/multimv.md.
// Bank.sol, BankERC20.sol and FixedSupplyBankERC20.sol are InjectiveLabs/solidity-contracts at fcb5129, unedited.
import {readFileSync} from 'fs'; import {createRequire} from 'module'; const q=createRequire(new URL('../../../agent/package.json',import.meta.url)); const {encodeFunctionData,decodeFunctionResult,keccak256,toHex,encodeAbiParameters,parseEther}=q('viem'); import {createHash} from 'crypto';
const A=JSON.parse(readFileSync(new URL('out/Probe.sol/Probe.json',import.meta.url))), fac=JSON.parse(readFileSync(new URL('../../artifacts/create3d/Create3d.json',import.meta.url)));
const OV='0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169', init=fac.bytecode?.object??fac.bytecode??fac.creationCode;
const mods=['distribution','exchange','gov','fee_collector','bonded_tokens_pool','auction','insurance','peggy','erc20','evm','tokenfactory','mint'];const blocked=mods.map(u=>'0x'+createHash('sha256').update(u).digest('hex').slice(0,40));
const data=encodeFunctionData({abi:A.abi,functionName:'run',args:[keccak256(toHex('deltaverse.create3d.v1')),init,blocked]});
for(const [n,u] of [['mainnet 1776','https://sentry.evm-rpc.injective.network'],['testnet 1439','https://k8s.testnet.json-rpc.injective.network']]){
 const bn=await (await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_blockNumber',params:[]})})).json();
 const j=await (await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_call',params:[{from:'0x00000000000000000000000000000000000A11CE',to:OV,data,gas:toHex(60000000)},'latest',{[OV]:{code:A.deployedBytecode.object,balance:toHex(parseEther('20'))}}]})})).json();
 console.log('==',n,'block',Number(bn.result)); if(j.error){console.log(JSON.stringify(j.error).slice(0,900));continue}
 for(const r of decodeFunctionResult({abi:A.abi,functionName:'run',data:j.result}))console.log(r.k+(r.k==='transfer to module'?' '+mods[Number(r.n)]:''),'|',r.v,'|',/address|hash/.test(r.k)?toHex(r.n):r.n.toString());
}
