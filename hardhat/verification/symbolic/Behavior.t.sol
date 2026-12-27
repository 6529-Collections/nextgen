// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import {NextGenAdmins} from "../src/NextGenAdmins.sol";
import {NextGenCore} from "../src/NextGenCore.sol";
import {NextGenMinterContract} from "../src/MinterContract.sol";
import {NextGenAuctions} from "../src/NextGenAuctions.sol";

import {ROOT} from "./Variant.sol";

interface Vm {
    function deal(address, uint256) external;
    function warp(uint256) external;
}

contract Behavior {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    NextGenAdmins admins;
    NextGenCore core;
    NextGenMinterContract minter;
    NextGenAuctions auction;

    function setUp() public {
        vm.warp(1000);
        admins = new NextGenAdmins();
        core = new NextGenCore("Local", "T", address(admins), address(0));
        minter = new NextGenMinterContract(address(core), address(0), address(admins));
        auction = new NextGenAuctions(address(this), address(this), address(admins));
        core.createCollection("", "", "", "", "", "", "", bytes32(0), new string[](0));
        core.setCollectionData(1, address(this), 5, 100, 60);
    }

    uint256 deadline = 2000;

    // Stub the auction's external reads at a live auction.
    function getAuctionStartTime(uint256) external pure returns (uint256) { return 500; }
    function getAuctionEndTime(uint256) external view returns (uint256) { return deadline; }
    function updateAuctionEndTime(uint256, uint256 end) external { deadline = end; }
    function getAuctionStatus(uint256) external pure returns (bool) { return true; }
    function viewColIDforTokenID(uint256) external pure returns (uint256) { return 1; }
    function retrievewereDataAdded(uint256) external pure returns (bool) { return true; }

    // Catch reverts as assertion failures. Otherwise a reverted symbolic path
    // can count as a pass without reaching the expected observations.
    function check_initialSupply(uint32 count, uint256 limit, address artist) public {
        try this.initialSupply(count, limit, artist) {} catch { assert(false); }
    }

    function initialSupply(uint32 count, uint256 limit, address artist) external {
        core.createCollection("", "", "", "", "", "", "", bytes32(0), new string[](0));
        uint256 cap = uint256(count) + 1;
        core.setCollectionData(2, artist, limit, cap, 100);
        assert(core.viewTokensIndexMin(2) == 20000000000);
        assert(core.viewTokensIndexMax(2) == 20000000000 + count);
        assert(core.viewCirSupply(2) == 0);
        assert(core.retrieveArtistAddress(2) == artist);
        assert(core.viewMaxAllowance(2) == limit);
        assert(core.retrievewereDataAdded(2));
        assert(core.viewTokensIndexMax(1) == 10000000099);
    }

    function check_signedEdit(uint32 cap, uint256 limit, address replacement) public {
        try this.signedEdit(cap, limit, replacement) {} catch { assert(false); }
    }

    function signedEdit(uint32 cap, uint256 limit, address replacement) external {
        core.artistSignature(1, "artist");
        core.setCollectionData(1, replacement, limit, cap, 10);
        assert(core.retrieveArtistAddress(1) == address(this));
        assert(core.viewMaxAllowance(1) == limit);
        assert(core.viewTokensIndexMax(1) == 10000000099);
    }

    function check_fixedQuote(uint256 cost, uint256 rate, uint256 period, address delegate) public {
        try this.fixedQuote(cost, rate, period, delegate) {} catch { assert(false); }
    }

    function fixedQuote(uint256 cost, uint256 rate, uint256 period, address delegate) external {
        minter.setCollectionCosts(1, cost, 0, rate, period, 1, delegate);
        (uint256 price, uint256 floor, uint256 r, uint256 t, uint8 option, address d) = minter.retrieveCollectionMintingDetails(1);
        assert(price == cost && floor == 0 && r == rate && t == period && option == 1 && d == delegate);
        assert(minter.getPrice(1) == cost);
    }

    function check_phaseOrder(uint256 a, uint256 b, uint256 c, uint256 d) public {
        try this.phaseOrder(a, b, c, d) {} catch { assert(false); }
    }

    function phaseOrder(uint256 a, uint256 b, uint256 c, uint256 d) external {
        minter.setCollectionCosts(1, 1, 0, 0, 0, 1, address(0));
        minter.setCollectionPhases(1, a, b, c, d, bytes32(0));
        (uint256 open, uint256 close, , uint256 start, uint256 end) = minter.retrieveCollectionPhases(1);
        assert(open == a && close == b && start == c && end == d);
    }

    uint256 issued;
    function viewCirSupply(uint256) external view returns (uint256) { return issued; }

    function check_periodicQuote(uint32 count, bool rising) public {
        try this.periodicQuote(count, rising) {} catch { assert(false); }
    }

    function periodicQuote(uint32 count, bool rising) external {
        // At 119 wei a 1% rate adds one wei per issued token after rounding.
        issued = count;
        minter.updateContracts(1, address(this));
        minter.setCollectionCosts(1, 119, 0, rising ? 1 : 0, 60, 3, address(0));
        assert(minter.getPrice(1) == (rising ? 119 + uint256(count) : 119));
    }

    function check_auctionTerms(uint256 price, uint256 rate, uint256 extension, address payee, bool active) public {
        try this.auctionTerms(price, rate, extension, payee, active) {} catch { assert(false); }
    }

    function auctionTerms(uint256 price, uint256 rate, uint256 extension, address payee, bool active) external {
        auction.setCollectionAuctionData(1, price, rate, extension, payee, active);
        (uint256 p, uint256 r, uint256 e, address a, bool s) = auction.getCollectionAuctionData(1);
        assert(p == price && r == rate && e == extension && a == payee && s == active);
    }

    function check_firstBid(uint64 amount) public {
        try this.firstBid(amount) {} catch { assert(false); }
    }

    function firstBid(uint64 amount) external {
        uint256 bid = uint256(amount) + 1;
        auction.setCollectionAuctionData(1, 1, 5, 60, address(this), true);
        vm.deal(address(this), bid);
        auction.participateToAuction{value: bid}(10000000000);
        assert(auction.auctionHighestBid(10000000000) == bid);
        assert(auction.auctionHighestBidder(10000000000) == address(this));
        assert(address(auction).balance == bid);
    }

    function check_lateBid(uint64 amount) public {
        try this.lateBid(amount) {} catch { assert(false); }
    }

    function lateBid(uint64 amount) external {
        deadline = 1040;
        uint256 bid = uint256(amount) + 1;
        auction.setCollectionAuctionData(1, 1, 5, 60, address(this), true);
        vm.deal(address(this), bid);
        auction.participateToAuction{value: bid}(10000000000);
        assert(deadline == (ROOT ? 1100 : 1060));
    }

    function check_linearQuote(uint128 floor, uint128 spread) public {
        try this.linearQuote(floor, spread) {} catch { assert(false); }
    }

    function linearQuote(uint128 floor, uint128 spread) external {
        uint256 start = uint256(floor) + spread;
        minter.setCollectionCosts(1, start, floor, 1, 60, 2, address(0));
        minter.setCollectionPhases(1, 400, 400, 400, 2000, bytes32(0));
        assert(minter.getPrice(1) == (spread < 10 ? floor : start - 10));
    }
}
