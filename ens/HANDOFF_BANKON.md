# Handoff: from testnet to the real bankon.eth

Written 2026-12-06 09:10 UTC (`date -u`), mainnet block 26570164. Research only. No transaction was sent, no key was used, nothing was built or deployed. Every mainnet action below is the operator's to sign, each with its own OK.

Sources. ENS docs were read from the local mirror `~/ethglobal-refs/docs/docs.ens.domains/llms-full.txt` (fetched 2026-12-02) and are cited by their docs.ens.domains path. The live site was not re-fetched today, so a page may have changed since 2026-12-02. Contract behaviour is cited from `~/ethglobal-refs/src/ensdomains_ens-contracts` (e2287fc) and `ensdomains_contracts-v2@deploy-mainnet-v2-20261002` (0f10caf). Chain reads used `cast` against `https://ethereum-rpc.publicnode.com`; two log searches used the public Blockscout API because the RPC refuses archive log queries.

## 1. State today

Addresses were checked against docs.ens.domains/learn/deployments ("Mainnet (ENSv1)" and "Mainnet (ENSv2)" tables). All the addresses in the brief match that page.

| Fact | Value | Call |
|---|---|---|
| `namehash(bankon.eth)` | `0x79c178642317fc2d61d186f3b412440f06590d8314f126362d6a88929a6cbe1a` | `cast namehash bankon.eth` |
| `keccak256("bankon")` | `0xe92cb995fda4e6b20c244a7fe3e23450ec37dee7f3b1d31ac55e56fa9378decd` | `cast keccak bankon` |
| Registry owner | `0xD4416b13d2b3a9aBae7AcD5D6C2BbDBE25686401`, the NameWrapper. The name is wrapped. | Registry `owner(bytes32)` |
| Registry resolver | `0x231b0Ee14048e9dCcD1d247744d114a4EB5E8E63` | Registry `resolver(bytes32)` |
| Wrapper holder | `0x54165AdA93FA752cfec95F3f3bAE2676D3752A99` (no code, 0.0646 ETH, 18.897636 USDC) | NameWrapper `ownerOf(uint256)`, `getData(uint256)` |
| Fuses | `196608` = `0x30000` = `PARENT_CANNOT_CONTROL` (65536) + `IS_DOT_ETH` (131072). `CANNOT_UNWRAP` is not burned. No owner-controlled fuse is burned. | NameWrapper `getData(uint256)` |
| State | Emancipated, not Locked (docs: /wrapper/states) | from the fuses |
| Wrapper expiry | `1808179583` = 2027-04-20 00:06:23 UTC (registration end plus 90 days) | NameWrapper `getData(uint256)` |
| Registration end | `1895097983` = 2030-01-20 00:06:23 UTC (renewed 2026-12-07; it was 2027-01-20) | BaseRegistrar `nameExpires(uint256)` |
| BaseRegistrar token owner | the NameWrapper | BaseRegistrar `ownerOf(uint256)` |
| Wrapped on | 2026-01-20, block 24272297, tx `0x9f63ff36…4b81` | NameWrapper `NameWrapped` log (Blockscout) |
| `addr(bankon.eth)` | `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`; its primary name is `bankon.eth` | resolver `addr(bytes32)`; `cast lookup-address` |
| Records | `avatar` = `https://euc.li/bankon.eth`, `com.twitter` = `bankonwallet`; `url`, `description`, contenthash empty | resolver `text(bytes32,string)` |
| Approvals | `getApproved` is zero. `canModifyName(node, 0x10f7…)` = false, `canModifyName(node, 0x5416…)` = true | NameWrapper |
| Existing subnames | One. Label hash `0x906f4bd2…d4c6` (label text not known), created 2024-08-10 in tx `0x8743d0f6…c5f0`, not wrapped, registry owner `0x10f7…D169`, resolver `0x231b…8E63`. Node `0x2b84d609…91f3`. | Registry `NewOwner` logs with topic1 = the namehash (Blockscout, whole history: 1 result) |

