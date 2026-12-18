# operator_todo.md: what the OVERLORD (bankon.eth, the operator) must do

Updated 2026-12-04; section H2 added 2026-12-09. **Deadline: Sun Dec 6 2026, 12:00 EST = 17:00 UTC** (the ROADMAP plans to submit by 16:00 UTC to keep a margin).
Steps are listed in critical-path order. Each one says **who** acts, the **exact command** or link, what it **costs**, and what it **unlocks**.
Claude records each result afterwards: `testnet/proof.json`, then `python3 docs/review/testnet_proof.py`, then the docs.

**Rules that stay in force**
- Claude never holds the bankon.eth key. Every bankon.eth signature is yours.
- Each mainnet tx, upload, VPS change or outward post needs its own OK. One OK never covers a batch.
- Never paste a key, password or mnemonic into the chat or onto a command line. The vault supplies them (`vault/agentvault.py`).
- Two ways to run anything marked **OK**:
  - **Ask Claude.** Your message must name the action, for example "register agent-8004 in ERC-8004". A bare "proceed" is refused.
  - **Run it yourself.** Type it with `!` in front, so the output lands in the session.
- Every `node --import tsx` command runs **from `agent/`**. tsx doesn't resolve from the repo root.

Key addresses

| What | Value | Link |
|---|---|---|
| agent-8004 (Hedera) | `0.0.11711769` = `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` | [HashScan](https://hashscan.io/testnet/account/0.0.11711769) |
| Ledger topic (HCS) | `0.0.11711903` | [HashScan](https://hashscan.io/testnet/topic/0.0.11711903) · [mirror](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11711903/messages) |
| bankon.eth (OVERLORD) | `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` | holds every role on the testnet suite; `addr(bankon.eth)` on mainnet |
| bankon.eth NameWrapper holder (mainnet) | `0x54165AdA93FA752cfec95F3f3bAE2676D3752A99` | signs every parent-side ENS step for bankon.eth ([ens/PLAN.md §6a](ens/PLAN.md)) |
| agent-8004's ERC-8004 identity | **agentId 222** | `ownerOf(222)` = agent-8004 |
| agent-8004's iNFT / TBA | iNFT_7857 **#1** / `0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459` | [token](https://hashscan.io/testnet/contract/0.0.11718625) · bound to agentId 222 |
| Bloxchain relayer K (broadcaster) | `blox-relayer` `0xB10cB75dF2287a56a2811F7fDB196e7860463F80` | created 2026-12-03 on your OK; vault keystore, password sealed; funded 0.05 ETH, [tx 0xe529…7253](https://sepolia.etherscan.io/tx/0xe529e1e35968690bc8745e344503624a1b948e9790fa5756ffd0806e06407253) |
| iNFT_7857 / Agency | `0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953` / `0x7Da6A164D9B2ED2Fbc9841947C9e90FF4CFaf4DD` | [iNFT](https://hashscan.io/testnet/contract/0.0.11718625) · [Agency](https://hashscan.io/testnet/contract/0.0.11718629) |
| ERC-8004 IdentityRegistry (296) | `0x8004A818BFB912233c491871b3d84c89A494BD9e` | [HashScan](https://hashscan.io/testnet/contract/0x8004A818BFB912233c491871b3d84c89A494BD9e) |
| Everything on chain, checked live | [docs/status/TESTNET_PROOF.md](docs/status/TESTNET_PROOF.md) | `python3 docs/review/testnet_proof.py` |

---

## A. Hedera identity (today, agent-8004's own key, ≈ 4 HBAR)

### A1. ✅ DONE 2026-12-03: agent-8004 registered in ERC-8004 as **agentId 222**
- Register tx [`0x33a6…8b5b`](https://hashscan.io/testnet/transaction/1796334693.496870856); `setAgentURI` tx `0x092d…de2d`. Total 2.62 HBAR.
- `ownerOf(222)` and `getAgentWallet(222)` both return agent-8004.
- Log: `test/logs/2026-12-03/erc8004-register-send.log`.

What was run, for the record:
- **Who:** Claude on your explicit OK ("register agent-8004 in ERC-8004"), or you.
- **Dry run already passes:** `test/logs/2026-12-03/erc8004-register-dryrun.log`. The file is 1,537 bytes; the transaction needs 1,435,811 gas.
- **Commands:**
  ```sh
  cd agent && AGENT_ACCOUNT_ID=0.0.11711769 ../vault/.venv/bin/python ../vault/agentvault.py run-with-key --agent agent-8004 -- node --import tsx src/signerd.ts &
  cd agent && node --import tsx src/tools/erc8004-register.ts --send
  ```
- **Unlocks:**
  - the `agentId`, written to `hedera/deployments/296-erc8004.json`;
  - `bindAgentId` (A2);
  - the ENSIP-25 record (C3);
  - `markets/config.json`.
- **Web view:** [www/register.html](www/register.html), live status and file preview. It deliberately has no send button for agent-8004.
- **OVERLORD view:** [OVERLORD_HANDOFF.md → Hedera testnet](contracts/inft4/OVERLORD_HANDOFF.md#hedera-testnet-296-handed-off-and-agent-8004s-registration-agenticplace-2026-12-03). bankon.eth signs nothing for A1 or A2; its part is the OK.

### A2. ✅ DONE 2026-12-03: iNFT_7857 **#1** owned by agent-8004, TBA `0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459`, bound to agentId 222
- createAgency [`0x26a3…1fc1`](https://hashscan.io/testnet/transaction/1796336065.809960718), then releaseAgent, createAccount and bindAgentId.
- Cost: 1.68 HBAR in fees, plus the φ fee of 0.0324 HBAR to bankon.eth (0.0.11711689). The other half of what was sent came back as the refund.
- Log: `test/logs/2026-12-03/agentmint-broadcast.log`.

What was run, for the record:
- **Who:** Claude on your OK ("mint agent-8004's iNFT"), or you.
- **No bankon.eth signature is needed.** `Agency.createAgency` has no role check (`contracts/inft4/src/Agency.sol:166`). Agency holds MINTER_ROLE. The φ fee of 3,236,066 tinybar goes to bankon.eth.
- **Dry run already passes:** it simulates agency #1 and token #1, at 810,945 gas. See `test/logs/2026-12-03/agentmint-dryrun.log`.
- **Fork rehearsal passes 15/15:** the whole broadcast ran on a fork of 296 with the agent impersonated. The TBA lands at `0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459`. See `test/logs/2026-12-03/agentmint-fork.log`.
- **Commands:**
  ```sh
  python3 -I hedera/agentmint.py status
  python3 -I hedera/agentmint.py mint --broadcast   # createAgency → releaseAgent → ERC6551 createAccount (→ bindAgentId if A1 is done)
  python3 -I hedera/agentmint.py bind --broadcast   # only if A1 happened after A2. One-shot: the binding can never be changed
  ```
- **Unlocks:**
  - the tokenId and TBA in `markets/config.json` and `ens/agents/agent-8004.json`;
  - the ENSIP-28 TBA consent (C4).

### A3. Optional: the owner's HBAR allowance to the agent (the "owner-held budget")
- **Who:** you, from the owner's wallet. Owner keys are never Claude's.
- **Command:**
  ```sh
  hcli hbar allowance --amount 200 --spender 0.0.11711769 --owner <owner> --key-manager local_encrypted
  ```
- **Then:** tell Claude the owner id. Claude sets `policy.allowance.owner` and does a live draw with a `fund` ledger line.

## B. Funding (faucets: you, in a browser)

| # | What | To | Link | Unlocks |
|---|---|---|---|---|
| B1 | ✅ **done**: 1 ETH from bankon.eth, [tx 0x0f13…db6d](https://sepolia.etherscan.io/tx/0x0f13b8ad09b680629f7dcb699fc1ba10d5317c7dab341cc7d9690c8c49fddb6d) · Sepolia ETH (≈ 0.05) | agent-8004 `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` | [ethglobal.com/faucet](https://ethglobal.com/faucet) | ENS (C) |
| B2 | ✅ **done 2026-12-04**: 0.40 ETH on Base Sepolia from you; your 10 Sepolia USDC moved to Base Sepolia by Circle CCTP (9.999 USDC, `test/logs/2026-12-04/cctp-usdc-sepolia-to-base.log`) · Base Sepolia ETH + Circle testnet USDC | `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0`, and a second test account for the self-test buy | [ethglobal.com/faucet](https://ethglobal.com/faucet) · [faucet.circle.com](https://faucet.circle.com) | Base USDC rail self-test, bridge, hook |
| B3 | 0G Galileo gas | `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` | 0G testnet faucet (check the 0G docs) | bridge branch (E) |
| B4 | More testnet HBAR if it drops below ~400 | `0.0.11711769` | [portal.hedera.com/faucet](https://portal.hedera.com/faucet) (signed in: up to 1,000 testnet HBAR every 24 hours) · [docs](https://docs.hedera.com/learn/getting-started/testnet-faucet) | hbarPAI + SaucerSwap pool (~350 HBAR planned) |

- **Balance now:** 974.83 HBAR. That covers A, D and F.
- **Second testnet account** (for the self-test buy, roadmap 2.1): creating it needs your OK, or create it yourself at [portal.hedera.com](https://portal.hedera.com/register).

## C. ENS on Sepolia
✅ **C1 DONE 2026-12-03:** agenticplace.eth is registered to agent-8004 until 2027-12-03 (register tx [`0x9503…b4dd`](https://sepolia.etherscan.io/tx/0x9503403159b9ee2b5ee5b43422fbc86449575ec558797b21d6d02889767eb4dd); all 7 txs are verified in TESTNET_PROOF.md). ✅ **C2 DONE 2026-12-03:** **agent-8004.agenticplace.eth** resolves. Its 10 records are verified, and it is linked both ways with ERC-8004 agentId 222 (resolver tx [`0x7377…d857`](https://sepolia.etherscan.io/tx/0x7377875d6e053a11e0f731bcc0b68b2d1e654ec22df228e2206203962471d857)). **Left:** C4, the TBA consent plus a `records` update; then the spawn/prune demo.
- **Operator on Sepolia:** agent-8004 (testnet: its own key).
- **Cost:** registration is 8.000021 MockUSDC, which the tool mints, plus gas.
- **Docs:** [ens/PLAN.md](ens/PLAN.md) · [ens/README.md](ens/README.md).
- **Simulations pass:** `test/logs/2026-12-03/ens-sepolia-simulate.log`.

```sh
export RPC=https://ethereum-sepolia-rpc.publicnode.com NAME=agenticplace.eth AGENT=agent-8004
S=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0; PW=$(mktemp); chmod 600 $PW
vault/.venv/bin/python vault/agentvault.py password-to --agent agent-8004 --out $PW
# C1  (OK) register agenticplace.eth: resolver, UserRegistry, commit, 60 s wait, register, setParent
ens/scripts/agentens.sh parent --mint-mock --broadcast --keystore bankon-vault/keystore/agent-8004 --password-file $PW --sender $S
# C2  ✅ DONE 2026-12-03: agent-8004.agenticplace.eth, its own resolver with 10 records, the subname, delegation (verified)
ens/scripts/agentens.sh agent --broadcast --keystore bankon-vault/keystore/agent-8004 --password-file $PW --sender $S
shred -u $PW
# C5  read every record back (Claude can run this, read-only)
ens/scripts/agentens.sh verify
```

- **C3:** after A1, Claude writes the agentId into `ens/agents/agent-8004.json`. Then you OK `agentens.sh records --broadcast …` (same flags as C2).
- **C4 ✅ DONE 2026-12-03:** the TBA consent was signed by agent-8004, the iNFT holder. It is valid through the TBA's ERC-1271 on 296; a wrong signature is refused. `records` wrote 11 records [`0x486f…8d11`](https://sepolia.etherscan.io/tx/0x486f53c3de91cb5fa7abc13a22e38a8a7fe763678a738e51c5b0c27a37978d11).
- **Demo for the video:** spawn and prune `agent-2` (`agentens.sh agent` then `prune`), each with an OK.

## D. Hosting and revenue (Hedera prize: third-party revenue is required)

| # | Who | Step | Link / command |
|---|---|---|---|
| D1 | **you decide, then OK** | Host the agent: A) VPS `168.231.126.58` under systemd + TLS, or B) a tunnel for the demo. Public host planned: `https://agents.agenticplace.pythai.net` (already in the ERC-8004 file and ENS records) | Proof: `curl -i https://agents.agenticplace.pythai.net/signal` returns `402` with `payment-required`. Local proof today: `test/run/agent-server-live.sh` 8/8 |
| D2 | you (DNS) | Point `agents.agenticplace.pythai.net` at the host | Hostinger DNS (hPanel) |
| D3 | **OK** | Move signerd and the vault to the host; the key stays in the vault | roadmap 2.1 |
| D4 | **you** | Post [docs/project/ANNOUNCEMENT.md](docs/project/ANNOUNCEMENT.md) in the ETHGlobal Discord, the partner channels and the agent directory | Claude fills in the live URL first |
| D5 | **OK** each | Buy from ≥ 2 other teams' x402 agents: `curl -X POST 127.0.0.1:8403/buy -d '{"url":"<their endpoint>"}'` (within the caps) | spend lines on HCS |
| D6 | Claude | Track inbound payments from accounts that aren't ours (aim 3+) | ledger topic |

## E. Uniswap v4 hook (no longer needs B2)
1. **Decide** the hook chain. Both funded options are rehearsed, 12/12 each (`test/run/hook-fork.sh`, logs `test/logs/2026-12-03/hook-fork.log` and `hook-fork-unichain.log`). The whole path cost about 0.000006 ETH of gas on the fork.
   - **Unichain Sepolia** is Uniswap's own chain. ✅ Funded 2026-12-03: 0.0666 ETH from bankon.eth to agent-8004, [tx 0xb640…817f](https://unichain-sepolia.blockscout.com/tx/0xb640bcc956fdbc4bdcc08ea556f51c95fd7e70f8542005008e0be891c72b817f), verified in TESTNET_PROOF.md.
   - **Sepolia:** agent-8004 holds ~1 ETH there, and its ENS names live there.
   - Base Sepolia (needs B2) also works.
2. **Decide:** deploy THOT there through Create3d, or use an honestly labelled stand-in ERC-20.
3. **OK** each of these:
   - deploy THOT or the stand-in;
   - mine the salt (low bits `0x1080`), then deploy `AgentHolderFeeHook` and `HolderSwapRouter` (`uniswap/hook/script/DeployAgentHolderFeeHook.s.sol`);
   - initialise a dynamic-fee pool and add liquidity;
   - make two swaps, one holder and one non-holder.
   - Commands: `uniswap/hook/script/PoolAndSwap.s.sol` (`CreatePool`, then `Swap` twice). On the fork, the fee charged was 1618 pips for the non-holder and 618 for the holder, read from the PoolManager's `Swap` event.
4. **You:** submit [developers.uniswap.org/hackathon-feedback](https://developers.uniswap.org/hackathon-feedback) with the link to [FEEDBACK.md](FEEDBACK.md), after Claude marks it final.

## F. Bridge, hbarPAI and the DeFi action (needs B2, B3)
1. **Done 2026-12-05:** the bridge no longer uses RoyalT. The Tfee (the troll fee) goes to the Treasury, which only bankon.eth redeems from; nothing has to be pinned before mainnet. agent-8004 deploys.
   - ✅ **Owner decided (2026-12-04): the HITL governed account.** On Base Sepolia it is `0x2B18…cBa2`, the same address as on Sepolia (Bloxchain's factory is there; mint 16.16M gas, fits Base's 16.78M cap). The deploy configures everything, then hands over (`BRIDGE_OWNER`). Rehearsed on a fork: `test/logs/2026-12-04/drawbridge-hitl-owner-fork.log`, FINDINGS 28.
   - ✅ **Decided (2026-12-04): guardian = bankon.eth on every chain; Hedera owner = bankon.eth** (`0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`).
     - Base Sepolia: `BRIDGE_OWNER=0x2B18…cBa2 BRIDGE_GUARDIAN=0x10f7…D169`.
     - Hedera testnet: `BRIDGE_OWNER=0x10f7…D169 BRIDGE_OWNER_IS_EOA=1 BRIDGE_GUARDIAN=0x10f7…D169`. To act there, bankon.eth's key signs on Hedera testnet (MetaMask with chain 296); its Hedera account is created by the first HBAR sent to that address.
   - ✅ **Base governed account minted 2026-12-04** (your "OK, mint the Base governed account"): [tx 0xfe0e…9dad](https://base-sepolia.blockscout.com/tx/0xfe0e7ccae9ddc89f9e70f31e77994a6c96099619aea04c0c4c55abed119e9dad), `0x2B18…cBa2`, owner agent-8004 for now, recovery bankon.eth.
   - **Handoff, OK each** ([TECHNICAL.md §13](bridge/drawbridge/TECHNICAL.md#13-governance-the-hitl-governed-account-and-the-handoff); the page's *Governance and handoff* panel ticks each from chain):
     2. ✅ fund relayer K on Base Sepolia: done 2026-12-04, 0.01 ETH, [tx 0x9066…464c](https://base-sepolia.blockscout.com/tx/0x906602893d33f4f430d5f78c93f8427d367d72230b57a2424a6dd5342d99464c);
     3. guard batch: whitelist the Drawbridge's seven owner functions ("OK, Base guard batch");
     4. role batch ("OK, Base role batch");
     5. `Drawbridge.transferOwnership(0x2B18…cBa2)` ("OK, hand the Base bridge to the governed account");
     6. **you sign** from bankon.eth on Base Sepolia: to `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2`, data `0x538cdba8`, value 0 from any wallet on Base Sepolia (chain 84532), gas limit 2,000,000; `www/hitl.html` signs on Sepolia only for now;
     7. agent-8004 approves at once via K ("OK, approve the Base handover").
2. ✅ **Done 2026-12-04** (your "deploy the bridge"): Create3d bootstrapped on Base Sepolia; the bridge deployed on Base Sepolia (interim owner agent-8004, guardian bankon.eth) and Hedera testnet (owner and guardian bankon.eth; hbarPAI = HTS 0.0.11740529); Base ↔ Hedera lanes active; source verified (Sourcify 9/9, Blockscout 5/5). Record: `bridge/drawbridge/deployments/README.md`. Still open: 0G (Create3d + deploy), and handing Base ownership to the governed account once it is set up there.
3. ✅ **Done 2026-12-04:** one crossing each way, Base → Hedera and Hedera → Base, then redeemed to USDC; both closed (`test/logs/2026-12-04/drawbridge-live-crossings.log`). Open: 0G ↔ Hedera (message only). Both directions run from the Drawbridge page (`www/drawbridge/`, the From/To Bridge card). Proof is in [LayerZero Scan](https://testnet.layerzeroscan.com).
4. **OK** each:
   - the hbarPAI/WHBAR SaucerSwap pool, `cd agent && node --import tsx src/tools/pool-setup.ts` (dry run by default; ~215 HBAR, refunded if unused, plus ~65 HBAR liquidity);
   - one real sweep, `cd agent && node --import tsx src/tools/sweep.ts --execute`.
- **Docs:** [bridge/DESIGN.md](bridge/DESIGN.md) · [bridge/SAUCERSWAP.md](bridge/SAUCERSWAP.md) · [docs/reference/HEDERA_DEPLOY.md](docs/reference/HEDERA_DEPLOY.md).

## F1. swapPAI and the Treasury on Base Sepolia
- ✅ **Done 2026-12-05** (your OK: "deploy"): Treasury `0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3` and swapPAI `0x88695F29e3A56F38411C27b1a9b03eC9C6854797`, source verified, tested live each way (`test/logs/2026-12-05/swap-pai-live.log`). The bridge page now offers *Redeem as ETH* and *Pay with ETH*.
- **Yours:** only bankon.eth can take the φ fees out: `Treasury.redeem(<to>, <amount>)` on Base Sepolia. Nobody else can, and that right cannot be moved. If the bankon.eth key is lost, the fees stay there.
- **Closed 2026-12-05:** the bridge was redeployed, and its Troll now pays 38.2% of each Tfee to the Treasury (new address `0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3`, on Base and on Hedera). bankon.eth redeems with `redeem(to, amount)`, and can pass the right on with `offerOverlord(next)`; `next` must call `acceptOverlord()`. The first deployment's RoyalT and Treasury hold a fraction of a cent each.
- **Open:** hand the redeployed bridge to its owners. Both are owned by agent-8004 for now (guardian bankon.eth). Hedera: one `transferOwnership(bankon.eth)`. Base: one more whitelist batch in the governed account `0x2B18…cBa2`, then `transferOwnership`. Say the word and agent-8004 does both.

## F2. PAI on a live network (mainnet): how the peg starts

**You do not need to put in 1 USDC to start it.** A new CreditWell holds 0 USDC and 0 PAI exist; that is already 1:1. The peg is two lines of code ([`credit_well.sol`](bridge/drawbridge/src/credit_well.sol)): `deposit` takes USDC and mints `usdcIn × 1e12` PAI; `redeem` burns PAI and pays `paiIn ÷ 1e12` USDC. Nothing else mints except the bridge, which burns the same amount on the other chain. The well has no owner, no fee and no pause. Shown step by step in `test/logs/2026-12-05/pai-peg-fork.log` and on the site's PAI page.

A first deposit of 1 USDC is still worth doing, as a test that the live deployment works. It is not a requirement, and it is yours to redeem.

**Nothing below is deployed.** Each step is its own OK and its own signature.

1. **Decide first (one-way):**
   - **The USDC address.** It is written into the CreditWell at deployment and can never be changed. Use Circle's native USDC on Base, `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`. **Check it yourself against Circle's own page** before signing; a wrong address makes a well that is worthless forever.
   - **The fee sink** is the Treasury (section F1): its OVERLORD is fixed at deployment to the address in `config/*.json` `overlord`; check it before a mainnet deploy.
   - **Who deploys.** The addresses depend on the deployer through Create3d. If bankon.eth deploys, the mainnet addresses differ from the testnet ones.
   - **Audit.** The bridge has in-house tests and attacks only. Real money behind the bridge is your call.
2. **Write `bridge/drawbridge/config/mainnet.json`** (Claude; copied from `config/testnet.json`): Base 8453 with the USDC above, Hedera 295 with no well, the LayerZero mainnet endpoints and DVNs read from LayerZero's own deployment list, the lane limits, the lane delay.
3. **Rehearse on forks** of Base and Hedera mainnet (Claude, no key): the whole deploy with `BRIDGE_CONFIG=config/mainnet.json`, then deposit, cross, cross back, redeem. The predicted addresses are recorded.
4. **Deploy on Base** (you sign): `forge script script/DeployDrawbridge.s.sol` with `BRIDGE_CONFIG=config/mainnet.json`, from a Ledger or keystore. The script refuses if there is no code at the USDC address and checks the well's wiring after.
5. **Deploy on Hedera** (you sign): the same script on chain 295. The hbarPAI adapter creates the hbarPAI token; that costs HBAR.
6. **Open the lanes** (you sign, both chains): peers, enforced options, limits. A new lane waits out the lane delay before it carries anything.
7. **Fill both moats** (you): ETH to the Troll on Base, HBAR to the Troll on Hedera, so the bridge can pay for confirmations.
8. **Verify the source** on BaseScan, HashScan and Sourcify (Claude).
9. **First deposit, as the test** (you sign, two transactions on Base): `USDC.approve(<CreditWell>, 1000000)`, then `CreditWell.deposit(1000000, <your address>)`. 1,000,000 units is 1 USDC. Then read: `USDC.balanceOf(<CreditWell>)` = 1000000 and `PAI.totalSupply()` = 1000000000000000000. That is 1:1.
10. **Prove the way out:** `CreditWell.redeem(1000000000000000000, <your address>)` returns the 1 USDC and both figures go back to 0. Or cross it to Hedera and back first.
11. **Point the site at mainnet** (Claude, then an upload OK): the addresses in the bridge page, the PAI page and `deployments/`.

**What the peg does not protect against:** USDC itself (Circle can freeze an address; USDC can lose its own peg), and a fault in the bridge, which is the token's second minter. hbarPAI is redeemed only by crossing back to Base.

## G. Web uploads (OK each, Hostinger shared hosting)
- **Upload `/markets/`** once A1 and A2 have filled `markets/config.json`. See [markets/README.md](markets/README.md#upload-checklist-the-operator-approves-each-upload-nothing-here-uploads-by-itself).
  ```sh
  cd markets && sha256sum index.html app.js style.css config.json | tee /tmp/markets.sha256
  cd ~/mindX/AgenticPlace && python3 live-sync/tools/hpanel.py put agenticplace.pythai.net \
    ~/agenticplace/markets/index.html markets/index.html ~/agenticplace/markets/app.js markets/app.js \
    ~/agenticplace/markets/style.css markets/style.css ~/agenticplace/markets/config.json markets/config.json
  ```
  Then check each live URL's sha256 against `/tmp/markets.sha256`.
- **`www/`:** `faq.html`, `roadmap.html`, `register.html` and `register.js`, uploaded the same way to the site root (or `/agenticmarkets/`, your choice).

## H. Mainnet bonus (only if A–F finish by Dec 5 night)
- **OK per tx:** Hedera mainnet agent account, HCS topic, and the suite through Create3d.
- **bankon.eth subnames, and subname minting as a service** (your decision, 2026-12-03). The full facts and steps are in [ens/PLAN.md §6a](ens/PLAN.md). Each step below is signed by the holder wallet **`0x54165AdA…2A99`**, not `0x10f7…`, and each is its own OK:
  1. **Choose the mode.** *Managed* uses fuses 0: you can revoke, and no lock is needed. *Soulbound* is the registrar default and needs step 2.
  2. **Soulbound only:** lock bankon.eth with `NameWrapper.setFuses(namehash("bankon.eth"), 1)`, which burns `CANNOT_UNWRAP`. **This is one-way.** The name is then lost at expiry plus grace if it isn't renewed.
  3. **Renew bankon.eth.** Registration ends around 2027-01-20, and a subname can't outlive its parent.
  4. **Deploy** `BankonSubnameRegistrar` and its resolver, oracle, gate and router (`~/mindX/openagents/bankoneth/contracts/`). Claude rehearses this on a mainnet fork first.
  5. **Authorise the registrar:** `NameWrapper.setApprovalForAll(<registrar>, true)` from `0x5416…2A99`.
  6. **Mint `agent-8004.bankon.eth`** (`registerAgentSubname`). Then `setAgentURI` on agentId 222 to add it.
  7. **The service:** `BankonDomainHosting.enroll(...)` for each external owner's Locked name. The owner gets `ownerShareBps` of each sale.
- **ENSv2:** the prize is judged on ENSv2, and bankon.eth on mainnet is a NameWrapper (v1) name. The ENSv2 existing-name path isn't written yet (ens/PLAN.md §6). The Sepolia name stays the ENSv2 demo.

## H2. The iNFT suite and BANKON PYTHAI on mainnet (armed 2026-12-09; every step is your signature)

The whole of it, with costs and the one-way doors: [deploy/OVERLORD_HANDOFF.md](deploy/OVERLORD_HANDOFF.md), sections 3 and 4.

- **Decide first** (section 3, "Open decisions"):
  1. Go without an outside audit, or wait. Signing is your written acceptance.
  2. bankon.eth carries EIP-7702 delegated code on Ethereum: accept it or clear it before signing there.
  3. `iNFTEvolution` cannot cite a THOT_v1 memory: ship the companions as prepared, or hold three of them for THOT_v2.
  4. Confirm or change what is provisional: six salt labels and the token's, the Agency's fee floors and caps (the floor is for good), the three canonical tokens.
- **Fund:** Hedera needs about 45 HBAR on bankon.eth (it holds 10). Ethereum's 0.0059 ETH covers today's price with little room.
- **Sign, one chain at a time, Base first:** `python3 deploy/local.py`, open `http://127.0.0.1:8790/overlord/inft.html`, connect bankon.eth, Verify, then arm and launch each step. Stop before step 16 to keep the Agency closed. The token: the same page with `?list=token`, Ethereum.
- **The same day:** explorer verification and the receipt, [contracts/inft4/AFTER_SIGNATURE.md](contracts/inft4/AFTER_SIGNATURE.md). Claude can run those on your OK; they sign nothing.
- **Uploads, OK each:** the gated deployer (`deploy/docroot/overlord/`, built, not uploaded) and, after a deployment, the site wiring.

## H3. Bloxchain governed account (ParticleCS), [bloxchain/DESIGN.md](bloxchain/DESIGN.md)
- ✅ **Done 2026-12-03:**
  - relayer key K `blox-relayer` `0xB10c…3F80` created;
  - resolver key name `agent-status` chosen.
- **Rehearsal:** done, 61/61 on an anvil fork of Sepolia; steps 7–8 rehearsed again 2026-12-03 (`test/logs/2026-12-03/bloxchain-handover-fork.log`).
- ✅ **Confirmed 2026-12-03:** you sign plain Sepolia transactions from bankon.eth `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`. ✅ **K funded**, [tx 0xe529…7253](https://sepolia.etherscan.io/tx/0xe529e1e35968690bc8745e344503624a1b948e9790fa5756ffd0806e06407253). You sign three of them:
  - step 7, `transferOwnershipRequest()` on the account;
  - demo 3, `cancelTimeLockExecution(S1)`;
  - demo 3, `approveTimeLockExecution(S2)`, after 24 h.
- **Your console:** `www/hitl.html`, with these steps:
  1. connect bankon.eth;
  2. sign in, which is free;
  3. use the handover request, Cancel and Approve buttons.

  For WalletConnect it needs a free Reown project ID in `www/hitl.config.json` (`{"walletConnectProjectId": "…"}`). It's public, and creating the Reown account is up to you. Browser wallets work without it.
- **The site, since 2026-12-04:** the landing (`www/index.html`) is the drawbridge and one button; `www/drawbridge/` is the bridge alone (Connect wallet on the card, no sign-in needed); `www/diagnostics/` has the live checks; **`www/overlord/` is your page**: roles, the handoff with a button for step 6, pending requests with Approve and Cancel, and the guardian brake. Buttons enable only for the wallet that holds the role.
- **Sign-in and recognition:** every page shares one **CONNECT** button in the header (login333); the bridge does not need it. It recognises bankon.eth from ENS for both your wallets: `0x5416…` owns the name, and `0x10f7…` has it as its primary name.
  - **To go live:**
    1. **pick the host for login333.** It runs on the agent server, or on its own as `npx tsx src/login-server.ts`; set `LOGIN333_DOMAIN` and `LOGIN333_SECRET`;
    2. **OK an upload** of `www/` to `public_html/marketspace/`, and **not** to the site root, where the live `/register` is a different page;
       - after the upload, add `Sitemap: https://agenticplace.pythai.net/marketspace/sitemap.xml` to the host's own `/robots.txt` (crawlers read robots.txt only at the root), and check a shared link with a card preview tool. If the site is served anywhere else, change `SITE` in `docs/review/seo.py` and rebuild;
    3. on the pages, set `<meta name="login333">` to the host from step 1.
- **Then OK each real transaction in turn:**
  1. ✅ fund K, 0.05 ETH from agent-8004 (done);
  2. ✅ mint (done, [tx 0x75f7…709a](https://sepolia.etherscan.io/tx/0x75f78208e74cdccb60f7af02bdaa3790685a5a44444be7768d51ebdc2e61709a), account `0x2B18…cBa2`);
  3. ✅ fund the account (done, [tx 0x66d4…7aa5](https://sepolia.etherscan.io/tx/0x66d48869546e5728198cc28e61e0de7d58195a8671054ba1c70ecc7d76047aa5));
  4. ✅ guard batch (done, [tx 0xedd8…dd17](https://sepolia.etherscan.io/tx/0xedd88b21ba22dd9aff72587921b84a6c0718a1af679a3b555e204a286e45dd17));
  5. ✅ role batch (done, [tx 0xbf6e…3cff](https://sepolia.etherscan.io/tx/0xbf6e44b28b8146218792041da81522f0a47d083863191ef9f9738edcb3753cff));
  6. ✅ grantSetterRoles, the resolver grant (done, [tx 0x770f…8f86](https://sepolia.etherscan.io/tx/0x770f987e663cec331da9552516afc97fd0ef55011d6a961af2607e1f7cb18f86));
  7. ⏳ **you sign: the handover request** from bankon.eth. Ready now:
     - **console, locally:** start the two servers (`cd agent && LOGIN333_DOMAIN=127.0.0.1:8090 LOGIN333_URI=http://127.0.0.1:8090 npx tsx src/login-server.ts`, and `cd www && python3 -m http.server 8090 --bind 127.0.0.1`), open **http://127.0.0.1:8090/hitl.html** (127.0.0.1, not localhost; a local login333 answers a page on any local port and names that port in the message, so the site may be served on another port than 8090), **CONNECT** as bankon.eth, sign the free message, then **Request ownership handover** in section 3 and confirm in the wallet;
     - **or any wallet:** Sepolia, to `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2`, data `0x538cdba8`, value 0, gas limit 2,000,000 (the rehearsal used 416,092);
     - **or Foundry:** `cast send 0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2 "transferOwnershipRequest()" --rpc-url https://ethereum-sepolia-rpc.publicnode.com --gas-limit 2000000 --ledger` (or your own `--keystore`);
     - then tell Claude, who runs step 8 at once;
  8. the handover meta-approve: agent-8004 signs in the vault, K submits (`bloxchain/live-step8.ts`); bankon.eth becomes owner;
  9. demos 1, 2 and 2b;
  10. S1 and S2.

### H3-Base. The governed Drawbridge on Base Sepolia: your signature is next (step 6)
Steps 1–5 are done (2026-12-04): the account `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2` owns Drawbridge on Base Sepolia (and is its LayerZero delegate). Rehearsed on a fork first, 15/15.
- **Step 6 (you, bankon.eth):** easiest from `www/overlord/index.html`: connect bankon.eth and press *Request the account's ownership* (it is dry-run first). Or by hand: on **Base Sepolia** (chain 84532), send a transaction from bankon.eth `0x10f7…D169` **to** `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2`, value 0, **data `0x538cdba8`** (`transferOwnershipRequest()`). Any wallet with a custom-data field works (`www/hitl.html` is Sepolia-only). Needs a little Base Sepolia ETH on bankon.eth.
- **Step 7 (Claude, after your step 6):** agent-8004 meta-approves via relayer K at once; then you own the account and agent-8004 keeps only AGENT_ROLE.
- **Then:** a governed request is already waiting, txId 9, `lowerLimits(0G lane, 0, 0)`, releasable 2026-12-05 12:19 UTC. Approve it from bankon.eth with `approveTimeLockExecution(9)` on the account (or cancel with `cancelTimeLockExecution(9)`). The Drawbridge page's *Governance and handoff* panel ticks each step from chain state.

## H2. New since 2026-12-03: pick the third partner (Uniswap or ParticleCS)
- **The re-read:** the prize page now lists **six** sections: Finalist, Hedera, Uniswap, ENS, Tachi, and **ParticleCS (Bloxchain Protocol), new**. The 3-partner cap is unchanged. Full analysis: [docs/project/PRIZES.md](docs/project/PRIZES.md#the-3-partner-decision-operator).
- **Hedera and ENS are in.** Pick **Uniswap** (up to $3k open + $2k Continuity; the hook is built but not deployed, and Base Sepolia ETH is needed) or **ParticleCS** ($1,750; nothing built yet, but Sepolia ETH is already there and it fits the custody story).
- **For ParticleCS:**
  - OK the install of `@bloxchain/sdk` 2.0.2;
  - then OK each transaction: the account mint, the policy, the allowed action and the rejected action;
  - then you submit the [Bloxchain Builder Feedback Form](https://forms.gle/DKkTisEkeEeh7nay7).
- **Tachi:** skip. Gas is paid in sats from a TAURUS vault, there's a 1M gas cap per tx, and no ERC-8004 registry or CREATE2 factory is stated.

## I. Submission (you)
1. **Record the video in your own voice.** No text-to-speech. Length 2–4 min (Hedera allows ≤ 5). Script: [docs/project/VIDEO_SCRIPT.md](docs/project/VIDEO_SCRIPT.md).
2. **Walk the checklist:** `~/.claude/skills/ethglobal/templates/submission-checklist.md`. Claude goes through it with you.
3. **Submit on the ETHGlobal dashboard:**
   - [ethglobal.com/events/agenticmarkets](https://ethglobal.com/events/agenticmarkets), track **Ship a Feature**;
   - partners **Hedera, ENS, Uniswap**;
   - repo [github.com/AgenticPlace/marketspace](https://github.com/AgenticPlace/marketspace) and the video;
   - **by 16:00 UTC Dec 6**.
   - Prize rules: [prizes](https://ethglobal.com/events/agenticmarkets/prizes) · [details](https://ethglobal.com/events/agenticmarkets/info/details).

---
**Where to look:** [docs/index.md](docs/index.md) (every doc) · [docs/status/ROADMAP.md](docs/status/ROADMAP.md) (status, critical path) · [docs/status/TESTNET_PROOF.md](docs/status/TESTNET_PROOF.md) (live proof) · [OVERLORD_HANDOFF.md](contracts/inft4/OVERLORD_HANDOFF.md) (roles on the suite).
