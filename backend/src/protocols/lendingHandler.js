const axios = require('axios');
const { ethers } = require('ethers');

class LendingHandler {
  constructor() {
    this.aaveApiUrl = process.env.AAVE_API_URL || 'https://api.aave.com/v3';
    this.supportedChains = {
      'Ethereum': 1,
      'Arbitrum': 42161,
      'Base': 8453,
      'Polygon': 137
    };
    
    // Initialize providers
    this.providers = {
      'Ethereum': new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL),
      'Arbitrum': new ethers.JsonRpcProvider(process.env.ARBITRUM_RPC_URL),
      'Base': new ethers.JsonRpcProvider(process.env.BASE_RPC_URL),
      'Polygon': new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL)
    };
  }

  async getLendingMarkets(chain = 'Ethereum') {
    try {
      const chainId = this.supportedChains[chain];
      const response = await axios.get(`${this.aaveApiUrl}/markets`, {
        params: { chainId }
      });

      return {
        success: true,
        markets: response.data.markets,
        chain
      };
    } catch (error) {
      console.error('Error getting lending markets:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getLendingQuote(token, amount, action, chain = 'Ethereum') {
    try {
      const chainId = this.supportedChains[chain];
      
      // Try Aave first
      const aaveQuote = await this.getAaveQuote(token, amount, action, chain);
      if (aaveQuote.success) {
        return aaveQuote;
      }

      // Fallback to Compound
      const compoundQuote = await this.getCompoundQuote(token, amount, action, chain);
      if (compoundQuote.success) {
        return compoundQuote;
      }

      throw new Error('No lending quote available');
    } catch (error) {
      console.error('Error getting lending quote:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getAaveQuote(token, amount, action, chain) {
    try {
      // Use Aave API instead of SDK
      const response = await axios.get(`${this.aaveApiUrl}/reserves`, {
        params: {
          chainId: this.supportedChains[chain]
        }
      });

      // Find token data
      const tokenData = response.data.reserves.find(reserve => 
        reserve.underlyingAsset.toLowerCase() === token.toLowerCase()
      );

      if (!tokenData) {
        throw new Error(`Token ${token} not found in Aave`);
      }

      // Calculate APY
      const apy = action === 'supply' ? 
        parseFloat(tokenData.supplyAPY) : 
        parseFloat(tokenData.variableBorrowAPY);

      // Prepare transaction data
      const lendingData = this.prepareAaveTransaction(token, amount, action, chain);

      return {
        success: true,
        token,
        amount,
        action,
        chain,
        apy: apy / 100, // Convert to decimal
        gasEstimate: '200000', // Estimated gas
        protocol: 'Aave',
        lendingData,
        marketData: tokenData
      };
    } catch (error) {
      console.error('Aave quote error:', error);
      return { success: false, error: error.message };
    }
  }

  async getCompoundQuote(token, amount, action, chain) {
    try {
      // Use Compound API instead of SDK
      const response = await axios.get('https://api.compound.finance/api/v2/markets');
      
      const market = response.data.markets.find(m => 
        m.underlying.symbol.toLowerCase() === token.toLowerCase()
      );

      if (!market) {
        throw new Error(`Token ${token} not found in Compound`);
      }

      // Calculate APY
      const apy = action === 'supply' ? 
        parseFloat(market.supplyRate.value) : 
        parseFloat(market.borrowRate.value);

      // Prepare transaction data
      const lendingData = this.prepareCompoundTransaction(token, amount, action, chain);

      return {
        success: true,
        token,
        amount,
        action,
        chain,
        apy: apy / 100, // Convert to decimal
        gasEstimate: '180000', // Estimated gas
        protocol: 'Compound',
        lendingData,
        marketData: market
      };
    } catch (error) {
      console.error('Compound quote error:', error);
      return { success: false, error: error.message };
    }
  }

  prepareAaveTransaction(token, amount, action, chain) {
    // Aave V3 transaction data
    const lendingPoolAddress = '0x8dFf5E27EA6b7AC08EbFdf9eB090F32ee9a30fec'; // Aave V3
    
    let functionName, params;
    
    if (action === 'supply') {
      functionName = 'supply';
      params = [
        token, // asset
        amount, // amount
        '0x0000000000000000000000000000000000000000', // onBehalfOf
        0 // referralCode
      ];
    } else if (action === 'borrow') {
      functionName = 'borrow';
      params = [
        token, // asset
        amount, // amount
        2, // interestRateMode (variable)
        0, // referralCode
        '0x0000000000000000000000000000000000000000' // onBehalfOf
      ];
    }

    const iface = new ethers.Interface([
      `function ${functionName}(address asset, uint256 amount, address onBehalfOf, uint16 referralCode)`,
      `function ${functionName}(address asset, uint256 amount, uint256 interestRateMode, uint16 referralCode, address onBehalfOf)`
    ]);

    return {
      to: lendingPoolAddress,
      data: iface.encodeFunctionData(functionName, params),
      value: 0
    };
  }

  prepareCompoundTransaction(token, amount, action, chain) {
    // Compound transaction data
    const comptrollerAddress = '0x3d9819210A31b4961b30EF54bE2aeD79B9c9Cd3B';
    
    let functionName, params;
    
    if (action === 'supply') {
      functionName = 'mint';
      params = [amount];
    } else if (action === 'borrow') {
      functionName = 'borrow';
      params = [amount];
    }

    const iface = new ethers.Interface([
      `function ${functionName}(uint256 amount)`
    ]);

    return {
      to: comptrollerAddress,
      data: iface.encodeFunctionData(functionName, params),
      value: 0
    };
  }

  async executeLending(token, amount, action, walletAddress, chain = 'Ethereum') {
    try {
      const quote = await this.getLendingQuote(token, amount, action, chain);
      
      if (!quote.success) {
        throw new Error(quote.error);
      }

      // Prepare transaction data for smart contract
      const lendingData = {
        token,
        amount,
        action,
        protocol: quote.protocol,
        transactionData: quote.lendingData
      };

      return {
        success: true,
        transaction: lendingData,
        gasEstimate: quote.gasEstimate,
        protocol: quote.protocol,
        action,
        chain
      };
    } catch (error) {
      console.error('Error executing lending:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getLendingPositions(walletAddress, chain = 'Ethereum') {
    try {
      const chainId = this.supportedChains[chain];
      
      // Get Aave positions
      const aavePositions = await this.getAavePositions(walletAddress, chain);
      
      // Get Compound positions
      const compoundPositions = await this.getCompoundPositions(walletAddress, chain);
      
      const allPositions = [...aavePositions, ...compoundPositions];

      return {
        success: true,
        positions: allPositions,
        totalSupplied: allPositions.reduce((sum, pos) => sum + (pos.supplied || 0), 0),
        totalBorrowed: allPositions.reduce((sum, pos) => sum + (pos.borrowed || 0), 0),
        healthFactor: this.calculateHealthFactor(allPositions),
        chain
      };
    } catch (error) {
      console.error('Error getting lending positions:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getAavePositions(walletAddress, chain) {
    try {
      // Use Aave API to get user positions
      const response = await axios.get(`${this.aaveApiUrl}/user-reserves`, {
        params: {
          user: walletAddress,
          chainId: this.supportedChains[chain]
        }
      });

      return response.data.userReserves.map(reserve => ({
        protocol: 'Aave',
        token: reserve.underlyingAsset,
        supplied: parseFloat(reserve.currentATokenBalance),
        borrowed: parseFloat(reserve.currentVariableDebt),
        apy: parseFloat(reserve.supplyAPY) / 100
      }));
    } catch (error) {
      console.error('Error getting Aave positions:', error);
      return [];
    }
  }

  async getCompoundPositions(walletAddress, chain) {
    try {
      // Use Compound API to get user positions
      const response = await axios.get(`https://api.compound.finance/api/v2/account/${walletAddress}`);
      
      return response.data.accounts.map(account => ({
        protocol: 'Compound',
        token: account.underlying.symbol,
        supplied: parseFloat(account.cTokenBalance),
        borrowed: parseFloat(account.borrowBalance),
        apy: parseFloat(account.supplyRate) / 100
      }));
    } catch (error) {
      console.error('Error getting Compound positions:', error);
      return [];
    }
  }

  calculateHealthFactor(positions) {
    // Simplified health factor calculation
    const totalCollateral = positions.reduce((sum, pos) => sum + (pos.supplied || 0), 0);
    const totalBorrowed = positions.reduce((sum, pos) => sum + (pos.borrowed || 0), 0);
    
    if (totalBorrowed === 0) return 999; // No debt
    
    return totalCollateral / totalBorrowed;
  }

  async getBestYields(token, chain = 'Ethereum') {
    try {
      const yields = [];
      
      // Get Aave yields
      const aaveQuote = await this.getAaveQuote(token, '1000000000000000000', 'supply', chain);
      if (aaveQuote.success) {
        yields.push({
          protocol: 'Aave',
          apy: aaveQuote.apy,
          tvl: '1000000000', // Mock TVL
          risk: 'Low'
        });
      }

      // Get Compound yields
      const compoundQuote = await this.getCompoundQuote(token, '1000000000000000000', 'supply', chain);
      if (compoundQuote.success) {
        yields.push({
          protocol: 'Compound',
          apy: compoundQuote.apy,
          tvl: '800000000', // Mock TVL
          risk: 'Low'
        });
      }

      // Sort by APY
      yields.sort((a, b) => b.apy - a.apy);

      return {
        success: true,
        token,
        chain,
        yields
      };
    } catch (error) {
      console.error('Error getting best yields:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = LendingHandler; 