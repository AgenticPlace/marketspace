# The testnet minters: kept for reference

Saved on 2026-12-15, when the marketspace moved its minters toward mainnet. Everything here ran on public testnets and
**still runs there**. This folder records what each minter is, where it lives, which page drove it and how it was
deployed, so it can be studied, re-run or compared after the live pages move to production.

The full list of our testnet contracts, with owners and evidence, is [`../proof.json`](../proof.json). The configs the
live pages read at the time of saving are copied into [`config/`](config/) unchanged.

The audit of this deployment, with the marketplace verdict for each token: [AUDIT.md](AUDIT.md).

## The minters

| Minter | Network | Contracts | Page | Config |
|---|---|---|---|---|
| **iNFT** (ERC-7857 agent token) | Hedera testnet (296) | iNFT_7857 `0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953`, Agency `0x7Da6…f4DD`, ERC6551Registry `0xB326…B788`, iNFTAccount `0x9f8D…1678` | `inft.html` | addresses in `www/inft.js` |
| **THOT** (a memory: content root, parent root, author) | Hedera testnet | THOT_v1 `0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6` | `thot.html`, `thot-lookup.html` | `www/inft.js`, `www/dnft.js` |
| **dNFT** (the iNFT's evolving state) | Hedera testnet | dNFTEvolution `0xE261103BF53a5e7A8c35546D4Ae797a515ba93b9`, iNFTEvolution `0xe740A0f4869032096d2A7F11a6F5C7495b74bA27`, iNFTAttributes `0xA840…4585` | `dnft.html` | `www/dnft.js` |
| **Agent identity** (ERC-8004) | Hedera testnet | IdentityRegistry `0x8004A818BFB912233c491871b3d84c89A494BD9e` (third party) | `register.html` | `www/register.js` |
| **Names under agenticplace.eth** | Sepolia | AgentNames `0x2ecb07c042c1058abe2285bbda30d7bd853bd19e` on UserRegistry `0x4191…eCa2` | `names.html` | [`config/name-mint.json`](config/name-mint.json) |
| **Names under bankon.eth** (test copy) | Sepolia | AgentNames `0x0410b4d0b73a54d0e6679d43e6aba68ea8fd43cc` on UserRegistry `0xA1b0…530c`; NameMarket `0xb6414f4bfc1718768d11f0f87445931eb2c0f90f` | `names.html`, `names-desk.html` | [`config/name-mint.json`](config/name-mint.json) |
| **Names paid in PAI** | Base Sepolia | NameEscrow `0xb51aee635743Ba1628faAbD833d08D2EfBBA614F`, mintPAI `0x5F703253C2002A239d4AE4121d287eD886a2A9FA` | `names-desk.html` | `www/names-escrow.js` |
| **PAI and the Drawbridge** | Base Sepolia and Hedera testnet | PAI / hbarPAI `0xeD02…59aE`, Drawbridge `0xA3c0…CDFaa`, CreditWell, Troll, Treasury, swapPAI | `pai.html` | `www/pai.js` |
| **AgentPass and the holder fee hook** | Unichain Sepolia (1301) | AgentPass `0xA39c…95a1C`, HolderSwapRouter `0x3baB…C221`, AgentHolderFeeHook `0x233A…5080` | `unichain.html` | [`config/hook.json`](config/hook.json) |
| **The agent tab of mindX names** | Hedera testnet (the names themselves are on mainnet) | iNFT, THOT, dNFT, iNFTEvolution as above | `mindx.html` | [`config/mindx-names.json`](config/mindx-names.json) (`agent`) |

Chains, RPCs and explorers the pages used: [`config/chains.json`](config/chains.json).

## State when saved (2026-12-15)

- **All 50 addresses in `proof.json` have code** (read on each network that day).
- **iNFT_7857 and THOT_v1 are verified on Sourcify** (exact or full match). Their verified source equals
  `contracts/inft4/src/` at that commit.
- **dNFTEvolution, iNFTEvolution and iNFTAttributes are not verified** on Sourcify.
- **The Sepolia names no longer resolve.** ENS redeployed its ENSv2 contracts on Sepolia (new ETHRegistry
  `0x8883ad83d864b980e4e59616064435a3e4e13da0`). agenticplace.eth and the test bankon.eth, with every subname above,
  exist only on the previous ETHRegistry `0xd4eb…a8b4`. The contracts still answer; the Universal Resolver no longer
  finds the names. Registering them again on the new deployment would revive them.
- Nothing here is audited. The iNFT4 audit record is `contracts/inft4/audit.json`.

## How they were deployed

| Minter | Script | Evidence |
|---|---|---|
| iNFT, THOT, Agency, TBA | `contracts/inft4` deploy (Create3d), signed by Claude's own testnet keystore | `hedera/deployments/296.json`, `296-agent-inft.json` |
| dNFT, Evolution, Attributes | `contracts/inft4` | `hedera/deployments/296-attributes.json` |
| AgentNames (agenticplace.eth, bankon.eth) | `ens/scripts/deploy-agent-names-sepolia.sh` | `ens/test/logs/2026-12-06/agent-names-sepolia-deploy.log`, `test/logs/2026-12-07/bankon-names-sepolia.log` |
| NameMarket | `ens/scripts` | `ens/test/logs/2026-12-07/name-market-sepolia.log` |
| PAI, Drawbridge | `bridge/drawbridge` | `bridge/drawbridge/deployments/testnet.json`, `test/logs/2026-12-05/bridge-redeploy-v2.log` |

No testnet key ever signs on mainnet. Mainnet contracts are signed by bankon.eth or by the holder of the name concerned.
