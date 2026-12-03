// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";

/// The create3d factory's surface (contracts-evm/create3d/src/Create3d.sol).
interface ICreate3d {
    function deploy(bytes32 salt, bytes calldata creationCode) external payable returns (address deployed);
    function addressOf(address deployer, bytes32 salt) external view returns (address);
}

/// @title  DeployOps — the deploy template, as reusable stages
/// @notice Every `Deploy*.s.sol` inherits this so each iteration gets the same procedure instead of
///         an ad-hoc one. Modelled on what the live deployments in this constellation actually did
///         (SHAMBA LUV and SCIEN·TIFIC: predict → fund → deploy → verify → configure → hand off →
///         record), with the two stages those runs had to do by hand made mandatory here.
///
/// The eight stages:
///
///   0 PREFLIGHT  env present, chain is the expected one
///   1 PREDICT    the address is printed BEFORE the broadcast, and checked after
///   2 FUND       deployer balance covers the estimate with margin
///   3 DEPLOY     one broadcast                                        (the caller does this)
///   4 VERIFY     on-chain code is the code we built                   (see the immutables note)
///   5 CONFIGURE  setters applied and READ BACK                        (the caller does this)
///   6 HANDOFF    grant to the OVERLORD, THEN renounce from the deployer — that order
///   7 ASSERT     the deployer holds nothing; the OVERLORD holds everything
///   8 LEDGER     a receipt that records the handoff, not just the address
///
/// Stage 7 is the one that matters most, and it is the one that is easiest to skip: a deploy can
/// succeed, a handoff can silently half-happen, and nothing complains. Here, a failed post-condition
/// FAILS THE RUN even though the contract deployed. In this tree the handoff machinery has been
/// built and rehearsed but never executed on mainnet — every LUV contract still shows the deployer
/// as owner. Stage 7 exists so that state is impossible to mistake for a finished deployment.
abstract contract DeployOps is Script {

    /* ───── env helpers ───────────────────────────────────────────── */

    function _envOr(string memory key, string memory dflt) internal view returns (string memory) {
        try vm.envString(key) returns (string memory v) { return v; } catch { return dflt; }
    }

    function _envAddrOr(string memory key, address dflt) internal view returns (address) {
        try vm.envAddress(key) returns (address a) { return a == address(0) ? dflt : a; } catch { return dflt; }
    }

    function _envUintOr(string memory key, uint256 dflt) internal view returns (uint256) {
        try vm.envUint(key) returns (uint256 v) { return v; } catch { return dflt; }
    }

    function _flagOn(string memory key) internal view returns (bool) {
        return keccak256(bytes(_envOr(key, "1"))) != keccak256(bytes("0"));
    }

    /* ───── 0. PREFLIGHT ──────────────────────────────────────────── */

    /// @param expectedChainId 0 to accept whatever chain is connected (local rehearsal only).
    function stage0Preflight(uint256 expectedChainId) internal view {
        console2.log("stage 0 PREFLIGHT  chainid:", block.chainid);
        if (expectedChainId != 0) {
            require(block.chainid == expectedChainId, "DeployOps: wrong chain - refusing to deploy");
        }
    }

    /* ───── 1. PREDICT ────────────────────────────────────────────── */

    // Addressing is create3d: address = f(factory, deployer, salt) ONLY — independent of the deployer's
    // nonce, the bytecode and the constructor arguments. The earlier nonce-derived prediction
    // (`computeCreateAddress(deployer, getNonce(deployer))`) gave a different address on every chain the
    // deployer had used differently, and cypherpunk4096 C1 is explicit: a deployment whose address
    // depends on a deployer nonce MUST NOT claim the mark.
    //
    // The factory itself sits at one address on every chain because it is CREATE2-deployed through
    // Nick's proxy with salt keccak256("deltaverse.create3d.v1") and the creation code in
    // deploy/artifacts/create3d/Create3d.json. scripts/deploy-create3d.mjs is the independent
    // implementation of the same formula; both reproduce the recorded addresses in
    // deploy/inft7857-salt.json and deploy/thot-salt.json.
    address internal constant NICK_CREATE2 = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    address internal constant CREATE3D_FACTORY = 0xa5A2581d564248801cc5e06DbB764c99c170320A;
    bytes32 internal constant CREATE3D_FACTORY_SALT = keccak256("deltaverse.create3d.v1");
    /// @dev keccak256 of the canonical Create3d runtime. Read on Ethereum mainnet and on a locally placed factory
    ///      (2026-12-03): the same on both. Code length alone is not identity: hostile-env H1 planted an impostor
    ///      at this address and the suite deployed through it.
    bytes32 internal constant CREATE3D_RUNTIME_HASH = 0xf037271d4209e2a2207589c8f7029da6ef29a4c7f833190d4d936e91d3f663a7;
    bytes32 internal constant CREATE3D_PROXY_INITCODE_HASH = keccak256(hex"67363d3d37363d34f03d5260086018f3");
    string internal constant CREATE3D_ARTIFACT = "../artifacts/create3d/Create3d.json";

    /// @notice Make sure the create3d factory is at its canonical address. On a local chain, place it
    ///         there from the published artifact; anywhere else, REFUSE. Bootstrapping the factory on
    ///         a new chain is its own irreversible act (OVERLORD_HANDOFF.md, one-way door 4) and belongs
    ///         to `scripts/deploy-create3d.mjs bootstrap`, never to a side effect of a suite deploy.
    /// @notice Broadcast as the deployer. pk != 0: the raw-key path (local rehearsal only). pk == 0: the wallet
    ///         Foundry was given on the command line (--ledger, --trezor, --account, --keystore, --interactive),
    ///         so a live key never has to sit in an environment variable.
    function _startBroadcastAs(uint256 pk, address who) internal {
        if (pk != 0) vm.startBroadcast(pk);
        else vm.startBroadcast(who);
    }

    function _broadcastAs(uint256 pk, address who) internal {
        if (pk != 0) vm.broadcast(pk);
        else vm.broadcast(who);
    }

    function stage1Factory(uint256 pk, address who) internal {
        if (CREATE3D_FACTORY.code.length != 0) {
            require(
                CREATE3D_FACTORY.codehash == CREATE3D_RUNTIME_HASH,
                "DeployOps: code at the create3d address is not the canonical Create3d runtime (codehash mismatch)"
            );
            console2.log("stage 1 PREDICT    create3d factory present, codehash verified:", CREATE3D_FACTORY);
            return;
        }
        require(
            block.chainid == 31337 || block.chainid == 1337,
            "DeployOps: create3d factory absent on this chain. Bootstrap it deliberately with "
            "scripts/deploy-create3d.mjs bootstrap - a suite deploy never does that for you."
        );
        require(NICK_CREATE2.code.length != 0, "DeployOps: Nick's CREATE2 proxy absent - cannot place the factory");
        bytes memory init = vm.parseJsonBytes(vm.readFile(CREATE3D_ARTIFACT), ".bytecode");
        address lands = address(uint160(uint256(keccak256(
            abi.encodePacked(bytes1(0xff), NICK_CREATE2, CREATE3D_FACTORY_SALT, keccak256(init))
        ))));
        require(lands == CREATE3D_FACTORY, "DeployOps: Create3d artifact drift - it would not land at the canonical address");
        _broadcastAs(pk, who);
        (bool ok,) = NICK_CREATE2.call(abi.encodePacked(CREATE3D_FACTORY_SALT, init));
        require(ok && CREATE3D_FACTORY.codehash == CREATE3D_RUNTIME_HASH, "DeployOps: local create3d factory bootstrap failed");
        console2.log("stage 1 PREDICT    create3d factory placed (local chain):", CREATE3D_FACTORY);
    }

    /// @notice The create3d address for (deployer, salt) — the same arithmetic as Create3d._addressOf.
    function create3dAddress(address deployer, bytes32 salt) internal pure returns (address) {
        bytes32 ns = keccak256(abi.encodePacked(deployer, salt));
        address proxy = address(uint160(uint256(keccak256(
            abi.encodePacked(bytes1(0xff), CREATE3D_FACTORY, ns, CREATE3D_PROXY_INITCODE_HASH)
        ))));
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xd6), bytes1(0x94), proxy, bytes1(0x01))))));
    }

    /// @notice bankon.eth — the deployer of record for the recorded vanity salts. deploy/inft7857-salt.json
    ///         and deploy/thot-salt.json were ground for this address and name it as `deployer`; with any
    ///         other deployer the same labels land at ordinary, unrecorded addresses.
    address internal constant VANITY_DEPLOYER = 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169;

    /// @notice True iff `label` is one of the recorded vanity salt labels (the DeployINFT4 defaults for
    ///         INFT_SALT and THOT_SALT). The Agency default is not ground and not recorded, so it is not here.
    function _isRecordedVanityLabel(string memory label) internal pure returns (bool) {
        bytes32 h = keccak256(bytes(label));
        return h == keccak256("deltaverse.inft7857.pisfuu8j") || h == keccak256("deltaverse.thot.pisd1vol")
            || h == keccak256("deltaverse.agency.inft4.nm63");
    }

    /// @notice True iff `a` is one of the first ten accounts of the published anvil/hardhat test mnemonic
    ///         ("test test … junk"). Their private keys are public, so on a live chain any role, fee or
    ///         treasury pointed at one belongs to whoever reads the Foundry docs first. The anvil rehearsal
    ///         uses account[0] as deployer and account[1] as OVERLORD stand-in (audit N-4, 2026-11-27).
    ///         Coverage: every key published with a common dev toolchain: the "test … junk" mnemonic indices 0-19 (anvil
    ///         prints 10, hardhat 20), ganache's deterministic mnemonic 0-9, and private keys 1-3 (audit C14,
    ///         2026-11-28: the N-4 list held only the first ten).
    function _isPublicTestAccount(address a) internal pure returns (bool) {
        address[33] memory pub = [
            0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266, 0x70997970C51812dc3A010C7d01b50e0d17dc79C8,
            0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC, 0x90F79bf6EB2c4f870365E785982E1f101E93b906,
            0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65, 0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc,
            0x976EA74026E726554dB657fA54763abd0C3a0aa9, 0x14dC79964da2C08b23698B3D3cc7Ca32193d9955,
            0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f, 0xa0Ee7A142d267C1f36714E4a8F75612F20a79720,
            0xBcd4042DE499D14e55001CcbB24a551F3b954096, 0x71bE63f3384f5fb98995898A86B02Fb2426c5788,
            0xFABB0ac9d68B0B445fB7357272Ff202C5651694a, 0x1CBd3b2770909D4e10f157cABC84C7264073C9Ec,
            0xdF3e18d64BC6A983f673Ab319CCaE4f1a57C7097, 0xcd3B766CCDd6AE721141F452C550Ca635964ce71,
            0x2546BcD3c84621e976D8185a91A922aE77ECEc30, 0xbDA5747bFD65F08deb54cb465eB87D40e51B197E,
            0xdD2FD4581271e230360230F9337D5c0430Bf44C0, 0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199,
            0x90F8bf6A479f320ead074411a4B0e7944Ea8c9C1, 0xFFcf8FDEE72ac11b5c542428B35EEF5769C409f0,
            0x22d491Bde2303f2f43325b2108D26f1eAbA1e32b, 0xE11BA2b4D45Eaed5996Cd0823791E0C93114882d,
            0xd03ea8624C8C5987235048901fB614fDcA89b117, 0x95cED938F7991cd0dFcb48F0a06a40FA1aF46EBC,
            0x3E5e9111Ae8eB78Fe1CC3bb8915d5D461F3Ef9A9, 0x28a8746e75304c0780E011BEd21C72cD78cd535E,
            0xACa94ef8bD5ffEE41947b4585a84BdA5a3d3DA6E, 0x1dF62f291b2E969fB0849d99D9Ce41e2F137006e,
            0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf, 0x2B5AD5c4795c026514f8317c7a215E218DcCD6cF,
            0x6813Eb9362372EEF6200f3b1dbC3f819671cBA69
        ];
        for (uint256 i = 0; i < pub.length; i++) if (pub[i] == a) return true;
        return false;
    }

    /// @notice ALLOW_NONVANITY=1, read raw with an OFF default — the ALLOW_UNSET_ORACLE pattern, not `_flagOn`.
    function _allowNonVanity() internal view returns (bool) {
        return keccak256(bytes(_envOr("ALLOW_NONVANITY", "0"))) == keccak256(bytes("1"));
    }

    /// @notice Print the address before signing anything. A deploy whose address nobody predicted is
    ///         a deploy nobody can check.
    /// @param  label the salt as recorded (e.g. "deltaverse.inft7857.pisfuu8j"); salt = keccak256(label),
    ///         the convention of engine/ngn/create2.js. Salts are namespaced by the deployer, so a
    ///         recorded vanity address holds only for the deployer it was ground for.
    function stage1Predict(address deployer, string memory label)
        internal
        view
        returns (bytes32 salt, address predicted)
    {
        // `INFT_SALT=` is SET-but-empty, not unset: _envOr returns "" and keccak256("") is a valid,
        // unrecorded salt. Refuse it rather than deploy to an address no salt file names.
        require(bytes(label).length != 0, "DeployOps: empty salt label - unset the variable to use the recorded default");
        // VANITY GUARD (audit O1). A recorded vanity label with any deployer but bankon.eth still deploys —
        // silently, to an address that is NOT the recorded one, and that address is then spent for this
        // deployer. Off a local chain that is refused unless ALLOW_NONVANITY=1 opens it deliberately (and
        // DeployINFT4 records the override in its receipt). On 31337/1337 it is only a warning, so the
        // anvil rehearsal keeps running the default labels with anvil's deployer.
        if (_isRecordedVanityLabel(label) && deployer != VANITY_DEPLOYER) {
            if (block.chainid == 31337 || block.chainid == 1337) {
                console2.log("stage 1 PREDICT    WARNING: recorded vanity label, deployer is not bankon.eth (local chain):", label);
            } else {
                require(
                    _allowNonVanity(),
                    "DeployOps: recorded vanity salt label with a deployer that is not bankon.eth - the address "
                    "would not be the recorded one. Deploy as bankon.eth, set a different label, or set "
                    "ALLOW_NONVANITY=1 to accept that deliberately."
                );
                console2.log("stage 1 PREDICT    ALLOW_NONVANITY=1 - non-vanity address accepted deliberately:", label);
            }
        }
        salt = keccak256(bytes(label));
        predicted = create3dAddress(deployer, salt);
        if (CREATE3D_FACTORY.code.length != 0) {
            // Two implementations of one formula must agree before anything is signed.
            require(
                ICreate3d(CREATE3D_FACTORY).addressOf(deployer, salt) == predicted,
                "DeployOps: local create3d arithmetic disagrees with the factory"
            );
        }
        require(
            predicted.code.length == 0,
            "DeployOps: predicted address already occupied - this deployer has used this salt on this chain"
        );
        console2.log("stage 1 PREDICT    deployer:", deployer);
        console2.log("stage 1 PREDICT    salt label:", label);
        console2.log("stage 1 PREDICT    predicted:", predicted);
    }

    /// @notice Deploy `creationCode` (bytecode ++ abi.encode(ctor args)) through the factory. Call it
    ///         INSIDE the deployer's broadcast: the factory namespaces the salt by msg.sender.
    /// @dev    Through create3d the constructor's msg.sender is the factory's proxy, not the deployer —
    ///         every contract deployed this way must take its admin as an explicit argument.
    function stage3Create3d(bytes32 salt, bytes memory creationCode) internal returns (address deployed) {
        deployed = ICreate3d(CREATE3D_FACTORY).deploy(salt, creationCode);
    }

    function stage1Confirm(address predicted, address actual) internal pure {
        require(predicted == actual, "DeployOps: deployed address != predicted address");
    }

    /* ───── 2. FUND ───────────────────────────────────────────────── */

    function stage2Fund(address deployer, uint256 minWei) internal view {
        uint256 bal = deployer.balance;
        console2.log("stage 2 FUND       balance:", bal);
        require(bal >= minWei, "DeployOps: deployer underfunded for this run");
    }

    /* ───── 4. VERIFY ─────────────────────────────────────────────── */

    /// @notice Confirm the address holds the code we think it does.
    /// @dev    NOT an exact bytecode equality, and the difference is deliberate: OZ v5's EIP712
    ///         caches `address(this)` and the chain id in IMMUTABLES, which are written into the
    ///         deployed code at construction. Any contract with immutables therefore differs from
    ///         its artifact by construction, and a naive `code == artifact` check would fail on a
    ///         perfectly good deployment — the kind of false alarm that teaches operators to skip
    ///         the stage. So: assert non-empty, assert the length matches the artifact, and RECORD
    ///         the runtime hash so a later run can compare against a known-good value.
    function stage4Verify(address target, string memory artifact)
        internal
        view
        returns (bytes32 runtimeHash)
    {
        bytes memory onchain = target.code;
        require(onchain.length > 0, "DeployOps: no code at target");
        runtimeHash = keccak256(onchain);
        console2.log("stage 4 VERIFY     runtime bytes:", onchain.length);
        console2.logBytes32(runtimeHash);
        bytes memory expected = vm.getDeployedCode(artifact);
        if (expected.length != onchain.length) {
            console2.log("stage 4 VERIFY     WARNING artifact length:", expected.length);
            revert("DeployOps: on-chain code length != artifact length");
        }
    }

    /* ───── 6. HANDOFF + 7. ASSERT ────────────────────────────────── */

    /// @notice Move every listed role from the deployer to the OVERLORD.
    /// @dev    ORDER IS LOAD-BEARING: grant first, renounce second. Renouncing DEFAULT_ADMIN_ROLE
    ///         before granting it leaves a contract nobody can administer — unrecoverable, on chain,
    ///         forever. Renouncing is done by the deployer itself because AccessControl only lets an
    ///         account renounce its own role, so this must run inside the deployer's broadcast.
    function stage6Handoff(address target, address overlord, bytes32[] memory roles, address deployer)
        internal
    {
        require(overlord != address(0), "DeployOps: OVERLORD unset");
        require(overlord != deployer, "DeployOps: OVERLORD is the deployer - that is not a handoff");
        IAccessControl ac = IAccessControl(target);

        for (uint256 i = 0; i < roles.length; i++) {
            if (!ac.hasRole(roles[i], overlord)) {
                ac.grantRole(roles[i], overlord);
            }
        }
        // Only after every grant has landed.
        for (uint256 i = 0; i < roles.length; i++) {
            if (ac.hasRole(roles[i], deployer)) {
                ac.renounceRole(roles[i], deployer);
            }
        }
        console2.log("stage 6 HANDOFF    roles moved to:", overlord);
    }

    /// @notice The post-condition. A deploy that succeeded and a handoff that did not is a FAILED
    ///         run, and this is where that is decided.
    function stage7Assert(address target, address overlord, bytes32[] memory roles, address deployer)
        internal
        view
    {
        IAccessControl ac = IAccessControl(target);
        for (uint256 i = 0; i < roles.length; i++) {
            require(ac.hasRole(roles[i], overlord), "DeployOps: OVERLORD is missing a role");
            require(!ac.hasRole(roles[i], deployer), "DeployOps: deployer still holds a role");
        }
        console2.log("stage 7 ASSERT     deployer holds nothing; OVERLORD holds every role");
    }

    /// @notice OVERLORD-direct custody: grant the OVERLORD (the deployer itself) any listed role a
    ///         constructor did not, e.g. THOT_v1's PILLAR_ROLE. Grants only, nothing is renounced. Runs
    ///         inside the deployer's broadcast, like stage6Handoff.
    function stage6Complete(address target, address overlord, bytes32[] memory roles) internal {
        IAccessControl ac = IAccessControl(target);
        for (uint256 i = 0; i < roles.length; i++) {
            if (!ac.hasRole(roles[i], overlord)) {
                ac.grantRole(roles[i], overlord);
            }
        }
    }

    /// @notice OVERLORD-direct custody (docs/HIERARCHY.md, docs/GOVERNANCE.md): the OVERLORD deploys and
    ///         stays DICTATOR until it chooses to devolve to a DAIO. There is nothing to move, so stage 6
    ///         does not run. The post-condition is that the OVERLORD holds every role, and it is checked
    ///         here so a missing role fails the run instead of going unnoticed.
    function stage7AssertCustody(address target, address overlord, bytes32[] memory roles) internal view {
        IAccessControl ac = IAccessControl(target);
        for (uint256 i = 0; i < roles.length; i++) {
            require(ac.hasRole(roles[i], overlord), "DeployOps: OVERLORD is missing a role");
        }
        console2.log("stage 7 ASSERT     OVERLORD-direct: the OVERLORD deployed and holds every role");
    }

    /* ───── 8. LEDGER ─────────────────────────────────────────────── */

    /// @notice A receipt that records the HANDOFF, not merely the address. `deployer_holds_none` is
    ///         the field a reader checks; an address alone never proved custody moved.
    function stage8Ledger(
        string memory stage,
        address deployer,
        address target,
        address overlord,
        bytes32 runtimeHash,
        bool handoffDone
    ) internal {
        string memory key = "deployops";
        string memory body;
        body = vm.serializeUint(key, "chainId", block.chainid);
        // NOT the inclusion block: a forge script serialises during SIMULATION, so this is the block
        // the run was simulated against (0 on a fresh anvil). Named for what it is, so nobody reads
        // it as proof of when the transaction landed — the broadcast log holds that.
        body = vm.serializeUint(key, "simulatedAtBlock", block.number);
        body = vm.serializeAddress(key, "deployer", deployer);
        body = vm.serializeAddress(key, "target", target);
        body = vm.serializeAddress(key, "overlord", overlord);
        body = vm.serializeBytes32(key, "runtimeHash", runtimeHash);
        body = vm.serializeBool(key, "handoff_done", handoffDone);
        body = vm.serializeBool(key, "deployer_holds_none", handoffDone);
        // Create the chain directory first. vm.writeJson does NOT create parent directories, so on a
        // chain being deployed to for the first time stage 8 would fail AFTER the contracts were live
        // and the handoff was complete — discarding the one artifact that records that custody moved,
        // and exiting non-zero on a run that actually succeeded. createDir(recursive) is idempotent.
        // Found by running the guard tests against chain 8453, where deployments/8453/ did not exist;
        // four earlier runs passed only because deployments/31337/ had been created by hand.
        string memory dir = string.concat("deployments/", vm.toString(block.chainid));
        vm.createDir(dir, true);
        string memory path = string.concat(dir, "/", stage, ".json");
        vm.writeJson(body, path);
        console2.log("stage 8 LEDGER     receipt:", path);
    }
}