Two wallets, not one. The name is **held** by `0x5416…2A99`. It **resolves to** `0x10f7…D169`. Only `0x5416…2A99` can create subnames, approve a contract, or burn fuses. `0x10f7…D169` cannot. `0x10f7…D169` carries 23 bytes of code, `0xef0100` followed by `63c0c19a282a1b52b07dd5a65b58948a07dae32b`: an EIP-7702 delegation. What that delegate contract does was not checked.

ENSv2 is active on mainnet. This is read from the chain, not from the docs:

| Fact | Value | Call |
|---|---|---|
| ENSv1 controllers | `0x59E16fcC…E547` and `0x25355336…303b`: both `false` | BaseRegistrar `controllers(address)` |
| Only controller found, and owner of the BaseRegistrar | ETHRenewerV1 `0x56c447f308f463a01121c41e72b0e7e7557fcb68` | BaseRegistrar `controllers(address)`, `owner()` |
| Resolver of the `eth` node in the v1 registry | ENSV2Resolver `0x3071AD64…68A4` | Registry `resolver(namehash('eth'))` |
| bankon in the v2 ETHRegistry `0xf60aba43…85e2` | status 1 = RESERVED, no owner, expiry `1805760383` = 2027-03-23 (v1 end plus 62 days), resolver = ENSV1Resolver `0x394D8EB4…c398`, subregistry zero | `getState(uint256)`, `getResolver(string)`, `getSubregistry(string)` |
| Renewable, and the price | `isRenewable("bankon")` = true; one year = `8000021` = 8.000021 USDC | ETHRenewerV1 `isRenewable`, `getRenewPrice(string,uint64,address)` |
| Universal Resolver answer | `0x10f7…D169`, served through ENSV1Resolver | `0xeEeE…EeEe` `resolve(bytes,bytes)` |

So bankon.eth is an unmigrated v1 name. It resolves through the v1 mirror. It can no longer be renewed through the v1 controllers. This matches /ensv2/migration ("Once ENSv2 is live, v1 .eth registrations and renewals are disabled").

## 2. What the official docs say

| Way | What the holder signs | What the buyer gets | Irreversible | Rough gas | Docs |
|---|---|---|---|---|---|
| (a) By hand | One `setSubnodeRecord` or `setSubnodeOwner` on the NameWrapper per name. The docs describe doing this in the ENS App. Whether the app still offers it for an unmigrated v1 name was not checked. | A wrapped ERC-1155 subname. With no fuses the parent's holder "can technically replace the subname and transfer it to a different owner". | Nothing | 142,141 for the create (`eth_estimateGas` today). `setAddr` not measured. | Subdomains page, "L1 Subnames"; /wrapper/states "Wrapped" |
| (b) Wrapped parent plus a registrar contract | `setApprovalForAll(registrar, true)` on the NameWrapper, once. The contract then calls `setSubnodeRecord` with fuses and expiry. To set records in the same transaction: create held by the contract, write records, call `setSubnodeRecord` again to the real owner; the contract must be an ERC-1155 receiver. | Depends on fuses. Real ownership needs the child Emancipated (`PARENT_CANNOT_CONTROL`, 65536), and "your parent name must first be Locked". The docs give 65536 for a rental and 327680 (with `CAN_EXTEND_EXPIRY`) for a "forever" name with expiry set to the parent's. Emancipated names expire: the owner "loses ownership" at expiry. | The approval is not. Locking the parent is: "Locking is irreversible". Burned fuses reset only at expiry. | Approval 46,188; one registration about 250,000 (our fork rehearsal) | /wrapper/creating-subname-registrar; /wrapper/fuses; /wrapper/expiry |
| (c) Offchain or L2 by CCIP-Read | One `setResolver` on the parent to a resolver that reverts with `OffchainLookup` (ERC-3668) and answers for subnames by wildcard (ENSIP-10). | A name that resolves. No token. Offchain names "live in a centralized database on private servers" and "will not appear in wallet applications as NFTs". L2 variants can be trust-minimised "depending on the implementation". | Nothing, unless `CANNOT_SET_RESOLVER` is burned | Not measured. Zero gas per name on L1. | Subdomains page; /resolvers/ccip-read; /ensip/10 |
| (d) ENSv2, after migrating the parent | A token transfer to a migration controller (one-way), then a UserRegistry as subregistry and `ROLE_REGISTRAR` for a registrar. | An ERC-1155 token in the parent's own registry, or records with no token. The buyer is safe from the parent only once the registry is "emancipated" (no dangerous root roles). | The migration. Revoking root roles with their admin roles. | About 1.07 million per registration with its own resolver (our Sepolia fork log) | /ensv2/migration; /ensv2/subnames; /ensv2/permissioned-registry |

