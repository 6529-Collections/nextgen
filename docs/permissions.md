# Administrative permissions

The [generator](../hardhat/scripts/permissions.js) reads the compiler's syntax tree
and ABI for both local variants. The tables cover functions declared directly
on these four contracts with a role modifier. A function grant applies to
its selector. A collection grant applies to the specified collection.

These tables omit inherited functions, checks inside function bodies and
current account assignments. See [roles](architecture.md#who-can-do-what) and
[passing tests](spec/rules.md). The [mainnet Minter](mainnet.md#source-comparison)
uses a different interface.

## NextGenAdmins

| Method | Selector | Role |
| --- | --- | --- |
| `registerAdmin(address,bool)` | `0xe5ad621d` | Registry owner |
| `registerBatchFunctionAdmin(address,bytes4[],bool)` | `0xd21992db` | Registry owner or global admin |
| `registerCollectionAdmin(uint256,address,bool)` | `0x86868b8a` | Registry owner or global admin |
| `registerFunctionAdmin(address,bytes4,bool)` | `0xad278c15` | Registry owner or global admin |

## NextGenCore

| Method | Selector | Role |
| --- | --- | --- |
| `addRandomizer(uint256,address)` | `0x1aab8d69` | Global or function admin |
| `changeMetadataView(uint256,bool)` | `0xf6a85dd0` | Global, function or collection admin |
| `changeTokenData(uint256,string)` | `0x9a8490f3` | Global or function admin |
| `createCollection(string,string,string,string,string,string,string,bytes32,string[])` | `0xe1fa8089` | Global or function admin |
| `freezeCollection(uint256)` | `0xbcc405d0` | Global or function admin |
| `setCollectionData(uint256,address,uint256,uint256,uint256)` | `0x7b5dbac5` | Global, function or collection admin |
| `setFinalSupply(uint256)` | `0x366b0ab2` | Global or function admin |
| `updateCollectionInfo(uint256,string,string,string,string,string,string,string,bytes32,uint256,string[])` | `0x73b40ae9` | Global, function or collection admin |
| `updateContracts(uint8,address)` | `0x88c2dd08` | Global or function admin |
| `updateImagesAndAttributes(uint256[],string[],string[])` | `0xad241020` | Global or function admin |

## NextGenMinterContract

| Method | Selector | Role |
| --- | --- | --- |
| `acceptAddressesAndPercentages(uint256,bool,bool)` | `0xd6516f47` | Global or function admin |
| `airDropTokens(address[],string[],uint256[],uint256,uint256[])` | `0x5ac57d8b` | Global or function admin |
| `emergencyWithdraw()` | `0xdb2e21bc` | Global or function admin |
| `excludeTokensOrResetLD(uint256,uint256,uint256)` | `0xb986eaa7` | Global or function admin |
| `initializeBurn(uint256,uint256,bool)` | `0x1253e16d` | Global or function admin |
| `initializeExternalBurnOrSwap(address,uint256,uint256,uint256,uint256,address,bool)` | `0x4c29c6f2` | Global or function admin |
| `mintAndAuction(address,string,uint256,uint256,uint256)` | `0x46372ba6` | Global or function admin |
| `payArtist(uint256,address,address,uint256,uint256)` | `0x2ebc24b3` | Global or function admin |
| `proposePrimaryAddressesAndPercentages(uint256,address,address,address,uint256,uint256,uint256)` | `0x7e04bcb7` | Artist, global admin or function admin |
| `proposeSecondaryAddressesAndPercentages(uint256,address,address,address,uint256,uint256,uint256)` | `0x1c7a8b22` | Artist, global admin or function admin |
| `setCollectionCosts(uint256,uint256,uint256,uint256,uint256,uint8,address)` | `0xd2f4302f` | Global, function or collection admin |
| `setCollectionPhases(uint256,uint256,uint256,uint256,uint256,bytes32)` | `0xb85f97a0` | Global, function or collection admin |
| `setPrimaryAndSecondarySplits(uint256,uint256,uint256,uint256,uint256)` | `0xd418baec` | Global or function admin |
| `updateAuctionEndTime(uint256,uint256)` | `0xd9f303a2` | Global or function admin |
| `updateContracts(uint256,address)` | `0xcd967f0d` | Global or function admin |

## NextGenAuctions

| Method | Selector | Role |
| --- | --- | --- |
| `emergencyWithdraw()` | `0xdb2e21bc` | Global or function admin |
| `setCollectionAuctionData(uint256,uint256,uint256,uint256,address,bool)` | `0x2e733a7b` | Global or function admin |
| `updateAdminContract(address)` | `0x388d2c24` | Global or function admin |
| `updateMinterContract(address)` | `0x48337282` | Global or function admin |
