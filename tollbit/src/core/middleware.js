/**
 * 🔒 GEPPETTO LABS - PAYMENT & OBSERVABILITY MIDDLEWARE
 * 
 * This file wraps the @x402/hono payment protocol with custom Geppetto telemetry.
 * It handles Trace-ID resolution, request latency logging, and paywall negotiation.
 */

import { paymentMiddleware } from "@x402/hono";
import crypto from "crypto";

/**
 * ⚡ NEURAL TRACE: Verbose Logging Helper
 * Monitoring path and payment data when VERBOSE_DEBUG is true.
 */
const vLog = (...args) => {
  if (process.env.VERBOSE_DEBUG === 'true') {
    console.log(">> [MIDDLEWARE:VERBOSE]", ...args);
  }
};

const log = (...args) => console.log(">> [MIDDLEWARE]", ...args);

/**
 * Production Payment Middleware Factory
 * Integrates x402 payment requirements into Hono route logic.
 * 
 * @param {object} config - Configuration mapping routes to payment requirements (ExactEvmScheme).
 * @param {x402ResourceServer} resourceServer - The instantiated x402 server instance.
 * @returns {Function} - A Hono-compatible middleware function.
 */
export const productionPaymentMiddleware = (config, resourceServer) => {
  vLog("INITIALIZING_PAYMENT_MIDDLEWARE: Config Details:", JSON.stringify(config));
  const baseMiddleware = paymentMiddleware(config, resourceServer);

  return async (c, next) => {
    // RESOLUTION: Resolve X-Geppetto-Trace-Id for log correlation across tiers.
    const traceId = c.req.header("X-Geppetto-Trace-Id") || crypto.randomUUID();
    vLog(`REQUEST_START: [TRACE: ${traceId}] Path: ${c.req.path}`);

    // EXPOSURE: Attach trace ID to response headers for frontend/client debugging.
    c.header("X-Geppetto-Trace-Id", traceId);

    try {
      // PROXY: Handover to the core @x402 payment protocol.
      // If the client hasn't paid, @x402 will automatically return a 402 Required Payment response.
      return await baseMiddleware(c, async () => {
        vLog(`PAYMENT_SUCCESS: [TRACE: ${traceId}] Proceeding to handler.`);
        return await next();
      });
    } catch (err) {
      log(`PAYWALL_FAILURE: [TRACE: ${traceId}]`, err.message);
      throw err;
    }
  };
};
