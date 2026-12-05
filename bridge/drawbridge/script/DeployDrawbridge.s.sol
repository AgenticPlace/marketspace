// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// DeployDrawbridge: the AgenticPlace bridge stack on one chain, at the same addresses on every chain (new work, 2026-12-03).
// Replaces the imported DeployDrawbridge.s.sol / DeployTroll.s.sol, which read a raw key from the environment and
// pinned the Troll to a bridge address predicted with placeholder arguments. With CREATE2 that cycle cannot be solved:
// the bridge's initcode contains the Troll's address and the Troll's initcode contains the bridge's. Create3d addresses
// depend only on (deployer, salt), so all four are predicted first and then deployed.
//
//   dry run:  forge script script/DeployDrawbridge.s.sol --rpc-url <rpc> --sender <ADDR>
//   deploy:   keycreator/with-password.sh agent-8004 -- forge script script/DeployDrawbridge.s.sol --rpc-url <rpc> \
//               --broadcast --slow --keystore ../../bankon-vault/keystore/agent-8004 --password-file {PW} --sender <ADDR>
//   activate: forge script script/DeployDrawbridge.s.sol --sig "activate()" ... (anyone, after laneDelay)
//
// No key ever sits in the environment: the wallet comes from the command line (--keystore, --ledger, --account).
import {EnforcedOptionParam} from "../src/base/lz.sol";
import {Script, console2} from "forge-std/Script.sol";
import {Drawbridge} from "../src/drawbridge.sol";
import {Troll} from "../src/troll.sol";
import {Treasury} from "../src/treasury.sol";
import {PAI} from "../src/pai.sol";
import {CreditWell} from "../src/credit_well.sol";
import {hbarPAI} from "../src/hbar_pai.sol";

interface ICreate3d {
    function deploy(bytes32 salt, bytes calldata creationCode) external payable returns (address deployed);
    function addressOf(address deployer, bytes32 salt) external view returns (address);
}

interface IEndpointEid {
    function eid() external view returns (uint32);
}

