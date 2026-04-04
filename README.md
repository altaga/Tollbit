# Tollbit

<p align="center">
<img src="./tollbit/src/assets/logo.png" width="20%">
<p>

Tollbit is a cutting-edge autonomous API monetization layer built entirely around the Open Wallet Standard (OWS) and the x402 payment protocol. It combines an autonomous AI agent system with local-first, policy-gated wallet storage. By bridging foundation models with decentralized micropayments, Tollbit unlocks zero-account access, putting highly-capable AI bots behind seamless pay-per-call endpoints.

## ⚡Fast Links:

APP CODE: [CODE](./tollbit/)

OWS SERVER CODE: [CODE](./ows-server/)

WEB DAPP: [LINK](https://tollbit.expo.app)

VIDEODEMO: [LINK](pending...)

<hr>

## 🚀 System Architecture

Tollbit is built entirely from scratch to leverage the most advanced web3 infrastructure for an autonomous economy.

  - [**x402 Protocol**](https://x402.dev/)
    The backbone of Tollbit's API economy. It intercepts standard HTTP requests to our agent endpoints and demands cryptographically verifiable micropayment proofs before executing the prompt.

  - [**Open Wallet Standard (OWS)**](https://openwalletstandard.org/)
    The local-first keystore and policy manager. Instead of passing around private keys, Tollbit uses the OWS server to issue scoped API keys that respect spending budgets and specific chain allowlists.
    
  - [**Langchain (AI Agent)**](https://js.langchain.com/)
    The framework operating "Geppetto", our intelligent tiered AI agent. It allows Tollbit to orchestrate complex reasoning, coordinate multi-step workflows like internet scraping, and wrap results into HTTP outputs.

  - [**Amazon Bedrock**](https://aws.amazon.com/bedrock/)
    Provides our underlying foundational models (Llama 3 and Amazon Nova) to parse queries and generate outputs, scaling based on the exact tier requested by the user.

## 💲x402 Micropayments:

A key component of our application is the utilization of the `x402` HTTP status code standard, largely due to its seamless drop-in integration with REST APIs. We enforce `x402` as the primary gatekeeper for prompt execution and monetization.

### Payments:

For the use case of payments, x402 offers a native way to block computation until the transaction is settled. When a user requests an AI generation, the Geppetto endpoint checks for an exact EVM payment matched to the AI's address.

  - Intercepting the request via Hono Routes.

    ```javascript
    const selectPayment = async (c, next) => {
      if (!paymentCheckStandard) {
        globalAgentAddress = await getAgentAddress("Agent-1");
        paymentCheckStandard = productionPaymentMiddleware({
          "POST /api/basic": {
            accepts: [{ scheme: "exact", price: "$0.001", network: "eip155:84532", payTo: globalAgentAddress }],
            description: "Geppetto Basic (8B) Response",
            mimeType: "application/json",
          },
        }, resourceServer);

        paymentCheckTools = productionPaymentMiddleware({
          "POST /api/basic": {
            accepts: [{ scheme: "exact", price: "$0.003", network: "eip155:84532", payTo: globalAgentAddress }],
            description: "Geppetto Basic + Web Search",
            mimeType: "application/json",
          },
        }, resourceServer);
      }

      const toolsEnabled = c.req.header("X-Tools-Enabled") === "true";
      c.set('agentAddress', globalAgentAddress);

      return await (toolsEnabled ? paymentCheckTools : paymentCheckStandard)(c, next);
    };
    ```

Code Reference: [CODE](./tollbit/src/app/api/basic+api.js)

Making an endpoint paid on Tollbit is straightforward. This dynamic price routing enables us to facilitate variable costs depending on if the user invokes simple logic ($0.001) or requests an external Web Search tool ($0.003), ensuring the agent always covers its compute costs.

<hr>

## 🛠️ OWS Server API Specification

The `ows-server` is a reference implementation of the Open Wallet Standard (OWS). It acts as a secure, local-first vault that isolates the master secret while providing policy-gated access to AI agents.

### 🔐 Security & Spending Policies
Instead of complex smart contracts, Tollbit uses OWS `policyIds` to cap agent expenditures. This prevents runaway AI loops from draining wallets by issuing scoped API keys with strict daily spend limits and chain allowlists.

### 🔑 Authentication
1.  **Admin (x-admin-key)**: Used for wallet creation and API key management.
2.  **Agent (x-api-key)**: Scoped tokens used by the agent for signing operations.

### 🚀 Core Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/wallets` | Admin | Initializes a new OWS-compatible wallet. |
| `POST` | `/api/wallets/:name/api-keys` | Admin | Generates a policy-gated API token for an agent. |
| `POST` | `/api/wallets/:name/sign` | Agent | Signs a message for a specific chain using the API token. |

#### Example: Issuing Policy-Gated Keys
```javascript
// Creates a restricted credential for the agent subject to policy rules.
const apiKey = createApiKey(keyName, [name], policyIds, passphrase);
```

#### Example: Secure Agent Signing
```javascript
// Bridge between standard services and cryptographic proofs.
// The private key remains hidden; the API token authorizes the signature.
const result = signMessage(name, chain, message, apiToken);
```

---

## 🤖 AI Agent (Geppetto):

The Tollbit platform incorporates an AI agent named Geppetto, built using the Langchain framework. Geppetto is capable of interpreting multi-step queries, generating robust textual outputs, and actively pulling real-time internet data.

### Agent Setup and Tools

Geppetto utilizes specialized tools injected directly into AWS Bedrock conversational flows.

**Available Tools:**

  - **`duckduckgo_search`**: Facilitates real-time external data scraping when factual references are required.

    ```javascript
    // ── Tool Registry ─────────────────────────────────────────────────────────────
    import { DuckDuckGoSearch } from "@langchain/community/tools/duckduckgo_search";

    /**
     * Returns the available LangChain tools.
     * Instantiated per-request to avoid shared mutable state.
     */
    export function buildTools() {
      return [new DuckDuckGoSearch({ maxResults: 5 })];
    }
    ```

  - **`get_llm_factory`**: Bootstraps the bedrock environment with Tollbit logic.

    ```javascript
    export function getLLM(provider, apiKey, options = {}) {
      const bConfig = {
        region: options.region,
        model:  options.modelName
      };

      const clientConfig = {
        ...bConfig,
        requestHandler: new FetchHttpHandler(),
      };

      const client = new BedrockRuntimeClient(clientConfig);

      return new ChatBedrockConverse({ 
        model: bConfig.model, 
        client: client, 
        temperature: 0 
      });
    }
    ```

Code Reference: [CODE](./tollbit/src/core/llm.js)

### Special Method: Payment Protocol Pre-Flight

To ensure full transparency into the x402 payment lifecycle and to protect against unbilled AI generations, Tollbit implements a custom telemetry middleware. This wrapper resolves unique `Trace-Ids` and formats edge-case node crashes into unified 401 client signals.

  - **`payment_middleware`**: Shields the server logic.

    ```javascript
    import { paymentMiddleware } from "@x402/hono";

    export const productionPaymentMiddleware = (config, resourceServer) => {
      const baseMiddleware = paymentMiddleware(config, resourceServer);

      return async (c, next) => {
        const traceId = c.req.header("X-Geppetto-Trace-Id") || 
                        globalThis.crypto.randomUUID();
        c.header("X-Geppetto-Trace-Id", traceId);

        try {
          return await baseMiddleware(c, async () => {
            return await next();
          });
        } catch (err) {
          const isInitError = err.message.includes("initialize");
          const clientMsg = isInitError 
            ? "Payment system initializing (Cold Start). Please retry in 3 seconds."
            : `Payment protocol error: ${err.message}`;
          
          return c.json({ error: clientMsg, traceId, retry: isInitError }, 401);
        }
      };
    };
    ```

By wrapping all agent generation inside `productionPaymentMiddleware`, we guarantee zero revenue leakage while maintaining verbose system dashboard integrations.

Code Reference: [CODE](./tollbit/src/core/middleware.js)