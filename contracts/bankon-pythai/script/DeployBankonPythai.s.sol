// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {console2} from "forge-std/Script.sol";
import {DeployOps} from "ops/DeployOps.sol";
import {BankonPythai} from "../src/BankonPythai.sol";

/// @title  DeployBankonPythai — BANKON PYTHAI through create3d, in the DeployOps stages
/// @notice OVERLORD_HANDOFF.md is the order of operations; this script is that document, executable.
///
/// Address: create3d f(factory 0xa5A2…320A, deployer, keccak256(label)) — identical on every chain where the same
/// deployer signs, independent of bytecode and constructor arguments. Printed BEFORE any broadcast, checked after.
///
/// Two ways to sign:
///   · EOA (bankon.eth): this script broadcasts, then reads everything back (stages 0–8).
///   · DAIO-held: set DAIO_EXECUTOR to the DAIO's executor. Nothing is broadcast; the script prints the address under
///     that executor and the exact calldata for a DAIO proposal (target = the factory, value 0).
///
/// Environment:
///   DEPLOYER_PRIVATE_KEY | DEPLOYER   the EOA signer (or forge signs with --ledger / --unlocked and --sender)
///   OVERLORD             receives the whole supply and the overlord role. REQUIRED off 31337/1337. Never the proxy.
///   EXPECTED_CHAIN_ID    REQUIRED off 31337/1337
///   SALT_LABEL           default "bankon.pythai.p0wtm" -> 0x1111114b410DbD1d47B874a211Df1BF025487999, the OVERLORD's choice of 2026-12-10 (config/mainnet.json)
///   MIN_BALANCE_WEI      stage-2 floor (default 0.01 ether)
///   ALLOW_ANY_DEPLOYER=1 off a local chain, permit a deployer other than bankon.eth (not the recorded address)
///   DAIO_EXECUTOR        proposal mode (see above)
///
/// Local rehearsal:   anvil &  DEPLOYER_PRIVATE_KEY=0xac09…ff80 forge script script/DeployBankonPythai.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
/// Ethereum (1):      EXPECTED_CHAIN_ID=1 OVERLORD=0x10f7…D169 forge script script/DeployBankonPythai.s.sol --rpc-url $RPC --ledger --sender 0x10f7…D169 --broadcast
contract DeployBankonPythai is DeployOps {
    address internal constant BANKON_ETH = 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169;
    uint256 internal constant SUPPLY = 111111111111111111111111;

    function _local() internal view returns (bool) { return block.chainid == 31337 || block.chainid == 1337; }

    function run() external {
        string memory label = _envOr("SALT_LABEL", "bankon.pythai.p0wtm");
        address daio = _envAddrOr("DAIO_EXECUTOR", address(0));
        address overlord = _envAddrOr("OVERLORD", address(0));

        // ── proposal mode: the DAIO holds the deploy ─────────────────────────────────────────────────
        if (daio != address(0)) {
            require(overlord != address(0), "DeployBankonPythai: OVERLORD is required - name who receives the supply");
            (bytes32 salt, address at) = stage1Predict(daio, label);
            bytes memory init = abi.encodePacked(type(BankonPythai).creationCode, abi.encode(overlord));
            console2.log("PROPOSAL  the DAIO executor calls the create3d factory; nothing is broadcast here");
            console2.log("PROPOSAL  executor:", daio);
            console2.log("PROPOSAL  target (create3d factory):", CREATE3D_FACTORY);
            console2.log("PROPOSAL  value: 0");
            console2.log("PROPOSAL  lands at:", at);
            console2.log("PROPOSAL  calldata = deploy(bytes32,bytes):");
            console2.logBytes(abi.encodeWithSignature("deploy(bytes32,bytes)", salt, init));
            return;
        }

        uint256 pk = _envUintOr("DEPLOYER_PRIVATE_KEY", 0);
        address deployer = pk != 0 ? vm.addr(pk) : vm.envAddress("DEPLOYER");

        // ── 0 PREFLIGHT ──────────────────────────────────────────────────────────────────────────────
        uint256 expected = _envUintOr("EXPECTED_CHAIN_ID", 0);
        if (!_local()) require(expected != 0, "DeployBankonPythai: EXPECTED_CHAIN_ID is required off a local chain");
        stage0Preflight(expected);
        if (overlord == address(0) && _local()) overlord = deployer;
        require(overlord != address(0), "DeployBankonPythai: OVERLORD is required off a local chain - name the holder");
        bool canonical = deployer == BANKON_ETH;
        if (!_local() && !canonical) {
            require(keccak256(bytes(_envOr("ALLOW_ANY_DEPLOYER", "0"))) == keccak256("1"),
                "DeployBankonPythai: off a local chain only bankon.eth deploys the recorded address (ALLOW_ANY_DEPLOYER=1 to override)");
        }
        console2.log("stage 0 PREFLIGHT  deployer:", deployer);
        console2.log("stage 0 PREFLIGHT  OVERLORD:", overlord);

        // ── 1 PREDICT ────────────────────────────────────────────────────────────────────────────────
        stage1Factory(pk, deployer);
        (bytes32 salt, address predicted) = stage1Predict(deployer, label);

        // ── 2 FUND ───────────────────────────────────────────────────────────────────────────────────
        stage2Fund(deployer, _envUintOr("MIN_BALANCE_WEI", 0.01 ether));

        // ── 3 DEPLOY ─────────────────────────────────────────────────────────────────────────────────
        if (pk != 0) vm.startBroadcast(pk); else vm.startBroadcast(deployer);
        address got = stage3Create3d(salt, abi.encodePacked(type(BankonPythai).creationCode, abi.encode(overlord)));
        vm.stopBroadcast();
        stage1Confirm(predicted, got);
        console2.log("stage 3 DEPLOY     BankonPythai:", got);

        // ── 4 VERIFY ─────────────────────────────────────────────────────────────────────────────────
        bytes32 runtime = stage4Verify(got, "BankonPythai.sol:BankonPythai");

        // ── 5 CONFIGURE — nothing is set after construction; the constructor's work is READ BACK ─────
        BankonPythai t = BankonPythai(payable(got));
        require(t.totalSupply() == SUPPLY, "stage 5: supply");
        require(keccak256(bytes(t.name())) == keccak256("BANKON") && keccak256(bytes(t.symbol())) == keccak256("PYTHAI"), "stage 5: name/symbol");
        require(t.limitsEnabled() && t.maxBuy() == 1000e18 && t.maxSell() == 1000e18, "stage 5: default limits");
        require(t.primaryPairAsset() == (block.chainid == 1 ? t.MAINNET_WBTC() : address(0)), "stage 5: primary pair asset");
        console2.log("stage 5 CONFIGURE  supply 111111.111111111111111111 PYTHAI, limits 1000/1000, pair asset read back");

        // ── 7 ASSERT — custody: the OVERLORD holds everything; the deployer and the factory nothing ───
        require(t.overlord() == overlord && t.balanceOf(overlord) == SUPPLY, "stage 7: the OVERLORD does not hold the supply");
        require(t.balanceOf(CREATE3D_FACTORY) == 0, "stage 7: the factory holds supply");
        if (overlord != deployer) require(t.balanceOf(deployer) == 0, "stage 7: the deployer holds supply");
        console2.log("stage 7 ASSERT     overlord() == OVERLORD, balanceOf(OVERLORD) == totalSupply");

        // ── 8 LEDGER ─────────────────────────────────────────────────────────────────────────────────
        string memory k = "bankon-pythai";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeAddress(k, "deployer", deployer);
        vm.serializeAddress(k, "overlord", overlord);
        vm.serializeBool(k, "canonicalDeployer", canonical);
        vm.serializeAddress(k, "create3dFactory", CREATE3D_FACTORY);
        vm.serializeString(k, "saltLabel", label);
        vm.serializeBytes32(k, "salt", salt);
        vm.serializeAddress(k, "address", got);
        vm.serializeBytes32(k, "runtimeHash", runtime);
        vm.serializeUint(k, "totalSupply", SUPPLY);
        string memory json = vm.serializeUint(k, "block", block.number);
        string memory dir = string.concat("deployments/", vm.toString(block.chainid));
        vm.createDir(dir, true);
        vm.writeJson(json, string.concat(dir, "/bankon-pythai.json"));
        console2.log("stage 8 LEDGER     receipt:", string.concat(dir, "/bankon-pythai.json"));
    }
}
