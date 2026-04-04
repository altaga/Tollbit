/**
 * 🔬 GEPPETTO LABS - EXPERT AGENT API (70B PREMIUM TIER)
 *
 * Uses createAgent from "langchain" at module level (cold-start init).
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



const SYSTEM_PROMPT =
  `You are Geppetto (Expert Premium Tier), a highly specialized analytical assistant. ` +
  `Provide thorough, expert-level, and deeply researched responses to the User. ` +
  `When web search results are available, cite the source and explain its relevance.`;

const expertApiKey =
  process.env.AWS_BEARER_TOKEN_BEDROCK_EXPERT || process.env.AWS_BEARER_TOKEN_BEDROCK || "";

const llm = getLLM("Bedrock", expertApiKey, {
  region: "us-east-1",
  modelName: "us.meta.llama4-maverick-17b-instruct-v1:0",
});

const agentStandard = createAgent({ model: llm, tools: [], systemPrompt: SYSTEM_PROMPT });

const agentWithTools = createAgent({
  model: llm,
  tools: buildTools(),
  systemPrompt:
    SYSTEM_PROMPT +
    `\n\n[TOOL DIRECTIVE]\nTools are ACTIVE. ` +
    `Check the registered tools and use them for weather, real-time news, or financial/stock data. ` +
    `Do NOT output function signatures. Use the native tool call interface. ` +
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
    globalAgentAddress = await getAgentAddress("Agent-3");
    console.log(">> [EXPERT_API] INITIALIZED_ADDRESS:", globalAgentAddress);
    
    paymentCheckStandard = productionPaymentMiddleware({
      "POST /api/expert": {
        accepts: [{ scheme: "exact", price: "$0.01", network: "eip155:84532", payTo: globalAgentAddress }],
        description: "Geppetto Expert (Premium) Response",
        mimeType: "application/json",
      },
    }, resourceServer);

    paymentCheckTools = productionPaymentMiddleware({
      "POST /api/expert": {
        accepts: [{ scheme: "exact", price: "$0.02", network: "eip155:84532", payTo: globalAgentAddress }],
        description: "Geppetto Expert + Tools (Finance/Search)",
        mimeType: "application/json",
      },
    }, resourceServer);
  }

  const toolsEnabled = c.req.header("X-Tools-Enabled") === "true";
  
  c.set('agentAddress', globalAgentAddress);

  return await (toolsEnabled ? paymentCheckTools : paymentCheckStandard)(c, next);
};

const app = new Hono();

app.post("/api/expert", selectPayment, async (c) => {
  const traceId      = c.req.header("X-Geppetto-Trace-Id") || "no-trace";
  const toolsEnabled = c.req.header("X-Tools-Enabled") === "true";
  const startTime    = Date.now();

  try {
    const body = await c.req.json();
    const { message = "", history = [], clientTime } = body;

    if (!message.trim()) {
      return c.json({ error: "Empty message (Error ID: #103-E)", traceId }, 400);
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
    const timeoutId = setTimeout(() => abortController.abort(), toolsEnabled ? 60000 : 50000);

    let output;
    try {
      output = await agent.invoke(
        { messages },
        { signal: abortController.signal, configurable: { traceId } }
      );
      clearTimeout(timeoutId);
    } catch (invokeErr) {
      clearTimeout(timeoutId);
      if (invokeErr.name === "AbortError" || invokeErr.message?.includes("abort")) {
        return c.json({ error: "Request timed out (Error ID: #103-T)", traceId }, 504);
      }
      throw invokeErr;
    }

    const resultText = parseAgentOutput(output);
    console.log(`>> [EXPERT_API:DASHBOARD] [TRACE: ${traceId}] RESPONSE_READY tools=${toolsEnabled}: "${resultText.substring(0, 60)}..."`);

    return c.json({
      message: resultText,
      agent: toolsEnabled ? "Geppetto-Expert+Search" : "Geppetto-Expert",
      address: c.get('agentAddress'),
      toolsEnabled,
      timestamp: Date.now(),
      traceId,
      metadata: { latency: Date.now() - startTime },
    });

  } catch (err) {
    console.error(`[TRACE: ${traceId}] PIPELINE_COLLAPSE:`, err.message);
    return c.json({ error: `Backend error (Error ID: #103-P) [${err.message}]`, traceId }, 500);
  }
});

export const POST = (req) => app.fetch(req);
