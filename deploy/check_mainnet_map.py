#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""check_mainnet_map.py: read the chains and say whether docs/main/mainnet.json tells the truth. Reads only.

  python3 deploy/check_mainnet_map.py      exits 1 when a contract called live holds no code, or one called planned or
                                           superseded holds some, or the prefix minter's settings are not as written"""
import json, sys, time, urllib.request
from pathlib import Path
M = json.loads((Path(__file__).resolve().parents[1] / 'docs/main/mainnet.json').read_text()); bad = []; n = 0
def rpc(chain, method, params):
    for attempt in range(4):
        try:
            req = urllib.request.Request(M['chains'][chain]['rpc'], json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params}).encode(), {'content-type': 'application/json', 'user-agent': 'check-mainnet-map'})
            r = json.load(urllib.request.urlopen(req, timeout=25))
            if 'result' in r: return r['result']
        except Exception: pass
        time.sleep(1.5 * (attempt + 1))
    raise SystemExit(f'no answer from {M["chains"][chain]["name"]}; nothing concluded')
has = lambda chain, a: len(rpc(chain, 'eth_getCode', [a, 'latest'])) > 2
def say(ok, text):
    global n; n += 1; print(('ok   ' if ok else 'NOT  ') + text); bad.append(text) if not ok else None
for g in M['groups']:
    for c in g['contracts']:
        for chain in [g['chain']] + g.get('alsoOn', []):
            code = has(chain, c['address']); live = g['state'] == 'live'
            say(code == live, f'{c["name"]} on {M["chains"][chain]["name"]}: {"code" if code else "no code"}, the map says {g["state"]}')
        if c.get('testnetAddress'):
            for chain in g['testnet']['chains']: say(has(chain, c['testnetAddress']), f'{c["name"]} on {M["chains"][chain]["name"]}: live on the test network')
R = next(c['address'] for g in M['groups'] for c in g['contracts'] if c['id'] == 'sovereign-names'); S = M['signers']
call = lambda sel: rpc('1', 'eth_call', [{'to': R, 'data': sel}, 'latest'])
addr = lambda sel: '0x' + call(sel)[-40:]
for what, sel, want in [('open', '0xfcfff16f', 1), ('locked', '0xcf309012', 1)]: say(int(call(sel), 16) == want, f'the prefix minter is {what}')
for what, sel, who in [('payee', '0xae90b213', 'bankon.eth'), ('controller', '0xf77c4791', 'mindx.eth'), ('holder', '0xe534155d', 'mindx.eth')]:
    say(addr(sel).lower() == S[who]['address'].lower(), f'the prefix minter\'s {what} is {who}')
print(f'\n{n} read, {len(bad)} not as written'); sys.exit(1 if bad else 0)
