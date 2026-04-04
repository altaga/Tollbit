/**
 * 🗺️ GEPPETTO LABS - RESOURCE DISCOVER API
 * 
 * This endpoint provides a machine-readable map of available agent resources.
 * It identifies the x402 payment tiers, model providers, and idempotency status 
 * for the Tollbit agent network.
 */

import { Hono } from "hono";

const app = new Hono();

/**
 * ⚡ NEURAL TRACE: Verbose Logging Helper
 */
const vLog = (...args) => {
  if (process.env.VERBOSE_DEBUG === 'true') {
    console.log(">> [DISCOVER_API:VERBOSE]", ...args);
  }
};

/**
 * GET /api/discover: Returns the registered resource catalog.
 * Follows the x402-standard resource discovery format.
 */
app.get("/api/discover", (c) => {
  vLog("DISCOVER_REQUEST: Incoming request for available resources.");

  return c.json({
    x402Version: 2,
    items: [
      {
        resource: "/api/basic",
        type: "http",
        metadata: {
          provider: "Tollbit Labs",
          model: "Basic-8B",
          isIdempotent: false,
        },
      },
      {
        resource: "/api/advance",
        type: "http",
        metadata: {
          provider: "Tollbit Labs",
          model: "Advance-17B",
          isIdempotent: false,
        },
      },
      {
        resource: "/api/expert",
        type: "http",
        metadata: {
          provider: "Tollbit Labs",
          model: "Expert-70B",
          isIdempotent: false,
        },
      },
    ],
    pagination: { limit: 10, offset: 0, total: 3 },
  });
});

export const GET = (req) => app.fetch(req);
