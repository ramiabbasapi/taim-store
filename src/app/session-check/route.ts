/** Lightweight endpoint; the middleware validates the caller's active account session. */
export async function GET() {
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
  });
}
