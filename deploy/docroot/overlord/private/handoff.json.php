<?php http_response_code(404); __halt_compiler(); ?>
{
  "$what": "Machine twin of the step tables in deploy/OVERLORD_HANDOFF.md: each prepared live deployment as one request waiting for bankon.eth, step by step. Operator-only: it is not copied into www/. deploy/docroot/overlord/build.py wraps it for the server gate, and the OVERLORD page (www/overlord/overlord.js) asks the gate for it after sign-in and reads each step's state from the chains. A step is done only when its check reads so, or when it carries a transaction.",
  "updated": "2026-12-15",
  "rpc": {
    "1": [
      "Ethereum",
      "https://ethereum-rpc.publicnode.com",
      "ETH"
    ],
    "10": [
      "Optimism",
      "https://mainnet.optimism.io",
      "ETH"
    ],
    "137": [
      "Polygon",
      "https://polygon-bor-rpc.publicnode.com",
      "POL"
    ],
    "8453": [
      "Base",
      "https://mainnet.base.org",
      "ETH"
    ],
    "42161": [
      "Arbitrum One",
      "https://arb1.arbitrum.io/rpc",
      "ETH"
    ],
    "84532": [
      "Base Sepolia",
      "https://sepolia.base.org",
      "ETH"
    ],
    "296": [
      "Hedera testnet",
      "https://testnet.hashio.io/api",
      "HBAR"
    ],
    "295": [
      "Hedera",
      "https://mainnet.hashio.io/api",
      "HBAR"
    ],
    "16661": [
      "0G Aristotle",
      "https://evmrpc.0g.ai",
      "0G"
    ],
    "1439": [
      "Injective testnet",
      "https://k8s.testnet.json-rpc.injective.network",
      "INJ"
    ],
    "1776": [
      "Injective",
      "https://sentry.evm-rpc.injective.network",
      "INJ"
    ],
    "43114": [
      "Avalanche C-Chain",
      "https://api.avax.network/ext/bc/C/rpc",
      "AVAX"
    ]
  },
  "requests": [
    {
      "id": "inft",
      "title": "iNFT suite, THOT, the agent companions and the THOT commitment registry, on Base, Ethereum, 0G Aristotle and Hedera",
      "asks": "bankon.eth",
      "target": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88",
      "ready": "Armed 2026-12-15 for a capped launch, with THOT_v3 and THlNK in place of THOT_v1. The same code ran on Base Sepolia the same day (contracts/inft4/testnet/base-sepolia.json). Rehearsed on copies of all four mainnets as bankon.eth (180 checks) and signed from the deployer page itself with a stand-in wallet (16 on Base; 17 where the factory is placed first). Not audited from outside: signing is the OVERLORD's acceptance of that. Pre-flight 2026-12-10: GO on Base, Ethereum (bankon.eth carries EIP-7702 delegated code there: accept or clear) and 0G. On Hedera bankon.eth held 488 HBAR on 2026-12-15, enough; run the pre-flight again. bankon.eth is owed the golden-ratio fee on the gas of each paid THOT and THlNK move. Launch values, seven salt labels and the three canonical tokens are provisional until confirmed.",
      "record": "deploy/OVERLORD_HANDOFF.md, section 3",
      "steps": [
        {
          "n": 1,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Base: Verify the list, then deploy the ten contracts and wire them (deployer steps 2 to 13). The Agency exists but cannot mint",
          "undo": "No for the deployments: the salts are spent, and the Agency's gas figures and fee floor are fixed. The wiring can be changed by bankon.eth",
          "where": "deployer",
          "tool": "launch",
          "chain": "8453",
          "check": {
            "kind": "code",
            "all": [
              "8453"
            ]
          }
        },
        {
          "n": 2,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Base: mint the three canonical tokens to bankon.eth (deployer steps 14 to 16)",
          "undo": "No. A content root is minted once",
          "where": "deployer",
          "tool": "launch",
          "chain": "8453",
          "check": {
            "kind": "call",
            "chain": "8453",
            "data": "0x9a154cb2b48ea09bf110478032f3ddd1dab2596d576ac18bc95a5cf2b0acaaaa895c2302",
            "expect": "0x0000000000000000000000000000000000000000000000000000000000000001",
            "reads": "iNFT.isRootUsed(the last canonical root)",
            "to": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88"
          }
        },
        {
          "n": 3,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Base: open the Agency by granting it MINTER_ROLE (deployer step 17). From here the public can buy, within the caps",
          "undo": "Yes: revokeRole, or pause the Agency",
          "where": "deployer",
          "tool": "launch",
          "chain": "8453",
          "check": {
            "kind": "call",
            "chain": "8453",
            "data": "0x91d148549f2df0fed2c77648de5860a4cc508cd0818c85b8b8a1ab4ceeef8d981c8956a600000000000000000000000077ae89c2042777ad87917922fb820d79f0619777",
            "expect": "0x0000000000000000000000000000000000000000000000000000000000000001",
            "reads": "iNFT.hasRole(MINTER_ROLE, Agency)",
            "to": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88"
          }
        },
        {
          "n": 4,
          "signer": "operator",
          "what": "Base: verify all ten sources on the explorer, the same day, and write the receipt (contracts/inft4/AFTER_SIGNATURE.md). The chain is not done before this",
          "undo": "Nothing to undo",
          "where": "the explorer"
        },
        {
          "n": 5,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Ethereum: Verify the list, then deploy the ten contracts and wire them (deployer steps 2 to 13). The Agency exists but cannot mint",
          "undo": "No for the deployments: the salts are spent, and the Agency's gas figures and fee floor are fixed. The wiring can be changed by bankon.eth",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "check": {
            "kind": "code",
            "all": [
              "1"
            ]
          }
        },
        {
          "n": 6,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Ethereum: mint the three canonical tokens to bankon.eth (deployer steps 14 to 16)",
          "undo": "No. A content root is minted once",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "check": {
            "kind": "call",
            "chain": "1",
            "data": "0x9a154cb2b48ea09bf110478032f3ddd1dab2596d576ac18bc95a5cf2b0acaaaa895c2302",
            "expect": "0x0000000000000000000000000000000000000000000000000000000000000001",
            "reads": "iNFT.isRootUsed(the last canonical root)",
            "to": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88"
          }
        },
        {
          "n": 7,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Ethereum: open the Agency by granting it MINTER_ROLE (deployer step 17). From here the public can buy, within the caps",
          "undo": "Yes: revokeRole, or pause the Agency",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "check": {
            "kind": "call",
            "chain": "1",
            "data": "0x91d148549f2df0fed2c77648de5860a4cc508cd0818c85b8b8a1ab4ceeef8d981c8956a600000000000000000000000077ae89c2042777ad87917922fb820d79f0619777",
            "expect": "0x0000000000000000000000000000000000000000000000000000000000000001",
            "reads": "iNFT.hasRole(MINTER_ROLE, Agency)",
            "to": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88"
          }
        },
        {
          "n": 8,
          "signer": "operator",
          "what": "Ethereum: verify all ten sources on the explorer, the same day, and write the receipt (contracts/inft4/AFTER_SIGNATURE.md). The chain is not done before this",
          "undo": "Nothing to undo",
          "where": "the explorer"
        },
        {
          "n": 9,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "0G Aristotle: Verify the list, then place the Create3d factory, then deploy the ten contracts and wire them (deployer steps 1 to 13). The Agency exists but cannot mint",
          "undo": "No for the deployments: the salts are spent, and the Agency's gas figures and fee floor are fixed. The wiring can be changed by bankon.eth",
          "where": "deployer",
          "tool": "launch",
          "chain": "16661",
          "check": {
            "kind": "code",
            "all": [
              "16661"
            ]
          }
        },
        {
          "n": 10,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "0G Aristotle: mint the three canonical tokens to bankon.eth (deployer steps 14 to 16)",
          "undo": "No. A content root is minted once",
          "where": "deployer",
          "tool": "launch",
          "chain": "16661",
          "check": {
            "kind": "call",
            "chain": "16661",
            "data": "0x9a154cb2b48ea09bf110478032f3ddd1dab2596d576ac18bc95a5cf2b0acaaaa895c2302",
            "expect": "0x0000000000000000000000000000000000000000000000000000000000000001",
            "reads": "iNFT.isRootUsed(the last canonical root)",
            "to": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88"
          }
        },
        {
          "n": 11,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "0G Aristotle: open the Agency by granting it MINTER_ROLE (deployer step 17). From here the public can buy, within the caps",
          "undo": "Yes: revokeRole, or pause the Agency",
          "where": "deployer",
          "tool": "launch",
          "chain": "16661",
          "check": {
            "kind": "call",
            "chain": "16661",
            "data": "0x91d148549f2df0fed2c77648de5860a4cc508cd0818c85b8b8a1ab4ceeef8d981c8956a600000000000000000000000077ae89c2042777ad87917922fb820d79f0619777",
            "expect": "0x0000000000000000000000000000000000000000000000000000000000000001",
            "reads": "iNFT.hasRole(MINTER_ROLE, Agency)",
            "to": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88"
          }
        },
        {
          "n": 12,
          "signer": "operator",
          "what": "0G Aristotle: verify all ten sources on the explorer, the same day, and write the receipt (contracts/inft4/AFTER_SIGNATURE.md). The chain is not done before this",
          "undo": "Nothing to undo",
          "where": "the explorer"
        },
        {
          "n": 13,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Hedera: Verify the list, then place the Create3d factory, then deploy the ten contracts and wire them (deployer steps 1 to 13). The Agency exists but cannot mint",
          "undo": "No for the deployments: the salts are spent, and the Agency's gas figures and fee floor are fixed. The wiring can be changed by bankon.eth",
          "where": "deployer",
          "tool": "launch",
          "chain": "295",
          "check": {
            "kind": "code",
            "all": [
              "295"
            ]
          }
        },
        {
          "n": 14,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Hedera: mint the three canonical tokens to bankon.eth (deployer steps 14 to 16)",
          "undo": "No. A content root is minted once",
          "where": "deployer",
          "tool": "launch",
          "chain": "295",
          "check": {
            "kind": "call",
            "chain": "295",
            "data": "0x9a154cb2b48ea09bf110478032f3ddd1dab2596d576ac18bc95a5cf2b0acaaaa895c2302",
            "expect": "0x0000000000000000000000000000000000000000000000000000000000000001",
            "reads": "iNFT.isRootUsed(the last canonical root)",
            "to": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88"
          }
        },
        {
          "n": 15,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Hedera: open the Agency by granting it MINTER_ROLE (deployer step 17). From here the public can buy, within the caps",
          "undo": "Yes: revokeRole, or pause the Agency",
          "where": "deployer",
          "tool": "launch",
          "chain": "295",
          "check": {
            "kind": "call",
            "chain": "295",
            "data": "0x91d148549f2df0fed2c77648de5860a4cc508cd0818c85b8b8a1ab4ceeef8d981c8956a600000000000000000000000077ae89c2042777ad87917922fb820d79f0619777",
            "expect": "0x0000000000000000000000000000000000000000000000000000000000000001",
            "reads": "iNFT.hasRole(MINTER_ROLE, Agency)",
            "to": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88"
          }
        },
        {
          "n": 16,
          "signer": "operator",
          "what": "Hedera: verify all ten sources on the explorer, the same day, and write the receipt (contracts/inft4/AFTER_SIGNATURE.md). The chain is not done before this",
          "undo": "Nothing to undo",
          "where": "the explorer"
        },
        {
          "n": 17,
          "signer": "operator",
          "what": "Wire the site, per finished chain: python3 deploy/wire_site.py inft <chainId> reads the ten contracts, the Agency's right to mint and its fee address from the chain and writes www/chains.json only if all hold. Upload that one file; the token pages then offer the chain",
          "undo": "Yes: publish the earlier files",
          "where": "the site"
        }
      ]
    },
    {
      "id": "mindxnames",
      "title": "yourname.mindx.eth: the subname minter, on Ethereum",
      "asks": "mindx.eth",
      "target": "0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b",
      "ready": "Armed 2026-12-16 on the launch page. One wallet signs them all: the one that holds mindx.eth. Rehearsed on a copy of Ethereum mainnet in a real browser (7 transactions, then the one that opens minting, then the lock). The operator set the prices on 2026-12-16; mindx.eth can change them later. Not audited from outside.",
      "record": "deploy/OVERLORD_HANDOFF.md, section 0",
      "steps": [
        {
          "n": 1,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "what": "Ethereum: create mindx.eth's own name registry (ENS's UserRegistry): the mindx.eth holder may mint names and manage the registry, the registrar may register names, and nobody can remove, redirect or upgrade them all",
          "undo": "No. The salt is spent; unattached, it changes nothing",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "list": "names",
          "check": {
            "kind": "code",
            "all": [
              "1"
            ],
            "target": "0xD5821d21e2cF4d1B1819aCED75114d195eFb8335"
          }
        },
        {
          "n": 2,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "what": "Ethereum: place the registrar SovereignNames through the Create3d factory",
          "undo": "No. The salt is spent; until mindx.eth is attached, its names resolve nowhere",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "list": "names",
          "check": {
            "kind": "code",
            "all": [
              "1"
            ],
            "target": "0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b"
          }
        },
        {
          "n": 3,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "what": "Ethereum: set the nine prices",
          "undo": "Yes, with the same call, by mindx.eth",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "list": "names",
          "check": {
            "kind": "call",
            "chain": "1",
            "to": "0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b",
            "data": "0xbc31c1c10000000000000000000000000000000000000000000000000000000000000008",
            "expect": "0x00000000000000000000000000000000000000000000000000016bcc41e90000"
          }
        },
        {
          "n": 4,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "what": "Ethereum: set the address that payments are redeemed to",
          "undo": "Yes, with the same call, by mindx.eth",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "list": "names",
          "check": {
            "kind": "call",
            "chain": "1",
            "to": "0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b",
            "data": "0xae90b213",
            "expect": "0x00000000000000000000000092d7795ef1e654543b15a3945abe9a6b620b4871"
          }
        },
        {
          "n": 5,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "what": "Ethereum: reserve the labels that are not for sale",
          "undo": "Yes, with the same call, by mindx.eth",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "list": "names",
          "check": {
            "kind": "call",
            "chain": "1",
            "to": "0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b",
            "data": "0x92698814f23ec0bb4210edd5cba85afd05127efcd2fc6a781bfed49188da1081670b22d8",
            "expect": "nonzero"
          }
        },
        {
          "n": 6,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "what": "Ethereum: tell the registry its name is mindx.eth",
          "undo": "Yes, with the same call, by the mindx.eth holder",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "list": "names",
          "check": {
            "kind": "call",
            "chain": "1",
            "to": "0xD5821d21e2cF4d1B1819aCED75114d195eFb8335",
            "data": "0x80f76021",
            "expect": "0x000000000000000000000000f60aba43e1f7f3dab1186ff03b561401c9df85e2000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000000056d696e6478000000000000000000000000000000000000000000000000000000"
          }
        },
        {
          "n": 7,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "what": "Ethereum: attach the registry to mindx.eth",
          "undo": "Yes, until step 9: setSubregistry to another registry, by the mindx.eth holder",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "list": "names",
          "check": {
            "kind": "call",
            "chain": "1",
            "to": "0xf60aba43e1f7f3dab1186ff03b561401c9df85e2",
            "data": "0x35af6216000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000056d696e6478000000000000000000000000000000000000000000000000000000",
            "expect": "0x000000000000000000000000d5821d21e2cf4d1b1819aced75114d195efb8335"
          }
        },
        {
          "n": "7b",
          "signer": "operator",
          "what": "Publish the registrar's source: python3 deploy/verify_sources.py names:1. The launch page opens minting only after it",
          "undo": "No. Published source stays public",
          "where": "your shell"
        },
        {
          "n": 8,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "what": "Ethereum: open minting",
          "undo": "Yes: setOpen(false). Names already minted stay",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "list": "names",
          "check": {
            "kind": "call",
            "chain": "1",
            "to": "0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b",
            "data": "0xfcfff16f",
            "expect": "nonzero"
          }
        },
        {
          "n": 9,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "what": "Ethereum: lock mindx.eth to this registry, for good, so that names can be made sovereign",
          "undo": "No. While mindx.eth stays registered, it can never be given another names registry",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "list": "names",
          "check": {
            "kind": "call",
            "chain": "1",
            "to": "0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b",
            "data": "0xcf309012",
            "expect": "nonzero"
          }
        }
      ]
    },
    {
      "id": "pythai",
      "title": "BANKON PYTHAI: the token, on Ethereum",
      "asks": "bankon.eth",
      "target": "0x1111114b410DbD1d47B874a211Df1BF025487999",
      "ready": "Armed 2026-12-09. Rehearsed on a copy of Ethereum mainnet as bankon.eth and signed from the deployer page with a stand-in wallet (one transaction, 2,243,305 gas). 25 tests. Not audited from outside. The salt label bankon.pythai.p0wtm (0x1111114b…7999) was chosen by the OVERLORD on 2026-12-10, and BANKON PYTHAI (symbol PYTHAI) confirmed as the token that represents PYTHAI. Ethereum only: the same address elsewhere would be a second supply.",
      "record": "deploy/OVERLORD_HANDOFF.md, section 4",
      "steps": [
        {
          "n": 1,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Ethereum: Verify the list, then deploy the token (deployer, list \"BANKON PYTHAI token\", step 2). The whole supply, 111,111.111111111111111111, is minted to bankon.eth",
          "undo": "No. The salt is spent and the supply is fixed",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "check": {
            "kind": "code",
            "all": [
              "1"
            ]
          },
          "list": "token"
        },
        {
          "n": 2,
          "signer": "operator",
          "what": "Verify the source on Etherscan the same day (contracts/bankon-pythai/standard-input/BankonPythai.json; constructor argument: bankon.eth)",
          "undo": "Nothing to undo",
          "where": "the explorer"
        }
      ]
    },
    {
      "id": "mastermind",
      "title": "MASTERMIND (MIND): the token, on Ethereum",
      "asks": "bankon.eth",
      "target": "0xDE35C92c9382d161B1212bd17537f48c4e2A75C0",
      "ready": "Armed 2026-12-14. Not deployed on any live chain. Rehearsed on a copy of Ethereum mainnet as bankon.eth and signed from the deployer page with a stand-in wallet (one transaction, 2,336,972 gas). 24 tests. Not audited from outside. The salt label deltaverse.mastermind.v1 and the chain are provisional until the OVERLORD confirms them. Ethereum only: the same address elsewhere would be a second supply.",
      "record": "deploy/OVERLORD_HANDOFF.md, section 5",
      "steps": [
        {
          "n": 1,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Ethereum: Verify the list, then deploy the token (deployer, list \"MASTERMIND token (MIND)\", step 2). The whole supply, 221,200,200, is minted to bankon.eth, which controls the contract",
          "undo": "No. The salt is spent and the supply is fixed",
          "where": "deployer",
          "tool": "launch",
          "chain": "1",
          "check": {
            "kind": "code",
            "all": [
              "1"
            ]
          },
          "list": "mind"
        },
        {
          "n": 2,
          "signer": "operator",
          "what": "Verify the source on Etherscan the same day (contracts/mastermind-token/standard-input/MasterMind.json; constructor arguments: bankon.eth, then the zero address)",
          "undo": "Nothing to undo",
          "where": "the explorer"
        }
      ]
    },
    {
      "id": "bridge",
      "title": "Bridge and PAI: Drawbridge, Troll, Treasury, PAI and the CreditWell, on Base and Hedera",
      "asks": "bankon.eth",
      "target": "0x0a52b5fD272eB4dd988B54233D24B9328c1C01AD",
      "ready": "Rehearsed 2026-12-07 on copies of Base and Hedera mainnet, signed from the deployer page itself (14 and 15 transactions). Not audited from outside. On Hedera bankon.eth holds 10 HBAR; deploying needs about 50 and each return fare 57.8.",
      "record": "deploy/OVERLORD_HANDOFF.md, section 2",
      "steps": [
        {
          "n": 1,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Base, day one: deploy the five contracts, propose the lane to Hedera, set limits and delivery gas, propose the verifiers (deployer steps 2 to 11)",
          "undo": "No for the deployments: the salts are spent. The lane and verifiers can be cancelled or frozen before they are switched on",
          "where": "deployer",
          "chain": "8453",
          "check": {
            "kind": "code",
            "all": [
              "8453"
            ]
          }
        },
        {
          "n": 2,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Hedera, day one: place Create3d, deploy the four contracts, create the hbarPAI token (35 HBAR), propose the lane to Base and the verifiers (deployer steps 1 to 11)",
          "undo": "No for the deployments and the token",
          "where": "deployer",
          "chain": "295",
          "check": {
            "kind": "code",
            "all": [
              "295"
            ]
          }
        },
        {
          "n": 3,
          "signer": "anyone",
          "what": "Base, a day later: apply the verifiers, switch the lane on, fund the moat from the fare quoted then (deployer steps 12 to 15)",
          "undo": "No: a lane can be frozen for good, never switched off and on",
          "where": "deployer",
          "chain": "8453",
          "check": {
            "kind": "call",
            "chain": "8453",
            "to": "0x0576DB780BBD5CC74B8A97E80e61f4890aE0a640",
            "data": "0xf7cd45fb",
            "expect": "nonzero",
            "reads": "Troll.moat()"
          }
        },
        {
          "n": 4,
          "signer": "anyone",
          "what": "Hedera, a day later: apply the verifiers, switch the lane on, fund the moat (deployer steps 12 to 15)",
          "undo": "No, as step 3",
          "where": "deployer",
          "chain": "295",
          "check": {
            "kind": "call",
            "chain": "295",
            "to": "0x0576DB780BBD5CC74B8A97E80e61f4890aE0a640",
            "data": "0xf7cd45fb",
            "expect": "nonzero",
            "reads": "Troll.moat()"
          }
        },
        {
          "n": 5,
          "signer": "operator",
          "what": "Cross 1 USDC each way and read it back; then put the addresses in the site's bridge configuration, upload, and take the Testnet label off the bridge and PAI pages",
          "undo": "Yes",
          "where": "the site"
        }
      ]
    },
    {
      "id": "scientific",
      "title": "SCIEN·TIFIC: five more chains, on Injective, 0G Aristotle, Hedera, Polygon and Avalanche",
      "asks": "bankon.eth",
      "target": "0x99999923fAb5D50Df0F3b2F89a49d18EC82Bea79",
      "ready": "Armed 2026-12-14. The same call that is live on Ethereum, Optimism, Base and Arbitrum One, byte for byte, so the address is the same. One signature per chain; each chain stands alone and can be signed in any order. Rehearsed on copies of all six networks and signed from the deployer page with a stand-in wallet. Every live network also answered a dry run with this address. Not audited from outside. Each chain mints its own full supply, 2^256-1, as the first four did.",
      "record": "deploy/OVERLORD_HANDOFF.md, section 6",
      "steps": [
        {
          "n": 1,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Injective testnet, the rehearsal with test coins: Verify the list, then deploy SCIEN·TIFIC (deployer, list \"SCIEN·TIFIC, further chains\"). about 0.0002 test INJ; bankon.eth holds 1",
          "undo": "No. The address is spent on that chain and the supply is fixed",
          "where": "deployer",
          "tool": "inft",
          "chain": "1439",
          "check": {
            "kind": "code",
            "all": [
              "1439"
            ]
          },
          "list": "scien"
        },
        {
          "n": 2,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "0G Aristotle: Verify the list, then deploy SCIEN·TIFIC (deployer, list \"SCIEN·TIFIC, further chains\"). about 0.003 0G",
          "undo": "No. The address is spent on that chain and the supply is fixed",
          "where": "deployer",
          "tool": "inft",
          "chain": "16661",
          "check": {
            "kind": "code",
            "all": [
              "16661"
            ]
          },
          "list": "scien"
        },
        {
          "n": 3,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Hedera: Verify the list, then deploy SCIEN·TIFIC (deployer, list \"SCIEN·TIFIC, further chains\"). about 1.4 HBAR",
          "undo": "No. The address is spent on that chain and the supply is fixed",
          "where": "deployer",
          "tool": "inft",
          "chain": "295",
          "check": {
            "kind": "code",
            "all": [
              "295"
            ]
          },
          "list": "scien"
        },
        {
          "n": 4,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Polygon: Verify the list, then deploy SCIEN·TIFIC (deployer, list \"SCIEN·TIFIC, further chains\"). about 0.21 POL",
          "undo": "No. The address is spent on that chain and the supply is fixed",
          "where": "deployer",
          "tool": "inft",
          "chain": "137",
          "check": {
            "kind": "code",
            "all": [
              "137"
            ]
          },
          "list": "scien"
        },
        {
          "n": 5,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Avalanche C-Chain: Verify the list, then deploy SCIEN·TIFIC (deployer, list \"SCIEN·TIFIC, further chains\"). about 0.006 AVAX",
          "undo": "No. The address is spent on that chain and the supply is fixed",
          "where": "deployer",
          "tool": "inft",
          "chain": "43114",
          "check": {
            "kind": "code",
            "all": [
              "43114"
            ]
          },
          "list": "scien"
        },
        {
          "n": 6,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Injective: Verify the list, then deploy SCIEN·TIFIC (deployer, list \"SCIEN·TIFIC, further chains\"). about 0.0002 INJ. bankon.eth holds none: send it a little INJ first",
          "undo": "No. The address is spent on that chain and the supply is fixed",
          "where": "deployer",
          "tool": "inft",
          "chain": "1776",
          "check": {
            "kind": "code",
            "all": [
              "1776"
            ]
          },
          "list": "scien"
        },
        {
          "n": 7,
          "signer": "operator",
          "what": "Verify the source on each explorer the same day (contracts/scientific/standard-input/Scientific.json; constructor argument: bankon.eth), then add each chain to agent/recognition.json, agent/access.json and agent/destinations.json so its holders are recognised",
          "undo": "Nothing to undo",
          "where": "the explorers, then the sign-in server"
        }
      ]
    },
    {
      "id": "x402infra",
      "title": "x402 plumbing on 0G Aristotle and Injective: DelegationManager (owner mindx.eth), bankon.eth's account code on 0G, the x402 Permit2 proxy on Injective",
      "asks": "mindx.eth",
      "target": "0xFE379DBD5C406bF694Bb8C2a5adb9C6819412Adb",
      "ready": "Armed 2026-12-14. Upstream's audited creation code, only the owner changed to mindx.eth. Rehearsed 16/16 on copies of both networks. Fund mindx.eth first: about 0.021 0G and 0.0005 INJ.",
      "record": "contracts/x402-infra/README.md",
      "steps": [
        {
          "n": 1,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "signerNote": "mindx.eth",
          "what": "0G Aristotle: DelegationManager, owner mindx.eth. Send to the CREATE2 proxy with the data in contracts/x402-infra/calls/calls.json",
          "undo": "No. The address is spent on that chain; mindx.eth can pause the DelegationManager",
          "where": "a wallet holding mindx.eth",
          "chain": "16661",
          "check": {
            "kind": "code",
            "target": "0xFE379DBD5C406bF694Bb8C2a5adb9C6819412Adb",
            "all": [
              "16661"
            ]
          }
        },
        {
          "n": 2,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "signerNote": "mindx.eth",
          "what": "0G Aristotle: EIP7702StatelessDeleGator on that DelegationManager (for bankon.eth on 0G). Send to the CREATE2 proxy with the data in contracts/x402-infra/calls/calls.json",
          "undo": "No. The address is spent on that chain; mindx.eth can pause the DelegationManager",
          "where": "a wallet holding mindx.eth",
          "chain": "16661",
          "check": {
            "kind": "code",
            "target": "0x0886C312829497f362272aB9d63cE7Fc9849B7Dc",
            "all": [
              "16661"
            ]
          }
        },
        {
          "n": 3,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "signerNote": "mindx.eth",
          "what": "Injective: x402ExactPermit2Proxy at its usual address (no owner). Send to the CREATE2 proxy with the data in contracts/x402-infra/calls/calls.json",
          "undo": "No. The address is spent on that chain",
          "where": "a wallet holding mindx.eth",
          "chain": "1776",
          "check": {
            "kind": "code",
            "target": "0x402085c248EeA27D92E8b30b2C58ed07f9E20001",
            "all": [
              "1776"
            ]
          }
        },
        {
          "n": 4,
          "signer": "0x92d7795EF1e654543b15a3945ABe9a6B620b4871",
          "signerNote": "mindx.eth",
          "what": "Injective: DelegationManager, owner mindx.eth (smart accounts only: Injective ignored 7702 in a test). Send to the CREATE2 proxy with the data in contracts/x402-infra/calls/calls.json",
          "undo": "No. The address is spent on that chain; mindx.eth can pause the DelegationManager",
          "where": "a wallet holding mindx.eth",
          "chain": "1776",
          "check": {
            "kind": "code",
            "target": "0xFE379DBD5C406bF694Bb8C2a5adb9C6819412Adb",
            "all": [
              "1776"
            ]
          }
        }
      ]
    },
    {
      "id": "names",
      "title": "NameRegistry: our own registry for bankon.eth names",
      "asks": "bankon.eth",
      "target": "0x137B60cE0929E119bf8C9ECE6f9Ae131CfE88888",
      "ready": "SUPERSEDED 2026-12-15: the subname minter is mindx.eth (the request above). Kept for the record; do not sign unless the OVERLORD reopens it. Armed 2026-12-07: the deployer page ran all nine transactions on a fork of Ethereum (8 as bankon.eth, 1 as the wallet holding the wrapped name) and the 135-check rehearsal passed again. Not deployed. Not audited. bankon.eth holds 0.0059 ETH: enough at a quiet gas price; 0.02 ETH removes the risk.",
      "record": "deploy/OVERLORD_HANDOFF.md, section 1",
      "steps": [
        {
          "n": 0,
          "signer": "anyone",
          "what": "Renew bankon.eth: the names resolve in ENS only while it lives",
          "undo": "n/a",
          "where": "done",
          "done": {
            "tx": "0x8dfb99f61884288eff79d35fcafceafd3aeba0d355ba24f67a976f67aaeb4f11",
            "link": "https://etherscan.io/tx/0x8dfb99f61884288eff79d35fcafceafd3aeba0d355ba24f67a976f67aaeb4f11",
            "note": "2026-12-07: registration ends 2030-01-20"
          }
        },
        {
          "n": 1,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Deploy on a testnet first (Base Sepolia or Hedera testnet), run steps 2 to 4 there and mint one name",
          "undo": "The testnet copy stays; harmless",
          "where": "deployer",
          "chain": "84532",
          "check": {
            "kind": "code",
            "any": [
              "84532",
              "296"
            ]
          }
        },
        {
          "n": 2,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Deploy on Ethereum: Create3d.deploy(salt, code)",
          "undo": "No. The salt is spent on that chain; a mistake means a new salt and another address there",
          "where": "deployer",
          "chain": "1",
          "check": {
            "kind": "code",
            "all": [
              "1"
            ]
          }
        },
        {
          "n": 3,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Set the rate contract, prices, payee, reserved labels and the parent resolver",
          "undo": "Yes, each with the same call",
          "where": "deployer",
          "chain": "1",
          "check": {
            "kind": "call",
            "chain": "1",
            "data": "0xae90b213",
            "expect": "nonzero",
            "reads": "payee()"
          }
        },
        {
          "n": 4,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Open the sale: setOpen(true)",
          "undo": "Yes: setOpen(false). Names already minted stay with their owners, permanently",
          "where": "deployer",
          "chain": "1",
          "check": {
            "kind": "call",
            "chain": "1",
            "data": "0xfcfff16f",
            "expect": "0x0000000000000000000000000000000000000000000000000000000000000001",
            "reads": "open()"
          }
        },
        {
          "n": 5,
          "signer": "0x5416",
          "signerNote": "the wallet where the wrapped bankon.eth sits (0x5416…2A99); bankon.eth's own address cannot sign this unless the name is moved to it first",
          "what": "setResolver(bankon.eth, registry) on the Name Wrapper. From this moment ENS resolves the names",
          "undo": "Yes: setResolver back to 0x231b…8E63",
          "where": "the Name Wrapper, from the holding wallet",
          "chain": "1",
          "check": {
            "kind": "call",
            "chain": "1",
            "to": "0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e",
            "data": "0x0178b8bf79c178642317fc2d61d186f3b412440f06590d8314f126362d6a88929a6cbe1a",
            "expect": "target",
            "reads": "the ENS registry's resolver(bankon.eth)"
          }
        },
        {
          "n": 6,
          "signer": "operator",
          "what": "Run python3 deploy/wire_site.py names: it reads the registry, the sale and the ENS step from Ethereum and writes www/name-mint.json only if all hold. Upload it with www/eth.html, link eth.html from the Names page, mint one name there and read it back",
          "undo": "Yes",
          "where": "the site"
        },
        {
          "n": 7,
          "signer": "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169",
          "what": "Other chains, one at a time: Optimism, Polygon, Arbitrum One, Base",
          "undo": "No per chain, as step 2",
          "where": "deployer",
          "check": {
            "kind": "code",
            "all": [
              "10",
              "137",
              "42161",
              "8453"
            ]
          }
        }
      ]
    }
  ],
  "notPrepared": [
    {
      "title": "BankonPAI basket",
      "why": "its review holds 27 defect proofs that have not been triaged"
    },
    {
      "title": "THOTSeal and THOTRails",
      "why": "THOTSeal (the private field) runs on Base Sepolia; its oracle's operator is not chosen. THOTRails has no v3 deployment. Section 3 ships THOT_v3 and THlNK"
    },
    {
      "title": "iNFT4 v4.4.0 on a public testnet",
      "why": "the Hedera testnet suite (296) is the earlier Agency and has not been replaced"
    }
  ]
}
