/**
 * 🔗 GEPPETTO LABS - AGENT WALLET UTILITY
 * 
 * Interacts with the Blankit Wallet API to retrieve dynamic agent addresses.
 * Includes a singleton cache to ensure addresses are only fetched once per server lifecycle.
 */

const CACHE = new Map();

export async function getAgentAddress(agentName) {
  // 💾 CACHE HIT: Return immediately if already resolved.
  if (CACHE.has(agentName)) return CACHE.get(agentName);

  const apiKey = process.env.X_API_KEY_OWS;
  if (!apiKey) {
    console.warn(`>> [AGENT_API] MISSING_X_API_KEY_OWS: Defaulting to 0x00 for ${agentName}. Check your .env!`);
    return "0x0000000000000000000000000000000000000000";
  }

  const myHeaders = new Headers();
  myHeaders.append("x-api-key", apiKey);
  myHeaders.append("Content-Type", "application/json");

  // NOTE: Research confirmed that GET with a body is forbidden by standard Fetch.
  // The agent name is already in the URL path, so we omit the body.
  const requestOptions = {
    method: "GET",
    headers: myHeaders,
    redirect: "follow"
  };

  try {
    const response = await fetch(`https://ows.blankit.dpdns.org/api/wallets/${agentName}/keys`, requestOptions);
    
    if (!response.ok) {
        throw new Error(`Blankit API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    
    // 🔍 SELECTION: Filter accounts for the primary EVM chain (eip155:1).
    const evmAccount = data.accounts?.find(acc => acc.chainId === "eip155:1");
    const address = evmAccount?.address;

    if (!address) {
      throw new Error(`No EVM address found for ${agentName} in Blankit response.`);
    }

    console.log(`>> [AGENT_API:DASHBOARD] RESOLVED: ${agentName} -> ${address}`);
    CACHE.set(agentName, address);
    return address;

  } catch (error) {
    console.error(`>> [AGENT_API:ERROR] FETCH_FAILED: [${agentName}]`, error.message);
    // Fallback: This will trigger a payment failure, which is safer than using a wrong address.
    return "0x0000000000000000000000000000000000000000";
  }
}
