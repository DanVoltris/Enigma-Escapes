import type { Metadata } from "next";
import ManagerNav from "@/components/manager/ManagerNav";
import PushBanner from "@/components/manager/PushBanner";
import SignOutButton from "@/components/manager/SignOutButton";
import { requireStaff } from "@/lib/auth";
import { pushPublicKey } from "@/lib/push";
import { readableOn, shade, tint } from "@/lib/color";
import { getCompanyName } from "@/lib/settings";
import { getSiteSettings } from "@/lib/site-settings";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: `Manager — ${await getCompanyName()}`,
    robots: { index: false, follow: false }, // staff area: keep out of search engines
    manifest: "/staff.webmanifest", // the home-screen staff app (app/staff.webmanifest)
  };
}

export default async function ManagerLayout({ children }: { children: React.ReactNode }) {
  // Everything under /manager requires a signed-in account. Individual pages
  // and APIs additionally check the specific permission they need.
  const staff = await requireStaff();

  // The owner's branding (Settings → Booking site → Logo & colours) also skins
  // the portal: logo in the top bar, brand colour as the accent. Hover/tint/
  // text-on-accent are derived from the brand colour so contrast stays readable.
  const site = await getSiteSettings();
  const themeVars = `.mgr{--accent:${site.brandColor};--accent-hover:${shade(site.brandColor, 0.85)};--accent-tint:${tint(site.brandColor, 0.92)};--accent-dark:${readableOn(site.brandColor)};--btn-bg:${site.buttonBg};--btn-fg:${site.buttonText};}`;

  const roleLabel = staff.role === "admin" ? "Admin" : staff.role === "manager" ? "Manager" : "Front desk";
  const scope = staff.locations.length > 0 ? staff.locations.join(", ") : "All locations";

  const company = await getCompanyName();

  return (
    <div className="mgr mgr-shell">
      <style>{themeVars}</style>
      <ManagerNav
        permissions={staff.permissions}
        brand={company}
        logoUrl={site.logoUrl || null}
        name={staff.name}
        sub={`${roleLabel} · ${scope}`}
        canBook={staff.permissions.includes("bookings.create")}
        signOut={<SignOutButton />}
      />
      <div className="mgr-main">
        <div className="mgr-content">
          <PushBanner publicKey={pushPublicKey()} />
          {children}
        </div>
      </div>
    </div>
  );
}
