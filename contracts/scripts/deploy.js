const { ethers, upgrades } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);

  // Deploy the implementation contract
  const AIDeFiAgent = await ethers.getContractFactory("AIDeFiAgent");
  
  // Initial fee: 0.1% (10 basis points)
  const initialFeePercent = 10;
  
  console.log("Deploying AI DeFi Agent...");
  const aiDeFiAgent = await upgrades.deployProxy(AIDeFiAgent, [deployer.address, initialFeePercent], {
    initializer: "initialize",
  });

  await aiDeFiAgent.waitForDeployment();
  const contractAddress = await aiDeFiAgent.getAddress();

  console.log("AI DeFi Agent deployed to:", contractAddress);
  console.log("Owner:", deployer.address);
  console.log("Initial fee percent:", initialFeePercent);

  // Add common DEX routers
  const commonRouters = {
    // Uniswap V2 Router
    "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D": "Uniswap V2",
    // Uniswap V3 Router
    "0xE592427A0AEce92De3Edee1F18E0157C05861564": "Uniswap V3",
    // SushiSwap Router
    "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F": "SushiSwap",
    // 1inch Router (placeholder - would need actual 1inch router)
    "0x1111111254EEB25477B68fb85Ed929f73A960582": "1inch"
  };

  console.log("\nAdding supported routers...");
  for (const [router, name] of Object.entries(commonRouters)) {
    try {
      await aiDeFiAgent.addRouter(router);
      console.log(`✓ Added ${name} router: ${router}`);
    } catch (error) {
      console.log(`✗ Failed to add ${name} router: ${error.message}`);
    }
  }

  // Add common tokens to whitelist
  const commonTokens = {
    // USDC
    "0xA0b86a33E6441b8C4C8C8C8C8C8C8C8C8C8C8C8": "USDC",
    // USDT
    "0xdAC17F958D2ee523a2206206994597C13D831ec7": "USDT",
    // DAI
    "0x6B175474E89094C44Da98b954EedeAC495271d0F": "DAI",
    // WETH
    "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2": "WETH"
  };

  console.log("\nAdding whitelisted tokens...");
  for (const [token, name] of Object.entries(commonTokens)) {
    try {
      await aiDeFiAgent.whitelistToken(token);
      console.log(`✓ Added ${name} token: ${token}`);
    } catch (error) {
      console.log(`✗ Failed to add ${name} token: ${error.message}`);
    }
  }

  // Verify deployment
  console.log("\nVerifying deployment...");
  const feePercent = await aiDeFiAgent.feePercent();
  const owner = await aiDeFiAgent.owner();
  const isPaused = await aiDeFiAgent.paused();

  console.log("✓ Contract deployed successfully!");
  console.log("  - Fee percent:", feePercent.toString());
  console.log("  - Owner:", owner);
  console.log("  - Paused:", isPaused);

  // Save deployment info
  const deploymentInfo = {
    network: hre.network.name,
    contractAddress: contractAddress,
    owner: deployer.address,
    feePercent: initialFeePercent,
    deploymentTime: new Date().toISOString(),
    routers: Object.keys(commonRouters),
    tokens: Object.keys(commonTokens)
  };

  console.log("\nDeployment Summary:");
  console.log(JSON.stringify(deploymentInfo, null, 2));

  return contractAddress;
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  }); 