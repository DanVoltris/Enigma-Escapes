// The gift voucher email (lib/voucher-email.ts): what the buyer and the person
// it's for actually read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderVoucherEmail } from "../lib/voucher-email.ts";

const base = {
  companyName: "Enigma Escapes",
  contact: ["123 Main St", "204-555-0100"],
  logoUrl: null,
  accent: "#87cefa",
  code: "EE-FNVG-7XZ6",
  amountCents: 11500,
  siteUrl: "https://enigmaescapes.voltrisbooking.com",
  buyerName: "Sam",
  message: "Happy birthday!",
  expiryDate: null,
  forRecipient: false,
};

test("the buyer's email carries the code, the amount and where to use it", () => {
  const { subject, html } = renderVoucherEmail(base);
  assert.equal(subject, "Your Enigma Escapes gift voucher: EE-FNVG-7XZ6");
  assert.match(html, /EE-FNVG-7XZ6/);
  assert.match(html, /\$115\.00/);
  assert.match(html, /enigmaescapes\.voltrisbooking\.com/);
  assert.match(html, /YOUR MESSAGE/);
});

test("the recipient's email says who it's from and carries their message", () => {
  const { subject, html } = renderVoucherEmail({ ...base, forRecipient: true });
  assert.equal(subject, "Sam sent you a $115.00 Enigma Escapes gift voucher");
  assert.match(html, /A MESSAGE FROM SAM/);
  assert.match(html, /Happy birthday!/);
});

test("anything typed by the buyer is escaped, never treated as HTML", () => {
  const { html } = renderVoucherEmail({
    ...base,
    buyerName: '<img src=x onerror="alert(1)">',
    message: "<script>alert(1)</script>",
    forRecipient: true,
  });
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;script&gt;/);
});

test("no message, no message box; an expiry date is shown when there is one", () => {
  const { html } = renderVoucherEmail({ ...base, message: "  ", expiryDate: "2027-11-25" });
  assert.doesNotMatch(html, /YOUR MESSAGE/);
  assert.match(html, /Use by 2027-11-25/);
});