The docs take a side. /wrapper/creating-subname-registrar and /wrapper/overview both carry this warning: "New projects should not build on the Name Wrapper."

Fuse rules confirmed in the source (`NameWrapper.sol`): `_checkParentFuses` reverts when a parent-controlled fuse is asked for and the parent has not burned `CANNOT_UNWRAP`. Checked live: an `eth_call` of `setSubnodeRecord(..., fuses=65536, ...)` from the holder reverts with `OperationProhibited` (`0xa2a72013`). The same call with fuses 0 succeeds.

Expiry and grace, from /wrapper/expiry: in the grace period "all Name Wrapper operations on the name will be restricted"; the holder cannot "unwrap or update the name until it has been renewed". In the source this is `canModifyName`, which every subname call goes through.

ENSv2 and Namechain. The docs describe ENSv2 as contracts on Ethereum mainnet. "Namechain" appears in the mirror only in old governance proposals, not as a place a .eth holder must go. For a holder today, per /ensv2/migration: migration "is not required immediately"; unmigrated names "continue to resolve through v1 via ENSV1Resolver"; renewal is through `ETHRenewerV1`; the v2 grace period is 28 days, not 90.

## 3. What our code does

`ens/contracts/src/name_desk.sol` implements way (b), without fuses.

| Point | Where | Against the docs and the chain |
|---|---|---|
| Needs `setApprovalForAll(NameDesk, true)` on the NameWrapper from the parent's holder | name_desk.sol:5-6 | As documented. The signer must be `0x5416…2A99`, not the wallet the name resolves to. |
| `setDesk` only by `WRAPPER.ownerOf(PARENT)` | name_desk.sol:55-64 | Also `0x5416…2A99`. |
| Create held by the contract, `setAddr`, hand over | name_desk.sol:95-97 | The documented three-step flow. It uses `setSubnodeRecord` twice where the docs use `setSubnodeOwner` first. Same effect. |
| Fuses 0, expiry 0 | name_desk.sol:95, :97 | Matches the chain: the parent is not Locked, so any fuse would revert. Consequence: the buyer does not really own the name. The holder of bankon.eth can replace or remove it. The contract says so (name_desk.sol:12-13). |
| Free check is `REGISTRY.owner(node) == 0` | name_desk.sol:71-73 | Correct for the one existing unwrapped subname: it reads as taken. |
| ERC-1155 receiver | name_desk.sol:103-115 | As the docs require. |
| Reserved labels | not in the contract | Held only in `agent/market.json` and checked in `agent/src/names.ts:43`. The desk account could register `admin` on chain. NameEscrow does not check them either. |
| Resolver | `0x231b…8E63` in `ens/test/rehearse-name-desk.sh` | It is bankon.eth's own resolver and `resolver.eth` resolves to it. The deployments page lists a newer Public Resolver, `0xF29100983E058B709F3D539b0c765937B804AC15`. Only `0x231b…` was rehearsed. |

Mismatches found:

1. **Migration strands these names.** /ensv2/migration: "Non-emancipated 3LD+ subnames cannot be migrated through the migration controllers. They must be registered directly in v2". If bankon.eth later moves to ENSv2 by the unlocked path, the v1 resolver is cleared and the Graveyard can clear the v1 subnames. Every name NameDesk sold would have to be registered again in the v2 registry by the holder. `ens/contracts/README.md` says the desk "needs only a configuration change" after a migration. That is true for new sales, not for names already sold.
2. **`docs/project/TRACK_ENS.md` says** bankon.eth "can either move to ENSv2 or be locked in the v1 NameWrapper, not both". The docs describe a path for Locked names (`LockedMigrationController`), with fuses converted to roles. Locking does not rule out moving. It changes which path is used.
3. **`ens/NAME_DESK.md`, "Free and paid" table,** says a paid name is "a token in bankon.eth's ENSv2 registry, with its own resolver" that only its owner can edit. That describes the Sepolia copy. On mainnet through NameDesk a paid name is a NameWrapper token with no fuses on the shared Public Resolver, and the parent's holder can replace it.
4. **`ens/NAME_DESK.md`, offers table,** says of bankon.eth "neither contract is deployed". The next section says NameEscrow is live on Base Sepolia, and `agent/market.json` has the offer `enabled: true`.
5. **Registration stops in the grace period.** After 2027-01-20 without a renewal, `canModifyName` is false and `register` reverts.

What the fork rehearsals prove: `rehearse-name-desk.sh` (37 checks, mainnet fork, impersonated holder) proves deploy, approve, register, the refusals and both ways to stop. `rehearse-mainnet-fork.sh` (26 checks) proves the ENSv2 move and one subname. Neither proves anything about a real signature, a real wallet UI, or mainnet gas prices on the day.

## 4. The handoff, step by step

Recommended path: do the reversible steps only (0 to 3). Treat steps 4 to 6 as optional and reversible. Take no one-way door (section "One-way doors") before the hackathon deadline. Decide between them afterwards.

Constants: `NW` = `0xD4416b13d2b3a9aBae7AcD5D6C2BbDBE25686401`, `P` = the namehash above, `H` = `0x54165AdA93FA752cfec95F3f3bAE2676D3752A99`, `RES` = `0x231b0Ee14048e9dCcD1d247744d114a4EB5E8E63`, `USDC` = `0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`, `RN` = ETHRenewerV1 `0x56c447f308f463a01121c41e72b0e7e7557fcb68`.

**Step 0. Read again. Signer: nobody.** Repeat the section 1 calls. Stop if the holder, the fuses or the expiry differ.

**Step 1. Renew bankon.eth. Signer: any wallet with USDC (`H` has 18.9).** Two transactions. Not undoable (the USDC is spent), harmless. Not simulated here: it needs a real allowance.
- `USDC.approve(RN, 8000021)`: `0x095ea7b300000000000000000000000056c447f308f463a01121c41e72b0e7e7557fcb6800000000000000000000000000000000000000000000000000000000007a1215`
- `RN.renew(("bankon", 31536000, 0x0), USDC)`: `0x2d06649b0000000000000000000000000000000000000000000000000000000000000040000000000000000000000000a0b86991c6218b36c1d19d4a2e9eb0ce3606eb4800000000000000000000000000000000000000000000000000000000000000600000000000000000000000000000000000000000000000000000000001e133800000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000662616e6b6f6e0000000000000000000000000000000000000000000000000000`
- Read the price again first: `cast call $RN "getRenewPrice(string,uint64,address)(uint256)" bankon 31536000 $USDC`.
- Check after: BaseRegistrar `nameExpires` = `1831939583`; NameWrapper `getData` expiry = `1839715583` (the renewer syncs the wrapper, `ETHRenewerV1.sol` `syncWrapper`); v2 `getState` expiry = `1837296383`.