contract DeployDrawbridge is Script {
    /// LayerZero type-3 options: the executor delivers with `gas` (the same bytes as LzClient._gasOptions).
    function _gasOptions(uint128 gas) internal pure returns (bytes memory) {
        return abi.encodePacked(uint16(3), uint8(1), uint16(17), uint8(1), gas);
    }

    address internal constant NICK_CREATE2 = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    address internal constant CREATE3D = 0xa5A2581d564248801cc5e06DbB764c99c170320A;
    bytes32 internal constant CREATE3D_FACTORY_SALT = keccak256("deltaverse.create3d.v1");
    /// Same pin as contracts/inft4/script/DeployOps.sol (hostile-env H1): code at the address is not identity.
    bytes32 internal constant CREATE3D_RUNTIME_HASH = 0xf037271d4209e2a2207589c8f7029da6ef29a4c7f833190d4d936e91d3f663a7;
    string internal constant CREATE3D_ARTIFACT = "../../contracts/artifacts/create3d/Create3d.json";
    address internal constant FOUNDRY_DEFAULT_SENDER = 0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38;

    // v2 (2026-12-05): the Tfee is paid to the Treasury, and the contracts are named Drawbridge, PAI and hbarPAI.
    bytes32 public constant SALT_TREASURY = keccak256("agenticplace/bridge/treasury/v2");
    bytes32 public constant SALT_TROLL = keccak256("agenticplace/bridge/troll/v2");
    bytes32 public constant SALT_PAI = keccak256("agenticplace/bridge/pai/v2");
    bytes32 public constant SALT_BRIDGE = keccak256("agenticplace/bridge/drawbridge/v2");
    bytes32 public constant SALT_WELL = keccak256("agenticplace/bridge/creditwell/v2");

    struct Stack {
        address treasury;
        address troll;
        address pai;
        address bridge;
        address well;
    }

    function _config() internal view returns (string memory) {
        return vm.readFile(vm.envOr("BRIDGE_CONFIG", string("config/testnet.json")));
    }

    function _key(uint256 chainId, string memory field) internal pure returns (string memory) {
        return string.concat(".chains.", vm.toString(chainId), ".", field);
    }

    function _local() internal view returns (bool) {
        return block.chainid == 31337 || block.chainid == 1337;
    }

    /// Lanes to every other chain in the config, each with value limits and an enforced minimum destination gas.
    function _configureLanes(Drawbridge db, string memory cfg, address bridge) internal {
        // propose a lane to every other chain in the config: the peer is this same address there (same deployer + salt)
        uint256[] memory order = vm.parseJsonUintArray(cfg, ".order");
        for (uint256 i; i < order.length; i++) {
            if (order[i] == block.chainid) continue;
            uint32 peerEid = uint32(vm.parseJsonUint(cfg, _key(order[i], "eid")));
            (, uint64 activatesAt,,) = db.lanes(peerEid);
            if (activatesAt == 0) db.proposeLane(peerEid, bytes32(uint256(uint160(bridge))));
            // lanes are default-deny (FINDINGS.md 27): value limits per window, both directions, set before activation
            (uint128 lim,,,) = db.outLimits(peerEid);
            if (lim == 0) db.setLimits(peerEid, uint128(vm.parseJsonUint(cfg, ".laneLimit")), uint128(vm.parseJsonUint(cfg, ".laneLimit")), uint64(vm.parseJsonUint(cfg, ".laneWindow")));
            // the minimum destination gas, enforced on every raise and slam to that chain (its own config row)
            if (db.enforcedOptions(peerEid, 1).length == 0) {
                EnforcedOptionParam[] memory e = new EnforcedOptionParam[](2);
                e[0] = EnforcedOptionParam(peerEid, 1, _gasOptions(uint128(vm.parseJsonUint(cfg, _key(order[i], "transitGas")))));
                e[1] = EnforcedOptionParam(peerEid, 4, _gasOptions(uint128(vm.parseJsonUint(cfg, ".reclaimGas"))));
                db.setEnforcedOptions(e);
            }
        }
    }

    function predict(address deployer) public view returns (Stack memory s) {
        ICreate3d c = ICreate3d(CREATE3D);
        s.treasury = c.addressOf(deployer, SALT_TREASURY);
        s.troll = c.addressOf(deployer, SALT_TROLL);
        s.pai = c.addressOf(deployer, SALT_PAI);
        s.bridge = c.addressOf(deployer, SALT_BRIDGE);
        s.well = c.addressOf(deployer, SALT_WELL);
    }

    function _factory() internal {
        if (CREATE3D.code.length != 0) {
            require(CREATE3D.codehash == CREATE3D_RUNTIME_HASH, "DeployDrawbridge: code at the Create3d address is not the canonical runtime");
            return;
        }
        require(_local(), "DeployDrawbridge: Create3d is absent on this chain. Bootstrap it deliberately first; a bridge deploy never does that for you.");
        require(NICK_CREATE2.code.length != 0, "DeployDrawbridge: Nick's CREATE2 proxy absent");
        bytes memory init = vm.parseJsonBytes(vm.readFile(CREATE3D_ARTIFACT), ".bytecode");
        (bool ok,) = NICK_CREATE2.call(abi.encodePacked(CREATE3D_FACTORY_SALT, init));
        require(ok && CREATE3D.codehash == CREATE3D_RUNTIME_HASH, "DeployDrawbridge: local Create3d bootstrap failed");
    }

    function run() external returns (Stack memory s) {
        string memory cfg = _config();
        require(vm.keyExistsJson(cfg, _key(block.chainid, "eid")), "DeployDrawbridge: this chain is not in the bridge config");
        uint32 eid = uint32(vm.parseJsonUint(cfg, _key(block.chainid, "eid")));
        address endpoint = vm.parseJsonAddress(cfg, _key(block.chainid, "endpoint"));
        uint64 laneDelay = uint64(vm.parseJsonUint(cfg, ".laneDelay"));
        // LANE_DELAY is the time everyone has to see a new lane, or a higher limit, before it can be used. With no
        // delay the owner's key alone can add a lane and mint through it at once, so a live network must have one.
        bool liveNetwork = block.chainid == 1 || block.chainid == 8453 || block.chainid == 295;
        require(!liveNetwork || laneDelay >= 1 days, "DeployDrawbridge: laneDelay under 1 day on a live network");
        address usdc = vm.parseJsonAddress(cfg, _key(block.chainid, "usdc"));
        require(usdc == address(0) || usdc.code.length != 0, "DeployDrawbridge: no code at the configured USDC");
        string memory paiName = vm.parseJsonString(cfg, _key(block.chainid, "paiName"));
        string memory paiSymbol = vm.parseJsonString(cfg, _key(block.chainid, "paiSymbol"));
        // "hts" (Hedera): PAI is hbarPAI, an HTS token created by hbar_pai.sol, and there is no well. Default "erc20".
        bool hts = vm.keyExistsJson(cfg, _key(block.chainid, "paiKind"))
            && keccak256(bytes(vm.parseJsonString(cfg, _key(block.chainid, "paiKind")))) == keccak256("hts");
        // HBAR for HTS token creation, in WEIBARS (wire units: 1 HBAR = 1e18); the network hands the EVM tinybars.
        uint256 htsInitValue = hts ? vm.parseJsonUint(cfg, _key(block.chainid, "htsInitValue")) : 0;
        require(!hts || usdc == address(0), "DeployDrawbridge: an HTS chain has no well");

        // the endpoint must exist and must be the eid the config claims (0G: 40428, not the stale 40419)
        require(endpoint.code.length != 0, "DeployDrawbridge: no LayerZero endpoint at the configured address");
        require(IEndpointEid(endpoint).eid() == eid, "DeployDrawbridge: endpoint eid() differs from the config");

        bool mainnet = keccak256(bytes(vm.parseJsonString(cfg, ".network"))) == keccak256("mainnet");
        if (mainnet) {
            require(vm.envOr("ALLOW_MAINNET", uint256(0)) == 1, "DeployDrawbridge: mainnet needs ALLOW_MAINNET=1 (and the operator's OK)");
        }

        vm.startBroadcast(); // the wallet from the command line; never a key in the environment
        (, address me,) = vm.readCallers();
        require(_local() || me != FOUNDRY_DEFAULT_SENDER, "DeployDrawbridge: no wallet given (--keystore/--ledger + --sender)");
        _factory();
        s = predict(me);
        ICreate3d c = ICreate3d(CREATE3D);

        // the Treasury holds the Tfee; only the OVERLORD named in the config can redeem from it
        address overlord = vm.parseJsonAddress(cfg, ".overlord");
        require(overlord != address(0), "DeployDrawbridge: no overlord in the config");
        if (s.treasury.code.length == 0) c.deploy(SALT_TREASURY, abi.encodePacked(type(Treasury).creationCode, abi.encode(overlord)));
        require(Treasury(payable(s.treasury)).overlord() == overlord, "treasury overlord");
        if (s.troll.code.length == 0) {
            c.deploy(SALT_TROLL, abi.encodePacked(type(Troll).creationCode, abi.encode(s.bridge, payable(s.treasury))));
        }
        if (hts) {
            // hbarPAI: at the same Create3d address PAI has elsewhere; init() creates the HTS token (payable)
            if (s.pai.code.length == 0) {
                c.deploy(SALT_PAI, abi.encodePacked(type(hbarPAI).creationCode, abi.encode(s.bridge, paiName, paiSymbol)));
            }
            // Foundry's local EVM has no HTS system contract (0x167), so on the live network init() can't run inside
            // this script (docs/HEDERA_DEPLOY.md §7). HTS_INIT_SEPARATE=1: deploy everything, stop here, send
            // hbarPAI.init() with cast (value htsInitValue weibars), then re-run without the flag: done steps are skipped.
            if (hbarPAI(payable(s.pai)).token() == address(0) && vm.envOr("HTS_INIT_SEPARATE", uint256(0)) == 0) {
                hbarPAI(payable(s.pai)).init{value: htsInitValue}();
            }
        } else {
            if (s.well.code.length == 0) {
                c.deploy(SALT_WELL, abi.encodePacked(type(CreditWell).creationCode, abi.encode(usdc, s.pai)));
            }
            if (s.pai.code.length == 0) { // gate = the CreditWell (USDC in, PAI out); the Troll has no deposit path
                c.deploy(SALT_PAI, abi.encodePacked(type(PAI).creationCode, abi.encode(s.well, s.bridge, paiName, paiSymbol)));
            }
        }
        if (s.bridge.code.length == 0) {
            c.deploy(
                SALT_BRIDGE,
                abi.encodePacked(type(Drawbridge).creationCode, abi.encode(endpoint, s.pai, s.troll, me, laneDelay))
            );
        }

        if (hts && hbarPAI(payable(s.pai)).token() == address(0)) {
            vm.stopBroadcast();
            console2.log("HTS_INIT_SEPARATE: contracts deployed; now send hbarPAI.init() to", s.pai);
            console2.log("  value (weibars)", htsInitValue);
            console2.log("  then re-run this script without HTS_INIT_SEPARATE to wire, seed and hand over");
            return s;
        }
        // every immutable points where the prediction said: the cycle closed
        Drawbridge db = Drawbridge(payable(s.bridge));
        require(Troll(payable(s.troll)).drawbridge() == s.bridge, "troll.drawbridge");
        require(address(Troll(payable(s.troll)).treasury()) == s.treasury, "troll.treasury");
        if (hts) {
            hbarPAI h = hbarPAI(payable(s.pai));
            require(h.drawbridge() == s.bridge && h.token() != address(0), "hpai wiring");
            require(keccak256(bytes(h.symbol())) == keccak256(bytes(paiSymbol)), "pai symbol");
        } else {
            require(PAI(s.pai).drawbridge() == s.bridge && PAI(s.pai).well() == s.well, "pai minters");
            require(keccak256(bytes(PAI(s.pai).symbol())) == keccak256(bytes(paiSymbol)), "pai symbol");
            require(address(CreditWell(s.well).pai()) == s.pai && address(CreditWell(s.well).usdc()) == usdc, "well wiring");
        }
        require(address(db.pai()) == s.pai && address(db.troll()) == s.troll, "bridge wiring");
        require(address(db.endpoint()) == endpoint, "bridge endpoint");
        _governAndReport(db, cfg, s, me, hts);
    }

    /// Configure the lanes, set the guardian, then hand the bridge to the governed account (BRIDGE_OWNER, the operator's
    /// choice 2026-12-04: the HITL account). The deployer configures, then hands over; a re-run after the handover only
    /// verifies. Its own function to keep run() within the stack.
    function _governAndReport(Drawbridge db, string memory cfg, Stack memory s, address me, bool hts) internal {
        address finalOwner = vm.envOr("BRIDGE_OWNER", address(0));
        require(db.owner() == me || db.owner() == finalOwner, "bridge owner");
        if (db.owner() == me) {
            _configureLanes(db, cfg, s.bridge);
            // seed the moat (FINDINGS.md 29): an empty moat can't pay a return message, so the drawbridge starts UP.
            // An EVM call with value (receive() runs; on Hedera a native HBAR transfer would skip it, FINDINGS.md 21).
            uint256 seed = vm.keyExistsJson(cfg, _key(block.chainid, "moatSeed")) ? vm.parseJsonUint(cfg, _key(block.chainid, "moatSeed")) : 0;
            if (seed > 0 && Troll(payable(s.troll)).moat() == 0) {
                (bool ok,) = payable(s.troll).call{value: seed}("");
                require(ok && Troll(payable(s.troll)).moat() > 0, "moat seed failed");
            }
            address g = vm.envOr("BRIDGE_GUARDIAN", address(0)); // a brake held apart from the owner: freeze and lower, nothing else
            if (g != address(0) && db.guardian() != g) db.setGuardian(g);
            // last: offer ownership to the governed account. It becomes the owner when it calls acceptOwnership(); until
            // then this deployer still owns the bridge. The bridge has no LayerZero delegate to hand over.
            // A contract owner must have code on THIS chain (an empty address could never act). A human owner's wallet
            // (bankon.eth on Hedera, operator 2026-12-04) has none, so it is allowed only when named: BRIDGE_OWNER_IS_EOA=1.
            if (finalOwner != address(0)) {
                require(finalOwner.code.length > 0 || vm.envOr("BRIDGE_OWNER_IS_EOA", uint256(0)) == 1, "BRIDGE_OWNER has no code on this chain (set BRIDGE_OWNER_IS_EOA=1 for a wallet)");
                db.transferOwnership(finalOwner);
            }
        }
        vm.stopBroadcast();

        console2.log("chain     ", block.chainid);
        console2.log("deployer  ", me);
        console2.log("Treasury  ", s.treasury);
        console2.log("Troll     ", s.troll);
        console2.log("PAI      ", s.pai);
        console2.log("Drawbridge", s.bridge);
        if (hts) console2.log("hbarPAI token", hbarPAI(payable(s.pai)).token());
        else console2.log("CreditWell", s.well);
        console2.log("lanes     ", db.laneCount());
        console2.log("guardian  ", db.guardian());
        console2.log("owner     ", db.owner());
        console2.log("moat      ", Troll(payable(s.troll)).moat());
    }

    /// Anyone, after laneDelay: switch on every proposed lane on this chain.
    function activate() external {
        (, address me,) = vm.readCallers();
        Drawbridge db = Drawbridge(payable(predict(vm.envOr("BRIDGE_DEPLOYER", me)).bridge));
        uint256 n = db.laneCount();
        vm.startBroadcast();
        for (uint256 i; i < n; i++) {
            uint32 e = db.laneEids(i);
            (, uint64 activatesAt, bool active,) = db.lanes(e);
            if (!active && block.timestamp >= activatesAt) db.activateLane(e);
        }
        vm.stopBroadcast();
    }
}
