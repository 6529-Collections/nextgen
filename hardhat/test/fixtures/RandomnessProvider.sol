// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

/// Values outside the production pool's range distinguish the replacement.
contract FixedPool {
    function randomNumber() external pure returns (uint256) { return 1001; }
    function randomWord() external pure returns (string memory) { return "replacement"; }
}

interface VrfReceiver {
    function rawFulfillRandomWords(uint256 id, uint256[] memory words) external;
}

interface ArrngReceiver {
    function receiveRandomness(uint256 id, uint256[] memory words) external;
}

/// Local request router. Tests choose the words and the order of delivery.
contract RandomnessProvider {
    uint256 private nextId = 41;
    uint64 public lastSubscriptionId;
    mapping(uint256 => address) private consumers;

    function requestRandomWords(bytes32, uint64 subscriptionId, uint16, uint32, uint32 count) external returns (uint256) {
        require(count == 1);
        lastSubscriptionId = subscriptionId;
        return record();
    }

    function requestRandomWords(uint256 count, address refund) external payable returns (uint256) {
        require(count == 1 && refund == msg.sender);
        return record();
    }

    function record() private returns (uint256) {
        consumers[nextId] = msg.sender;
        return nextId++;
    }

    function deliverVRF(uint256 id, uint256[] calldata words) external {
        VrfReceiver(consumers[id]).rawFulfillRandomWords(id, words);
    }

    function deliverARRNG(uint256 id, uint256[] calldata words) external {
        ArrngReceiver(consumers[id]).receiveRandomness(id, words);
    }
}
