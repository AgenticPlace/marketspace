#!/usr/bin/env bash
# standard-input.sh: write the explorer's Standard-Json-Input for every contract of the suite, from this tree.
#   script/standard-input.sh        (from contracts/inft4)   ->  standard-input/<Contract>.json
# Reads and writes files only. The address given to forge is not looked up; it only names the output.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."; mkdir -p standard-input
for a in src/iNFT_7857.sol:iNFT_7857 src/THOT_v3.sol:THOT_v3 src/THlNK.sol:THlNK src/THOTSeal.sol:THOTSeal src/Agency.sol:Agency src/ERC6551Registry.sol:ERC6551Registry \
  src/iNFTAccount.sol:iNFTAccount src/iNFTEvolution.sol:iNFTEvolution src/dNFTEvolution.sol:dNFTEvolution \
  src/iNFTAttributes.sol:iNFTAttributes src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol:THOTCommitmentRegistry; do
  n=${a##*:}
  forge verify-contract --show-standard-json-input 0x0000000000000000000000000000000000000001 "$a" >"standard-input/$n.json"
  python3 -c "import json,sys;d=json.load(open('standard-input/$n.json'));s=d['settings'];print(f'$n: {len(d[\"sources\"])} sources, optimizer {s[\"optimizer\"]}, evm {s.get(\"evmVersion\")}, viaIR {s.get(\"viaIR\")}')"
done
