const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { ethers } = require('ethers');
require('dotenv').config();

const DeFiAgent = require('./defiAgent');

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize DeFi Agent
const defiAgent = new DeFiAgent();

// Initialize blockchain providers
const providers = {
  'Ethereum': new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL),
  'Arbitrum': new ethers.JsonRpcProvider(process.env.ARBITRUM_RPC_URL),
  'Base': new ethers.JsonRpcProvider(process.env.BASE_RPC_URL),
  'Polygon': new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL)
};

// Contract ABI (simplified for the new contract)
const CONTRACT_ABI = [
  "function executeSwap(address user, address fromToken, address toToken, uint256 amountIn, uint256 minAmountOut, bytes calldata swapData) external",
  "function executeStaking(address user, address token, uint256 amount, bytes calldata stakingData) external",
  "function executeLending(address user, address token, uint256 amount, string memory action, bytes calldata lendingData) external",
  "function initiateBridge(address user, address token, uint256 amount, uint256 destinationChainId, bytes calldata bridgeData) external",
  "function feePercent() external view returns (uint256)",
  "function getFeeAmount(uint256 amount) external view returns (uint256)",
  "function isAuthorizedAgent(address agent) external view returns (bool)",
  "event SwapExecuted(address indexed user, address indexed fromToken, address indexed toToken, uint256 amountIn, uint256 amountOut, uint256 feeCollected, string protocol)",
  "event BridgeInitiated(address indexed user, address indexed token, uint256 amount, uint256 destinationChainId, uint256 feeCollected, string bridgeProtocol)",
  "event StakingExecuted(address indexed user, address indexed token, uint256 amount, uint256 feeCollected, string protocol)",
  "event LendingExecuted(address indexed user, address indexed token, uint256 amount, string action, uint256 feeCollected, string protocol)"
];

// Initialize contract instance
let contract;
if (process.env.CONTRACT_ADDRESS) {
  const provider = providers['Ethereum'];
  contract = new ethers.Contract(process.env.CONTRACT_ADDRESS, CONTRACT_ABI, provider);
}

// Security middleware
app.use(helmet());
app.use(cors());

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API Routes

// Chat endpoint - Main AI interaction
app.post('/api/chat', async (req, res) => {
  try {
    const { message, walletAddress } = req.body;
    
    if (!message) {
      return res.status(400).json({
        success: false,
        error: 'Message is required'
      });
    }

    console.log('Received message:', message);
    
    const response = await defiAgent.processUserMessage(message, walletAddress);
    
    res.json({
      success: true,
      response
    });
  } catch (error) {
    console.error('Error in chat endpoint:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error'
    });
  }
});

// Execute transaction endpoint
app.post('/api/execute', async (req, res) => {
  try {
    const { action, data, walletAddress } = req.body;
    
    if (!action || !data || !walletAddress) {
      return res.status(400).json({
        success: false,
        error: 'Action, data, and wallet address are required'
      });
    }

    if (!contract) {
      return res.status(500).json({
        success: false,
        error: 'Smart contract not configured'
      });
    }

    let result;
    
    switch (action) {
      case 'execute_swap':
        result = await executeSwap(data, walletAddress);
        break;
        
      case 'execute_bridge':
        result = await executeBridge(data, walletAddress);
        break;
        
      case 'execute_staking':
        result = await executeStaking(data, walletAddress);
        break;
        
      case 'execute_lending':
        result = await executeLending(data, walletAddress);
        break;
        
      default:
        return res.status(400).json({
          success: false,
          error: 'Unsupported action'
        });
    }

    res.json({
      success: true,
      result
    });
  } catch (error) {
    console.error('Error executing action:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to execute action'
    });
  }
});

// Get wallet balance
app.get('/api/balance', async (req, res) => {
  try {
    const { address, chain = 'Ethereum' } = req.query;
    
    if (!address) {
      return res.status(400).json({
        success: false,
        error: 'Wallet address is required'
      });
    }

    const provider = providers[chain];
    if (!provider) {
      return res.status(400).json({
        success: false,
        error: 'Unsupported chain'
      });
    }

    const balance = await provider.getBalance(address);
    
    res.json({
      success: true,
      balance: ethers.formatEther(balance),
      chain
    });
  } catch (error) {
    console.error('Error getting balance:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get balance'
    });
  }
});

// Get transaction history
app.get('/api/transactions', async (req, res) => {
  try {
    const { address, chain = 'Ethereum' } = req.query;
    
    if (!address) {
      return res.status(400).json({
        success: false,
        error: 'Wallet address is required'
      });
    }

    const provider = providers[chain];
    if (!provider) {
      return res.status(400).json({
        success: false,
        error: 'Unsupported chain'
      });
    }

    // Get recent transactions (this would typically query a database)
    const transactions = await getTransactionHistory(address, provider);
    
    res.json({
      success: true,
      transactions
    });
  } catch (error) {
    console.error('Error getting transactions:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get transactions'
    });
  }
});

