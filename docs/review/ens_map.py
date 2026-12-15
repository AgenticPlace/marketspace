#!/usr/bin/env python3
"""ens_map.py: the local map of ENS contracts.

Reads the official deployments page from the local mirror (~/ethglobal-refs, docs.ens.domains/learn/deployments),
asks each network whether code is present at every address, finds which files of this repository name the address,
adds this project's own ENS contracts from testnet/proof.json, and writes:
  ens/config/contracts.json        the map, for scripts
  docs/reference/ENS_CONTRACTS.md  the same, to read
Standard library only. Reads from public RPCs; sends nothing. Run by hand: python3 docs/review/ens_map.py
"""
import json, re, subprocess, sys, urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIRROR = Path.home() / 'ethglobal-refs/docs/docs.ens.domains/learn/deployments.txt'
SOURCE = 'https://docs.ens.domains/learn/deployments'
NETS = {
    'Mainnet (ENSv2)': ('mainnet', 'v2'), 'Mainnet (ENSv1)': ('mainnet', 'v1'),
    'Sepolia (ENSv2)': ('sepolia', 'v2'), 'Sepolia (Legacy)': ('sepolia', 'v1'),
}
# Read from the docs and the chain on 2026-12-15; re-check before relying on it.
SEPOLIA_NOTE = ('ENS redeployed its ENSv2 contracts on Sepolia (docs read 2026-12-15). The Sepolia rows under Ours were made on the previous '
                'deployment: agenticplace.eth and the test bankon.eth are registered only on the previous ETHRegistry (0xd4eb...a8b4), '
                'so the Universal Resolver no longer resolves them. Mainnet ENSv2 did not change.')
RPC = {'mainnet': 'https://ethereum-rpc.publicnode.com', 'sepolia': 'https://ethereum-sepolia-rpc.publicnode.com'}
SCAN = {'mainnet': 'https://etherscan.io/address/', 'sepolia': 'https://sepolia.etherscan.io/address/',
        'base-sepolia': 'https://sepolia.basescan.org/address/'}
# What a contract is for. Only the ones this project reads, calls or plans to call; the rest are listed without a note.
ROLE = {
    'Registry': 'ENSv1 registry: owner and resolver of every name',
    'Base Registrar': 'ENSv1 .eth registrar: the ERC-721 of each .eth name and its expiry',
    'ETH Registrar Controller (Latest)': 'ENSv1: registers and renews .eth names',
    'ETH Registrar Controller': 'ENSv1: registers and renews .eth names',
    'Name Wrapper': 'ENSv1: wraps a name as ERC-1155 with fuses and expiry; subnames are created here (setSubnodeRecord)',
    'Public Resolver': 'ENSv1: the default resolver for addresses and text records',
    'Universal Resolver': 'the one entry point for reads (same proxy as UpgradableUniversalResolverProxy)',
    'UpgradableUniversalResolverProxy': 'the one entry point for reads; do not pin its implementation',
    'ETHRegistrar': 'ENSv2: registers a .eth name (commit, wait, register), paid in a token',
    'ETHRegistry': 'ENSv2: the registry of .eth names',
    'RootRegistry': 'ENSv2: the root; getSubregistry("eth") gives the ETHRegistry',
    'VerifiableFactory': 'ENSv2: deploys each resolver and subname registry as a proxy at a predictable address',
    'PermissionedResolverImpl': 'ENSv2: the resolver implementation with roles per record',
    'UserRegistryImpl': 'ENSv2: the registry implementation a name holder uses for subnames',
    'UserRegistryFactory': 'ENSv2 mainnet: deploys a name\'s subname registry, the current way (mindx.eth\'s setup uses it)',
    'StandardRentPriceOracle': 'ENSv2: the price of a .eth name in the payment token',
    'UnlockedMigrationController': 'moves an unlocked wrapped ENSv1 name to ENSv2',
    'LockedMigrationController': 'moves a locked (CANNOT_UNWRAP) wrapped ENSv1 name to ENSv2',
    'MockUSDC': 'test money the Sepolia ETHRegistrar accepts',
    'PublicResolverV2': 'ENSv2: the shared public resolver',
}

