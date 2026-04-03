/**
 * 🔒 GEPPETTO LABS - PAYMENT & OBSERVABILITY MIDDLEWARE
 * 
 * This file wraps the @x402/hono payment protocol with custom Geppetto telemetry.
 * It handles Trace-ID resolution, request latency logging, and paywall negotiation.
 */

import { paymentMiddleware } from "@x402/hono";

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
    const traceId = c.req.header("X-Geppetto-Trace-Id") || (globalThis.crypto ? globalThis.crypto.randomUUID() : Math.random().toString(36).substring(2, 15));
    vLog(`REQUEST_START: [TRACE: ${traceId}] Path: ${c.req.path}`);

    // EXPOSURE: Attach trace ID to response headers for frontend/client debugging.
    c.header("X-Geppetto-Trace-Id", traceId);

    try {
      // PROXY: Handover to the core @x402 payment protocol.
      return await baseMiddleware(c, async () => {
        vLog(`PAYMENT_SUCCESS: [TRACE: ${traceId}] Proceeding to handler.`);
        return await next();
      });
    } catch (err) {
      log(`PAYWALL_FAILURE: [TRACE: ${traceId}]`, err.message);
      // HARDENING: Check if initialize-failed specifically to provide a more descriptive fix.
      const isInitError = err.message.includes("initialize");
      const clientMsg = isInitError 
        ? "Payment system initializing (Cold Start). Please retry in 3 seconds."
        : `Payment protocol error: ${err.message}`;
      
      return c.json({ error: clientMsg, traceId, retry: isInitError }, 401);
    }
  };
};
