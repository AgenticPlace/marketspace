// SPDX-License-Identifier: Apache-2.0
// sign.mjs: the same steps as the page, signed by agent-8004 from its encrypted keystore. Test network only.
//   ~/agenticplace/keycreator/with-password.sh agent-8004 -- node testnet/sign.mjs --keystore <file> --password-file {PW} [--go]
// Without --go it shows the next step and signs nothing. Each step is tried with `cast call` or an estimate before it is sent, and its
// id is written down before it is waited for, so a stop never sends one twice. --rpc and --state are for a copy of the chain.
import { readFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { join, dirname } from 'node:path'; import { homedir } from 'node:os'; import { fileURLToPath } from 'node:url'; import { Run, problems } from './plan.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, S = JSON.parse(readFileSync(join(HERE, 'settings.json'), 'utf8')), cast = (...a) => execFileSync('cast', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000, maxBuffer: 1e8 }).trim(); S.rpc = arg('rpc', S.rpc); if (arg('ar')) S.arAddress = arg('ar');
const KEY = ['--keystore', arg('keystore'), '--password-file', arg('password-file')], R = new Run({ settings: S, file: arg('state', join(HERE, 'state/run.json')), out: process.env.FORGE_OUT || join(HERE, '../out'), verifierOut: process.env.PAIVERIFIER || join(homedir(), 'PAIbridge/out/verifier.sol/PAIVerifier.json') });
try {
  if (problems(S).length) throw new Error(problems(S).join('; ')); if (cast('chain-id', '--rpc-url', S.rpc) !== '84532') throw new Error('the node is not on Base Sepolia'); if (cast('wallet', 'address', ...KEY).toLowerCase() !== S.overlord.toLowerCase()) throw new Error('this keystore is not agent-8004');
  for (;;) {
    const rows = await R.steps(), s = rows.find((x) => x.tx); if (!s) { const w = rows.find((x) => !x.done); console.log(w ? `stops here: ${w.what} ${w.why}` : 'every step is done'); break; }
    let h = (R.st.sending || {})[s.id]; if (!h) {
      const gas = BigInt(cast('estimate', '--from', S.overlord, '--rpc-url', S.rpc, ...(s.tx.to ? [s.tx.to, s.tx.data] : ['--create', s.tx.data]))); console.log(`${s.what}\n  ${s.tx.to || 'a new contract'}, about ${gas} gas`); if (!process.argv.includes('--go')) { console.log('  nothing sent: run with --go'); break; }
      if (BigInt(s.tx.value) !== 0n) throw new Error('this signer sends no ETH'); h = cast('send', '--async', '--rpc-url', S.rpc, '--chain', '84532', '--gas-limit', String(gas * 12n / 10n), ...KEY, ...(s.tx.to ? [s.tx.to, s.tx.data] : ['--create', s.tx.data])); (R.st.sending ||= {})[s.id] = h; R.save();
    } await R.sent(s.id, h); console.log('  done', h, R.st.at[s.id] || '');
  }
} catch (e) { console.log('STOPPED', String(e.stderr || e.message).trim().slice(0, 500)); process.exitCode = 1; }
