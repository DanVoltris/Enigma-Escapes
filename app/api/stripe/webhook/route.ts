import { NextRequest, NextResponse } from "next/server";
import { finalizeBookingPayment, logActivity } from "@/lib/db";
import { notifyBookingConfirmed } from "@/lib/sms";
import { pushOnlineBooking } from "@/lib/staff-push";
import { stripeConfigured, verifyStripeWebhook, webhookConfigured } from "@/lib/stripe";
import { fulfilVoucherSession } from "@/lib/voucher-shop";

export const dynamic = "force-dynamic";

// Stripe calls this when a checkout completes; it's the reliable path that
// finalizes a booking even if the customer never returns to the site.
// Endpoint to register in Stripe: POST /api/stripe/webhook, event
// checkout.session.completed.
export async function POST(req: NextRequest) {
  if (!stripeConfigured() || !webhookConfigured()) {
    return NextResponse.json({ error: "Stripe webhook is not configured." }, { status: 503 });
  }

  const payload = await req.text();
  if (!verifyStripeWebhook(payload, req.headers.get("stripe-signature"))) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  let event: { type?: string; data?: { object?: Record<string, unknown> } };
  try {
    event = JSON.parse(payload);
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data?.object ?? {};
    const meta = (session.metadata as Record<string, string> | undefined) ?? {};

    // Gift voucher purchases: mint the code now that the money has arrived.
    if (meta.kind === "voucher" && session.payment_status === "paid") {
      try {
        const code = await fulfilVoucherSession({
          id: session.id as string,
          kind: meta.kind,
          amountCents: Number(meta.amountCents) || ((session.amount_total as number | null) ?? 0),
          buyerName: meta.buyerName ?? "Gift voucher",
          buyerEmail: meta.buyerEmail ?? "",
          recipientEmail: meta.recipientEmail || null,
          message: meta.message || null,
          siteUrl: req.nextUrl.origin,
        });
        await logActivity("Gift voucher purchased", `${code} — paid via Stripe`);
      } catch (err) {
        console.error("webhook voucher fulfil failed:", err);
        return NextResponse.json({ error: "Could not issue the gift voucher." }, { status: 500 });
      }
      return NextResponse.json({ received: true });
    }

    const bookingId = meta.bookingId;
    if (session.payment_status === "paid" && bookingId) {
      try {
        const result = await finalizeBookingPayment(
          bookingId,
          (session.amount_total as number | null) ?? 0,
          typeof session.payment_intent === "string" ? session.payment_intent : null
        );
        // Text and alert only if this call marked it paid: the return page may
        // have got there first and already sent them, and Stripe retries.
        if (result?.justPaid) {
          await logActivity("Payment received", `${result.booking.reference} — paid via Stripe`);
          await notifyBookingConfirmed(result.booking, req.nextUrl.origin);
          pushOnlineBooking(result.booking, req.nextUrl.origin);
        }
      } catch (err) {
        console.error("webhook finalize failed:", err);
        // 500 makes Stripe retry the delivery later — exactly what we want.
        return NextResponse.json({ error: "Could not record the payment." }, { status: 500 });
      }
    }
  }

  return NextResponse.json({ received: true });
}
