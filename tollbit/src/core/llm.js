/**
 * 🤖 GEPPETTO LABS - CORE LLM INFRASTRUCTURE
 *
 * Shared utilities: model factory, history builder, output parser.
 * createAgent is intentionally NOT here — it lives in each API route (server-only).
 */
process.env.LANGCHAIN_TRACING_V2 = "false";

import { ChatBedrockConverse } from "@langchain/aws";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { DuckDuckGoSearch } from "@langchain/community/tools/duckduckgo_search";
import { AIMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { FetchHttpHandler } from "@smithy/fetch-http-handler";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { financeTool } from "./tools/finance";

export { AIMessage, HumanMessage, SystemMessage };

// ── Logging ───────────────────────────────────────────────────────────────────
export const vLog = (...args) => {
  if (process.env.VERBOSE_DEBUG === "true") console.log(">> [LLM_INFRA:VERBOSE]", ...args);
};
const dLog = (...args) => console.log(">> [LLM_INFRA:DASHBOARD]", ...args);
const log  = (...args) => console.log(">> [LLM_INFRA]", ...args);

// ── Tool Registry ─────────────────────────────────────────────────────────────
/**
 * 🌦️ WEATHER TOOL (Open-Meteo)
 * Fetches real-time weather data for a given location using free/open APIs.
 */
const weatherTool = tool(
  async ({ location }) => {
    try {
      // 1. Geocoding: Convert location name to lat/long
      const geoRes = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location)}&count=1&language=en&format=json`);
      const geoData = await geoRes.json();
      
      if (!geoData.results?.length) return `Could not find location: ${location}`;
      
      const { latitude, longitude, name, country } = geoData.results[0];
      
      // 2. Weather: Fetch current conditions
      const weatherRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true`);
      const weatherData = await weatherRes.json();
      
      const { temperature, windspeed, weathercode } = weatherData.current_weather;
      
      return `Current weather in ${name}, ${country}: ${temperature}°C, Wind Speed: ${windspeed} km/h (Code: ${weathercode})`;
    } catch (err) {
      return `Error fetching weather: ${err.message}`;
    }
  },
  {
    name: "get_weather_data",
    description: "Get the current weather (temperature, wind, etc.) for a specific city or location name.",
    schema: z.object({
      location: z.string().describe("The name of the city/location to check weather for."),
    }),
  }
);

/**
 * Returns the available LangChain tools.
 * Instantiated per-request to avoid shared mutable state.
 */
export function buildTools() {
  return [
    new DuckDuckGoSearch({ maxResults: 5 }),
    weatherTool,
    financeTool
  ];
}

// ── Model Factory ─────────────────────────────────────────────────────────────
/**
 * Returns a configured ChatBedrockConverse instance.
 * Supports Bearer-token (Tollbit proxy) and IAM credential pairs.
 */
export function getLLM(provider, apiKey, options = {}) {
  vLog(`INITIALIZING_LLM: [${provider}]`, JSON.stringify(options));

  try {
    if (provider !== "Bedrock") throw new Error(`Provider "${provider}" is not supported.`);

    const bConfig = {
      region: options.region,
      model:  options.modelName
    };

    if (!apiKey || !apiKey.includes(":")) {
      dLog("BEDROCK: USING_BEARER_TOKEN_AUTH");
      process.env.AWS_BEARER_TOKEN_BEDROCK = apiKey;
      bConfig.AWS_BEARER_TOKEN_BEDROCK = apiKey;
    } else {
      dLog("BEDROCK: USING_IAM_CREDENTIAL_PAIR");
      const [accessKeyId, secretAccessKey] = apiKey.split(":");
      bConfig.credentials = { accessKeyId, secretAccessKey };
    }

    const clientConfig = {
      ...bConfig,
      requestHandler: new FetchHttpHandler(),
    };

    const client = new BedrockRuntimeClient(clientConfig);

    const model = new ChatBedrockConverse({ 
      model: bConfig.model, 
      client: client, 
      temperature: 0 
    });
    dLog(`LLM_INSTANCE_READY: model=${bConfig.model} region=${bConfig.region}`);
    return model;
  } catch (err) {
    log("CRITICAL: LLM_INSTANTIATION_FAILED", err.message);
    throw err;
  }
}

// ── Chat History Builder ──────────────────────────────────────────────────────
/**
 * Converts the raw history array (from the frontend) into a clean LangChain
 * message sequence.
 * - Last 10 messages max.
 * - Consecutive same-role messages are merged.
 * - Array always starts with a HumanMessage.
 * - Current user message is appended/merged into the final HumanMessage.
 */
export function buildChatHistory(rawHistory = [], currentMessageText = "") {
  const messages = rawHistory.slice(-10).reduce((acc, msg) => {
    const isHuman   = msg.role === "user" || msg.role === "human";
    const RoleClass = isHuman ? HumanMessage : AIMessage;
    const lastMsg   = acc[acc.length - 1];

    if (lastMsg && lastMsg instanceof RoleClass) {
      lastMsg.content += `\n${msg.content}`;
    } else {
      acc.push(new RoleClass(msg.content));
    }
    return acc;
  }, []);

  while (messages.length > 0 && !(messages[0] instanceof HumanMessage)) {
    messages.shift();
  }

  const lastMsg = messages[messages.length - 1];
  if (lastMsg instanceof HumanMessage) {
    if (!lastMsg.content.includes(currentMessageText)) {
      lastMsg.content += `\n${currentMessageText}`;
    }
  } else {
    messages.push(new HumanMessage(currentMessageText));
  }

  return messages;
}

// ── Output Parser ─────────────────────────────────────────────────────────────
/**
 * Extracts a clean response string from agent output.
 *
 * createAgent returns: { messages: [...] }  ← reads last message
 * llm.invoke returns:  AIMessage            ← reads .content directly
 *
 * @param {object} output - Agent or LLM raw output.
 * @returns {string}
 */
export function parseAgentOutput(output) {
  vLog("PARSING_AGENT_OUTPUT:", JSON.stringify(output?.messages?.length ?? output?.content));

  try {
    // createAgent pattern: output has a messages array.
    if (output?.messages?.length) {
      const lastMsg = output.messages[output.messages.length - 1];

      let text = typeof lastMsg.content === "string"
        ? lastMsg.content
        : Array.isArray(lastMsg.content)
          ? lastMsg.content.map(b => b.text || "").join("\n")
          : "";

      // Collect tool names used during reasoning.
      const tools = new Set();
      output.messages.forEach(m => m.tool_calls?.forEach(tc => tools.add(tc.name)));

      const usedTools = tools.size > 0 ? Array.from(tools) : ["None"];
      dLog(`PARSED: tools_used=[${usedTools}] text="${text.substring(0, 100)}..."`);

      const clean = text.trim().replace(/[\u0000-\u0009\u000B-\u000C\u000E-\u001F\u007F-\u009F]/g, "");
      return clean || "Agent responded with an empty message.";
    }

    // Direct llm.invoke pattern: output is an AIMessage.
    const content = output?.content;
    if (!content) {
      dLog("PARSING: EMPTY_OR_NULL_CONTENT");
      return "I'm sorry, I couldn't process that.";
    }

    let text = typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content.map(b => b.text || "").join("\n")
        : "";

    const clean = text.trim().replace(/[\u0000-\u0009\u000B-\u000C\u000E-\u001F\u007F-\u009F]/g, "");
    return clean || "Agent responded with an empty message.";
  } catch (err) {
    log("PARSING_ERROR:", err.message);
    return "Error parsing response.";
  }
}
