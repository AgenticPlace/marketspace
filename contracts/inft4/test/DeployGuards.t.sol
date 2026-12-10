// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {DeployOps} from "../script/DeployOps.sol";
import {DeployINFT4} from "../script/DeployINFT4.s.sol";

/// Exposes the internal stage-1 prediction so the label refusals are testable without a broadcast.
contract DeployOpsHarness is DeployOps {
    function predict(address deployer, string memory label) external view returns (bytes32, address) {
        return stage1Predict(deployer, label);
    }

    function isPublicTestAccount(address a) external pure returns (bool) {
        return _isPublicTestAccount(a);
    }
}

/// The stage-1 refusals added by audit items U14 (empty salt label), U21 (duplicate labels) and O1 (a recorded
/// vanity label with a deployer that is not bankon.eth, off a local chain). None is reachable after a
/// broadcast: all fire before stage 3.
contract DeployGuardsTest is Test {
    // anvil account 0 — a public test key, never funded anywhere real.
    uint256 internal constant ANVIL_PK = 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80;
    string internal constant EMPTY = "DeployOps: empty salt label - unset the variable to use the recorded default";
    string internal constant DUP = "DeployINFT4: duplicate salt labels - INFT_SALT, THOT_SALT and AGENCY_SALT must differ";
    string internal constant VANITY =
        "DeployOps: recorded vanity salt label with a deployer that is not bankon.eth - the address "
        "would not be the recorded one. Deploy as bankon.eth, set a different label, or set "
        "ALLOW_NONVANITY=1 to accept that deliberately.";

    string internal constant STANDIN =
        "DeployINFT4: a privileged address is a public test account (anvil/hardhat mnemonic) on a non-local "
        "chain. Its key is published. Set real addresses, or set ALLOW_PUBLIC_TEST_KEYS=1 to accept that "
        "deliberately.";

    // The recorded salts: deploy/inft7857-salt.json, deploy/thot-salt.json and deploy/agency-salt.json.
    address internal constant BANKON_ETH = 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169;
    string internal constant INFT_LABEL = "deltaverse.inft7857.pisfuu8j";
    string internal constant THOT_LABEL = "deltaverse.thot.pisd1vol";
    string internal constant AGENCY_LABEL = "deltaverse.agency.inft4.nm63";
    address internal constant INFT_VANITY = 0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88;
    address internal constant THOT_VANITY = 0x88877Da0d977536504375DC79c9b36b3465ab888;
    address internal constant AGENCY_VANITY = 0x77AE89c2042777Ad87917922Fb820d79f0619777;
    address internal constant CREATE3D_FACTORY = 0xa5A2581d564248801cc5e06DbB764c99c170320A;

    DeployOpsHarness internal ops;

    function setUp() public {
        ops = new DeployOpsHarness();
    }

    /// @dev Put the genuine Create3d runtime at the canonical address: create it from the pinned artifact
    ///      and copy its code. Its hash must be the one DeployOps pins.
    function _placeRealFactory() internal {
        bytes memory init = vm.parseJsonBytes(vm.readFile("../artifacts/create3d/Create3d.json"), ".bytecode");
        address tmp;
        assembly { tmp := create(0, add(init, 32), mload(init)) }
        require(tmp != address(0), "create3d init failed");
        vm.etch(CREATE3D_FACTORY, tmp.code);
        assertEq(CREATE3D_FACTORY.codehash, 0xf037271d4209e2a2207589c8f7029da6ef29a4c7f833190d4d936e91d3f663a7);
    }

    function test_Predict_refusesEmptyLabel() public {
        vm.expectRevert(bytes(EMPTY));
        ops.predict(vm.addr(ANVIL_PK), "");
    }

    function test_Predict_acceptsRecordedLabel() public view {
        (bytes32 salt, address at) = ops.predict(vm.addr(ANVIL_PK), INFT_LABEL);
        assertEq(salt, keccak256("deltaverse.inft7857.pisfuu8j"));
        assertTrue(at != address(0));
    }

    /// O1, the case the guard exists for: bankon.eth with the recorded labels on a non-local chain is not
    /// refused, and lands exactly on the addresses the salt files record. Reads no env.
    function test_Predict_bankonEth_landsOnRecordedVanityAddresses_offLocalChain() public {
        vm.chainId(16661);
        (, address nftAt) = ops.predict(BANKON_ETH, INFT_LABEL);
        (, address thotAt) = ops.predict(BANKON_ETH, THOT_LABEL);
        (, address agencyAt) = ops.predict(BANKON_ETH, AGENCY_LABEL);
        assertEq(nftAt, INFT_VANITY);
        assertEq(thotAt, THOT_VANITY);
        assertEq(agencyAt, AGENCY_VANITY);
    }

    /// O1 on 31337/1337: a warning only, so the anvil rehearsal keeps running the default labels with anvil's
    /// deployer. The address it gets is NOT the recorded one — which is exactly what the warning says. Reads no env.
    function test_Predict_localChain_vanityLabelWithOtherDeployer_warnsOnly() public {
        address deployer = vm.addr(ANVIL_PK);
        vm.chainId(31337);
        (, address a31337) = ops.predict(deployer, INFT_LABEL);
        vm.chainId(1337);
        (, address a1337) = ops.predict(deployer, THOT_LABEL);
        assertTrue(a31337 != INFT_VANITY);
        assertTrue(a1337 != THOT_VANITY);
    }

    /// One test, not several: vm.setEnv is process-wide and forge runs tests in parallel, so every scenario that
    /// reads env (run()'s labels, ORACLE, ALLOW_NONVANITY) lives here, in sequence, and sets what it reads
    /// explicitly each time. RECEIPT_STAGE is pointed away from the tracked deployments/31337/inft4.json in case
    /// a guard ever stops firing and the run reaches stage 8.
    function test_Run_refusesEmptyDuplicateAndNonVanityLabels_beforeDeploy() public {
        address deployer = vm.addr(ANVIL_PK);
        vm.deal(deployer, 1 ether);
        vm.setEnv("DEPLOYER_PRIVATE_KEY", vm.toString(ANVIL_PK));
        vm.setEnv("RECEIPT_STAGE", "guardtest-must-not-exist");
        vm.setEnv("ALLOW_NONVANITY", "0");

        DeployINFT4 script = new DeployINFT4();

        // U21: each pair of labels collides.
        _labels("dup.a", "dup.a", "dup.c");
        vm.expectRevert(bytes(DUP));
        script.run();

        _labels("dup.a", "dup.b", "dup.a");
        vm.expectRevert(bytes(DUP));
        script.run();

        _labels("dup.a", "dup.b", "dup.b");
        vm.expectRevert(bytes(DUP));
        script.run();

        // U14: a set-but-empty label reaches stage1Predict as "" and is refused there.
        _labels("", "dup.b", "dup.c");
        vm.expectRevert(bytes(EMPTY));
        script.run();
        // No code-length assert follows any of these: expectRevert rolls back each run(), so an empty address
        // afterwards would prove nothing. That nothing is broadcast is shown on anvil (DeployINFT4.md).

        // O1, off a local chain, through the harness: all three recorded labels refused for a non-bankon deployer...
        vm.chainId(8453);
        vm.expectRevert(bytes(VANITY));
        ops.predict(deployer, INFT_LABEL);
        vm.expectRevert(bytes(VANITY));
        ops.predict(deployer, THOT_LABEL);
        vm.expectRevert(bytes(VANITY));
        ops.predict(deployer, AGENCY_LABEL);
        // ...an unrecorded label is not a vanity label and passes...
        ops.predict(deployer, "deltaverse.agency.inft4.v1");
        // ...only the exact value "1" opens the override...
        vm.setEnv("ALLOW_NONVANITY", "true");
        vm.expectRevert(bytes(VANITY));
        ops.predict(deployer, INFT_LABEL);
        // ...and when it is opened, the address is deliberately not the recorded one.
        vm.setEnv("ALLOW_NONVANITY", "1");
        (, address nonVanity) = ops.predict(deployer, INFT_LABEL);
        assertTrue(nonVanity != INFT_VANITY);

        // O1 through run() itself, with the defaults a live run would inherit: ORACLE set (so the stage-0 oracle
        // guard passes) and code at the factory address (so stage1Factory passes). The vanity guard fires in
        // stage1Predict before the factory is ever called.
        vm.setEnv("ALLOW_NONVANITY", "0");
        vm.setEnv("ORACLE", vm.toString(address(0xBEEF)));
        vm.etch(CREATE3D_FACTORY, hex"00");
        // C16 (2026-11-28): off a local chain EXPECTED_CHAIN_ID must be set, and is refused before anything else.
        vm.setEnv("EXPECTED_CHAIN_ID", "0");
        vm.expectRevert(bytes("DeployINFT4: EXPECTED_CHAIN_ID is unset on a non-local chain - set it to the chain you mean to deploy on"));
        script.run();
        vm.setEnv("EXPECTED_CHAIN_ID", "8453");
        // C13 (2026-11-28): the oracle on the deployer's own key is refused off a local chain.
        vm.setEnv("ORACLE", vm.toString(vm.addr(ANVIL_PK)));
        vm.expectRevert(bytes("DeployINFT4: ORACLE is the deployer's or the OVERLORD's own key - the oracle must be a separate signer"));
        script.run();
        vm.setEnv("ORACLE", vm.toString(address(0xBEEF)));
        _labels(INFT_LABEL, THOT_LABEL, AGENCY_LABEL);
        // The deployer here is anvil account[0], which the N-4 stand-in guard (stage 0) now refuses first.
        // Open that guard deliberately so this scenario still reaches the stage-1 vanity guard it tests.
        vm.setEnv("ALLOW_PUBLIC_TEST_KEYS", "1");
        // hostile-env H1 (2026-12-03): code at the factory address that is not the canonical Create3d runtime
        // (here the 1-byte stand-in etched above) is refused before anything is predicted or signed.
        vm.expectRevert(bytes("DeployOps: code at the create3d address is not the canonical Create3d runtime (codehash mismatch)"));
        script.run();
        _placeRealFactory();
        // v4.4.0 (2026-12-09): off a local chain the Agency's five launch values have no defaults. Each group is
        // refused in turn, before any label is predicted. A value from another chain would be permanent.
        vm.setEnv("SEAT_GAS_UNITS", "0");
        vm.setEnv("CREATION_GAS_UNITS", "0");
        vm.setEnv("GAS_PRICE_FLOOR_WEI", "0");
        vm.setEnv("AGENCIES_PER_DAY", "0");
        vm.setEnv("SEAT_CAP", "0");
        vm.expectRevert(bytes("DeployINFT4: SEAT_GAS_UNITS and CREATION_GAS_UNITS are unset on a non-local chain - measure createAgency on this chain and set them"));
        script.run();
        vm.setEnv("SEAT_GAS_UNITS", "310000");
        vm.expectRevert(bytes("DeployINFT4: SEAT_GAS_UNITS and CREATION_GAS_UNITS are unset on a non-local chain - measure createAgency on this chain and set them"));
        script.run();
        vm.setEnv("CREATION_GAS_UNITS", "222400");
        vm.expectRevert(bytes("DeployINFT4: GAS_PRICE_FLOOR_WEI is unset on a non-local chain - without it a quote can be zero (audit N-6)"));
        script.run();
        vm.setEnv("GAS_PRICE_FLOOR_WEI", "5000000");
        vm.expectRevert(bytes("DeployINFT4: AGENCIES_PER_DAY and SEAT_CAP are unset on a non-local chain - a live launch starts capped"));
        script.run();
        vm.setEnv("AGENCIES_PER_DAY", "25");
        vm.expectRevert(bytes("DeployINFT4: AGENCIES_PER_DAY and SEAT_CAP are unset on a non-local chain - a live launch starts capped"));
        script.run();
        vm.setEnv("SEAT_CAP", "10");
        vm.expectRevert(bytes(VANITY));
        script.run();
        vm.setEnv("ALLOW_PUBLIC_TEST_KEYS", "0");

        // N-4 (final pass 2026-11-27): a well-known public test account (the anvil/hardhat mnemonic, whose keys
        // are published) as OVERLORD or any other privileged address off a local chain. The rehearsal uses
        // anvil account[1] as the OVERLORD stand-in; on a live chain that hands every role to a public key.
        // Unrecorded labels and a non-anvil deployer, so only the new guard can stop it before stage 3.
        vm.setEnv("DEPLOYER_PRIVATE_KEY", vm.toString(uint256(0xA11CE5)));
        vm.deal(vm.addr(0xA11CE5), 1 ether);
        _labels("n4.nft", "n4.thot", "n4.agency");
        vm.setEnv("OVERLORD", vm.toString(address(0x70997970C51812dc3A010C7d01b50e0d17dc79C8)));
        vm.expectRevert(bytes(STANDIN));
        script.run();
        // ...the same stand-in as a treasury only...
        vm.setEnv("OVERLORD", vm.toString(address(0xB0B0)));
        vm.setEnv("TREASURY", vm.toString(address(0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC)));
        vm.expectRevert(bytes(STANDIN));
        script.run();
        // ...and anvil account[0] as the deployer itself.
        vm.setEnv("TREASURY", vm.toString(address(0)));
        vm.setEnv("DEPLOYER_PRIVATE_KEY", vm.toString(ANVIL_PK));
        vm.expectRevert(bytes(STANDIN));
        script.run();
        // ALLOW_PUBLIC_TEST_KEYS is read raw: only "1" opens it. With it open the run proceeds past the guard
        // and fails later (at the factory identity check), which proves the guard was the thing that stopped it.
        vm.setEnv("ALLOW_PUBLIC_TEST_KEYS", "true");
        vm.expectRevert(bytes(STANDIN));
        script.run();
        vm.setEnv("ALLOW_PUBLIC_TEST_KEYS", "1");
        // Past the guard, the next stop is the factory identity check: put the impostor back for this one run.
        vm.etch(CREATE3D_FACTORY, hex"00");
        vm.expectRevert(bytes("DeployOps: code at the create3d address is not the canonical Create3d runtime (codehash mismatch)"));
        script.run();

        vm.setEnv("ALLOW_PUBLIC_TEST_KEYS", "0");
        vm.setEnv("OVERLORD", vm.toString(address(0)));
        vm.setEnv("ORACLE", vm.toString(address(0)));
        vm.setEnv("EXPECTED_CHAIN_ID", "0");
    }

    function test_PublicTestAccounts_AllTenAreKnown() public {
        DeployOpsHarness h = ops;
        address[10] memory anvil = [
            0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266, 0x70997970C51812dc3A010C7d01b50e0d17dc79C8,
            0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC, 0x90F79bf6EB2c4f870365E785982E1f101E93b906,
            0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65, 0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc,
            0x976EA74026E726554dB657fA54763abd0C3a0aa9, 0x14dC79964da2C08b23698B3D3cc7Ca32193d9955,
            0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f, 0xa0Ee7A142d267C1f36714E4a8F75612F20a79720
        ];
        for (uint256 i = 0; i < 10; i++) {
            assertTrue(h.isPublicTestAccount(anvil[i]));
            // Derived, not just listed: each is the address of the published mnemonic's i-th key.
            assertEq(vm.addr(vm.deriveKey("test test test test test test test test test test test junk", uint32(i))), anvil[i]);
        }
        assertFalse(h.isPublicTestAccount(BANKON_ETH));
        assertFalse(h.isPublicTestAccount(address(0)));
    }

    function _labels(string memory nft, string memory thot, string memory agency) internal {
        vm.setEnv("INFT_SALT", nft);
        vm.setEnv("THOT_SALT", thot);
        vm.setEnv("AGENCY_SALT", agency);
    }
}
