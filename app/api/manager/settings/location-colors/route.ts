import { NextRequest, NextResponse } from "next/server";
import { apiGuard } from "@/lib/auth";
import { logActivity } from "@/lib/db";
import { saveLocationColors } from "@/lib/location-colors";

export const dynamic = "force-dynamic";

// Each location's colour for room badges in the staff portal.
export async function PUT(req: NextRequest) {
  const guard = await apiGuard("settings");
  if (guard.response) return guard.response;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const colors = (body as { colors?: unknown })?.colors;
  if (!colors || typeof colors !== "object" || Array.isArray(colors)) {
    return NextResponse.json({ error: "Send the colours as { colors: { location: '#hex' } }." }, { status: 400 });
  }
  try {
    await saveLocationColors(colors as Record<string, string>);
    await logActivity("Updated location colours", Object.keys(colors).join(", "));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("saving location colours failed:", err);
    return NextResponse.json({ error: "Could not save the colours. Please try again." }, { status: 500 });
  }
}