def parse():
    lines = [l.strip() for l in MIRROR.read_text(errors='ignore').splitlines()]
    out, cur, i = [], None, 0
    while i < len(lines):
        l = lines[i]
        if l in NETS: cur = NETS[l]
        elif re.match(r'^[A-Z][A-Za-z0-9 ()]+ \((ENSv\d|Legacy)\)$', l) or l in ('Holesky', 'Other Networks'): cur = None if l not in NETS else cur
        m = re.fullmatch(r'0x[0-9a-fA-F]{40}', l)
        if cur and m:
            j = i - 1
            while j >= 0 and not lines[j]: j -= 1
            name = re.sub(r'ABI(Source)?$', '', lines[j]).strip()
            out.append({'network': cur[0], 'version': cur[1], 'name': name, 'address': l})
        i += 1
    return out

def code_present(net, addrs):
    body = [{'jsonrpc': '2.0', 'id': n, 'method': 'eth_getCode', 'params': [a, 'latest']} for n, a in enumerate(addrs)]
    res = {}
    for k in range(0, len(body), 20):
        req = urllib.request.Request(RPC[net], json.dumps(body[k:k + 20]).encode(), {'content-type': 'application/json', 'user-agent': 'ens-map'})
        for r in json.load(urllib.request.urlopen(req, timeout=40)):
            res[addrs[r['id']]] = len(r.get('result') or '0x') > 2
    return res

def used_by(addr):
    r = subprocess.run(['git', 'grep', '-il', addr, '--', 'ens', 'agent/src', 'agent/market.json', 'www/*.js', 'www/ens/*.js', 'uniswap', 'hedera/scripts'],
                       cwd=ROOT, capture_output=True, text=True)
    return [f for f in r.stdout.split() if not f.endswith('contracts.json') and '/logs/' not in f][:6]

