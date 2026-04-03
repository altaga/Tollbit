/**
 * 🏠 GEPPETTO LABS - ROOT API ENTRY POINT
 * 
 * Simple health-check and root response for the API pipeline.
 */

export function GET() {
  // ⚡ NEURAL TRACE: Verbose check for root hits.
  if (process.env.VERBOSE_DEBUG === 'true') {
    console.log(">> [ROOT_API:VERBOSE] Hello-World endpoint hit.");
  }

  // Response format: Standard Hono-compatible Response object.
  return Response.json({ hello: "world" });
}