/**
 * 🗺️ GEPPETTO LABS - RESOURCE DISCOVERY API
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
    console.log(">> [DISCOVERY_API:VERBOSE]", ...args);
  }
};

/**
 * GET /api/discovery/resources: Returns the registered resource catalog.
 * Follows the x402-standard resource discovery format.
 */
app.get("/api/discovery/resources", (c) => {
  vLog("DISCOVERY_REQUEST: Incoming request for available resources.");

  return c.json({
    x402Version: 2,
    items: [
      {
        resource: "/api/basic",
        type: "http",
        metadata: {
          provider: "Geppetto Labs",
          model: "Basic-8B",
          isIdempotent: true,
        },
      },
      {
        resource: "/api/advance",
        type: "http",
        metadata: {
          provider: "Geppetto Labs",
          model: "Advance-17B",
          isIdempotent: true,
        },
      },
      {
        resource: "/api/expert",
        type: "http",
        metadata: {
          provider: "Geppetto Labs",
          model: "Expert-70B",
          isIdempotent: true,
        },
      },
    ],
    pagination: { limit: 10, offset: 0, total: 3 },
  });
});

export const GET = (req) => app.fetch(req);
