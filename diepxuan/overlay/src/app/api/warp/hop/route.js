import { NextResponse } from "next/server";
import { hop, getStatus } from "open-sse/diepxuan/warp/index.js";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// POST /api/warp/hop — manually rotate to a fresh WARP account (/64).
export async function POST() {
  try {
    const result = await hop();
    return NextResponse.json({ ...result, ...getStatus() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
