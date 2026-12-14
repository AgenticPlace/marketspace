#!/usr/bin/env bash
# vendor-viem.sh: rebuild src/viem.js, the local copy of viem the iNFT deployer imports (no other site is loaded).
#   deploy/docroot/overlord/vendor-viem.sh        needs agent/node_modules (viem 2.58.8) and bloxchain/node_modules (esbuild)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../../.."
V=$(node -p "require('./agent/node_modules/viem/package.json').version"); [ "$V" = 2.58.8 ] || { echo "viem is $V, not 2.58.8: check the page against it first"; exit 1; }
E=agent/.viem-entry.mjs; trap 'rm -f $E' EXIT
echo "export { createPublicClient, http, formatUnits, getAddress, keccak256, concat, slice, size, pad, toHex, encodeFunctionData, decodeFunctionResult, parseAbi, stringToHex, encodeAbiParameters, parseEther, formatEther, isAddress, getContractAddress } from 'viem';" > $E
bloxchain/node_modules/.bin/esbuild $E --bundle --format=esm --minify --target=es2022 --legal-comments=none \
  --banner:js="/* viem $V (MIT, github.com/wevm/viem), the functions the OVERLORD deployers use, bundled from agent/node_modules by esbuild $(bloxchain/node_modules/.bin/esbuild --version) on $(date -u +%F). Rebuild: deploy/docroot/overlord/vendor-viem.sh. Nothing here loads from another site. */" \
  --outfile=deploy/docroot/overlord/src/viem.js