**Step 2. The smallest safe first step: one test subname by hand, to the holder's own address. Signer: `H`.** No contract is approved. Simulated today by `eth_call` from `H`: returns node `0x69f07c77…451a`; estimate 142,141 gas.
- To `NW`, `setSubnodeRecord(P, "handofftest", H, RES, 0, 0, 0)`: `0x24c1af4479c178642317fc2d61d186f3b412440f06590d8314f126362d6a88929a6cbe1a00000000000000000000000000000000000000000000000000000000000000e000000000000000000000000054165ada93fa752cfec95f3f3bae2676d3752a99000000000000000000000000231b0ee14048e9dccd1d247744d114a4eb5e8e63000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000b68616e646f666674657374000000000000000000000000000000000000000000`
- To `RES`, `setAddr(node, H)`: `0xd5fa2b0069f07c778357187ca806773358f769ccbb861fd94957d732cce77a3be2a2451a00000000000000000000000054165ada93fa752cfec95f3f3bae2676d3752a99`
- Check after: `cast call $NW "ownerOf(uint256)(address)" $(cast namehash handofftest.bankon.eth)` = `H`; `cast resolve-name handofftest.bankon.eth` = `H`. The second check also proves that a new v1 subname resolves through the ENSv2 Universal Resolver. The docs say it should. It has not been observed for this name.
- Undo: to `NW`, `setSubnodeOwner(P, "handofftest", 0x0, 0, 0)`: `0xc658e08679c178642317fc2d61d186f3b412440f06590d8314f126362d6a88929a6cbe1a00000000000000000000000000000000000000000000000000000000000000a0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000b68616e646f666674657374000000000000000000000000000000000000000000`. In the source this unwraps the subname to the zero address. Not simulated, because it needs the name to exist.

**Step 3. Stop and decide.** If step 2 reads back correctly, the hand route (a) works and can serve the first few names with no new contract. Everything after this point adds unaudited code.

