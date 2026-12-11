<?php http_response_code(404); __halt_compiler(); ?>
{
  "$what": "The ar.io name the overlord names page mints undernames of. The name token's id, owner and slot limit are read live from the ar.io registry on Solana; nothing here is trusted for them. rpc and ws are the Solana endpoints the page reads and sends through; they must accept calls from a browser, which the official public endpoint does not. Listing every record needs a scan these endpoints refuse, so the page falls back to arns-records.json (written by deploy/arns-bundle/records.mjs); each typed name is still read live. probe lists the gateways asked whether a pasted Arweave id exists; the first also opens it. names lists the names the page may be opened for with ?name=; without it the page is for name. watch lists the gateways asked, after a mint, whether they open the new name. turbo is the upload service a page is published through and the gateway its result is opened on; turboTest is ar.io's test service, used when the page is opened with ?turbo=test (files there are deleted after a few days, and minting to them is blocked). x402, under each, is the payment the page will sign for a large file: the network, the USDC contract and the receiver Turbo named when read on 2026-12-09; an offer that differs is refused. desk is the name desk (mindX, /names/arns/*) a wallet that cannot mint buys a name from, and x402 under it the payment the page will sign: an offer naming another network, token or receiver is refused. deskLocal is used only when the page runs on this computer and is opened with ?desk=local. follow is the Marketspace address the made landing page and the result card link to for the next steps of a name (mint.html for its iNFT, thot.html for its THOT); empty leaves them out.",
  "name": "overlord",
  "chain": "solana:mainnet",
  "rpc": "https://solana-rpc.publicnode.com",
  "ws": "wss://solana-rpc.publicnode.com",
  "gateway": "ar.io",
  "console": "https://console.ar.io/domains/overlord",
  "ttlSeconds": 900,
  "probe": [
    "turbo-gateway.com",
    "arweave.net"
  ],
  "names": [
    "overlord",
    "bankon",
    "dreamodus",
    "spintrade",
    "deltaverse"
  ],
  "watch": [
    "ar.io",
    "turbo-gateway.com"
  ],
  "appName": "OVERLORD-Names",
  "turbo": {
    "upload": "https://upload.ardrive.io",
    "payment": "https://payment.ardrive.io",
    "gateway": "turbo-gateway.com",
    "x402": {
      "network": "base",
      "chainId": 8453,
      "chainName": "Base",
      "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "payTo": "0x6A0A10FFD285c971B841bee8892878c0d583Bf67",
      "rpc": "https://base-rpc.publicnode.com",
      "explorer": "https://basescan.org"
    }
  },
  "turboTest": {
    "upload": "https://upload.services.ar-io.dev",
    "payment": "https://payment.services.ar-io.dev",
    "gateway": "ar-io.dev",
    "x402": {
      "network": "base-sepolia",
      "chainId": 84532,
      "chainName": "Base Sepolia",
      "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      "payTo": "0x9B13eb5096264B12532b8C648Eba4A662b4078ce",
      "rpc": "https://base-sepolia-rpc.publicnode.com",
      "explorer": "https://sepolia.basescan.org"
    }
  },
  "desk": {
    "url": "https://mindx.pythai.net",
    "x402": {
      "network": "eip155:8453",
      "chainId": 8453,
      "chainName": "Base",
      "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "payTo": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
      "rpc": "https://base-rpc.publicnode.com",
      "explorer": "https://basescan.org"
    }
  },
  "deskLocal": {
    "url": "http://127.0.0.1:8805",
    "x402": {
      "network": "eip155:8453",
      "chainId": 8453,
      "chainName": "Base",
      "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "payTo": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
      "rpc": "https://base-rpc.publicnode.com",
      "explorer": "https://basescan.org"
    }
  },
  "follow": "https://agenticplace.pythai.net/marketspace/"
}
