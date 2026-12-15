// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {THOT_v1} from "../src/THOT_v1.sol";
import {dNFTEvolution} from "../src/dNFTEvolution.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

/// @notice Can each token of the suite be traded as a commodity? Each test sells the way an ordinary
///         ERC-721 marketplace does: the holder approves the venue once with setApprovalForAll, and the
///         venue moves the token with safeTransferFrom when a buyer pays. Nothing here changes a contract:
///         it records what each one does under that flow, so testnet/minters/AUDIT.md can cite it.
///
///         Verdicts pinned below:
///         - open iNFT, no bond, no enforced royalty ... trades like any ERC-721; ERC-2981 answers
///         - sealed iNFT ............................... does not: it moves only with transferWithSealedKey
///         - iNFT with an enforced royalty ............. only through a venue that calls payRoyalty first,
///                                                       and is due again after every move
///         - soulbound iNFT (bind) ..................... never
///         - THOT_v1 ................................... trades; no ERC-2981 and an empty tokenURI
///         - dNFTEvolution ............................. never: it stays in the iNFT's own account
contract CommodityTradeTest is Test {
    iNFT_7857 internal nft;
    THOT_v1 internal thot;

    address internal admin = address(0xA11CE);
    address internal minter = address(0xB0B);
    address internal oracle = address(0x0C1E);
    address internal royaltyTo = address(0xCAFE);
    address internal seller = address(0x5E11);
    address internal buyer = address(0xB0E);
    address internal market = address(0x3A2E7);   // the venue: approved operator, calls the transfer

    bytes32 internal constant META = bytes32(uint256(0xCCCC));
    bytes32 internal constant SKEY = keccak256("seller-key");
    bytes32 internal MINTER;

    function setUp() public {
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, royaltyTo, 500, oracle, address(0xDEAD), 0.01 ether);
        MINTER = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(MINTER, minter);
        thot = new THOT_v1("THOT", "THOT", admin);
        bytes32 pillar = thot.PILLAR_ROLE();
        vm.prank(admin);
        thot.grantRole(pillar, minter);
        vm.deal(market, 10 ether);
    }

    function _open(address to, uint256 salt) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintOpenAgent(to, bytes32(salt), "0g://open", META, 2048, 8, "https://mindx.pythai.net/inft/open");
    }

    /// The venue's side of a sale: list (approve once), then settle by moving the token.
    function _list(IERC721 t) internal {
        vm.prank(seller);
        t.setApprovalForAll(market, true);
    }

    function _settle(IERC721 t, uint256 id) internal {
        vm.prank(market);
        t.safeTransferFrom(seller, buyer, id);
    }

    /* ── iNFT, open: the commodity ────────────────────────────────── */

    function test_OpenINFT_TradesThroughAMarketplace() public {
        uint256 id = _open(seller, 1);
        (address to, uint256 amount) = nft.royaltyInfo(id, 1 ether);
        assertEq(to, royaltyTo, "ERC-2981 names the royalty receiver");
        assertEq(amount, 0.05 ether, "5% of the sale");
        assertTrue(nft.supportsInterface(0x2a55205a), "ERC-2981");
        _list(nft);
        _settle(nft, id);
        assertEq(nft.ownerOf(id), buyer, "the buyer holds it");
        assertFalse(nft.locked(id), "and can sell it on");
        vm.prank(buyer);
        nft.transferFrom(buyer, seller, id);   // resale needs nothing special
        assertEq(nft.ownerOf(id), seller);
    }

    function test_OpenINFT_ListingIsNotEscrow_TheSellerCanRewriteTheURI() public {
        // A listing leaves the token with the seller, so what the buyer saw can change before the fill.
        uint256 id = _open(seller, 2);
        _list(nft);
        vm.prank(seller);
        nft.setTokenURI(id, "https://example.invalid/changed");
        _settle(nft, id);
        assertEq(nft.tokenURI(id), "https://example.invalid/changed", "the buyer gets the rewritten metadata");
    }

    /* ── iNFT, sealed: not a marketplace commodity ────────────────── */

    function test_SealedINFT_RefusesAMarketplaceTransfer() public {
        vm.prank(minter);
        uint256 id = nft.mintAgent(seller, bytes32(uint256(3)), "0g://sealed", META, 2048, 8, SKEY, "https://mindx.pythai.net/inft/sealed");
        _list(nft);
        vm.prank(market);
        vm.expectRevert(iNFT_7857.TransferRequiresSealedKey.selector);
        nft.safeTransferFrom(seller, buyer, id);
        assertEq(nft.ownerOf(id), seller);
    }

    /* ── iNFT, enforced royalty: only a venue that pays ───────────── */

    function test_EnforcedRoyalty_NeedsPayRoyaltyThenTrades_AndIsDueAgain() public {
        iNFT_7857.RoyaltyTerms memory terms = iNFT_7857.RoyaltyTerms({receiver: royaltyTo, fixedWei: 0.001 ether, bps: 500});
        vm.prank(minter);
        uint256 id = nft.mintOpenAgentWithRoyalty(seller, bytes32(uint256(4)), "0g://roy", META, 2048, 8, "https://mindx.pythai.net/inft/roy", terms);
        assertTrue(nft.locked(id), "locked until its royalty is paid");
        (, uint256 reported) = nft.royaltyInfo(id, 1 ether);
        assertEq(reported, 0, "ERC-2981 reports 0: the token collects its own royalty");
        _list(nft);

        // an ordinary venue that only transfers fails
        vm.prank(market);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyUnpaid.selector, id));
        nft.safeTransferFrom(seller, buyer, id);

        // a venue that pays first settles
        uint256 due = nft.royaltyDue(id, 1 ether);
        uint256 before = royaltyTo.balance;
        vm.prank(market);
        nft.payRoyalty{value: due}(id, 1 ether);
        _settle(nft, id);
        assertEq(nft.ownerOf(id), buyer);
        assertEq(nft.royaltyBalance(royaltyTo), due, "the royalty is credited to its receiver (pull payment)");
        vm.prank(royaltyTo);
        nft.withdrawRoyalty(payable(royaltyTo));
        assertEq(royaltyTo.balance - before, due, "and withdrawn by the receiver");
        assertTrue(nft.locked(id), "and is due again before the next move");
    }

    /* ── iNFT, soulbound: never a commodity ───────────────────────── */

    function test_BoundINFT_NeverTrades() public {
        uint256 id = _open(seller, 5);
        vm.prank(seller);
        nft.bind(id);
        _list(nft);
        vm.prank(market);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, id));
        nft.safeTransferFrom(seller, buyer, id);
    }

    /* ── THOT_v1: trades, but carries no royalty and no metadata ──── */

    function test_THOT_TradesThroughAMarketplace() public {
        vm.prank(minter);
        uint256 id = thot.commit(seller, bytes32(uint256(6)), bytes32(uint256(7)), address(0x0617), bytes32(0));
        assertEq(thot.ownerOf(id), seller);
        assertFalse(thot.supportsInterface(0x2a55205a), "no ERC-2981: a venue pays no creator royalty");
        assertEq(bytes(thot.tokenURI(id)).length, 0, "an empty tokenURI: a venue shows nothing");
        _list(thot);
        _settle(thot, id);
        assertEq(thot.ownerOf(id), buyer, "the buyer holds the memory token");
    }

    /* ── dNFTEvolution: travels with the iNFT, never alone ────────── */

    function test_dNFT_NeverLeavesTheAgentAccount() public {
        uint256 agent = _open(seller, 8);
        address account = address(0xACC7);
        Evo evo = new Evo(account);
        dNFTEvolution dnft = new dNFTEvolution(address(nft), address(evo));
        dnft.mint(agent);
        assertEq(dnft.ownerOf(agent), account, "minted to the iNFT's own account");
        vm.prank(account);
        dnft.setApprovalForAll(market, true);
        vm.prank(market);
        vm.expectRevert(dNFTEvolution.Bound.selector);
        dnft.safeTransferFrom(account, buyer, agent);
        // selling the iNFT is how its state changes hands: the account (ERC-6551) follows the iNFT
        _list(nft);
        _settle(nft, agent);
        assertEq(nft.ownerOf(agent), buyer);
        assertEq(dnft.ownerOf(agent), account, "the dNFT stays where it was, in the account the buyer now controls");
    }
}

/// The two reads dNFTEvolution makes of iNFTEvolution, nothing more.
contract Evo {
    address internal immutable acct;
    constructor(address a) { acct = a; }
    function accountOf(uint256) external view returns (address) { return acct; }
    function versionCount(uint256) external pure returns (uint256) { return 0; }
}