**Step 4 (optional). Deploy NameDesk. Signer: any funded wallet (the agent's account has 0 ETH on mainnet).** Constructor arguments, appended to the bytecode: `0x000000000000000000000000d4416b13d2b3a9abae7acd5d6c2bbdbe2568640100000000000000000000000000000000000c2e074ec69a0dfb2997ba6c7d2e1e000000000000000000000000231b0ee14048e9dccd1d247744d114a4eb5e8e6379c178642317fc2d61d186f3b412440f06590d8314f126362d6a88929a6cbe1a`. About 842,000 gas on the fork. A deployed contract cannot be removed, but it has no power until step 6. Check after: `holder()` = `H`, `desk()` = zero, `PARENT()` = `P`, `WRAPPER()`, `REGISTRY()`, `RESOLVER()`.

**Step 5 (optional). Name the desk. Signer: `H`.** To NameDesk, `setDesk(<desk account>)`. For the agent's account: `0x9c8c90cf00000000000000000000000080040c8c06b886654bcc48fff648514b7a2dc9f0`. Undo: `setDesk(0x0)` = `0x9c8c90cf0000000000000000000000000000000000000000000000000000000000000000`. Check: `desk()`.

**Step 6 (optional). Approve NameDesk. Signer: `H`.** To `NW`, `setApprovalForAll(<NameDesk>, true)` = `0xa22cb465` + the NameDesk address padded to 32 bytes + `…0001`. 46,188 gas on the fork. This approval covers **every** wrapped name `H` holds, not only bankon.eth. How many other wrapped names `H` holds was not checked.
- Revoke: the same call with `false` (last word `…0000`). 24,276 gas on the fork. Names already registered stay.
- Check: `cast call $NW "isApprovedForAll(address,address)(bool)" $H <NameDesk>`.

**Step 7 (optional). One registration through the desk. Signer: the desk account.** `register("<label>", <owner>)` on NameDesk, about 250,000 gas. Check: NameWrapper `ownerOf`, resolver `addr`, NameDesk `registered()`. Use an owner that is a plain wallet: a contract owner that cannot receive ERC-1155 makes the call revert.

### One-way doors. None is recommended today.

| Action | Signer | Call | Why it cannot be undone |
|---|---|---|---|
| Lock bankon.eth | `H` | `NW.setFuses(P, 1)` = `0x402906fc79c178642317fc2d61d186f3b412440f06590d8314f126362d6a88929a6cbe1a0000000000000000000000000000000000000000000000000000000000000001` | `CANNOT_UNWRAP` stays until the name expires. It is the precondition for buyers who really own their names in v1. NameDesk would then need a new version that passes fuses and an expiry. |
| Burn any further fuse | `H` | `NW.setFuses(P, …)` | Same. `CANNOT_TRANSFER` also blocks ENSv2 migration (/ensv2/migration, "Restrictions"). |
| Emancipate a subname | `H` or an approved contract | `setSubnodeRecord` or `setChildFuses` with 65536 | The parent can no longer replace or remove that name until its expiry. Only possible after locking. |
| Move bankon.eth to ENSv2 | `H` | `NW.safeTransferFrom(H, UnlockedMigrationController 0xab821ca676cf2e0790fa273526a165cfa86aeb64, uint256(P), 1, abi.encode(label, owner, subregistry, resolver))` | The v1 token goes to the Graveyard. Calldata is not given here: use `agentens.sh parent` in dry-run, which the mainnet-fork rehearsal exercised. |

Wrapping itself is reversible while `CANNOT_UNWRAP` is not burned: `H` can call `unwrapETH2LD`. Doing so would orphan the wrapper's view of subnames, so it is not a step here.

## 5. Risks and what we do not know

- **Nothing here is audited.** NameDesk, NameEscrow, mintPAI and FreeNames have rehearsals, not an audit.
- **Expiry.** Registration ends 2027-01-20. From that date the NameWrapper refuses every change to the name, including new subnames. On 2027-03-23 the v2 reservation ends; the docs say ENSV1Resolver resolves unmigrated names "until the v2 reservation expires", so bankon.eth and its subnames would stop resolving then. On 2027-04-20 (v1 grace end, v2 grace end) the name can be registered by anyone in v2. "Lifetime" names last only while someone renews bankon.eth.
- **Subnames if it lapses.** Not tested. A new registrant in v2 starts with a new registry; nothing in the docs carries v1 subnames across.
- **The buyer does not own a NameDesk name** in the Name Wrapper's sense. The holder of bankon.eth can replace or remove it, and so can any contract `H` approves later.
- **Reserved labels** are enforced only by the agent, off chain. A hand registration or a second approved contract bypasses them. The one existing subname's label is unknown, so we cannot say whether it collides with the list.
- **Pricing on Base, name on Ethereum.** The escrow and mintPAI are on Base Sepolia and take test PAI. Nothing links an acceptance on Base to a registration on Ethereum: the approver checks by hand and registration is a separate transaction. For real money there would have to be: PAI on Base mainnet (it exists only on testnets), the CreditWell and swapPAI there, NameEscrow and mintPAI redeployed there with real prices, and funded gas on Ethereum for the desk. Until then a real bankon.eth name would be sold for test money. The escrow approver is `0x10f7…D169`; the name's holder is `0x5416…2A99`. Both must act.
- **Gas.** Read today: 0.91 gwei. At that price a 250,000-gas registration is about 0.00023 ETH. The 1 PAI tier covers it today and would not at 30 gwei.
- **ENSv2 migration.** The docs steer new work to ENSv2 and say not to build on the Name Wrapper. Selling v1 names now creates names that the operator must re-issue by hand after a move. The v2 route was rehearsed (mainnet fork, 26 checks; a Sepolia copy is live) but never signed on mainnet.
- **Not known:** whether the ENS App still creates v1 subnames for an unmigrated name; what the EIP-7702 delegate on `0x10f7…D169` does; whether `H` holds other wrapped names; whether the docs changed after 2026-12-02; the ENS Labs reference registrar (branch `feature/subdomain-registrar`) was not read.

## 6. Not done

- No mainnet transaction. bankon.eth is unchanged.
- bankon.eth not renewed.
- No test subname created.
- NameDesk not deployed on any network; no approval given; no desk named.
- bankon.eth not Locked, not migrated to ENSv2. No decision taken between the two.
- No PAI, escrow or mintPAI on any mainnet.
- Reserved labels not enforced on chain.
- `forge build` and the fork rehearsals were not run again today; their results are quoted from the logs of 2026-12-05 and 2026-12-06.
- The renewal and the undo call were not simulated.
- The mismatches in section 3 were not corrected in the other files.
