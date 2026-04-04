import express from "express";
import {
  createWallet,
  getWallet,
  createApiKey,
  signMessage,
  signTransaction,
} from "@open-wallet-standard/core";

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware to parse JSON bodies
app.use(express.json());

// ==========================================
// MIDDLEWARE: Protect Admin Routes
// ==========================================
// This ensures no one can create wallets or generate API keys without the master secret.
const requireAdminKey = (req, res, next) => {
  const adminKey = req.headers["x-admin-key"];

  // In production, set this in your environment variables
  const SERVER_SECRET = process.env.ADMIN_SECRET;

  if (adminKey !== SERVER_SECRET) {
    return res.status(403).json({ error: "Forbidden. Invalid Admin Key." });
  }
  next();
};

// ==========================================
// 1. Create a new wallet (Admin Only)
// ==========================================
app.post("/api/wallets", requireAdminKey, (req, res) => {
  // passphrase and words are optional. If omitted, creates an unencrypted 12-word wallet.
  const { name, passphrase, words } = req.body;

  if (!name) {
    return res.status(400).json({ error: "Wallet 'name' is required." });
  }

  try {
    const wallet = createWallet(name, passphrase, words);
    res.status(201).json({
      message: "Wallet created successfully",
      wallet: {
        id: wallet.id,
        name: wallet.name,
        createdAt: wallet.createdAt,
        accountCount: wallet.accounts.length,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 2. Get public keys based on wallet name (Admin Only)
// ==========================================
app.get("/api/wallets/:name/keys", requireAdminKey, (req, res) => {
  const { name } = req.params;

  try {
    const wallet = getWallet(name);

    // Return the accounts array which contains the chain-native addresses (public keys)
    res.status(200).json({
      walletId: wallet.id,
      name: wallet.name,
      accounts: wallet.accounts,
    });
  } catch (error) {
    res
      .status(404)
      .json({ error: `Wallet '${name}' not found. ${error.message}` });
  }
});

// ==========================================
// 3. Create an API key for a wallet (Admin Only)
// ==========================================
app.post("/api/wallets/:name/api-keys", requireAdminKey, (req, res) => {
  const { name } = req.params;

  // 1. Destructure passphrase from the body.
  // We default it to an empty string "" if not provided.
  const { keyName, passphrase = "", policyIds = [] } = req.body;

  if (!keyName) {
    return res.status(400).json({ error: "'keyName' is required." });
  }

  try {
    // 2. Pass the passphrase as the 4th argument here
    const apiKey = createApiKey(keyName, [name], policyIds, passphrase);

    res.status(201).json({
      message: "API Key created. SAVE THE TOKEN NOW.",
      apiKey: apiKey,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 4. Consume a wallet with an API key (Agent Endpoint)
// ==========================================
// Note: This route does NOT use requireAdminKey. It uses the x-api-key header.
app.post("/api/wallets/:name/sign", (req, res) => {
  const { name } = req.params;
  const { chain, message } = req.body;

  // Extract the agent's API key from the custom header
  const apiToken = req.headers["x-api-key"];

  if (!apiToken) {
    return res.status(401).json({
      error:
        "Unauthorized. Please provide your API key in the 'x-api-key' header.",
    });
  }

  if (!chain || !message) {
    return res
      .status(400)
      .json({ error: "'chain' and 'message' are required." });
  }

  try {
    // The API token acts as the authentication and decryption mechanism for agent-based access
    const result = signMessage(name, chain, message, apiToken);

    res.status(200).json({
      message: "Message signed successfully via API Key",
      result: result, // Contains { signature, recoveryId }
    });
  } catch (error) {
    res.status(403).json({
      error: `Signing failed. Check your API key and permissions. ${error.message}`,
    });
  }
});

// ==========================================
// 5. Sign a Transaction
// ==========================================
/**
 * Expects a JSON body:
 * {
 * "chain": "evm",
 * "txHex": "0x02f8..." 
 * }
 */
app.post("/api/wallets/:name/sign-transaction", (req, res) => {
  const { name } = req.params;
  const { chain, txHex } = req.body;
  const apiToken = req.headers["x-api-key"];

  if (!apiToken) {
    return res.status(401).json({ 
      error: "Unauthorized. Please provide your API key in the 'x-api-key' header." 
    });
  }

  if (!chain || !txHex) {
    return res.status(400).json({ 
      error: "'chain' and 'txHex' (hex-encoded transaction) are required." 
    });
  }

  try {
    // We use the apiToken as the passphrase to decrypt the wallet access
    const result = signTransaction(name, chain, txHex, apiToken);

    res.status(200).json({
      message: "Transaction signed successfully",
      result: result, // Returns { signature, recoveryId (optional) }
    });
  } catch (error) {
    res.status(403).json({
      error: `Transaction signing failed. ${error.message}`,
    });
  }
});

// ==========================================
// Start Server
// ==========================================
app.listen(PORT, () => {
  console.log(`Open Wallet Standard API running on http://localhost:${PORT}`);
});
