# ENS: roadmap

Written 2026-12-05 (UTC) from the reports of the agents that worked in this folder that day. Their work passed its
own tests but had no second-pass review. The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md);
what the operator must do is in [operator_todo.md](../operator_todo.md).

The ENS track: agent names and records on ENSv2, and subname minting as a service.

## 2026-12-15

- Done: `yourname.mindx.eth` on mainnet, the marketspace's mindX tab ([MINDX_NAMES.md](MINDX_NAMES.md)): ask, mint or issue; requests wait for the holder of mindx.eth; the nine setup steps on the gated page. Rehearsed on a fork; the holder has not signed the steps yet.
- Done: the local ENS docs mirror refreshed; [docs/reference/ENS_CONTRACTS.md](../docs/reference/ENS_CONTRACTS.md) regenerated from it.
- Open: ENS redeployed its Sepolia contracts. `agenticplace.eth`, the test `bankon.eth` and their subnames are only on the previous ETHRegistry and no longer resolve. Register them again on the new deployment and update `ens/config/sepolia.json` (ENSjs 5.4.1 or later on Sepolia, per the docs).
- Open: mindx.eth: the holder signs the nine steps and sets the real prices.

## Done on 2026-12-05

- ens/scripts/agentens.sh: agent resolver salt now includes the name's namehash, fixing a collision between agents that share a signer
- ens/scripts/agentens.sh: delegation skips keys the signer already holds (decodeSetter plus roles read), so a second run of agent sends nothing
- ens/scripts/agentens.sh: new commands service-grant, service-revoke, service-status (--service ADDR) for subname minting as a service
- ens/scripts/agentens.sh: parent now handles an existing ENSv2 name (fills an empty subregistry or resolver pointer) and an unmigrated ENSv1 name held unlocked in the NameWrapper (migration through the UnlockedMigrationController); it stops on a Locked name
- ens/scripts/agentens.sh: PARENT_RECORDS writes the parent name's own records at resolver deployment; a texts object in a records file writes plain text records; verify reads them back
- ens/scripts/agentens.sh: selftest runs with no RPC and no NAME, and now checks 17 things including the ENSIP-28 domain separators from the spec and the CREATE2 addresses of the two live Sepolia proxies
- ens/scripts/agentens.sh: prune notes when the name is not registered and the step will revert with LabelExpired
- ens/config/sepolia.json: added serviceRoleBitmap 0x1001 with its explanation
- ens/config/mainnet.json: ENSv2 mainnet addresses plus the NameWrapper and UnlockedMigrationController; agentens.sh check passes against mainnet (ens/test/logs/2026-12-05/mainnet-check.log)
- ens/agents/agent-2.json and agent-2.context.md: records for the spawn and prune demo (4 records, 2 delegated keys, no ERC-8004 or ENSIP-28 entries)
- ens/agents/mainnet/bankon.eth.json: bankon.eth's own records read from its v1 resolver (addr, avatar, com.twitter), for the migration
- ens/agents/mainnet/agent-8004.json: records for agent-8004.bankon.eth; both ENSIP-28 consents marked TODO because a consent is bound to the name and chain
- ens/agents/agent-8004.json: corrected the stale description of the resolver salt (values unchanged)
- ens/test/run.sh: offline test runner (selftest, ABI check, refusal of private keys and keyless broadcast, JSON and expiry checks)
- ens/test/abi-check.sh: 44 function signatures used by the script checked against the deployed contract ABIs in the local mirror, and a scan that fails if the script uses an unchecked signature
- ens/test/vectors.json: fixed values for selftest
- ens/test/rehearse-fork.sh and lib-fork.sh: Sepolia fork rehearsal of spawn, prune, respawn and the full service flow, sending the exact calldata the dry run prints
- ens/test/rehearse-mainnet-fork.sh: mainnet fork rehearsal of the bankon.eth migration, agent-8004.bankon.eth and the service flow, with measured gas
- ens/test/logs/2026-12-05/: offline.log, rehearse-fork.log, rehearse-mainnet-fork.log, sepolia-verify.log, agent-2-dryrun.log, service-dryrun.log, mainnet-check.log, mainnet-parent-simulate.log (the last three dry-run logs hold full calldata)
- ens/PLAN.md: status note, salt and delegation changes, new section 3a (minting service), 5a (tests), rewritten 6 (mainnet ENSv2 and the bankon.eth migration) and 6a (the two exclusive ways), section 7 cleared of closed items, new section 8 with exact operator steps
- ens/README.md: current status, service row, tests, layout, mainnet fact, and an honest requirement checklist