// Get supported actions
app.get('/api/actions', (req, res) => {
  res.json({
    success: true,
    actions: [
      {
        name: 'swap',
        description: 'Swap tokens on DEXes',
        example: 'Swap 100 USDC to ETH on Arbitrum',
        protocols: ['Uniswap V2', 'Uniswap V3', 'SushiSwap', '1inch']
      },
      {
        name: 'bridge',
        description: 'Bridge assets between chains',
        example: 'Bridge 50 DAI from Ethereum to Base',
        protocols: ['Across Protocol', 'Connext', 'Stargate']
      },
      {
        name: 'lend',
        description: 'Lend tokens on lending protocols',
        example: 'Lend 1000 DAI on Aave',
        protocols: ['Aave', 'Compound', 'MakerDAO']
      },
      {
        name: 'borrow',
        description: 'Borrow tokens from lending protocols',
        example: 'Borrow 500 USDC on Aave',
        protocols: ['Aave', 'Compound', 'MakerDAO']
      },
      {
        name: 'stake',
        description: 'Stake tokens for rewards',
        example: 'Stake 1000 USDT on Lido',
        protocols: ['Lido', 'Rocket Pool', 'Frax']
      },
      {
        name: 'lp',
        description: 'Provide liquidity to pools',
        example: 'Provide liquidity in ETH/USDC on Uniswap',
        protocols: ['Uniswap V3', 'SushiSwap', 'Balancer']
      },
      {
        name: 'yield_search',
        description: 'Find best yields for tokens',
        example: 'Find the best yield for staking USDT',
        protocols: ['All protocols']
      },
      {
        name: 'check_price',
        description: 'Get current token prices',
        example: 'What\'s the current price of ETH?',
        protocols: ['Price feeds']
      },
      {
        name: 'check_balance',
        description: 'Check wallet balances',
        example: 'Check my USDC balance',
        protocols: ['All chains']
      }
    ]
  });
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'AI DeFi Agent is running',
    timestamp: new Date().toISOString(),
    contractAddress: process.env.CONTRACT_ADDRESS || 'Not configured',
    supportedChains: Object.keys(providers)
  });
});

// Transaction execution functions
async function executeSwap(data, walletAddress) {
  try {
    const { fromToken, toToken, amount, chain = 'Ethereum' } = data;
    
    // Get swap quote from SDK
    const quote = await defiAgent.swapHandler.getSwapQuote(
      fromToken,
      toToken,
      amount,
      chain
    );

    if (!quote.success) {
      throw new Error(quote.error);
    }

    // Prepare transaction data for smart contract
    const swapData = {
      user: walletAddress,
      fromToken,
      toToken,
      amountIn: amount,
      minAmountOut: quote.expectedOutput,
      swapData: quote.swapData
    };

    return {
      success: true,
      transaction: swapData,
      quote: quote
    };
  } catch (error) {
    console.error('Error executing swap:', error);
    throw error;
  }
}

async function executeBridge(data, walletAddress) {
  try {
    const { token, amount, fromChain, toChain } = data;
    
    const quote = await defiAgent.bridgeHandler.getBridgeQuote(
      token,
      amount,
      fromChain,
      toChain
    );

    if (!quote.success) {
      throw new Error(quote.error);
    }

    const bridgeData = {
      user: walletAddress,
      token,
      amount,
      destinationChainId: quote.destinationChainId,
      bridgeData: quote.bridgeData
    };

    return {
      success: true,
      transaction: bridgeData,
      quote: quote
    };
  } catch (error) {
    console.error('Error executing bridge:', error);
    throw error;
  }
}

async function executeStaking(data, walletAddress) {
  try {
    const { token, amount, protocol } = data;
    
    const stakingData = {
      user: walletAddress,
      token,
      amount,
      stakingData: '0x' // Placeholder - would be prepared by SDK
    };

    return {
      success: true,
      transaction: stakingData
    };
  } catch (error) {
    console.error('Error executing staking:', error);
    throw error;
  }
}

async function executeLending(data, walletAddress) {
  try {
    const { token, amount, action, protocol } = data;
    
    const lendingData = {
      user: walletAddress,
      token,
      amount,
      action,
      lendingData: '0x' // Placeholder - would be prepared by SDK
    };

    return {
      success: true,
      transaction: lendingData
    };
  } catch (error) {
    console.error('Error executing lending:', error);
    throw error;
  }
}

async function getTransactionHistory(address, provider) {
  // This would typically query a database or blockchain
  // For now, return mock data
  return [
    {
      id: 1,
      type: 'swap',
      description: 'Swapped 100 USDC to ETH',
      status: 'success',
      amount: '100 USDC',
      timestamp: new Date().toISOString(),
      hash: '0x1234567890abcdef'
    },
    {
      id: 2,
      type: 'bridge',
      description: 'Bridged 50 DAI to Base',
      status: 'pending',
      amount: '50 DAI',
      timestamp: new Date(Date.now() - 3600000).toISOString(),
      hash: '0xabcdef1234567890'
    }
  ];
}

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    error: 'Something broke!'
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Route not found'
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 AI DeFi Agent Backend running on port ${PORT}`);
  console.log(`🔗 API endpoint: http://localhost:${PORT}/api/chat`);
  console.log(`💚 Health check: http://localhost:${PORT}/api/health`);
  console.log(`📊 Contract address: ${process.env.CONTRACT_ADDRESS || 'Not configured'}`);
});

module.exports = app; 