<?php http_response_code(404); __halt_compiler(); ?>
{
  "$what": "Machine twin of the step tables in deploy/OVERLORD_HANDOFF.md: each prepared live deployment as one request waiting for bankon.eth, step by step. Operator-only: it is not copied into www/. deploy/docroot/overlord/build.py wraps it for the server gate, and the OVERLORD page (www/overlord/overlord.js) asks the gate for it after sign-in and reads each step's state from the chains. A step is done only when its check reads so, or when it carries a transaction.",
  "updated": "2026-12-07",
  "rpc": {
    "1": ["Ethereum", "https://ethereum-rpc.publicnode.com", "ETH"],
    "10": ["Optimism", "https://mainnet.optimism.io", "ETH"],
    "137": ["Polygon", "https://polygon-bor-rpc.publicnode.com", "POL"],
    "8453": ["Base", "https://mainnet.base.org", "ETH"],
    "42161": ["Arbitrum One", "https://arb1.arbitrum.io/rpc", "ETH"],
    "84532": ["Base Sepolia", "https://sepolia.base.org", "ETH"],
    "296": ["Hedera testnet", "https://testnet.hashio.io/api", "HBAR"]
  },
  "requests": [
    {
      "id": "names",
      "title": "NameRegistry: our own registry for bankon.eth names",
      "asks": "bankon.eth",
      "target": "0x137B60cE0929E119bf8C9ECE6f9Ae131CfE88888",
      "ready": "Artifact, salt and a 135-check fork rehearsal exist. Not deployed. Not audited.",
      "record": "deploy/OVERLORD_HANDOFF.md, section 1",
      "steps": [
        { "n": 0, "signer": "anyone", "what": "Renew bankon.eth: the names resolve in ENS only while it lives",
          "undo": "n/a", "where": "done",
          "done": { "tx": "0x8dfb99f61884288eff79d35fcafceafd3aeba0d355ba24f67a976f67aaeb4f11", "link": "https://etherscan.io/tx/0x8dfb99f61884288eff79d35fcafceafd3aeba0d355ba24f67a976f67aaeb4f11", "note": "2026-12-07: registration ends 2030-01-20" } },
        { "n": 1, "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169", "what": "Deploy on a testnet first (Base Sepolia or Hedera testnet), run steps 2 to 4 there and mint one name",
          "undo": "The testnet copy stays; harmless", "where": "deployer", "chain": "84532",
          "check": { "kind": "code", "any": ["84532", "296"] } },
        { "n": 2, "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169", "what": "Deploy on Ethereum: Create3d.deploy(salt, code)",
          "undo": "No. The salt is spent on that chain; a mistake means a new salt and another address there", "where": "deployer", "chain": "1",
          "check": { "kind": "code", "all": ["1"] } },
        { "n": 3, "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169", "what": "Set the rate contract, prices, payee, reserved labels and the parent resolver",
          "undo": "Yes, each with the same call", "where": "deployer", "chain": "1",
          "check": { "kind": "call", "chain": "1", "data": "0xae90b213", "expect": "nonzero", "reads": "payee()" } },
        { "n": 4, "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169", "what": "Open the sale: setOpen(true)",
          "undo": "Yes: setOpen(false). Names already minted stay with their owners, permanently", "where": "deployer", "chain": "1",
          "check": { "kind": "call", "chain": "1", "data": "0xfcfff16f", "expect": "0x0000000000000000000000000000000000000000000000000000000000000001", "reads": "open()" } },
        { "n": 5, "signer": "0x5416", "signerNote": "the wallet where the wrapped bankon.eth sits (0x5416…2A99); bankon.eth's own address cannot sign this unless the name is moved to it first", "what": "setResolver(bankon.eth, registry) on the Name Wrapper. From this moment ENS resolves the names",
          "undo": "Yes: setResolver back to 0x231b…8E63", "where": "the Name Wrapper, from the holding wallet", "chain": "1",
          "check": { "kind": "call", "chain": "1", "to": "0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e", "data": "0x0178b8bf79c178642317fc2d61d186f3b412440f06590d8314f126362d6a88929a6cbe1a", "expect": "target", "reads": "the ENS registry's resolver(bankon.eth)" } },
        { "n": 6, "signer": "operator", "what": "Put the address in www/name-mint.json, upload it, mint one name from the Names page and read it back",
          "undo": "Yes", "where": "the site" },
        { "n": 7, "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169", "what": "Other chains, one at a time: Optimism, Polygon, Arbitrum One, Base",
          "undo": "No per chain, as step 2", "where": "deployer",
          "check": { "kind": "code", "all": ["10", "137", "42161", "8453"] } }
      ]
    }
  ],
  "notPrepared": [
    { "title": "Bridge: Drawbridge, Troll, Treasury and PAI", "why": "Independent audit still needed; LayerZero libraries and verifiers not pinned; no mainnet salts, artifact or fork rehearsal" },
    { "title": "iNFT4 suite and THOT", "why": "contracts/inft4/audit.json reads cleared: false (blockers B1 to B5)" }
  ]
}
