const axios = require('axios');
const { ethers } = require('ethers');

class BridgeHandler {
  constructor() {
    this.acrossApiUrl = process.env.ACROSS_API_URL || 'https://api.across.to';
    this.supportedChains = {
      'Ethereum': 1,
      'Arbitrum': 42161,
      'Base': 8453,
      'Polygon': 137
    };
  }

  async getBridgeQuote(fromToken, amount, fromChain, toChain) {
    try {
      const fromChainId = this.supportedChains[fromChain];
      const toChainId = this.supportedChains[toChain];

      if (!fromChainId || !toChainId) {
        throw new Error(`Unsupported chain: ${fromChain} or ${toChain}`);
      }

      // Get bridge quote from Across Protocol
      const response = await axios.get(`${this.acrossApiUrl}/api/v1/quote`, {
        params: {
          originChainId: fromChainId,
          destinationChainId: toChainId,
          token: fromToken,
          amount: amount,
          recipient: '0x0000000000000000000000000000000000000000' // Will be replaced
        }
      });

      return {
        success: true,
        fromToken,
        amount,
        fromChain,
        toChain,
        destinationChainId: toChainId,
        bridgeContract: response.data.bridgeContract,
        bridgeData: response.data.bridgeData,
        estimatedTime: response.data.estimatedTime,
        fee: response.data.fee,
        protocol: 'Across Protocol',
        gasEstimate: response.data.gasEstimate
      };
    } catch (error) {
      console.error('Error getting bridge quote:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async executeBridge(fromToken, amount, fromChain, toChain, recipient, walletAddress) {
    try {
      const fromChainId = this.supportedChains[fromChain];
      const toChainId = this.supportedChains[toChain];

      if (!fromChainId || !toChainId) {
        throw new Error(`Unsupported chain: ${fromChain} or ${toChain}`);
      }

      // Get bridge transaction data
      const response = await axios.post(`${this.acrossApiUrl}/api/v1/transfer`, {
        originChainId: fromChainId,
        destinationChainId: toChainId,
        token: fromToken,
        amount: amount,
        recipient: recipient,
        sender: walletAddress
      });

      return {
        success: true,
        transaction: response.data.transaction,
        gasEstimate: response.data.gasEstimate,
        protocol: 'Across Protocol',
        fromChain,
        toChain
      };
    } catch (error) {
      console.error('Error executing bridge:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getBridgeStatus(transactionHash, fromChain) {
    try {
      const chainId = this.supportedChains[fromChain];
      
      const response = await axios.get(`${this.acrossApiUrl}/api/v1/status`, {
        params: {
          transactionHash,
          chainId
        }
      });

      return {
        success: true,
        status: response.data.status,
        estimatedCompletion: response.data.estimatedCompletion,
        transactionHash
      };
    } catch (error) {
      console.error('Error getting bridge status:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getSupportedBridges(fromChain, toChain) {
    try {
      const fromChainId = this.supportedChains[fromChain];
      const toChainId = this.supportedChains[toChain];

      const response = await axios.get(`${this.acrossApiUrl}/api/v1/bridges`, {
        params: {
          fromChainId,
          toChainId
        }
      });

      return {
        success: true,
        bridges: response.data.bridges,
        fromChain,
        toChain
      };
    } catch (error) {
      console.error('Error getting supported bridges:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = BridgeHandler; 