def main():
    rows = parse()
    if len(rows) < 80: sys.exit('the mirror gave %d rows: check %s' % (len(rows), MIRROR))
    for net in RPC:
        live = code_present(net, [r['address'] for r in rows if r['network'] == net])
        for r in rows:
            if r['network'] == net: r['code'] = live.get(r['address'], False)
    for r in rows:
        r['usedBy'] = used_by(r['address']); r['role'] = ROLE.get(r['name'], '')
    proof = json.loads((ROOT / 'testnet/proof.json').read_text())
    ours = [c for c in proof['contracts'] if re.search(r'agenticplace\.eth|NameEscrow|mintPAI|AgentNames', c['name'])]
    planned = [
        {'name': 'NameDesk', 'source': 'ens/contracts/src/name_desk.sol', 'network': 'mainnet', 'status': 'not deployed',
         'role': 'registers an accepted yourname.bankon.eth through the Name Wrapper; needs bankon.eth wrapped and the holder\'s approval (see ens/HANDOFF_BANKON.md)'},
        {'name': 'NameMint', 'source': 'ens/contracts/src/name_mint.sol', 'network': 'mainnet', 'status': 'not deployed',
         'role': 'anyone mints yourname.bankon.eth by paying its price in one transaction; the Names page calls it (see ens/NAME_MINT.md)'},
        {'name': 'FreeNames', 'source': 'ens/contracts/src/free_names.sol', 'network': 'sepolia', 'status': 'not deployed',
         'role': 'the free tier of subnames served through CCIP-Read; rehearsed on a fork'},
        {'name': 'mindx.eth UserRegistry', 'source': 'deploy/mindx-names.json', 'network': 'mainnet', 'status': 'not deployed',
         'address': '0xD5821d21e2cF4d1B1819aCED75114d195eFb8335',
         'role': 'mindx.eth\'s subname registry, from UserRegistryFactory; step 1 of 9, signed by the holder of mindx.eth (see ens/MINDX_NAMES.md)'},
        {'name': 'AgentNames for mindx.eth', 'source': 'ens/contracts/src/agent_names.sol', 'network': 'mainnet', 'status': 'not deployed',
         'address': '0x9D4791db5FD2Ff0Fc0b9E7a74eF08D44B9C9FC07',
         'role': 'mints yourname.mindx.eth for its price; placed through Create3d at a fixed address; step 2 of 9'},
    ]
    now = datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
    out = {'$what': 'Every ENS contract on Ethereum and Sepolia from the official deployments page, whether code is present, and which files here name it; then this project\'s own ENS contracts. Generated by docs/review/ens_map.py.',
           '$source': SOURCE + ' (local mirror ~/ethglobal-refs)', 'checked': now, 'official': rows, 'ours': ours, 'planned': planned}
    (ROOT / 'ens/config/contracts.json').write_text(json.dumps(out, indent=1) + '\n')
    md = ['# ENS contracts: the map', '',
          'Every ENS contract on Ethereum and Sepolia as the [official deployments page](%s) lists it, checked on chain, with the files of this repository that name it. Then our own ENS contracts. Generated by `docs/review/ens_map.py` on %s; the same data for scripts is [`ens/config/contracts.json`](../../ens/config/contracts.json). Do not edit by hand.' % (SOURCE, now), '',
          'The scripts take the addresses they send to from [`ens/config/mainnet.json` and `sepolia.json`](../../ens/config/README.md), which `agentens.sh check` reads back from the chain. This map is the wider reference.', '']
    used = [r for r in rows if r['usedBy']]
    md += ['## The ones this project uses', '', '| Network | Contract | Address | For | Named in |', '|---|---|---|---|---|']
    for r in used:
        md.append('| %s %s | %s | [`%s`](%s%s) | %s | %s |' % (r['network'], r['version'], r['name'], r['address'], SCAN[r['network']], r['address'], r['role'], ', '.join('`%s`' % f for f in r['usedBy'][:3])))
    md += ['', '## Ours', '', '| Network | Contract | Address | Status | For |', '|---|---|---|---|---|']
    for c in ours:
        md.append('| %s | %s | [`%s`](%s%s) | %s | %s |' % (c['network'], c['name'], c['address'], SCAN.get(c['network'], ''), c['address'], c['status'], c['role']))
    for p in planned:
        where = '[`%s`](%s%s), from [`%s`](../../%s)' % (p['address'], SCAN[p['network']], p['address'], p['source'], p['source']) if p.get('address') else '[`%s`](../../%s)' % (p['source'], p['source'])
        md.append('| %s | %s | %s | %s | %s |' % (p['network'], p['name'], where, p['status'], p['role']))
    md += ['', SEPOLIA_NOTE]
    for (net, ver) in sorted(set(NETS.values())):
        part = [r for r in rows if (r['network'], r['version']) == (net, ver)]
        missing = [r['name'] for r in part if not r['code']]
        md += ['', '## %s, ENS%s: all %d' % (net.capitalize(), ver, len(part)), '']
        if ver == 'v1' and net == 'sepolia': md += ['The official page says these still exist on Sepolia but are no longer in use.', '']
        md += ['Code present at every address.' if not missing else 'No code found at: ' + ', '.join(missing) + '.', '', '| Contract | Address | For |', '|---|---|---|']
        for r in part:
            md.append('| %s | [`%s`](%s%s) | %s |' % (r['name'], r['address'], SCAN[net], r['address'], r['role']))
    (ROOT / 'docs/reference/ENS_CONTRACTS.md').write_text('\n'.join(md) + '\n')
    print('ens map: %d official (%d used here, %d without code), %d ours, %d planned' % (len(rows), len(used), sum(1 for r in rows if not r['code']), len(ours), len(planned)))
    return 0

if __name__ == '__main__': sys.exit(main())
