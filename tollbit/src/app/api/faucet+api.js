/**
 * ⛽ GEPPETTO LABS - USDC FAUCET API
 * 
 * Transfers 0.1 USDC on Base Sepolia to the requester's wallet.
 * Uses OWS (Open Wallet Standard) for managed transaction signing.
 */

import { Hono } from "hono";
import { 
  createPublicClient, 
  http, 
  encodeFunctionData, 
  serializeTransaction, 
  parseSignature,
  keccak256
} from "viem";
import { baseSepolia } from "viem/chains";

const app = new Hono();

// ── CONFIGURATION ────────────────────────────────────────────────────────────

const USDC_ADDRESS = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const USDC_DECIMALS = 6;
const AMOUNT_UNIT = 100000n; // 0.1 USDC = 10^5 units (assuming 6 decimals)

const FAUCET_WALLET_NAME = "Faucet";
const OWS_BASE_URL = "https://ows.blankit.dpdns.org";
const FAUCET_API_KEY = process.env.FAUCET_APIKEY;

// Minimal ERC20 ABI for transfer() function
const ERC20_ABI = [
  {
    name: "transfer",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
];

// ── HELPERS ──────────────────────────────────────────────────────────────────

const vLog = (...args) => {
  if (process.env.VERBOSE_DEBUG === 'true') {
    console.log(">> [FAUCET_API:VERBOSE]", ...args);
  }
};

/**
 * Resolves the Faucet's current EVM address from the OWS Server.
 */
async function getFaucetAddress() {
  vLog(`Resolving address for wallet: ${FAUCET_WALLET_NAME}`);
  
  const headers = new Headers();
  headers.append("x-api-key", FAUCET_API_KEY);
  
  const response = await fetch(`${OWS_BASE_URL}/api/wallets/${FAUCET_WALLET_NAME}/keys`, {
    method: "GET",
    headers,
  });

  if (!response.ok) {
    throw new Error(`Failed to resolve Faucet address: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  const evmAccount = data.accounts?.find(acc => acc.chainId === "eip155:1" || acc.chainId === "eip155:84532");
  
  if (!evmAccount?.address) {
    throw new Error(`No EVM address found for ${FAUCET_WALLET_NAME}.`);
  }

  return evmAccount.address;
}

// ── ROUTE HANDLER ────────────────────────────────────────────────────────────

app.post("/api/faucet", async (c) => {
  const traceId = c.req.header("X-Geppetto-Trace-Id") || Math.random().toString(36).substring(7);
  vLog(`[TRACE: ${traceId}] Incoming faucet request.`);

  try {
    const { address } = await c.req.json();
    if (!address || !address.startsWith("0x")) {
      return c.json({ error: "Invalid recipient address.", traceId }, 400);
    }

    if (!FAUCET_API_KEY) {
      return c.json({ error: "Faucet service unavailable (Missing API Key).", traceId }, 503);
    }

    // 1. Initialize Base Sepolia Public Client
    const publicClient = createPublicClient({
      chain: baseSepolia,
      transport: http(),
    });

    // 2. Resolve Faucet Source Address
    const faucetAddress = await getFaucetAddress();
    vLog(`Faucet Source: ${faucetAddress}`);

    // 3. Prepare Transaction Parameters (Nonce, Fees, Gas)
    const nonce = await publicClient.getTransactionCount({ address: faucetAddress });
    const { maxFeePerGas, maxPriorityFeePerGas } = await publicClient.estimateFeesPerGas();
    
    // 4. Encode ERC20 Transfer Data
    const data = encodeFunctionData({
      abi: ERC20_ABI,
      functionName: "transfer",
      args: [address, AMOUNT_UNIT],
    });

    // 5. Build and Serialize Unsigned Transaction (EIP-1559)
    const transactionRequest = {
      to: USDC_ADDRESS,
      data,
      nonce,
      maxFeePerGas,
      maxPriorityFeePerGas,
      gas: 65000n, // ERC20 transfer is roughly 60k
      chainId: baseSepolia.id,
      type: 'eip1559',
    };

    const txHex = serializeTransaction(transactionRequest);
    vLog(`Unsigned TxHex: ${txHex}`);

    // 6. Request Signature from OWS Server
    vLog(`Requesting signature from OWS for ${FAUCET_WALLET_NAME}...`);
    const signResponse = await fetch(`${OWS_BASE_URL}/api/wallets/${FAUCET_WALLET_NAME}/sign-transaction`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": FAUCET_API_KEY,
      },
      body: JSON.stringify({
        chain: "evm",
        txHex,
      }),
    });

    if (!signResponse.ok) {
        const errorData = await signResponse.json().catch(() => ({}));
        throw new Error(`OWS Signing failed: ${errorData.error || signResponse.statusText}`);
    }

    const { result: signatureData } = await signResponse.json();
    vLog(`Signature received: ${signatureData.signature}`);

    // 7. Serialize Signed Transaction
    // Signature format MUST have 0x prefix for parseSignature
    const rawSig = signatureData.signature.startsWith("0x") 
      ? signatureData.signature 
      : `0x${signatureData.signature}`;
      
    const signature = parseSignature(rawSig);
    
    // Ensure the signature is correctly formatted for EIP-1559 (Type 2)
    // viem's serializeTransaction handles mapping v -> yParity if v is 0 or 1.
    const signedTx = serializeTransaction(transactionRequest, signature);
    vLog(`Signed TxHex: ${signedTx}`);

    // 8. Broadcast to Network
    const hash = await publicClient.sendRawTransaction({
      serializedTransaction: signedTx,
    });

    console.log(`>> [FAUCET_API:SUCCESS] [TRACE: ${traceId}] Sent 0.1 USDC to ${address}. Hash: ${hash}`);

    return c.json({
      success: true,
      message: "0.1 USDC sent successfully!",
      hash,
      recipient: address,
      traceId,
    });

  } catch (err) {
    console.error(`>> [FAUCET_API:ERROR] [TRACE: ${traceId}]`, err.message);
    return c.json({
      error: `Faucet failed: ${err.message}`,
      traceId,
    }, 500);
  }
});

export const POST = (req) => app.fetch(req);
