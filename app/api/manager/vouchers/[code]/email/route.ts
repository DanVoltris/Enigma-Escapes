import { NextRequest, NextResponse } from "next/server";
import { apiGuard } from "@/lib/auth";
import { logActivity } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { emailVoucher } from "@/lib/voucher-email";

export const dynamic = "force-dynamic";

// Send a gift voucher's code again — to its buyer, and to the person it's for
// when the buyer named one. For the customer who lost the email, or whose
// purchase went through before vouchers were emailed at all.
export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const guard = await apiGuard("promos");
  if (guard.response) return guard.response;
  if (!emailConfigured()) {
    return NextResponse.json(
      { error: "Email isn't set up yet. Add RESEND_API_KEY and EMAIL_FROM, then redeploy." },
      { status: 400 }
    );
  }
  const code = decodeURIComponent((await params).code).toUpperCase();
  const results = await emailVoucher(code, { siteUrl: req.nextUrl.origin });
  const sent = results.filter((r) => r.ok).map((r) => r.to);
  const failed = results.filter((r) => !r.ok);
  await logActivity(
    "Gift voucher emailed",
    `${code} — by ${guard.staff.name}: ` +
      [...sent.map((t) => `sent to ${t}`), ...failed.map((f) => `not sent${f.to ? ` to ${f.to}` : ""}: ${f.error}`)].join("; ")
  ).catch(() => {});
  if (sent.length === 0) {
    return NextResponse.json({ error: failed[0]?.error ?? "Couldn't send the email." }, { status: 400 });
  }
  return NextResponse.json({ sent, failed: failed.map((f) => ({ to: f.to, error: f.error })) });
}
