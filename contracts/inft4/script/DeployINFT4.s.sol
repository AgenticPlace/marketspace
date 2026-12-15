// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {console2} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {DeployOps} from "./DeployOps.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {THOT_v3} from "../src/THOT_v3.sol";
import {Agency} from "../src/Agency.sol";
import {ITHOTCommitmentRegistry} from "../src/interfaces/ITHOTCommitmentRegistry.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {iNFTAccount} from "../src/iNFTAccount.sol";
import {iNFTEvolution} from "../src/iNFTEvolution.sol";
import {dNFTEvolution} from "../src/dNFTEvolution.sol";
import {iNFTAttributes} from "../src/iNFTAttributes.sol";
import {THlNK} from "../src/THlNK.sol";
import {THOTCommitmentRegistry} from "../src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol";

/// @title  DeployINFT4 — the whole suite, through eight stages, ending in the OVERLORD's hands
/// @notice Deploys iNFT_7857, THOT_v3 and Agency, wires them together, then moves every privileged
///         role to the OVERLORD and PROVES the deployer kept nothing.
///
/// Signer (one of):
///   DEPLOYER_PRIVATE_KEY   raw key, for local rehearsal; or leave it unset and pass a wallet to forge
///                          (--ledger, --trezor, --account, --keystore + --password-file, --interactive):
///                          the deployer is then msg.sender. A live key never needs to be in the environment.
///                          The operator EOA for this run. With the default INFT/THOT labels the deployer of
///                          record is bankon.eth (0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169): the recorded
///                          vanity addresses hold for that deployer only, and off 31337/1337 any other
///                          deployer is refused at stage 1 (see ALLOW_NONVANITY)
///
/// Optional env:
///   OVERLORD               address every role is handed to. UNSET ⇒ handoff SKIPPED and the
///                          receipt says so — an un-handed-off deployment is one the deployer
///                          still controls, and that fact must be recorded, not omitted.
///   FEE_RECIPIENT          receives 100% of the bankon.eth fee (production: bankon.eth,
///                          0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169). Defaults to OVERLORD.
///   EXPECTED_CHAIN_ID      refuse to run anywhere else (default 0 = accept any; set it for mainnet)
///   MIN_BALANCE_WEI        stage-2 floor (default 0.01 ether)
///   TOKEN_NAME/TOKEN_SYMBOL, THOT_NAME/THOT_SYMBOL
///   ROYALTY_RECEIVER, ROYALTY_FEE_BPS (default 500 = 5%, contract caps at 2500)
///   ALLOW_PUBLIC_TEST_KEYS =1 accepts a published anvil/hardhat test account as deployer, OVERLORD, fee
///                          recipient, royalty receiver, treasury or oracle off 31337/1337 (refused otherwise;
///                          audit N-4). The receipt then carries allow_public_test_keys: true.
///   ORACLE                 REQUIRED off 31337/1337 — unset is refused there (see the stage-0 guard);
///                          ALLOW_UNSET_ORACLE=1 accepts it deliberately
///   THOT_PLATFORM          is owed the φ fee on each paid THOT and THlNK move (default FEE_RECIPIENT; the admin can
///                          move it). The fee is priced at no less than GAS_PRICE_FLOOR_WEI, below, for good.
///   TREASURY, CLONE_FEE_WEI, COMMITMENT_REGISTRY, RECEIPT_STAGE
///   SEAT_GAS_UNITS, CREATION_GAS_UNITS, GAS_PRICE_FLOOR_WEI, AGENCIES_PER_DAY, SEAT_CAP
///                          the Agency's launch (v4.4.0; audit B-4, N-6 and the launch caps). ALL FIVE are
///                          REQUIRED off 31337/1337: gas measured on the target chain, the lowest gas price the
///                          fee is priced at, the first daily cap and the first size cap. They are constructor
///                          immutables or raise-only, so a default taken from another chain would be permanent.
///                          On a local chain they default to the anvil figures, no floor and no caps.
///   DEFER_AGENCY_MINTER    =1 (the default off 31337/1337) leaves the Agency WITHOUT MINTER_ROLE (audit N-3):
///                          nobody can mint through it until the iNFT admin grants the role, which is done
///                          after the canonical roots are minted. =0 grants it at stage 5 as before. With a
///                          separate OVERLORD, only the OVERLORD can grant it afterwards. The receipt records
///                          agency_minter: true or false.
///   EVOLUTION_SALT, DNFT_EVOLUTION_SALT, ATTRIBUTES_SALT
///                          the three agent companions (v4.4.0): iNFTEvolution, dNFTEvolution, iNFTAttributes.
///                          All three or none, and only with the ERC-6551 pair (they read the iNFT's account).
///                          None has an owner or a role: nothing to hand off.
///   THLNK_SALT             THlNK, collections of THOTs. Optional, with the companions. No owner and no role.
///   COMMITMENT_REGISTRY_SALT
///                          place the THOT commitment registry through create3d and point the iNFT at it
///                          (audit B-2). Not together with COMMITMENT_REGISTRY, which names one that exists.
///                          Its admin and CENSURA roles follow the same custody as the suite's.
///   THOT_GATE              the registry's identity gate: who may authorise issuers. Defaults to the OVERLORD,
///                          or the deployer when no OVERLORD is set.
///   INFT_SALT, THOT_SALT, AGENCY_SALT
///                          create3d salt labels (salt = keccak256(label)). Defaults: the recorded
///                          deploy/inft7857-salt.json, deploy/thot-salt.json and deploy/agency-salt.json
///                          labels. Addresses depend on (factory, deployer, salt) only.
///   ALLOW_NONVANITY        =1 accepts a recorded vanity label with a deployer that is not bankon.eth off
///                          31337/1337 (refused otherwise); the receipt then carries allow_nonvanity: true.
///                          OVERLORD == deployer is OVERLORD-direct custody: no handoff, stage 7 asserts the
///                          OVERLORD holds every role, receipt custody "overlord-direct". Off 31337/1337 only
///                          bankon.eth may deploy for itself (docs/HIERARCHY.md: the OVERLORD deploys).
///
/// Local rehearsal — all eight stages, no real funds (the create3d factory is placed from its published
/// artifact on 31337/1337; on any other chain it must already exist):
///   anvil &
///   DEPLOYER_PRIVATE_KEY=0xac09…ff80 OVERLORD=0x7099…79C8 \
///     forge script script/DeployINFT4.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
///
/// A live deployment is the OVERLORD's signature, never this script's.
contract DeployINFT4 is DeployOps {
    struct SaltLabels {
        string nft;
        string thot;
        string agency;
    }

    function run() external {
        // Signer: DEPLOYER_PRIVATE_KEY (local rehearsal), or none: then the wallet given to forge on the command
        // line (--ledger / --trezor / --account / --keystore + --password-file / --interactive) signs, and the
        // deployer is msg.sender. Foundry's default sender means no wallet was given: refuse.
        uint256 pk = _envUintOr("DEPLOYER_PRIVATE_KEY", 0);
        address deployer = pk != 0 ? vm.addr(pk) : msg.sender;
        require(pk != 0 || deployer != 0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38,
            "DeployINFT4: no signer - set DEPLOYER_PRIVATE_KEY (local only) or pass a wallet: --ledger, --account, or --keystore with --password-file");
        address overlord = _envAddrOr("OVERLORD", address(0));
        address feeRecipient = _envAddrOr("FEE_RECIPIENT", overlord == address(0) ? deployer : overlord);
        string memory stage = _envOr("RECEIPT_STAGE", "inft4");

        bool localChain = block.chainid == 31337 || block.chainid == 1337;
        // 0 PREFLIGHT · 2 FUND — checked before predicting, so an underfunded run stops early.
        // Audit C16 (2026-11-28): EXPECTED_CHAIN_ID=0 accepts any chain, which is what a rehearsal wants and
        // never what a live run wants. Off a local chain it must be set, so a live key aimed at the wrong
        // RPC stops here rather than deploying the suite on whatever chain answered.
        uint256 expectedChainId = _envUintOr("EXPECTED_CHAIN_ID", 0);
        require(localChain || expectedChainId != 0,
            "DeployINFT4: EXPECTED_CHAIN_ID is unset on a non-local chain - set it to the chain you mean to deploy on");
        stage0Preflight(expectedChainId);

        // ORACLE GUARD. iNFT_7857._verifyOracleSignature RETURNS EARLY when the oracle is unset —
        // "any signature accepted (dev mode)" — so a deployment with ORACLE=address(0) has a
        // sealed-key handoff that verifies nothing. _isAuthorized still gates WHO may call
        // transferWithSealedKey and cloneAgent, so this is not theft-by-stranger; it is that the
        // oracle proof, which the contract's own NatSpec calls the heart of the ERC-7857 security
        // model, becomes decorative. Fine on a local chain, never anywhere else — so refuse it
        // anywhere else rather than leave the choice to whoever reads the docs least carefully.
        address oracle_ = _envAddrOr("ORACLE", address(0));
        // Audit C13 (2026-11-28): the oracle signs every sealed-key handoff and clone. On the deployer's or
        // the OVERLORD's own key it would collapse the separation the attestation exists for (one stolen key
        // then moves sealed tokens with any operator), and stage 7 never looked at it. A separate key, always.
        require(localChain || oracle_ == address(0) || (oracle_ != deployer && oracle_ != overlord),
            "DeployINFT4: ORACLE is the deployer's or the OVERLORD's own key - the oracle must be a separate signer");
        // NOTE the default: "0", not "1". `_flagOn` defaults an UNSET variable to true, which for an
        // override would mean the guard is disabled for everyone who never heard of it. An escape
        // hatch must be opened deliberately, so this one reads the raw value and defaults to off.
        bool allowUnsetOracle = keccak256(bytes(_envOr("ALLOW_UNSET_ORACLE", "0"))) == keccak256(bytes("1"));
        if (oracle_ == address(0) && !localChain && !allowUnsetOracle) {
            revert(
                "DeployINFT4: ORACLE is unset on a non-local chain. The sealed-key handoff would "
                "accept ANY signature. Set ORACLE, or set ALLOW_UNSET_ORACLE=1 to accept that "
                "deliberately."
            );
        }
        if (oracle_ == address(0)) {
            console2.log("stage 0 PREFLIGHT  WARNING: oracle unset - sealed-key proofs are NOT verified");
            if (allowUnsetOracle && !localChain) {
                console2.log("stage 0 PREFLIGHT  ALLOW_UNSET_ORACLE=1 - accepted deliberately, off a local chain");
            }
        }
        // STAND-IN GUARD (audit N-4, 2026-11-27) — see _refuseStandIns. Before stage 1, so nothing is
        // predicted or signed first.
        _refuseStandIns(deployer, overlord, feeRecipient, oracle_, localChain);
        stage2Fund(deployer, _envUintOr("MIN_BALANCE_WEI", 0.01 ether));

        // 1 PREDICT — every address is printed before anything is signed, and none depends on a nonce.
        // All three defaults are recorded salts (deploy/inft7857-salt.json, deploy/thot-salt.json,
        // deploy/agency-salt.json); their vanity addresses hold only for deployer bankon.eth.
        stage1Factory(pk, deployer);
        _readAgencyLaunch(localChain);
        SaltLabels memory labels = SaltLabels({
            nft: _envOr("INFT_SALT", "deltaverse.inft7857.pisfuu8j"),
            thot: _envOr("THOT_SALT", "deltaverse.thot.pisd1vol"),
            agency: _envOr("AGENCY_SALT", "deltaverse.agency.inft4.nm63")
        });
        (bytes32 nftSalt, address nftAt) = stage1Predict(deployer, labels.nft);
        (bytes32 thotSalt, address thotAt) = stage1Predict(deployer, labels.thot);
        (bytes32 agencySalt, address agencyAt) = stage1Predict(deployer, labels.agency);
        // Same deployer + same label ⇒ same address. stage1Predict checks each label alone, so two env
        // vars set to one label would pass it and fail only inside the second create3d deploy.
        require(
            nftAt != thotAt && nftAt != agencyAt && thotAt != agencyAt,
            "DeployINFT4: duplicate salt labels - INFT_SALT, THOT_SALT and AGENCY_SALT must differ"
        );
        // ERC-6551 (2026-12-03): opt-in, so runs without it keep their receipts byte for byte. Predicted here,
        // with the suite, so every address is still printed before anything is signed.
        _predictTbaFromEnv(deployer, nftAt, thotAt, agencyAt);
        _predictCompanionsFromEnv(deployer, nftAt, thotAt, agencyAt);
        // Reaching here with this true means stage1Predict's vanity guard was opened by ALLOW_NONVANITY=1.
        // Written to the receipt only in that case, so local rehearsal receipts keep their exact bytes.
        bool nonVanityAccepted = !localChain && deployer != VANITY_DEPLOYER
            && (_isRecordedVanityLabel(labels.nft) || _isRecordedVanityLabel(labels.thot)
                || _isRecordedVanityLabel(labels.agency));

        address royaltyTo = _envAddrOr("ROYALTY_RECEIVER", overlord == address(0) ? deployer : overlord);
        address treasury = _envAddrOr("TREASURY", overlord == address(0) ? deployer : overlord);
        bytes memory nftArgs = abi.encode(
            _envOr("TOKEN_NAME", "mindX iNFT-7857"),
            _envOr("TOKEN_SYMBOL", "MINFT"),
            deployer,
            royaltyTo,
            uint96(_envUintOr("ROYALTY_FEE_BPS", 500)),
            oracle_, // the value the stage-0 guard checked — read once, so the two cannot drift
            treasury,
            _envUintOr("CLONE_FEE_WEI", 0)
        );
        bytes memory thotArgs = _thotArgs(deployer, feeRecipient, localChain);

        // 3 DEPLOY — through create3d. Admin is passed explicitly (the constructor's msg.sender is the
        // factory's proxy); the deployer takes admin on every contract, and gives it up at stage 6.
        _startBroadcastAs(pk, deployer);
        // payable(): iNFT_7857 has a payable fallback, and Solidity only converts an `address payable` to
        // such a contract. Applied to all three so the lines stay uniform; it changes no behaviour.
        iNFT_7857 nft = iNFT_7857(payable(stage3Create3d(
            nftSalt, abi.encodePacked(type(iNFT_7857).creationCode, nftArgs)
        )));
        THOT_v3 thot = THOT_v3(stage3Create3d(
            thotSalt, abi.encodePacked(type(THOT_v3).creationCode, thotArgs)
        ));
        Agency agency = Agency(payable(stage3Create3d(
            agencySalt,
            abi.encodePacked(type(Agency).creationCode, abi.encode(address(nft), deployer, feeRecipient, _launch))
        )));
        vm.stopBroadcast();

        console2.log("stage 3 DEPLOY     iNFT_7857:", address(nft));
        console2.log("stage 3 DEPLOY     THOT_v3  :", address(thot));
        console2.log("stage 3 DEPLOY     Agency   :", address(agency));
        stage1Confirm(nftAt, address(nft));
        stage1Confirm(thotAt, address(thot));
        stage1Confirm(agencyAt, address(agency));

        // 4 VERIFY — the code at each address is the code we built.
        bytes32 nftHash = stage4Verify(address(nft), "iNFT_7857.sol:iNFT_7857");
        stage4Verify(address(thot), "THOT_v3.sol:THOT_v3");
        stage4Verify(address(agency), "Agency.sol:Agency");
        if (_tbaOn) _deployTba(pk, deployer, address(nft));
        if (_companionsOn) _deployCompanions(pk, deployer, address(nft), address(thot));
        if (_registryOn) _deployRegistry(pk, deployer, _envAddrOr("THOT_GATE", overlord == address(0) ? deployer : overlord));

        // 5 CONFIGURE — and read every setting back.
        //
        // The Agency MUST receive MINTER_ROLE here, while the deployer still holds admin. After
        // stage 6 renounces it, nobody but the OVERLORD can grant it, and an Agency that cannot
        // mint is an Agency that cannot do the one thing it exists for.
        _startBroadcastAs(pk, deployer);
        if (!_deferMinter) nft.grantRole(nft.MINTER_ROLE(), address(agency));
        address registry = _registryOn ? _registryAt : _envAddrOr("COMMITMENT_REGISTRY", address(0));
        if (registry != address(0)) {
            nft.setCommitmentRegistry(ITHOTCommitmentRegistry(registry));
        }
        vm.stopBroadcast();

        require(nft.hasRole(nft.MINTER_ROLE(), address(agency)) == !_deferMinter,
            _deferMinter ? "configure: agency can mint, though its MINTER_ROLE was deferred" : "configure: agency cannot mint");
        _assertAgencyLaunch(agency);
        require(address(nft.commitmentRegistry()) == registry, "configure: commitment registry mismatch");
        require(nft.treasury() == treasury, "configure: treasury mismatch");
        require(agency.feeRecipient() == feeRecipient, "configure: fee recipient mismatch");
        (address rcv,) = nft.royaltyInfo(0, 10_000);
        require(rcv == royaltyTo, "configure: royalty receiver mismatch");
        if (_deferMinter) {
            console2.log("stage 5 CONFIGURE  agency does NOT hold MINTER_ROLE (deferred, audit N-3): mint the canonical roots, then grant it");
        } else {
            console2.log("stage 5 CONFIGURE  agency holds MINTER_ROLE");
        }
        console2.log("stage 5 CONFIGURE  treasury, fee, royalty and the Agency's launch read back");

        // 6 HANDOFF + 7 ASSERT — per contract, grant-then-renounce, then prove it.
        // OVERLORD == deployer is OVERLORD-direct custody: the OVERLORD (bankon.eth) deploys and stays
        // DICTATOR until it devolves to a DAIO (docs/HIERARCHY.md, docs/GOVERNANCE.md step 5). Off
        // 31337/1337 that mode is bankon.eth's alone; any other key deploying for itself is refused.
        bool handoffDone = false;
        bool overlordDirect = overlord != address(0) && overlord == deployer;
        if (overlordDirect && !localChain) {
            require(deployer == VANITY_DEPLOYER, "custody: OVERLORD-direct is bankon.eth only off a local chain");
        }
        if (overlord != address(0)) {
            bytes32[] memory nftRoles = new bytes32[](4);
            nftRoles[0] = nft.MINTER_ROLE();
            nftRoles[1] = nft.PAUSER_ROLE();
            nftRoles[2] = nft.TREASURER_ROLE();
            nftRoles[3] = nft.DEFAULT_ADMIN_ROLE(); // admin last: it authorises the others

            bytes32[] memory thotRoles = new bytes32[](2);
            thotRoles[0] = thot.PILLAR_ROLE();
            thotRoles[1] = thot.DEFAULT_ADMIN_ROLE();

            bytes32[] memory agencyRoles = new bytes32[](2);
            agencyRoles[0] = agency.AGENCY_ADMIN_ROLE();
            agencyRoles[1] = agency.DEFAULT_ADMIN_ROLE();

            if (overlordDirect) {
                console2.log("stage 6 HANDOFF    not needed - OVERLORD-direct custody:", overlord);
                _startBroadcastAs(pk, deployer);
                stage6Complete(address(nft), overlord, nftRoles);
                stage6Complete(address(thot), overlord, thotRoles);
                stage6Complete(address(agency), overlord, agencyRoles);
                vm.stopBroadcast();
                stage7AssertCustody(address(nft), overlord, nftRoles);
                stage7AssertCustody(address(thot), overlord, thotRoles);
                stage7AssertCustody(address(agency), overlord, agencyRoles);
            } else {
                _startBroadcastAs(pk, deployer);
                stage6Handoff(address(nft), overlord, nftRoles, deployer);
                stage6Handoff(address(thot), overlord, thotRoles, deployer);
                stage6Handoff(address(agency), overlord, agencyRoles, deployer);
                vm.stopBroadcast();

                stage7Assert(address(nft), overlord, nftRoles, deployer);
                stage7Assert(address(thot), overlord, thotRoles, deployer);
                stage7Assert(address(agency), overlord, agencyRoles, deployer);
                handoffDone = true;
            }

            if (_registryOn) _custodyRegistry(pk, deployer, overlord, overlordDirect);

            // The Agency's minting right must survive stage 6, or be present under OVERLORD-direct custody.
            require(_deferMinter || nft.hasRole(nft.MINTER_ROLE(), address(agency)), "handoff: agency lost MINTER_ROLE");
        } else {
            console2.log("stage 6 HANDOFF    SKIPPED - OVERLORD unset; the deployer STILL HOLDS EVERY ROLE");
        }

        // 8 LEDGER — the suite receipt. `deployer_holds_none` is the field a reader checks.
        _writeSuiteReceipt(stage, deployer, overlord, address(nft), address(thot), address(agency),
                           nftHash, handoffDone, overlordDirect, labels, nonVanityAccepted);
    }

    /// @dev Outside run(), whose stack is full. THOT v3 prices its φ fee at the Agency's gas-price floor, for good.
    function _thotArgs(address deployer, address feeRecipient, bool localChain) internal view returns (bytes memory) {
        uint256 floor = _envUintOr("GAS_PRICE_FLOOR_WEI", 0);
        require(localChain || floor != 0,
            "DeployINFT4: GAS_PRICE_FLOOR_WEI is unset on a non-local chain - THOT prices its fee by it for good");
        return abi.encode(_envOr("THOT_NAME", "THOT"), _envOr("THOT_SYMBOL", "THOT"), deployer,
            _envAddrOr("THOT_PLATFORM", feeRecipient), floor == 0 ? 1 : floor);
    }

    // ── The Agency's launch (v4.4.0) ───────────────────────────────────────────────────────────────────────────
    // Read once into storage, not in run(), whose stack is already full.
    Agency.Launch internal _launch;
    bool internal _deferMinter;

    /// @notice Audit B-4, N-6 and the launch caps. Off a local chain every figure must be given: each is an
    ///         immutable or raise-only, so a number borrowed from another chain would be permanent.
    function _readAgencyLaunch(bool localChain) internal {
        _launch = Agency.Launch({
            seatGasUnits: _envUintOr("SEAT_GAS_UNITS", localChain ? 310_000 : 0),
            creationGasUnits: _envUintOr("CREATION_GAS_UNITS", localChain ? 222_400 : 0),
            gasPriceFloor: _envUintOr("GAS_PRICE_FLOOR_WEI", 0),
            agenciesPerDay: _envUintOr("AGENCIES_PER_DAY", localChain ? type(uint256).max : 0),
            seatCap: _envUintOr("SEAT_CAP", localChain ? 50 : 0)
        });
        if (!localChain) {
            require(_launch.seatGasUnits != 0 && _launch.creationGasUnits != 0,
                "DeployINFT4: SEAT_GAS_UNITS and CREATION_GAS_UNITS are unset on a non-local chain - measure createAgency on this chain and set them");
            require(_launch.gasPriceFloor != 0,
                "DeployINFT4: GAS_PRICE_FLOOR_WEI is unset on a non-local chain - without it a quote can be zero (audit N-6)");
            require(_launch.agenciesPerDay != 0 && _launch.seatCap != 0,
                "DeployINFT4: AGENCIES_PER_DAY and SEAT_CAP are unset on a non-local chain - a live launch starts capped");
        }
        // Raw value, like the other escape hatches: deferring is the default off a local chain, and
        // switching it off there is a deliberate act.
        string memory raw = _envOr("DEFER_AGENCY_MINTER", localChain ? "0" : "1");
        _deferMinter = keccak256(bytes(raw)) == keccak256(bytes("1"));
        console2.log("stage 1 PREDICT    Agency launch: seat gas / creation gas:", _launch.seatGasUnits, _launch.creationGasUnits);
        console2.log("stage 1 PREDICT    Agency launch: gas price floor (wei):", _launch.gasPriceFloor);
        console2.log("stage 1 PREDICT    Agency launch: agencies per day / seat cap:", _launch.agenciesPerDay, _launch.seatCap);
    }

    function _assertAgencyLaunch(Agency agency) internal view {
        require(
            agency.SEAT_GAS_UNITS() == _launch.seatGasUnits && agency.CREATION_GAS_UNITS() == _launch.creationGasUnits
                && agency.GAS_PRICE_FLOOR() == _launch.gasPriceFloor && agency.agenciesPerDay() == _launch.agenciesPerDay
                && agency.seatCap() == _launch.seatCap,
            "configure: the Agency's launch does not read back"
        );
    }

    // ── Companions and the THOT commitment registry (v4.4.0, 2026-12-09) ───────────────────────────────────────
    // iNFTEvolution, dNFTEvolution and iNFTAttributes are ownerless and immutable; they read the iNFT's ERC-6551
    // account, so they need the registry and account implementation of the stage above. The commitment registry
    // is the real mindX one (src/vendor/mindX, unedited); it has an admin, so it goes through stages 6 and 7.
    bool internal _companionsOn;
    string[3] internal _companionLabels; // evolution, dNFT, attributes
    bytes32[3] internal _companionSalts;
    address[3] internal _companionAt;
    // THlNK (2026-12-15): collections of THOTs. Ownerless; it reads only the THOT, and takes the platform's rates from it.
    string internal _thlnkLabel;
    bytes32 internal _thlnkSalt;
    address internal _thlnkAt;
    bool internal _registryOn;
    string internal _registryLabel;
    bytes32 internal _registrySalt;
    address internal _registryAt;
    address[] internal _claimed; // every predicted address of the run, so no two labels can share one

    function _claim(address at) internal {
        for (uint256 i = 0; i < _claimed.length; i++) {
            require(_claimed[i] != at, "DeployINFT4: duplicate salt labels - every contract of the run needs its own label");
        }
        _claimed.push(at);
    }

    function _predictCompanionsFromEnv(address deployer, address nftAt, address thotAt, address agencyAt) internal {
        _claim(nftAt);
        _claim(thotAt);
        _claim(agencyAt);
        if (_tbaOn) {
            _claim(_tbaRegistryAt);
            _claim(_tbaImplAt);
        }
        _predictCompanions(
            deployer, _envOr("EVOLUTION_SALT", ""), _envOr("DNFT_EVOLUTION_SALT", ""), _envOr("ATTRIBUTES_SALT", "")
        );
        _predictThlnk(deployer, _envOr("THLNK_SALT", ""));
        _predictRegistry(deployer, _envOr("COMMITMENT_REGISTRY_SALT", ""), _envAddrOr("COMMITMENT_REGISTRY", address(0)));
    }

    /// @notice Stage 1 for the companions. All three labels or none; and only with the ERC-6551 pair.
    function _predictCompanions(address deployer, string memory evo, string memory dnft, string memory attr) internal {
        uint256 given = (bytes(evo).length != 0 ? 1 : 0) + (bytes(dnft).length != 0 ? 1 : 0) + (bytes(attr).length != 0 ? 1 : 0);
        if (given == 0) return;
        require(given == 3, "DeployINFT4: set EVOLUTION_SALT, DNFT_EVOLUTION_SALT and ATTRIBUTES_SALT together, or none");
        require(_tbaOn, "DeployINFT4: the companions read the iNFT's account - set ERC6551_REGISTRY_SALT and INFT_ACCOUNT_SALT too");
        _companionLabels = [evo, dnft, attr];
        for (uint256 i = 0; i < 3; i++) {
            (_companionSalts[i], _companionAt[i]) = stage1Predict(deployer, _companionLabels[i]);
            _claim(_companionAt[i]);
        }
        _companionsOn = true;
    }

    /// @notice Stage 1 for THlNK. Optional, and only with the companions.
    function _predictThlnk(address deployer, string memory label) internal {
        if (bytes(label).length == 0) return;
        require(_companionsOn, "DeployINFT4: THLNK_SALT needs the companions' labels too");
        (_thlnkSalt, _thlnkAt) = stage1Predict(deployer, label);
        _claim(_thlnkAt);
        _thlnkLabel = label;
    }

    /// @notice Stages 3, 4 and 7 for THlNK.
    function _deployThlnk(uint256 pk, address deployer, address thot) internal {
        _startBroadcastAs(pk, deployer);
        address at = stage3Create3d(_thlnkSalt, abi.encodePacked(type(THlNK).creationCode, abi.encode(thot)));
        vm.stopBroadcast();
        console2.log("stage 3 DEPLOY     THlNK          :", at);
        stage1Confirm(_thlnkAt, at);
        stage4Verify(at, "THlNK.sol:THlNK");
        require(address(THlNK(at).thot()) == thot, "THlNK does not read back");
        vm.serializeAddress("inft4", "THlNK", at);
        vm.serializeString("inft4", "salt_THlNK", _thlnkLabel);
    }

    /// @notice Stage 1 for the commitment registry. A label places a new one; an address names one that exists.
    function _predictRegistry(address deployer, string memory label, address existing) internal {
        if (bytes(label).length == 0) return;
        require(existing == address(0),
            "DeployINFT4: COMMITMENT_REGISTRY_SALT places a new registry and COMMITMENT_REGISTRY names an existing one - set one");
        (_registrySalt, _registryAt) = stage1Predict(deployer, label);
        _claim(_registryAt);
        _registryLabel = label;
        _registryOn = true;
    }

    /// @notice Stages 3, 4 and 7 for the companions: deploy, confirm, verify the code, and read back from each
    ///         what it was told about the suite. A companion pointed at the wrong iNFT would look whole.
    function _deployCompanions(uint256 pk, address deployer, address nft, address thot) internal {
        _startBroadcastAs(pk, deployer);
        address evo = stage3Create3d(_companionSalts[0],
            abi.encodePacked(type(iNFTEvolution).creationCode, abi.encode(nft, thot, _tbaRegistryAt, _tbaImplAt)));
        address dnft = stage3Create3d(_companionSalts[1],
            abi.encodePacked(type(dNFTEvolution).creationCode, abi.encode(nft, evo)));
        address attr = stage3Create3d(_companionSalts[2],
            abi.encodePacked(type(iNFTAttributes).creationCode, abi.encode(nft, thot, _tbaRegistryAt, _tbaImplAt, bytes32(0), evo)));
        vm.stopBroadcast();
        console2.log("stage 3 DEPLOY     iNFTEvolution  :", evo);
        console2.log("stage 3 DEPLOY     dNFTEvolution  :", dnft);
        console2.log("stage 3 DEPLOY     iNFTAttributes :", attr);
        stage1Confirm(_companionAt[0], evo);
        stage1Confirm(_companionAt[1], dnft);
        stage1Confirm(_companionAt[2], attr);
        stage4Verify(evo, "iNFTEvolution.sol:iNFTEvolution");
        stage4Verify(dnft, "dNFTEvolution.sol:dNFTEvolution");
        stage4Verify(attr, "iNFTAttributes.sol:iNFTAttributes");
        require(
            address(iNFTEvolution(evo).inft()) == nft && address(iNFTEvolution(evo).thot()) == thot
                && address(iNFTEvolution(evo).registry()) == _tbaRegistryAt
                && iNFTEvolution(evo).accountImplementation() == _tbaImplAt,
            "companions: iNFTEvolution does not read back"
        );
        require(
            address(dNFTEvolution(dnft).inft()) == nft && address(dNFTEvolution(dnft).evolution()) == evo,
            "companions: dNFTEvolution does not read back"
        );
        require(
            address(iNFTAttributes(attr).inft()) == nft && address(iNFTAttributes(attr).thot()) == thot
                && address(iNFTAttributes(attr).registry()) == _tbaRegistryAt
                && iNFTAttributes(attr).accountImplementation() == _tbaImplAt
                && iNFTAttributes(attr).evolution() == evo
                && iNFTAttributes(attr).accountOf(1) == ERC6551Registry(_tbaRegistryAt).account(_tbaImplAt, bytes32(0), block.chainid, nft, 1),
            "companions: iNFTAttributes does not read back"
        );
        if (_thlnkAt != address(0)) _deployThlnk(pk, deployer, thot);
        console2.log("stage 7 ASSERT     the companions have no owner and no roles: nothing to hand off");
        vm.serializeAddress("inft4", "iNFTEvolution", evo);
        vm.serializeAddress("inft4", "dNFTEvolution", dnft);
        vm.serializeAddress("inft4", "iNFTAttributes", attr);
        vm.serializeString("inft4", "salt_iNFTEvolution", _companionLabels[0]);
        vm.serializeString("inft4", "salt_dNFTEvolution", _companionLabels[1]);
        vm.serializeString("inft4", "salt_iNFTAttributes", _companionLabels[2]);
    }

    /// @notice Stages 3 and 4 for the commitment registry. The deployer is its admin, like the suite's contracts.
    function _deployRegistry(uint256 pk, address deployer, address gate) internal {
        require(gate != address(0), "DeployINFT4: THOT_GATE resolves to the zero address");
        _startBroadcastAs(pk, deployer);
        address reg = stage3Create3d(_registrySalt,
            abi.encodePacked(type(THOTCommitmentRegistry).creationCode, abi.encode(gate, deployer)));
        vm.stopBroadcast();
        console2.log("stage 3 DEPLOY     THOTCommitmentRegistry:", reg);
        stage1Confirm(_registryAt, reg);
        stage4Verify(reg, "THOTCommitmentRegistry.sol:THOTCommitmentRegistry");
        require(THOTCommitmentRegistry(reg).bankonIdentityGate() == gate, "registry: the identity gate does not read back");
        vm.serializeAddress("inft4", "THOTCommitmentRegistry", reg);
        vm.serializeAddress("inft4", "thotGate", gate);
        vm.serializeString("inft4", "salt_THOTCommitmentRegistry", _registryLabel);
    }

    /// @notice Stages 6 and 7 for the commitment registry, in the same custody as the suite.
    function _custodyRegistry(uint256 pk, address deployer, address overlord, bool overlordDirect) internal {
        bytes32[] memory roles = new bytes32[](2);
        roles[0] = THOTCommitmentRegistry(_registryAt).CENSURA_ROLE();
        roles[1] = THOTCommitmentRegistry(_registryAt).DEFAULT_ADMIN_ROLE(); // admin last
        if (overlordDirect) {
            stage7AssertCustody(_registryAt, overlord, roles);
        } else {
            _startBroadcastAs(pk, deployer);
            stage6Handoff(_registryAt, overlord, roles, deployer);
            vm.stopBroadcast();
            stage7Assert(_registryAt, overlord, roles, deployer);
        }
    }

    // ── ERC-6551 stage (2026-12-03) ─────────────────────────────────────────────────────────────────────────────
    // The canonical registry 0x000000006551c19487814612e58FE06813775758 is absent on Hedera (295, 296), so the suite
    // brings its own (docs/ARCHITECTURE.md:61): src/ERC6551Registry.sol (clean-room, CC0) and the account
    // implementation src/iNFTAccount.sol, both through create3d. Neither has an owner or a role: nothing to hand
    // off, and nothing a deployer could keep. Set by _predictTba / _deployTba; read by the receipt.
    bool internal _tbaOn;
    string internal _tbaRegistryLabel;
    string internal _tbaImplLabel;
    bytes32 internal _tbaRegistrySalt;
    bytes32 internal _tbaImplSalt;
    address internal _tbaRegistryAt;
    address internal _tbaImplAt;

    /// @dev Reads the two labels here, not in run(), whose stack is already full.
    function _predictTbaFromEnv(address deployer, address nftAt, address thotAt, address agencyAt) internal {
        _predictTba(deployer, _envOr("ERC6551_REGISTRY_SALT", ""), _envOr("INFT_ACCOUNT_SALT", ""), [nftAt, thotAt, agencyAt]);
    }

    /// @notice Stage 1 for the ERC-6551 pair. Both labels or neither: one alone is refused, because an account
    ///         implementation without its registry (or the reverse) is half a feature that looks whole.
    function _predictTba(address deployer, string memory regLabel, string memory implLabel, address[3] memory suite) internal {
        bool reg = bytes(regLabel).length != 0;
        bool impl = bytes(implLabel).length != 0;
        if (!reg && !impl) return;
        require(reg && impl, "DeployINFT4: set both ERC6551_REGISTRY_SALT and INFT_ACCOUNT_SALT, or neither");
        (_tbaRegistrySalt, _tbaRegistryAt) = stage1Predict(deployer, regLabel);
        (_tbaImplSalt, _tbaImplAt) = stage1Predict(deployer, implLabel);
        for (uint256 i = 0; i < 3; i++) {
            require(_tbaRegistryAt != suite[i] && _tbaImplAt != suite[i],
                "DeployINFT4: duplicate salt labels - the ERC-6551 labels must differ from INFT_SALT, THOT_SALT and AGENCY_SALT");
        }
        require(_tbaRegistryAt != _tbaImplAt, "DeployINFT4: duplicate salt labels - ERC6551_REGISTRY_SALT and INFT_ACCOUNT_SALT must differ");
        _tbaOn = true;
        _tbaRegistryLabel = regLabel;
        _tbaImplLabel = implLabel;
    }

    /// @notice Stages 3, 4 and 7 for the ERC-6551 pair: deploy, confirm the predictions, verify the code, then
    ///         read back from the live registry the account address of the suite's iNFT token 1, which must be
    ///         a fresh address (nothing deployed there yet).
    function _deployTba(uint256 pk, address deployer, address nft) internal {
        _startBroadcastAs(pk, deployer);
        address registry = stage3Create3d(_tbaRegistrySalt, type(ERC6551Registry).creationCode);
        address impl = stage3Create3d(_tbaImplSalt, type(iNFTAccount).creationCode);
        vm.stopBroadcast();
        console2.log("stage 3 DEPLOY     ERC6551Registry:", registry);
        console2.log("stage 3 DEPLOY     iNFTAccount    :", impl);
        stage1Confirm(_tbaRegistryAt, registry);
        stage1Confirm(_tbaImplAt, impl);
        stage4Verify(registry, "ERC6551Registry.sol:ERC6551Registry");
        stage4Verify(impl, "iNFTAccount.sol:iNFTAccount");
        address tba1 = ERC6551Registry(registry).account(impl, bytes32(0), block.chainid, nft, 1);
        require(tba1 != address(0) && tba1.code.length == 0, "DeployINFT4: ERC-6551 registry read-back failed");
        console2.log("stage 4 VERIFY     token-bound account of iNFT #1 (not created):", tba1);
        console2.log("stage 7 ASSERT     ERC6551Registry and iNFTAccount have no owner and no roles: nothing to hand off");
        // Into the suite receipt's JSON object ("inft4"): serialize* accumulates under the key, so stage 8's
        // last call returns these fields too. Done here, not in _writeSuiteReceipt, whose stack is full.
        _serializeTba("inft4");
    }

    /// @dev The ERC-6551 receipt fields.
    function _serializeTba(string memory key) internal {
        vm.serializeAddress(key, "ERC6551Registry", _tbaRegistryAt);
        vm.serializeAddress(key, "iNFTAccount", _tbaImplAt);
        vm.serializeString(key, "salt_ERC6551Registry", _tbaRegistryLabel);
        vm.serializeString(key, "salt_iNFTAccount", _tbaImplLabel);
    }

    /// Set by _refuseStandIns when ALLOW_PUBLIC_TEST_KEYS=1 let a published key through; read by the receipt.
    bool internal _publicKeyAccepted;

    /// @notice STAND-IN GUARD (audit N-4, 2026-11-27). The rehearsal runs with anvil account[0] as deployer and
    ///         account[1] as the OVERLORD stand-in. Those keys are published, so the same env pointed at a live
    ///         RPC would hand every role, the fee and the treasury to anyone who has read the Foundry docs.
    ///         Refused off 31337/1337 unless ALLOW_PUBLIC_TEST_KEYS=1 (raw "1", off by default) opens it, and
    ///         then the receipt records it. ROYALTY_RECEIVER and TREASURY are resolved with run()'s defaults.
    function _refuseStandIns(address deployer, address overlord, address feeRecipient, address oracle_, bool localChain)
        internal
    {
        if (localChain) return;
        address dflt = overlord == address(0) ? deployer : overlord;
        bool standIn = _isPublicTestAccount(deployer) || _isPublicTestAccount(overlord)
            || _isPublicTestAccount(feeRecipient) || _isPublicTestAccount(oracle_)
            || _isPublicTestAccount(_envAddrOr("ROYALTY_RECEIVER", dflt))
            || _isPublicTestAccount(_envAddrOr("TREASURY", dflt))
            || _isPublicTestAccount(_envAddrOr("THOT_PLATFORM", dflt));
        if (!standIn) return;
        require(
            keccak256(bytes(_envOr("ALLOW_PUBLIC_TEST_KEYS", "0"))) == keccak256(bytes("1")),
            "DeployINFT4: a privileged address is a public test account (anvil/hardhat mnemonic) on a non-local "
            "chain. Its key is published. Set real addresses, or set ALLOW_PUBLIC_TEST_KEYS=1 to accept that "
            "deliberately."
        );
        _publicKeyAccepted = true;
        console2.log("stage 0 PREFLIGHT  ALLOW_PUBLIC_TEST_KEYS=1 - a published test key accepted deliberately");
    }

    function _writeSuiteReceipt(
        string memory stage,
        address deployer,
        address overlord,
        address nft,
        address thot,
        address agency,
        bytes32 nftRuntimeHash,
        bool handoffDone,
        bool overlordDirect,
        SaltLabels memory labels,
        bool nonVanityAccepted
    ) internal {
        string memory key = "inft4";
        string memory body;
        body = vm.serializeUint(key, "chainId", block.chainid);
        if (nonVanityAccepted) {
            // The override is a recorded state, like an unset OVERLORD: a recorded vanity label was used by a
            // deployer that is not bankon.eth, so these addresses are NOT the ones in deploy/*-salt.json.
            body = vm.serializeBool(key, "allow_nonvanity", true);
        }
        if (_publicKeyAccepted) {
            body = vm.serializeBool(key, "allow_public_test_keys", true);
        }
        // How the addresses were derived, so a reader can recompute every one of them from this file
        // alone: address = f(factory, deployer, keccak256(label)).
        body = vm.serializeString(key, "addressing", "create3d");
        body = vm.serializeAddress(key, "create3dFactory", CREATE3D_FACTORY);
        body = vm.serializeString(key, "salt_iNFT_7857", labels.nft);
        body = vm.serializeString(key, "salt_THOT_v3", labels.thot);
        body = vm.serializeString(key, "salt_Agency", labels.agency);
        // NOT the inclusion block: a forge script serialises during simulation.
        body = vm.serializeUint(key, "simulatedAtBlock", block.number);
        body = vm.serializeAddress(key, "deployer", deployer);
        body = vm.serializeAddress(key, "overlord", overlord);
        body = vm.serializeAddress(key, "iNFT_7857", nft);
        body = vm.serializeAddress(key, "THOT_v3", thot);
        body = vm.serializeAddress(key, "Agency", agency);
        body = vm.serializeBytes32(key, "iNFT_runtimeHash", nftRuntimeHash);
        // custody: "overlord-direct" (bankon.eth deployed and holds every role, DICTATOR until devolution),
        // "handed-off" (moved to a separate OVERLORD and asserted), or "deployer" (OVERLORD unset).
        body = vm.serializeString(key, "custody",
            overlordDirect ? "overlord-direct" : (handoffDone ? "handed-off" : "deployer"));
        body = vm.serializeBool(key, "handoff_done", handoffDone);
        body = vm.serializeBool(key, "deployer_holds_none", handoffDone);
        // Audit C13 / C23 (2026-11-28). The rest of the privileged surface, read back from the contracts, so a
        // reader sees who signs handoffs and where money goes, not only who holds the roles. And whether this
        // run broadcast at all: a dry run writes the same file, and a receipt for contracts that do not
        // exist must say so. Still the script's claim; verify on chain after finality (DEPLOY.md §8).
        body = vm.serializeAddress(key, "oracle", iNFT_7857(payable(nft)).oracle());
        body = vm.serializeAddress(key, "treasury", iNFT_7857(payable(nft)).treasury());
        body = vm.serializeAddress(key, "feeRecipient", Agency(agency).feeRecipient());
        body = vm.serializeBool(key, "broadcast", vm.isContext(VmSafe.ForgeContext.ScriptBroadcast));
        // v4.4.0, written only off a local chain so the rehearsal receipts of record keep their exact bytes:
        // whether the Agency can mint yet (audit N-3) and the launch it was built with.
        if (block.chainid != 31337 && block.chainid != 1337) {
            body = vm.serializeBool(key, "agency_minter", !_deferMinter);
            body = vm.serializeUint(key, "agency_seatGasUnits", _launch.seatGasUnits);
            body = vm.serializeUint(key, "agency_creationGasUnits", _launch.creationGasUnits);
            body = vm.serializeUint(key, "agency_gasPriceFloor", _launch.gasPriceFloor);
            body = vm.serializeUint(key, "agency_agenciesPerDay", _launch.agenciesPerDay);
            body = vm.serializeUint(key, "agency_seatCap", _launch.seatCap);
        }
        // See DeployOps.stage8Ledger: vm.writeJson will not create parent directories, and a stage-8
        // failure on a first deployment to a new chain would discard the custody record after the
        // handoff had already happened.
        string memory dir = string.concat("deployments/", vm.toString(block.chainid));
        vm.createDir(dir, true);
        string memory path = string.concat(dir, "/", stage, ".json");
        vm.writeJson(body, path);
        console2.log("stage 8 LEDGER     receipt:", path);
    }
}
