const IntentDetector = require('./ai/intentDetector');
const SwapHandler = require('./protocols/swapHandler');
const BridgeHandler = require('./protocols/bridgeHandler');
const LendingHandler = require('./protocols/lendingHandler');
const { ethers } = require('ethers');

class DeFiAgent {
  constructor() {
    this.intentDetector = new IntentDetector();
    this.swapHandler = new SwapHandler();
    this.bridgeHandler = new BridgeHandler();
    this.lendingHandler = new LendingHandler();
    
    // Initialize providers for different chains
    this.providers = {
      'Ethereum': new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL),
      'Arbitrum': new ethers.JsonRpcProvider(process.env.ARBITRUM_RPC_URL),
      'Base': new ethers.JsonRpcProvider(process.env.BASE_RPC_URL),
      'Polygon': new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL)
    };
  }

  async processUserMessage(userMessage, walletAddress = null) {
    try {
      // Step 1: Detect intent using ChatGPT
      const intent = await this.intentDetector.detectIntent(userMessage);
      
      console.log('Detected intent:', intent);

      // Step 2: Check if clarification is needed
      if (intent.needsClarification) {
        return {
          type: 'clarification',
          message: 'I need some clarification to help you better.',
          questions: intent.clarificationQuestions,
          intent: intent.intent
        };
      }

      // Step 3: Route to appropriate handler based on intent
      switch (intent.intent) {
        case 'swap':
          return await this.handleSwap(intent, walletAddress);
        
        case 'bridge':
          return await this.handleBridge(intent, walletAddress);
        
        case 'lend':
        case 'borrow':
          return await this.handleLending(intent, walletAddress);
        
        case 'stake':
          return await this.handleStaking(intent, walletAddress);
        
        case 'lp':
          return await this.handleLiquidityProvision(intent, walletAddress);
        
        case 'yield_search':
          return await this.handleYieldSearch(intent);
        
        case 'check_price':
          return await this.handlePriceCheck(intent);
        
        case 'check_balance':
          return await this.handleBalanceCheck(intent, walletAddress);
        
        case 'question':
          return await this.handleGeneralQuestion(userMessage);
        
        default:
          return {
            type: 'error',
            message: 'I\'m not sure how to help with that request. Could you please rephrase?'
          };
      }
    } catch (error) {
      console.error('Error processing user message:', error);
      return {
        type: 'error',
        message: 'Sorry, I encountered an error processing your request. Please try again.'
      };
    }
  }

  async handleSwap(intent, walletAddress) {
    try {
      const { token, amount, protocol, chain } = intent;
      
      // Parse token pair (e.g., "USDC to ETH")
      const [fromToken, toToken] = this.parseTokenPair(token);
      
      if (!fromToken || !toToken) {
        return {
          type: 'error',
          message: 'Please specify both the token you want to swap from and to (e.g., "USDC to ETH")'
        };
      }

      // Get swap quote
      const quote = await this.swapHandler.getSwapQuote(
        fromToken,
        toToken,
        amount,
        chain || 'Ethereum'
      );

      if (!quote.success) {
        return {
          type: 'error',
          message: `Failed to get swap quote: ${quote.error}`
        };
      }

      return {
        type: 'swap_quote',
        message: `Here's your swap quote:`,
        data: {
          fromToken,
          toToken,
          amount,
          expectedOutput: quote.expectedOutput,
          priceImpact: quote.priceImpact,
          gasEstimate: quote.gasEstimate,
          protocol: quote.protocol,
          chain: quote.chain
        },
        actions: [
          {
            label: 'Execute Swap',
            action: 'execute_swap',
            data: { fromToken, toToken, amount, chain: quote.chain }
          },
          {
            label: 'Get New Quote',
            action: 'new_quote',
            data: { fromToken, toToken, amount, chain: quote.chain }
          }
        ]
      };
    } catch (error) {
      console.error('Error handling swap:', error);
      return {
        type: 'error',
        message: 'Failed to process swap request. Please try again.'
      };
    }
  }

  async handleBridge(intent, walletAddress) {
    try {
      const { token, amount, chain } = intent;
      
      // Parse bridge details (e.g., "DAI from Ethereum to Base")
      const bridgeDetails = this.parseBridgeDetails(token);
      
      if (!bridgeDetails) {
        return {
          type: 'error',
          message: 'Please specify the token and chains for bridging (e.g., "DAI from Ethereum to Base")'
        };
      }

      const quote = await this.bridgeHandler.getBridgeQuote(
        bridgeDetails.token,
        amount,
        bridgeDetails.fromChain,
        bridgeDetails.toChain
      );

      if (!quote.success) {
        return {
          type: 'error',
          message: `Failed to get bridge quote: ${quote.error}`
        };
      }

      return {
        type: 'bridge_quote',
        message: `Here's your bridge quote:`,
        data: {
          token: bridgeDetails.token,
          amount,
          fromChain: bridgeDetails.fromChain,
          toChain: bridgeDetails.toChain,
          estimatedTime: quote.estimatedTime,
          fee: quote.fee,
          gasEstimate: quote.gasEstimate,
          protocol: quote.protocol
        },
        actions: [
          {
            label: 'Execute Bridge',
            action: 'execute_bridge',
            data: { token: bridgeDetails.token, amount, fromChain: bridgeDetails.fromChain, toChain: bridgeDetails.toChain }
          }
        ]
      };
    } catch (error) {
      console.error('Error handling bridge:', error);
      return {
        type: 'error',
        message: 'Failed to process bridge request. Please try again.'
      };
    }
  }

  async handleLending(intent, walletAddress) {
    try {
      const { token, amount, action, chain } = intent;
      
      const quote = await this.lendingHandler.getLendingQuote(
        token,
        amount,
        action,
        chain || 'Ethereum'
      );

      if (!quote.success) {
        return {
          type: 'error',
          message: `Failed to get lending quote: ${quote.error}`
        };
      }

      return {
        type: 'lending_quote',
        message: `Here's your ${action} quote:`,
        data: {
          token,
          amount,
          action,
          apy: quote.apy,
          gasEstimate: quote.gasEstimate,
          protocol: quote.protocol,
          chain: quote.chain
        },
        actions: [
          {
            label: `Execute ${action.charAt(0).toUpperCase() + action.slice(1)}`,
            action: `execute_${action}`,
            data: { token, amount, action, chain: quote.chain }
          }
        ]
      };
    } catch (error) {
      console.error('Error handling lending:', error);
      return {
        type: 'error',
        message: 'Failed to process lending request. Please try again.'
      };
    }
  }

  async handleYieldSearch(intent) {
    try {
      const { token, chain } = intent;
      
      const yields = await this.lendingHandler.getBestYields(
        token,
        chain || 'Ethereum'
      );

      if (!yields.success) {
        return {
          type: 'error',
          message: `Failed to get yield data: ${yields.error}`
        };
      }

      return {
        type: 'yield_search',
        message: `Here are the best yields for ${token}:`,
        data: {
          token,
          chain: yields.chain,
          yields: yields.yields
        }
      };
    } catch (error) {
      console.error('Error handling yield search:', error);
      return {
        type: 'error',
        message: 'Failed to search for yields. Please try again.'
      };
    }
  }

  async handlePriceCheck(intent) {
    try {
      const { token, chain } = intent;
      
      const price = await this.swapHandler.getTokenPrice(
        token,
        chain || 'Ethereum'
      );

      if (!price.success) {
        return {
          type: 'error',
          message: `Failed to get price: ${price.error}`
        };
      }

      return {
        type: 'price_check',
        message: `Current price of ${token}:`,
        data: {
          token,
          price: price.price,
          chain: price.chain
        }
      };
    } catch (error) {
      console.error('Error handling price check:', error);
      return {
        type: 'error',
        message: 'Failed to get price. Please try again.'
      };
    }
  }

  async handleBalanceCheck(intent, walletAddress) {
    try {
      const { token, chain } = intent;
      
      if (!walletAddress) {
        return {
          type: 'error',
          message: 'Please connect your wallet to check balances.'
        };
      }

      const provider = this.providers[chain || 'Ethereum'];
      const balance = await provider.getBalance(walletAddress);

      return {
        type: 'balance_check',
        message: `Balance for ${walletAddress}:`,
        data: {
          walletAddress,
          token: token || 'ETH',
          balance: ethers.formatEther(balance),
          chain: chain || 'Ethereum'
        }
      };
    } catch (error) {
      console.error('Error handling balance check:', error);
      return {
        type: 'error',
        message: 'Failed to check balance. Please try again.'
      };
    }
  }

  async handleGeneralQuestion(userMessage) {
    try {
      const response = await this.intentDetector.openai.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-4',
        messages: [
          {
            role: 'system',
            content: `You are a DeFi expert assistant. Answer questions about DeFi, blockchain, and cryptocurrency in a helpful and educational way. Keep responses concise and informative.`
          },
          {
            role: 'user',
            content: userMessage
          }
        ],
        temperature: 0.7,
        max_tokens: 300
      });

      return {
        type: 'question_answer',
        message: response.choices[0].message.content
      };
    } catch (error) {
      console.error('Error handling general question:', error);
      return {
        type: 'error',
        message: 'Sorry, I encountered an error answering your question. Please try again.'
      };
    }
  }

  // Helper methods for parsing user input
  parseTokenPair(tokenString) {
    // Parse "USDC to ETH" format
    const match = tokenString.match(/(\w+)\s+to\s+(\w+)/i);
    if (match) {
      return [match[1].toUpperCase(), match[2].toUpperCase()];
    }
    return [null, null];
  }

  parseBridgeDetails(tokenString) {
    // Parse "DAI from Ethereum to Base" format
    const match = tokenString.match(/(\w+)\s+from\s+(\w+)\s+to\s+(\w+)/i);
    if (match) {
      return {
        token: match[1].toUpperCase(),
        fromChain: match[2],
        toChain: match[3]
      };
    }
    return null;
  }

  // Placeholder methods for other actions
  async handleStaking(intent, walletAddress) {
    return {
      type: 'info',
      message: 'Staking functionality is coming soon!'
    };
  }

  async handleLiquidityProvision(intent, walletAddress) {
    return {
      type: 'info',
      message: 'Liquidity provision functionality is coming soon!'
    };
  }
}

module.exports = DeFiAgent; 