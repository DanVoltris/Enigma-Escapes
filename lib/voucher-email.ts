// Emailing a gift voucher's code. Until this existed the only place a buyer
// ever saw their code was the page Stripe sends them back to — close the tab,
// lose signal or hit an error there (Enigma, 2026-11-24) and they had paid for
// nothing they could use. Now the code goes to the buyer by email as soon as
// the voucher is issued, and to the person it's for when the buyer named one.
//
// Sent once per voucher, by whichever of the Stripe webhook or the return page
// actually issued it (lib/voucher-shop.ts). Staff can send it again from the
// voucher's page in the portal.
import { emailConfigured, isEmail, sendEmail } from "./email";
import { formatMoney } from "./format";
import { rest, restError } from "./supabase";
import { getBusinessDetails } from "./settings";
import { getSiteSettings } from "./site-settings";

const INK = "#16212b";
const MUTED = "#5b6670";
const LINE = "#dfe4e8";

function esc(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

type VoucherRow = {
  code: string;
  face_cents: number;
  remaining_cents: number;
  active: boolean;
  purchaser: string | null;
  email: string | null;
  recipient_email: string | null;
  message: string | null;
  expiry_date: string | null;
};

export type VoucherEmailInput = {
  companyName: string;
  contact: string[]; // address, phone, email, website — whatever is filled in
  logoUrl: string | null;
  accent: string;
  code: string;
  amountCents: number;
  siteUrl: string | null;
  buyerName: string;
  message: string | null;
  expiryDate: string | null;
  forRecipient: boolean; // the person it's for, rather than the buyer
};

// Pure: the subject and HTML for one email. Exported for tests.
export function renderVoucherEmail(d: VoucherEmailInput): { subject: string; html: string } {
  const amount = formatMoney(d.amountCents);
  const subject = d.forRecipient
    ? `${d.buyerName} sent you a ${amount} ${d.companyName} gift voucher`
    : `Your ${d.companyName} gift voucher: ${d.code}`;
  const intro = d.forRecipient
    ? `${esc(d.buyerName)} has sent you a gift voucher for ${esc(d.companyName)}.`
    : `Thank you for buying a ${esc(d.companyName)} gift voucher. Here's your code — keep this email somewhere safe.`;
  const howTo = d.siteUrl
    ? `Enter the code in the promo or gift code box when you book at <a href="${esc(d.siteUrl)}" style="color:${INK};text-decoration:underline;">${esc(d.siteUrl.replace(/^https?:\/\//, ""))}</a>, or give it to our staff when you book with us.`
    : "Enter the code in the promo or gift code box when you book online, or give it to our staff when you book with us.";
  const message =
    d.message && d.message.trim()
      ? `<tr><td style="padding:20px 28px 0;">
    <div style="font-size:12px;font-weight:700;color:${MUTED};letter-spacing:0.06em;">${d.forRecipient ? `A MESSAGE FROM ${esc(d.buyerName.toUpperCase())}` : "YOUR MESSAGE"}</div>
    <div style="font-size:15px;color:${INK};padding-top:6px;white-space:pre-wrap;">${esc(d.message.trim())}</div>
  </td></tr>`
      : "";

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f5f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid ${LINE};">
  <tr><td style="padding:28px 28px 0;">
    ${d.logoUrl ? `<img src="${esc(d.logoUrl)}" alt="${esc(d.companyName)}" width="130" style="display:block;width:auto;height:auto;max-width:210px;max-height:110px;border:0;">` : `<div style="font-size:24px;font-weight:700;color:${INK};">${esc(d.companyName)}</div>`}
  </td></tr>
  <tr><td style="padding:24px 28px 0;">
    <div style="font-size:22px;font-weight:700;color:${INK};">Your gift voucher</div>
    <div style="font-size:15px;color:${INK};padding-top:10px;line-height:1.5;">${intro}</div>
  </td></tr>
  <tr><td style="padding:22px 28px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:2px solid ${d.accent};">
      <tr><td align="center" style="padding:22px 16px;">
        <div style="font-size:12px;font-weight:700;color:${MUTED};letter-spacing:0.08em;">GIFT VOUCHER CODE</div>
        <div style="font-size:30px;font-weight:700;color:${INK};letter-spacing:0.08em;padding-top:8px;font-family:ui-monospace,Menlo,Consolas,monospace;">${esc(d.code)}</div>
        <div style="font-size:16px;color:${INK};padding-top:8px;">Worth <strong>${esc(amount)}</strong></div>
        ${d.expiryDate ? `<div style="font-size:13px;color:${MUTED};padding-top:4px;">Use by ${esc(d.expiryDate)}</div>` : ""}
      </td></tr>
    </table>
  </td></tr>
  ${message}
  <tr><td style="padding:22px 28px 0;">
    <div style="font-size:15px;color:${INK};line-height:1.5;">${howTo}</div>
    <div style="font-size:14px;color:${MUTED};line-height:1.5;padding-top:10px;">It can be spent over more than one visit — whatever's left stays on the code until it's used up.</div>
  </td></tr>
  <tr><td style="padding:24px 28px 28px;">
    <div style="border-top:1px solid ${LINE};padding-top:16px;font-size:13px;color:${MUTED};line-height:1.6;">
      <div style="font-weight:600;color:${INK};">${esc(d.companyName)}</div>
      ${d.contact.map((c) => `<div>${esc(c)}</div>`).join("")}
    </div>
  </td></tr>
</table>
</body></html>`;
  return { subject, html };
}

export type VoucherEmailOutcome = { to: string; ok: boolean; error?: string };

// Sends a voucher's code to its buyer and, when the buyer named someone else,
// to that person. Never throws: a failed email must not undo a voucher that
// was paid for and issued. Returns what happened to each address.
export async function emailVoucher(
  code: string,
  opts: { siteUrl: string | null; only?: "buyer" | "recipient" }
): Promise<VoucherEmailOutcome[]> {
  if (!emailConfigured()) return [{ to: "", ok: false, error: "Email isn't set up yet — add RESEND_API_KEY and EMAIL_FROM." }];
  let v: VoucherRow | undefined;
  try {
    const res = await rest(
      `gift_vouchers?code=eq.${encodeURIComponent(code)}&select=code,face_cents,remaining_cents,active,purchaser,email,recipient_email,message,expiry_date&limit=1`
    );
    if (!res.ok) throw await restError(res, "Loading that gift voucher");
    v = ((await res.json()) as VoucherRow[])[0];
  } catch (err) {
    console.error("voucher email: lookup failed:", err);
    return [{ to: "", ok: false, error: "Couldn't load that voucher." }];
  }
  if (!v) return [{ to: "", ok: false, error: "That voucher no longer exists." }];

  const [business, site] = await Promise.all([
    getBusinessDetails().catch(() => ({ value: null })),
    getSiteSettings().catch(() => null),
  ]);
  const b = business.value;
  const companyName = b?.companyName?.trim() || "us";
  const base = {
    companyName,
    contact: [b?.address, b?.phone, b?.email, b?.website].filter((x): x is string => !!x && !!x.trim()).map((x) => x.trim()),
    logoUrl: site?.logoUrl || null,
    accent: site?.brandColor || INK,
    code: v.code,
    // What it's worth now: staff sending it again after part of it was spent
    // shouldn't tell anyone it's worth the full amount.
    amountCents: v.remaining_cents,
    siteUrl: opts.siteUrl,
    buyerName: v.purchaser?.trim() || "Someone",
    message: v.message,
    expiryDate: v.expiry_date,
  };

  const buyer = v.email?.trim() || "";
  const recipient = v.recipient_email?.trim() || "";
  const sends: { to: string; forRecipient: boolean }[] = [];
  if (opts.only !== "recipient" && isEmail(buyer)) sends.push({ to: buyer, forRecipient: false });
  if (opts.only !== "buyer" && isEmail(recipient) && recipient.toLowerCase() !== buyer.toLowerCase()) {
    sends.push({ to: recipient, forRecipient: true });
  }
  if (sends.length === 0) return [{ to: "", ok: false, error: "This voucher has no email address on it." }];

  const out: VoucherEmailOutcome[] = [];
  for (const s of sends) {
    const { subject, html } = renderVoucherEmail({ ...base, forRecipient: s.forRecipient });
    const r = await sendEmail({ to: s.to, subject, html, replyTo: b?.email || null });
    out.push(r.ok ? { to: s.to, ok: true } : { to: s.to, ok: false, error: r.error });
  }
  return out;
}
