const OpenAI = require('openai');

class IntentDetector {
  constructor() {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }

  async detectIntent(userMessage) {
    try {
      const systemPrompt = `You are a DeFi AI assistant that helps users perform blockchain and DeFi actions. 
      
      Analyze the user's message and extract the following information in JSON format:
      
      {
        "intent": "swap|bridge|stake|lend|borrow|send|approve|lp|withdraw|yield_search|check_price|check_balance|question",
        "action": "specific action being requested",
        "token": "token symbol or address",
        "amount": "amount as number",
        "protocol": "protocol name (e.g., Uniswap, Aave, 1inch)",
        "chain": "blockchain network (Ethereum, Arbitrum, Base, Polygon)",
        "recipient": "recipient address if applicable",
        "parameters": {
          "slippage": "slippage tolerance if mentioned",
          "gas": "gas settings if mentioned",
          "deadline": "transaction deadline if mentioned"
        },
        "confidence": "confidence score 0-1",
        "needsClarification": "boolean - true if missing required parameters",
        "clarificationQuestions": ["list of questions to ask user if needed"]
      }
      
      Supported actions:
      - swap: Token swapping on DEXes
      - bridge: Cross-chain asset transfers
      - stake: Staking tokens for rewards
      - lend: Lending tokens on lending protocols
      - borrow: Borrowing tokens from lending protocols
      - send: Simple token transfers
      - approve: Token approvals for contracts
      - lp: Providing liquidity to pools
      - withdraw: Withdrawing from protocols
      - yield_search: Finding best yields
      - check_price: Getting token prices
      - check_balance: Checking wallet balances
      - question: General DeFi questions
      
      Supported chains: Ethereum, Arbitrum, Base, Polygon
      
      Examples:
      "Swap 100 USDC to ETH on Arbitrum" → swap intent
      "Bridge 50 DAI from Ethereum to Base" → bridge intent
      "Find the best yield for staking USDT" → yield_search intent
      "Provide liquidity in ETH/USDC on Uniswap" → lp intent
      "Lend 1000 DAI on Aave" → lend intent
      "What's the current price of ETH?" → check_price intent
      "Check my USDC balance" → check_balance intent
      "How does staking work?" → question intent
      
      Return only valid JSON, no additional text.`;

      const response = await this.openai.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-4',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage }
        ],
        temperature: 0.1,
        max_tokens: 500
      });

      const result = JSON.parse(response.choices[0].message.content);
      return result;
    } catch (error) {
      console.error('Error detecting intent:', error);
      return {
        intent: 'error',
        action: 'error',
        token: null,
        amount: null,
        protocol: null,
        chain: null,
        recipient: null,
        parameters: {},
        confidence: 0,
        needsClarification: true,
        clarificationQuestions: ['I encountered an error processing your request. Please try again.']
      };
    }
  }

  async getClarificationResponse(intent, missingParams) {
    try {
      const clarificationPrompt = `The user wants to ${intent} but is missing the following parameters: ${missingParams.join(', ')}.
      
      Generate 2-3 friendly, specific questions to help the user provide the missing information.
      Return only the questions as a JSON array of strings.`;

      const response = await this.openai.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-4',
        messages: [
          { role: 'system', content: clarificationPrompt },
          { role: 'user', content: 'Generate clarification questions.' }
        ],
        temperature: 0.7,
        max_tokens: 200
      });

      return JSON.parse(response.choices[0].message.content);
    } catch (error) {
      console.error('Error generating clarification:', error);
      return ['Could you please provide more details about your request?'];
    }
  }
}

module.exports = IntentDetector; 