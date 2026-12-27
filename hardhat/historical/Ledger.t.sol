// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import {NextGenAdmins} from "../src/NextGenAdmins.sol";
import {NextGenCore} from "../src/NextGenCore.sol";
import {RUNTIME} from "./Expected.sol";

interface Vm {
    function readFileBinary(string calldata) external view returns (bytes memory);
    function deal(address, uint256) external;
    function prank(address) external;
    function warp(uint256) external;
}

interface ArchivedMinter {
    function setCollectionCosts(uint256, uint256, uint256, uint256, uint256, uint8, address) external;
    function setCollectionPhases(uint256, uint256, uint256, uint256, uint256, bytes32) external;
    function mint(uint256, uint256, uint256, string calldata, address, bytes32[] calldata, address, uint256)
        external payable;
    function collectionTotalAmount(uint256) external view returns (uint256);
}

// Independent fixed-price model for the historical Minter. No forge-std dependency.
contract HistoricalLedger {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 constant FIRST = 10_000_000_000;
    // Cover three previous units plus another three-unit attempt and the refund.
    uint256 constant FUNDS = 1 << 100;
    NextGenCore core;
    ArchivedMinter minter;
    uint256 price;
    uint256 remaining = 7;
    mapping(address => uint256) paid;
    address[] owners;

    function isRandomizerContract() external pure returns (bool) { return true; }
    function calculateTokenHash(uint256, uint256, uint256) external pure {}

    function setUp() public {
        vm.warp(1000);
        NextGenAdmins admin = new NextGenAdmins();
        core = new NextGenCore("Local", "T", address(admin), address(0));
        bytes memory creation = abi.encodePacked(vm.readFileBinary("minter.bin"),
            abi.encode(address(core), address(0), address(admin)));
        address deployed;
        assembly { deployed := create(0, add(creation, 32), mload(creation)) }
        require(deployed.codehash == RUNTIME, "Minter runtime mismatch");
        minter = ArchivedMinter(deployed);
        core.updateContracts(2, deployed);
        core.createCollection("", "", "", "", "", "", "", bytes32(0), new string[](0));
        core.setCollectionData(1, address(this), 3, remaining, 60);
        core.addRandomizer(1, address(this));
        for (uint256 i; i < 3; i++) vm.deal(wallet(i), FUNDS);
    }

    function wallet(uint256 index) internal pure returns (address) {
        return address(uint160(10000 + index));
    }

    function order(address buyer, address to, uint256 count, uint256 amount) internal {
        bytes memory callData = abi.encodeCall(ArchivedMinter.mint,
            (1, count, 0, "", to, new bytes32[](0), address(0), 7));
        vm.prank(buyer);
        (bool ok, bytes memory data) = address(minter).call{value: amount}(callData);
        if (paid[buyer] + count > 3) rejection(ok, data, "Max");
        else if (count > remaining) rejection(ok, data, "No supply");
        else if (amount < count * price) rejection(ok, data, "Wrong ETH");
        else {
            require(ok, "valid order failed");
            paid[buyer] += count;
            remaining -= count;
            for (uint256 i; i < count; i++) owners.push(to);
        }
        require(core.viewCirSupply(1) == owners.length, "issuance");
        require(minter.collectionTotalAmount(1) == owners.length * price, "ledger");
        require(address(minter).balance == owners.length * price, "proceeds");
        for (uint256 i; i < 3; i++) {
            address payer = wallet(i);
            require(core.retrieveTokensMintedPublicPerAddress(1, payer) == paid[payer], "allowance");
            require(payer.balance == FUNDS - paid[payer] * price, "refund");
        }
        for (uint256 i; i < owners.length; i++) require(core.ownerOf(FIRST + i) == owners[i], "owner");
    }

    function rejection(bool ok, bytes memory data, string memory reason) internal pure {
        require(!ok && keccak256(data) == keccak256(abi.encodeWithSignature("Error(string)", reason)), "rejection");
    }

    function testFuzzLedger(uint96 unit, uint256 sequence) external {
        price = uint256(unit) + 1;
        minter.setCollectionCosts(1, price, 0, 0, 60, 1, address(core));
        minter.setCollectionPhases(1, 900, 900, 900, 2000, bytes32(0));
        // Every trace includes a rejected underpayment, an overpaid gift and a cap rejection.
        order(wallet(0), wallet(1), 1, price - 1);
        order(wallet(0), wallet(1), 1, price + 7);
        order(wallet(0), wallet(0), 3, 3 * price);
        for (uint256 i; i < 16; i++) {
            uint256 step = uint16(sequence);
            sequence >>= 16;
            uint256 count = 1 + (step >> 4) % 3;
            uint256 due = count * price;
            uint256 value = step % 5 == 0 ? due - 1 : due + (step >> 8);
            order(wallet(step % 3), wallet((step >> 2) % 3), count, value);
        }
    }
}
