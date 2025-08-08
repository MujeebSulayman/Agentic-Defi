const axios = require('axios');
const { ethers } = require('ethers');
const { Token, CurrencyAmount, Percent } = require('@uniswap/sdk-core');
const { Pool, SwapQuoter, SwapRouter } = require('@uniswap/v3-sdk');

class SwapHandler {
  constructor() {
    this.oneInchApiKey = process.env.ONEINCH_API_KEY;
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

  async getSwapQuote(fromToken, toToken, amount, chain = 'Ethereum', slippage = 1) {
    try {
      const chainId = this.supportedChains[chain];
      if (!chainId) {
        throw new Error(`Unsupported chain: ${chain}`);
      }

      // Try 1inch first for best rates
      const oneInchQuote = await this.get1inchQuote(fromToken, toToken, amount, chainId);
      if (oneInchQuote.success) {
        return oneInchQuote;
      }

      // Fallback to Uniswap SDK
      const uniswapQuote = await this.getUniswapQuote(fromToken, toToken, amount, chain);
      if (uniswapQuote.success) {
        return uniswapQuote;
      }

      throw new Error('No swap route found');
    } catch (error) {
      console.error('Error getting swap quote:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async get1inchQuote(fromToken, toToken, amount, chainId) {
    try {
      const quoteUrl = `https://api.1inch.dev/swap/v6.0/${chainId}/quote`;
      const response = await axios.get(quoteUrl, {
        params: {
          src: fromToken,
          dst: toToken,
          amount: amount,
          from: '0x0000000000000000000000000000000000000000',
          slippage: 1
        },
        headers: {
          'Authorization': `Bearer ${this.oneInchApiKey}`,
          'Accept': 'application/json'
        }
      });

      return {
        success: true,
        fromToken,
        toToken,
        amount,
        expectedOutput: response.data.toTokenAmount,
        priceImpact: response.data.priceImpact,
        gasEstimate: response.data.gas,
        protocol: '1inch',
        chain: chainId,
        swapData: response.data.tx.data,
        route: response.data.protocol
      };
    } catch (error) {
      console.error('1inch quote error:', error);
      return { success: false, error: error.message };
    }
  }

  async getUniswapQuote(fromToken, toToken, amount, chain) {
    try {
      const provider = this.providers[chain];
      if (!provider) {
        throw new Error(`Provider not found for chain: ${chain}`);
      }

      // Create token instances
      const fromTokenInstance = new Token(
        this.supportedChains[chain],
        fromToken,
        18, // decimals
        'FROM',
        'From Token'
      );

      const toTokenInstance = new Token(
        this.supportedChains[chain],
        toToken,
        18, // decimals
        'TO',
        'To Token'
      );

      // Create amount instance
      const amountInstance = CurrencyAmount.fromRawAmount(
        fromTokenInstance,
        amount
      );

      // Get pool data (simplified - in production you'd fetch actual pool data)
      const pool = await this.getPool(fromTokenInstance, toTokenInstance, provider);
      
      // Create swap quote
      const quoter = new SwapQuoter(pool, provider);
      const quote = await quoter.getQuote(amountInstance, toTokenInstance, {
        fee: 3000, // 0.3% fee tier
        sqrtPriceLimitX96: 0
      });

      return {
        success: true,
        fromToken,
        toToken,
        amount,
        expectedOutput: quote.amountOut.toString(),
        priceImpact: quote.priceImpact.toFixed(2),
        gasEstimate: '150000', // Estimated gas
        protocol: 'Uniswap V3',
        chain,
        swapData: quote.swapData,
        route: 'Uniswap V3'
      };
    } catch (error) {
      console.error('Uniswap quote error:', error);
      return { success: false, error: error.message };
    }
  }

  async getPool(tokenA, tokenB, provider) {
    // Simplified pool creation - in production you'd fetch actual pool data
    const poolAddress = '0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8'; // Example pool
    const pool = new Pool(
      tokenA,
      tokenB,
      3000, // fee tier
      '1000000000000000000', // sqrt price
      1000000, // liquidity
      0 // tick
    );
    return pool;
  }

  async executeSwap(fromToken, toToken, amount, walletAddress, chain = 'Ethereum', slippage = 1) {
    try {
      const quote = await this.getSwapQuote(fromToken, toToken, amount, chain, slippage);
      
      if (!quote.success) {
        throw new Error(quote.error);
      }

      // Prepare transaction data for smart contract
      const swapData = {
        fromToken,
        toToken,
        amount,
        minAmountOut: quote.expectedOutput,
        swapData: quote.swapData,
        protocol: quote.protocol
      };

      return {
        success: true,
        transaction: swapData,
        gasEstimate: quote.gasEstimate,
        protocol: quote.protocol,
        chain: quote.chain
      };
    } catch (error) {
      console.error('Error executing swap:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getTokenPrice(token, chain = 'Ethereum') {
    try {
      const chainId = this.supportedChains[chain];
      const priceUrl = `https://api.1inch.dev/price/v1.1/${chainId}`;
      
      const response = await axios.get(priceUrl, {
        params: {
          tokens: token,
          currency: 'USD'
        },
        headers: {
          'Authorization': `Bearer ${this.oneInchApiKey}`,
          'Accept': 'application/json'
        }
      });

      return {
        success: true,
        token,
        price: response.data[token.toLowerCase()],
        chain
      };
    } catch (error) {
      console.error('Error getting token price:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getSupportedTokens(chain = 'Ethereum') {
    // Return common tokens for the chain
    const tokens = {
      'Ethereum': [
        { symbol: 'USDC', address: '0xA0b86a33E6441b8C4C8C8C8C8C8C8C8C8C8C8C8' },
        { symbol: 'USDT', address: '0xdAC17F958D2ee523a2206206994597C13D831ec7' },
        { symbol: 'DAI', address: '0x6B175474E89094C44Da98b954EedeAC495271d0F' },
        { symbol: 'WETH', address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2' }
      ],
      'Arbitrum': [
        { symbol: 'USDC', address: '0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8' },
        { symbol: 'USDT', address: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9' },
        { symbol: 'WETH', address: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1' }
      ]
    };

    return {
      success: true,
      tokens: tokens[chain] || [],
      chain
    };
  }
}

module.exports = SwapHandler; 