/**
 * ⚡ GEPPETTO LABS - BASIC AGENT API (8B TIER)
 *
 * Uses createAgent from "langchain" at module level (cold-start init).
 * agent.invoke() handles tool-calling loop automatically.
 */
process.env.LANGCHAIN_TRACING_V2 = "false";

import { createAgent } from "langchain";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { x402ResourceServer } from "@x402/hono";
import { Hono } from "hono";
import { getAgentAddress } from "../../core/agent";
import {
  SystemMessage,
  buildChatHistory,
  buildTools,
  getLLM,
  parseAgentOutput,
} from "../../core/llm";
import { productionPaymentMiddleware } from "../../core/middleware";

// ── Module-level Setup ────────────────────────────────────────────────────────

const SYSTEM_PROMPT =
  `You are Geppetto (Basic Tier), a helpful AI Agent. ` +
  `Provide clear, accurate, and concise responses to the User. ` +
  `When web search results are available, cite the source.`;

const llm = getLLM("Bedrock", process.env.AWS_BEARER_TOKEN_BEDROCK || "", {
  region: "us-east-1",
  modelName: "us.meta.llama3-1-8b-instruct-v1:0",
});

// Standard agent (no tools). Created once at module level.
const agentStandard = createAgent({ model: llm, tools: [], systemPrompt: SYSTEM_PROMPT });

// Tool-enabled agent. Created once at module level.
const agentWithTools = createAgent({
  model: llm,
  tools: buildTools(),
  systemPrompt:
    SYSTEM_PROMPT +
    `\n\n[TOOL DIRECTIVE]\nTools are ACTIVE. ` +
    `Use get_weather_data for weather queries, duckduckgo-search for factual/news questions, and get_stock_quote for financial/stock data. ` +
    `Do NOT answer from memory — search first, then synthesize.`,
});

const resourceServer = new x402ResourceServer(
  new HTTPFacilitatorClient({ url: "https://x402.org/facilitator" })
).register("eip155:84532", new ExactEvmScheme());

let paymentCheckStandard;
let paymentCheckTools;
let globalAgentAddress;

const selectPayment = async (c, next) => {
  if (!paymentCheckStandard) {
    globalAgentAddress = await getAgentAddress("Agent-1");
    console.log(">> [BASIC_API] INITIALIZED_ADDRESS:", globalAgentAddress);
    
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
        description: "Geppetto Basic + Tools (Finance/Search)",
        mimeType: "application/json",
      },
    }, resourceServer);
  }

  const toolsEnabled = c.req.header("X-Tools-Enabled") === "true";
  
  // Expose the dynamically resolved address into the request flow for testing/telemetry
  c.set('agentAddress', globalAgentAddress);

  return await (toolsEnabled ? paymentCheckTools : paymentCheckStandard)(c, next);
};

// ── Route Handler ─────────────────────────────────────────────────────────────
const app = new Hono();

app.post("/api/basic", selectPayment, async (c) => {
  const traceId      = c.req.header("X-Geppetto-Trace-Id") || "no-trace";
  const toolsEnabled = c.req.header("X-Tools-Enabled") === "true";
  const startTime    = Date.now();

  try {
    const body = await c.req.json();
    const { message = "", history = [], clientTime } = body;

    if (!message.trim()) {
      return c.json({ error: "Empty message (Error ID: #101-E)", traceId }, 400);
    }

    // 🛡️ BACKEND SHIELD: Context window input limiter
    if (message.length > 2000) {
      return c.json({ error: "Context window exceeded: maximum 2000 characters per message.", traceId }, 400);
    }

    const currentTime = clientTime || new Date().toLocaleString();
    const messages = buildChatHistory(history, message);
    messages.unshift(
      new SystemMessage(`[SYSTEM CONTEXT]\nCurrent Date and Time: ${currentTime}`)
    );

    const agent = toolsEnabled ? agentWithTools : agentStandard;

    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), toolsEnabled ? 40000 : 25000);

    let output;
    try {
      output = await agent.invoke(
        { messages },
        {
          signal: abortController.signal,
          configurable: { traceId },
        }
      );
      clearTimeout(timeoutId);
    } catch (invokeErr) {
      clearTimeout(timeoutId);
      if (invokeErr.name === "AbortError" || invokeErr.message?.includes("abort")) {
        return c.json({ error: "Request timed out (Error ID: #101-T)", traceId }, 504);
      }
      throw invokeErr;
    }

    const resultText = parseAgentOutput(output);
    console.log(`>> [BASIC_API:DASHBOARD] [TRACE: ${traceId}] RESPONSE_READY tools=${toolsEnabled}: "${resultText.substring(0, 60)}..."`);

    return c.json({
      message: resultText,
      agent: toolsEnabled ? "Geppetto-Basic+Search" : "Geppetto-Basic",
      address: c.get('agentAddress'),
      toolsEnabled,
      timestamp: Date.now(),
      traceId,
      metadata: { latency: Date.now() - startTime },
    });

  } catch (err) {
    console.error(`[TRACE: ${traceId}] PIPELINE_COLLAPSE:`, err.message);
    return c.json({ error: `Backend error (Error ID: #101-P) [${err.message}]`, traceId }, 500);
  }
});

export const POST = (req) => app.fetch(req);