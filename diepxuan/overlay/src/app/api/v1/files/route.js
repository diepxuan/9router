// DiepXuan fork — explicit 404 for the OpenAI Files API.
//
// Next.js treats ANY POST with Content-Type multipart/form-data (or
// application/x-www-form-urlencoded) as a Server Action request, regardless of
// path (next/dist/server/lib/server-action-request-meta.js). Clients (Claude
// Code / OpenCode) still POST /v1/files for file attachments, and because
// 9Router has no such route the request falls into the action handler and dies
// with "Invalid Server Actions request." / 400 (or 409 "Failed to find Server
// Action"), plus a noisy stack trace in the server log.
//
// A route handler under /api/v1 is matched before app-render's action branch,
// so answering here with a JSON 404 keeps the client's error handling intact
// and keeps the log clean. The endpoint is genuinely not implemented — this is
// not a fake success.

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NOT_IMPLEMENTED = {
  error: {
    message: "The Files API is not implemented by this gateway (9Router). Send the file content inline (base64) in the request instead.",
    type: "invalid_request_error",
    code: "not_found",
  },
};

const NO_STORE = { "Cache-Control": "no-store" };

function notFound() {
  return new Response(JSON.stringify(NOT_IMPLEMENTED), {
    status: 404,
    headers: { "Content-Type": "application/json", ...NO_STORE },
  });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "*",
      ...NO_STORE,
    },
  });
}

export async function GET() {
  return notFound();
}

export async function POST() {
  return notFound();
}

export async function DELETE() {
  return notFound();
}
