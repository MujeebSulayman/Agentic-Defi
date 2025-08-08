// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/security/PausableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title AI DeFi Agent
 * @dev Simplified smart contract for executing DeFi actions with AI agent integration
 */
contract AIDeFiAgent is Initializable, PausableUpgradeable, OwnableUpgradeable, UUPSUpgradeable {
    using SafeERC20 for IERC20;

    // Fee configuration
    uint256 public feePercent; // Basis points (100 = 1%)
    uint256 public constant FEE_DENOMINATOR = 10000;
    
    // Authorized agents (backend services)
    mapping(address => bool) public authorizedAgents;
    
    // Events
    event SwapExecuted(
        address indexed user,
        address indexed fromToken,
        address indexed toToken,
        uint256 amountIn,
        uint256 amountOut,
        uint256 feeCollected,
        string protocol
    );
    
    event BridgeInitiated(
        address indexed user,
        address indexed token,
        uint256 amount,
        uint256 destinationChainId,
        uint256 feeCollected,
        string bridgeProtocol
    );
    
    event StakingExecuted(
        address indexed user,
        address indexed token,
        uint256 amount,
        uint256 feeCollected,
        string protocol
    );
    
    event LendingExecuted(
        address indexed user,
        address indexed token,
        uint256 amount,
        string action,
        uint256 feeCollected,
        string protocol
    );
    
    event FeeWithdrawn(address indexed owner, uint256 amount);
    event AgentAuthorized(address indexed agent);
    event AgentRemoved(address indexed agent);
    event FeeUpdated(uint256 oldFee, uint256 newFee);

    // Modifiers
    modifier onlyAuthorized() {
        require(msg.sender == owner() || isAuthorizedAgent(msg.sender), "Not authorized");
        _;
    }

    modifier onlyAgent() {
        require(isAuthorizedAgent(msg.sender), "Only authorized agents");
        _;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address _owner, uint256 _feePercent) public initializer {
        __Pausable_init();
        __Ownable_init(_owner);
        __UUPSUpgradeable_init();
        
        feePercent = _feePercent;
    }

    /**
     * @dev Execute a token swap (called by authorized agent)
     */
    function executeSwap(
        address user,
        address fromToken,
        address toToken,
        uint256 amountIn,
        uint256 minAmountOut,
        bytes calldata swapData
    ) external onlyAgent whenNotPaused {
        require(amountIn > 0, "Invalid amount");
        
        // Calculate fee
        uint256 feeAmount = (amountIn * feePercent) / FEE_DENOMINATOR;
        uint256 swapAmount = amountIn - feeAmount;
        
        // Transfer tokens from user to contract
        IERC20(fromToken).safeTransferFrom(user, address(this), amountIn);
        
        // Execute swap (data prepared by backend SDK)
        IERC20(fromToken).safeApprove(msg.sender, swapAmount);
        (bool success, ) = msg.sender.call(swapData);
        require(success, "Swap failed");
        
        // Transfer output tokens to user
        uint256 balance = IERC20(toToken).balanceOf(address(this));
        require(balance >= minAmountOut, "Insufficient output");
        IERC20(toToken).safeTransfer(user, balance);
        
        emit SwapExecuted(user, fromToken, toToken, amountIn, balance, feeAmount, "DEX");
    }

    /**
     * @dev Execute staking action (called by authorized agent)
     */
    function executeStaking(
        address user,
        address token,
        uint256 amount,
        bytes calldata stakingData
    ) external onlyAgent whenNotPaused {
        require(amount > 0, "Invalid amount");
        
        // Calculate fee
        uint256 feeAmount = (amount * feePercent) / FEE_DENOMINATOR;
        uint256 stakeAmount = amount - feeAmount;
        
        // Transfer tokens from user
        IERC20(token).safeTransferFrom(user, address(this), amount);
        
        // Execute staking (data prepared by backend SDK)
        IERC20(token).safeApprove(msg.sender, stakeAmount);
        (bool success, ) = msg.sender.call(stakingData);
        require(success, "Staking failed");
        
        emit StakingExecuted(user, token, amount, feeAmount, "Protocol");
    }

    /**
     * @dev Execute lending/borrowing action (called by authorized agent)
     */
    function executeLending(
        address user,
        address token,
        uint256 amount,
        string memory action,
        bytes calldata lendingData
    ) external onlyAgent whenNotPaused {
        require(amount > 0, "Invalid amount");
        
        // Calculate fee
        uint256 feeAmount = (amount * feePercent) / FEE_DENOMINATOR;
        uint256 lendingAmount = amount - feeAmount;
        
        // Transfer tokens from user
        IERC20(token).safeTransferFrom(user, address(this), amount);
        
        // Execute lending (data prepared by backend SDK)
        IERC20(token).safeApprove(msg.sender, lendingAmount);
        (bool success, ) = msg.sender.call(lendingData);
        require(success, "Lending failed");
        
        emit LendingExecuted(user, token, amount, action, feeAmount, "Protocol");
    }

    /**
     * @dev Initiate cross-chain bridge (called by authorized agent)
     */
    function initiateBridge(
        address user,
        address token,
        uint256 amount,
        uint256 destinationChainId,
        bytes calldata bridgeData
    ) external onlyAgent whenNotPaused {
        require(amount > 0, "Invalid amount");
        
        // Calculate fee
        uint256 feeAmount = (amount * feePercent) / FEE_DENOMINATOR;
        uint256 bridgeAmount = amount - feeAmount;
        
        // Transfer tokens from user
        IERC20(token).safeTransferFrom(user, address(this), amount);
        
        // Execute bridge (data prepared by backend SDK)
        IERC20(token).safeApprove(msg.sender, bridgeAmount);
        (bool success, ) = msg.sender.call(bridgeData);
        require(success, "Bridge failed");
        
        emit BridgeInitiated(user, token, amount, destinationChainId, feeAmount, "Bridge");
    }

    /**
     * @dev Withdraw collected fees
     */
    function withdrawFees(address token) external onlyOwner {
        uint256 balance = IERC20(token).balanceOf(address(this));
        require(balance > 0, "No fees to withdraw");
        
        IERC20(token).safeTransfer(owner(), balance);
        emit FeeWithdrawn(owner(), balance);
    }

    /**
     * @dev Withdraw ETH fees
     */
    function withdrawETHFees() external onlyOwner {
        uint256 balance = address(this).balance;
        require(balance > 0, "No ETH fees to withdraw");
        
        (bool success, ) = owner().call{value: balance}("");
        require(success, "ETH transfer failed");
        
        emit FeeWithdrawn(owner(), balance);
    }

    // Admin functions
    function addAuthorizedAgent(address agent) external onlyOwner {
        authorizedAgents[agent] = true;
        emit AgentAuthorized(agent);
    }

    function removeAuthorizedAgent(address agent) external onlyOwner {
        authorizedAgents[agent] = false;
        emit AgentRemoved(agent);
    }

    function updateFee(uint256 newFeePercent) external onlyOwner {
        require(newFeePercent <= 500, "Fee too high"); // Max 5%
        uint256 oldFee = feePercent;
        feePercent = newFeePercent;
        emit FeeUpdated(oldFee, newFeePercent);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // View functions
    function isAuthorizedAgent(address agent) public view returns (bool) {
        return authorizedAgents[agent];
    }

    function getFeeAmount(uint256 amount) public view returns (uint256) {
        return (amount * feePercent) / FEE_DENOMINATOR;
    }

    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {}

    // Emergency functions
    function emergencyWithdraw(address token) external onlyOwner {
        uint256 balance = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransfer(owner(), balance);
    }

    function emergencyWithdrawETH() external onlyOwner {
        uint256 balance = address(this).balance;
        (bool success, ) = owner().call{value: balance}("");
        require(success, "ETH transfer failed");
    }

    // Receive function for ETH
    receive() external payable {}
} 