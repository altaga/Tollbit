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

Making an endpoint paid on Tollbit is straightforward. This dynamic price routing enables us to facilitate variable costs depending on if the user invokes simple logic ($0.001) or requests an external Web Search tool ($0.003), ensuring the agent always covers its compute costs.

<hr>

### Spending Policies:

Instead of creating a custom token allowance smart contract, we lean heavily into the OWS architecture to cap agent expenditures. 

Our OWS Management server isolates the user's master secret and limits exposure by creating restricted API keys tied to `policyIds`. This prevents runaway AI loops from draining the master wallet limitlessly.

  - Issuing scoped Identity Credentials securely.

    ```javascript
    // ==========================================
    // Create an API key for a wallet (Admin Only)
    // ==========================================
    app.post("/api/wallets/:name/api-keys", requireAdminKey, (req, res) => {
      const { name } = req.params;
      const { keyName, passphrase = "", policyIds = [] } = req.body;

      try {
        // This creates a scoped credential that allows the agent to act on behalf 
        // of the wallet, subject to the policyIds (e.g., daily spend limits).
        const apiKey = createApiKey(keyName, [name], policyIds, passphrase);

        res.status(201).json({
          message: "API Key created. SAVE THE TOKEN NOW.",
          apiKey: apiKey,
        });
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });
    ```

This policy-based API design guarantees that whenever Geppetto engages downstream services, it is constrained strictly by predefined rules, mitigating economic risk.

## OWS Identity / Cryptographic Signing

Tollbit acts as an identity provider by signing HTTP payloads seamlessly, acting as the bridge between standard backend services and cryptographic authentication.

  - The signing functionality hides the private key, only utilizing the scoped API key for validation, allowing agents to authenticate securely.

    ```javascript
    // Consume a wallet with an API key (Agent Endpoint)
    app.post("/api/wallets/:name/sign", (req, res) => {
      const { name } = req.params;
      const { chain, message } = req.body;
      const apiToken = req.headers["x-api-key"];

      if (!apiToken) {
        return res.status(401).json({ error: "Unauthorized." });
      }

      try {
        // The API token acts as the authentication and decryption mechanism
        const result = signMessage(name, chain, message, apiToken);

        res.status(200).json({
          message: "Message signed successfully via API Key",
          result: result, // Contains { signature, recoveryId }
        });
      } catch (error) {
        res.status(403).json({ error: `Signing failed. ${error.message}` });
      }
    });
    ```

<hr>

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
    // ── Model Factory ─────────────────────────────────────────────────────────────
    export function getLLM(provider, apiKey, options = {}) {
      const bConfig = {
        region: options.region || "us-east-1",
        model:  options.modelName || "us.amazon.nova-2-lite-v1:0",
      };

      // FORCE HTTP/1.1 VIA FETCH: Prevents the "http2.connect is not implemented"
      // crash on edge/serverless deployment environments.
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