## Open: what remains, and why

- agent-2 is not on Sepolia: the spawn and prune were rehearsed on a fork only, because sending needs the operator's OK and a signature
- Nothing was sent on mainnet: the bankon.eth migration and agent-8004.bankon.eth exist only as simulation and fork rehearsal. A fork with an impersonated holder does not show what the holder's wallet will display
- The minting service has no payment: service-grant gives an account the right to mint and prune. A contract that charges a customer per mint on ENSv2 is not written
- The ENSv1 NameWrapper registrar path (BankonSubnameRegistrar, BankonDomainHosting in ~/mindX) was not rehearsed here, and I did not check whether new NameWrapper subnames of an unmigrated name still work now that ENSv2 is live
- Migration of a Locked name (LockedMigrationController) and of an unwrapped name (BaseRegistrar ERC-721) is not written; the script stops on a Locked name
- The mainnet ENSv2 bytecode was not compared byte for byte with the deployment artifacts, as was done for Sepolia; only the on-chain cross-checks of agentens.sh check were run
- The list of bankon.eth's existing v1 records may be incomplete: common text keys and coin types were probed one by one, and the event query was refused by the public RPC
- The renewal pair for bankon.eth (approve, then ETHRenewerV1.renew) was not simulated, because the second call needs the first one mined; only the function signature and the price were read
- The full ERC-7930 text is still not in the local mirror and was not downloaded; the encoder rests on the ENSIP-25 and ENSIP-31 examples
- Whether the page at agenticplace.pythai.net/markets/ reads the ENS values live was not checked; it is outside this folder. The mcp and a2a endpoints in the records name a host that is not live yet
- The earlier 5.22M gas estimate for the agent resolver was not reconciled with the 2026-12-03 receipt; the forks measured 795,504 and 990,197 gas for comparable deployments

## Waiting on the operator

Each needs a signature, funds, hosting or a decision. Nothing here is done without an explicit OK.

