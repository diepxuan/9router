import { NextResponse } from "next/server";
import { getStatus, ensureStarted } from "open-sse/diepxuan/warp/index.js";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/warp/status — report the userspace WARP tunnel (and start it lazily).
export async function GET() {
  try {
    const ready = await ensureStarted().catch(() => false);
    return NextResponse.json({ ready, ...getStatus() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
