// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

/// Test double for the Core calls used by public sales, exchanges and airdrops.
/// Record arguments that the bundled Core or randomizers do not expose.
contract MintRecorder {
    event Minted(uint256 collection, address recipient, uint256 phase);
    event Dropped(uint256 index, address recipient, uint256 salt);
    uint256 private issued;

    function retrievewereDataAdded(uint256) external pure returns (bool) { return true; }
    function viewMaxAllowance(uint256) external pure returns (uint256) { return 4; }
    function retrieveTokensMintedPublicPerAddress(uint256, address) external pure returns (uint256) { return 0; }
    function viewTokensIndexMin(uint256 id) external pure returns (uint256) { return id * 10_000_000_000; }
    function viewTokensIndexMax(uint256 id) external pure returns (uint256) { return id * 10_000_000_000 + 7; }
    function viewCirSupply(uint256) external view returns (uint256) { return issued; }

    function mint(uint256, address, address to, string calldata, uint256, uint256 id, uint256 phase) external {
        ++issued;
        emit Minted(id, to, phase);
    }

    function airDropTokens(uint256 index, address to, string calldata, uint256 salt, uint256) external {
        ++issued;
        emit Dropped(index, to, salt);
    }
}