- S1 (Sepolia, OK needed, signed by agent-8004): spawn the demo agent. RPC=https://ethereum-sepolia-rpc.publicnode.com NAME=agenticplace.eth AGENT=agent-2 ens/scripts/agentens.sh agent --sender 0x80040C8C06B886654bCc48fFf648514b7A2dC9F0 --broadcast --keystore <agent-8004 keystore> --password-file <PW> ; then ens/scripts/agentens.sh verify. Three transactions, about 1.07M gas. Calldata in ens/test/logs/2026-12-05/agent-2-dryrun.log
- S2 (Sepolia, OK needed, signed by agent-8004): prune it. Same environment, ens/scripts/agentens.sh prune --sender 0x8004...C9F0 --broadcast --keystore <agent-8004 keystore> --password-file <PW>. One transaction to UserRegistry 0x4191e5AbE53c9d8f93276c7834e3b37A3AD0eCa2, calldata 0xa02b161e6ddae4ea86d8103e0d72eee1f602a5b5f7d665ceda43cec7c33b486fdd5819cc. Record S1 and S2 for the video and add the hashes from ens/state/txlog to testnet/proof.json
- S3 (decision, optional): which account acts as the minting service on Sepolia. Then ens/scripts/agentens.sh service-grant --service <ADDR> --sender 0x8004...C9F0 --broadcast --keystore <agent-8004 keystore> --password-file <PW>. For 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 the calldata to 0x4191...eCa2 is 0x072d5d77000000000000000000000000000000000000000000000000000000000000100100000000000000000000000010f7ee226b16bea7f365dc1edef159fc1957d169
- M1 (decision): for bankon.eth choose ENSv2 (migrate, PLAN.md section 6) or the ENSv1 NameWrapper registrar in ~/mindX/openagents/bankoneth (section 6a). They exclude each other. Do not lock bankon.eth (setFuses CANNOT_UNWRAP) before choosing: locking closes the rehearsed migration path
- M2 (mainnet, before 2027-01-20, any wallet with 8.000021 USDC; re-read the price on the day): (1) to USDC 0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48, approve(0x56c447f308f463a01121c41e72b0e7e7557fcb68, 8000021); (2) to ETHRenewerV1 0x56c447f308f463a01121c41e72b0e7e7557fcb68, renew(("bankon", 31536000, 0x0), USDC). Both calldata strings are in ens/PLAN.md section 8. This pair was not simulated. The v1 controller's renew no longer works
- M3 (check, no signature): open bankon.eth in the ENS app and compare its records with ens/agents/mainnet/bankon.eth.json (addr 0x10f7...D169, avatar, com.twitter). Add anything missing to the file; a record not in the file is gone after the migration. I could not list all text keys because the public RPC refused the log query
- M4 (mainnet, one-way, signed by the holder wallet 0x54165AdA93FA752cfec95F3f3bAE2676D3752A99): four transactions in order, to and calldata in ens/test/logs/2026-12-05/mainnet-parent-simulate.log, or RPC=<mainnet RPC> NAME=bankon.eth CONFIG=ens/config/mainnet.json PARENT_RECORDS=ens/agents/mainnet/bankon.eth.json ens/scripts/agentens.sh parent --sender 0x5416...2A99 --broadcast --keystore <holder keystore> --password-file <PW>. About 0.0022 ETH at 2.67 gwei. The calldata is valid only for that sender and an unchanged records file
- M5 (local signing by agent-8004, no transaction): AGENT=agent-8004 RECORDS=ens/agents/mainnet/agent-8004.json NAME=bankon.eth CONFIG=ens/config/mainnet.json RPC=<mainnet RPC> ens/scripts/agentens.sh consent --keystore <agent-8004 keystore> --password-file <PW>; put the two signatures in ens/agents/mainnet/agent-8004.json in place of the TODO values
- M6 (decision, then mainnet, signed by the holder): confirm the owner of agent-8004.bankon.eth (the file names 0x10f7...D169), then AGENT=agent-8004 RECORDS=ens/agents/mainnet/agent-8004.json ens/scripts/agentens.sh agent --sender 0x5416...2A99 --broadcast --keystore <holder keystore> --password-file <PW>, then verify. Three transactions, about 0.0037 ETH at 2.67 gwei
- M7 (Hedera testnet, signed by agent-8004, after M6): setAgentURI on ERC-8004 agentId 222 with a registration file that also lists the ENS service entry agent-8004.bankon.eth
- M8 (decision, then mainnet, signed by the holder, after M4): name the service account and run ens/scripts/agentens.sh service-grant --service <ADDR> --sender 0x5416...2A99 --broadcast ... (one transaction to bankon.eth's subname registry, predicted at 0x12D94DE549AB8Df41a920fEcbA3C4e228c65F2b2)

## Needed in other folders

- docs/status/ROADMAP.md section 3.1: the open item 'Spawn and prune demo' can say it is rehearsed on a fork (ens/test/logs/2026-12-05/rehearse-fork.log) and waits for the operator's OK; add items for the minting service commands and for the bankon.eth ENSv2 migration path (written and rehearsed, not sent)
- operator_todo.md section H (bankon.eth subnames): step 3 'Renew bankon.eth' should name ETHRenewerV1 0x56c447f308f463a01121c41e72b0e7e7557fcb68 with USDC, because v1 renewals are disabled since ENSv2 went live; step 2 (lock bankon.eth) needs the warning that locking closes the unlocked migration path; the line 'The ENSv2 existing-name path isn't written yet' is no longer true, see ens/PLAN.md sections 6 and 8
- operator_todo.md section C: the demo line can point to ens/PLAN.md section 8 steps S1 and S2, with AGENT=agent-2
- testnet/proof.json and docs/status/TESTNET_PROOF.md: after S1 and S2 are sent, add the four agent-2 transaction hashes
- agent/ (registration file builder): to finish M7, the ERC-8004 registration file needs a second ENS service entry for agent-8004.bankon.eth once that name exists
- ~/.claude memory note bankon-eth-subnames.md says 'Next steps: renew, deploy the registrar, setApprovalForAll'; it predates the finding that ENSv2 is live on mainnet and that bankon.eth holds a reserved ENSv2 slot (expiry 2027-03-23)
- docs/reference or test/logs index, if one lists logs: the ENS logs of 2026-12-05 are under ens/test/logs/2026-12-05/ rather than test/logs/, because I could only write inside ens/

## Tests last run

- ens/test/run.sh gives ens offline tests: 28 passed, 0 failed (includes selftest: 17 checks passed, and abi-check: 44 signatures match the deployed ABIs)
- ens/test/rehearse-fork.sh gives rehearse-fork: 34 passed, 0 failed (local fork only; nothing was sent to a real network). Two earlier runs showed 3 failures caused by the test itself (grep -q closing a pipe under pipefail); fixed and rerun
- ens/test/rehearse-mainnet-fork.sh gives rehearse-mainnet-fork: 26 passed, 0 failed. The first run showed 1 failure from a wrong expected string in the test (verify prints 0x for an empty record); fixed and rerun. Gas measured: migration 833,277; agent-8004.bankon.eth 1,389,931
- RPC=https://ethereum-sepolia-rpc.publicnode.com NAME=agenticplace.eth AGENT=agent-8004 ens/scripts/agentens.sh verify gives ENSIP-25 [222] = "1" verified; TBA consent valid (ERC-1271 on chain 296); EOA consent valid (ecrecover); read-only
- AGENT=agent-2 ens/scripts/agentens.sh agent --sender 0x8004...C9F0 --simulate (Sepolia eth_call) gives step 1 simulate ok, step 2 simulate ok, step 3 skipped because its target is deployed by step 1
- ens/scripts/agentens.sh service-grant --service 0x10f7...D169 --sender 0x8004...C9F0 --simulate (Sepolia eth_call) gives simulate ok
- CONFIG=ens/config/mainnet.json NAME=bankon.eth ens/scripts/agentens.sh check --sender 0x5416...2A99 (mainnet, read-only) gives all discovery checks pass; bankon.eth available false, owner zero, expiry 1805760383
- CONFIG=ens/config/mainnet.json NAME=bankon.eth PARENT_RECORDS=ens/agents/mainnet/bankon.eth.json ens/scripts/agentens.sh parent --sender 0x5416...2A99 --simulate (mainnet eth_call) gives steps 1, 2 and 3 (the migration transfer) simulate ok; step 4 skipped because its target is deployed by step 2
- Not rerun after the last edit: the two fork rehearsals. The only script change after them was one comment line

## Name desk (added 2026-12-06)
- Built: subnames sold over x402, with a page and an agent path. See [NAME_DESK.md](NAME_DESK.md).
- Next: one real test purchase; grant the desk's account the register role and register the first paid name (operator's OK); automatic registration and refunds.
- Built 2026-12-06: the `bankon.eth` offer. NameDesk contract, 36 checks on a mainnet fork; the desk and the page take `parent=bankon.eth`. Off until deployed and approved: [contracts/README.md](contracts/README.md).
- Built 2026-12-06: name search; `bankon.eth` names paid in PAI through NameEscrow with a pending state, accept or reject from bankon.eth's wallet, and a full refund on rejection. Next: deploy NameEscrow on Base Sepolia (needs an OK), then a first real request, accept and reject.
- Built 2026-12-06: mintPAI (pay for a name with USDC or ETH, turned into PAI; 27 checks on a Base Sepolia fork) and ENS name resolution in the agent and the page. Not built: paying in HBAR for `bankon.eth` names (needs an escrow and a swap into hbarPAI on Hedera); settling an x402 payment into the escrow.
